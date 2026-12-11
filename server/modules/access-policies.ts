import type { Express, Request, RequestHandler, Response } from 'express';
import { requireAuth, requireAccess, buildContext, checkAccess, getComponentChecker, getAccessStorage } from '../services/access-policy-evaluator';
import { accessPolicyRegistry } from '@shared/accessPolicies';
import { 
  getPolicy as getModularPolicy, 
  getAllPolicies as getAllModularPolicies,
  getPoliciesByScope as getModularPoliciesByScope
} from '@shared/access-policies/index';
import { 
  TabEntityType, 
  TabAccessResult, 
  getTabsForEntity,
  TabDefinition 
} from '@shared/tabRegistry';
import { storage } from '../storage';
import { isEntityContextAvailable } from './entity-contexts';
import { logger } from '../logger';
import { alterHooks } from '@shared/alter';
import { tabEntityPolicyHook, tabVisibilityHook } from '@shared/tab-visibility';

type PolicyInputValue = string | number | boolean | null;
export const policyRequestInputsHook = alterHooks.declare<
  Record<string, PolicyInputValue>,
  { readonly policyId: string; readonly inputs: Readonly<Record<string, unknown>> }
>({
  id: "access.policy-request-inputs",
  description: "Validate additional inputs to the policy evaluation endpoint",
  semantics: "Claim only validated scalar query inputs by their supplied names. Unclaimed inputs are refused; identity and server records cannot be replaced.",
});

/** Endpoint-owned boundary: extension inputs can never replace a loaded record. */
export async function validatePolicyRequestInputs(
  policyId: string,
  inputs: Readonly<Record<string, unknown>>,
): Promise<Record<string, PolicyInputValue> | null> {
  const values = await alterHooks.run(policyRequestInputsHook, {}, { policyId, inputs });
  const keys = Object.keys(inputs);
  if (keys.some(key => !Object.hasOwn(values, key))) return null;
  for (const [key, value] of Object.entries(values)) {
    if (!Object.hasOwn(inputs, key) || ["__proto__", "prototype", "constructor", "entityId", "entityType", "user", "storage"].includes(key)) return null;
    if (value !== null && typeof value !== "string" && typeof value !== "boolean" &&
      !(typeof value === "number" && Number.isFinite(value))) return null;
  }
  return values;
}

/**
 * Check if a tab's component requirement is met
 * Supports pipe-separated OR components (e.g., "cardcheck|bargainingunits|worker.steward")
 */
async function checkTabComponent(
  tab: TabDefinition, 
  componentChecker: (componentId: string) => Promise<boolean>
): Promise<boolean> {
  if (!tab.component) return true;
  
  // Handle OR components (pipe-separated)
  if (tab.component.includes('|')) {
    const components = tab.component.split('|');
    for (const comp of components) {
      if (await componentChecker(comp.trim())) {
        return true;
      }
    }
    return false;
  }
  
  return componentChecker(tab.component);
}

/**
 * Register access policy evaluation routes
 */
export function registerAccessPolicyRoutes(app: Express) {
  // GET /api/access/policies - List all policies (requires admin permission)
  app.get("/api/access/policies", requireAccess('admin'), async (req, res) => {
    try {
      const { scope, entityType, enabledOnly } = req.query;
      const componentChecker = getComponentChecker();
      
      // Get policies from modular registry (primary source)
      let policies = getAllModularPolicies();
      
      // Filter by scope if provided
      if (scope === 'route' || scope === 'entity') {
        policies = getModularPoliciesByScope(scope);
      }
      
      // Filter by entity type if provided
      if (entityType && typeof entityType === 'string') {
        policies = policies.filter(p => p.entityType === entityType);
      }
      
      // Filter out policies whose required component is disabled
      if (enabledOnly === 'true' && componentChecker) {
        const enabledPolicies = [];
        for (const policy of policies) {
          if (!policy.component) {
            enabledPolicies.push(policy);
          } else if (await componentChecker(policy.component)) {
            enabledPolicies.push(policy);
          }
        }
        policies = enabledPolicies;
      }

      // Format policies for frontend display
      const policyList = policies.map(policy => {
        // Use describeRequirements if available (for custom evaluate functions)
        // Otherwise fall back to declarative rules
        const requirements = policy.describeRequirements 
          ? policy.describeRequirements() 
          : (policy.rules || []);
        
        return {
          id: policy.id,
          name: policy.id,
          description: policy.description || '',
          scope: policy.scope,
          entityType: policy.entityType,
          component: policy.component,
          requirements,
        };
      });
      
      res.json(policyList);
    } catch (error) {
      console.error('Error listing policies:', error);
      res.status(500).json({ message: 'Failed to list policies' });
    }
  });

  // GET /api/access/policies/:policyId - Get policy details and check access
  app.get("/api/access/policies/:policyId", requireAuth, async (req, res) => {
    try {
      const { policyId } = req.params;
      const { entityId, entityType, ...inputs } = req.query;
      if ((entityId !== undefined && typeof entityId !== "string") ||
          (entityType !== undefined && typeof entityType !== "string")) {
        return res.status(400).json({ message: "Invalid entity identity" });
      }
      const validatedInputs = await validatePolicyRequestInputs(policyId, inputs);
      if (!validatedInputs) return res.status(400).json({ message: "Invalid or unsupported policy input" });
      
      // Get the policy by ID - check both declarative and modular registries
      let policy = accessPolicyRegistry.get(policyId);
      let isModular = false;
      
      if (!policy) {
        // Check modular policy registry
        const modularPolicy = getModularPolicy(policyId);
        if (modularPolicy) {
          policy = {
            id: modularPolicy.id,
            name: modularPolicy.id,
            description: modularPolicy.description || '',
            scope: modularPolicy.scope,
            entityType: modularPolicy.entityType,
            rules: modularPolicy.rules || [],
          };
          isModular = true;
        }
      }
      
      if (!policy) {
        return res.status(404).json({ 
          message: `Policy '${policyId}' not found` 
        });
      }
      
      // Resolve entityId based on entityType if needed
      // For employer_contact, resolve the employerId from the contact
      let resolvedEntityId = entityId as string | undefined;
      let entityData: Record<string, any> | undefined;
      
      if (entityType === 'employer_contact' && entityId) {
        const employerContact = await storage.employerContacts.get(entityId as string);
        resolvedEntityId = employerContact?.employerId;
      }
      
      // For ledger EA entities, look up the EA to get its entity type and ID
      // Set resolvedEntityId to the underlying entity ID
      // so policy delegation can correctly evaluate entity-level access
      if (entityType === 'ea' && entityId) {
        const ea = await storage.ledger.ea.get(entityId as string);
        if (ea) {
          entityData = { entityType: ea.entityType, entityId: ea.entityId };
          resolvedEntityId = ea.entityId;
        }
      }

      if (Object.keys(validatedInputs).some(key => entityData && Object.hasOwn(entityData, key))) {
        return res.status(400).json({ message: "Policy input conflicts with server context" });
      }
      if (Object.keys(validatedInputs).length) entityData = { ...entityData, ...validatedInputs };
      
      // Build context from request
      const context = await buildContext(req);
      
      // Check access using the unified system
      const result = await checkAccess(
        policyId, 
        context.user, 
        resolvedEntityId,
        entityData
      );

      logger.info(`Policy check: ${policyId}`, {
        service: 'access-policies',
        policyId,
        // PII triage: userId identifies the actor; email stays out of logs.
        userId: context.user?.id,
        granted: result.granted,
        reason: result.reason,
        isModular,
      });
      
      res.json({
        policy: {
          id: policy.id,
          name: policy.name,
          description: policy.description,
          scope: policy.scope,
          entityType: policy.entityType,
        },
        access: {
          granted: result.granted,
          reason: result.reason,
        },
        evaluatedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error('Error evaluating policy:', error);
      res.status(500).json({ message: 'Failed to evaluate policy' });
    }
  });

  const setPrivateNoStoreHeaders: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.vary('Cookie');
    next();
  };

  async function handleTabAccess(
    req: Request,
    res: Response,
    rawEntityType: unknown,
    rawEntityId: unknown,
  ): Promise<void> {
    try {
      if (
        typeof rawEntityType !== 'string' ||
        typeof rawEntityId !== 'string' ||
        !rawEntityType.trim() ||
        !rawEntityId.trim()
      ) {
        res.status(400).json({ 
          message: 'entityType and entityId are required' 
        });
        return;
      }

      const entityType = rawEntityType as TabEntityType;
      const entityId = rawEntityId;

      // Get all tabs for this entity type
      const tabs = getTabsForEntity(entityType);
      
      if (tabs.length === 0) {
        res.json({ tabs: [] });
        return;
      }

      // Get context for this user
      const context = await buildContext(req);
      
      if (!context.user) {
        res.status(401).json({ message: 'Authentication required' });
        return;
      }

      // Get component checker
      const componentChecker = getComponentChecker();
      const accessStorage = getAccessStorage();
      
      if (!componentChecker || !accessStorage) {
        res.status(500).json({ message: 'Access control not initialized' });
        return;
      }

      // Resolve entity ID for employer_contact - policies need employer ID, not contact ID
      let resolvedEntityId = entityId;
      if (entityType === 'employer_contact') {
        const employerContact = await storage.employerContacts.get(entityId);
        if (!employerContact) {
          res.status(404).json({ message: 'Employer contact not found' });
          return;
        }
        resolvedEntityId = employerContact.employerId;
      }

      // Security: First check if user has base access to this entity type
      // This prevents users from probing tab access for entities they can't access at all
      // Map entity types to their corresponding base access policies
      const entityPolicyMap: Record<string, string> = {
        worker: 'worker.view',
        employer: 'employer.view',
        company: 'staff',
        employer_contact: 'employer.manage',
        policy: 'authenticated',
        event: 'authenticated',
        bargaining_unit: 'authenticated',
        btu_csg: 'authenticated',
        cron_job: 'admin',
        dispatch_job: 'authenticated',
        dispatch_job_type: 'authenticated',
        ledger_account: 'staff',
        ledger_payment: 'staff',
        worker_hours: 'staff',
        user: 'admin',
        ws_client: 'admin',
        ledger_payment_batch: 'staff',
        dispatch_job_group: 'staff',
        comm: 'comm.view',
        business_calendar: 'admin',
        options: 'admin',
        ws: 'admin',
        wc: 'admin',
        denorm: 'admin',
        record_metadata: 'admin',
        system_logs: 'admin',
      };
      const basePolicy = await alterHooks.run(
        tabEntityPolicyHook,
        entityPolicyMap[entityType] || 'authenticated',
        { entityType },
      );
      const baseAccessResult = await checkAccess(basePolicy, context.user, resolvedEntityId);
      
      if (!baseAccessResult.granted) {
        // User has no access to this entity - return 403 to avoid oracle attacks
        res.status(403).json({ 
          message: 'Access denied to this entity' 
        });
        return;
      }

      // Batch evaluate access for all tabs
      const results: TabAccessResult[] = [];
      
      for (const tab of tabs) {
        let granted = true;
        let reason: string | undefined;

        // Check component requirement first
        const componentEnabled = await checkTabComponent(tab, componentChecker);
        if (!componentEnabled) {
          granted = false;
          reason = `Component not enabled: ${tab.component}`;
        }

        // A tab showing one area of a context framework (files, notes) is
        // hidden while that area is switched off, so the tab can never lead to
        // routes that refuse. The server owns this answer: the operator's
        // configuration is not client-visible.
        if (granted && tab.entityContext) {
          const areaOn = await isEntityContextAvailable(tab.entityContext);
          if (!areaOn) {
            granted = false;
            reason = `Area not enabled: ${tab.entityContext.framework}/${tab.entityContext.contextId}`;
          }
        }

        // Check policy or permission if component passed
        if (granted) {
          if (tab.policyId) {
            // Check policy with entity context (use resolved ID for employer_contact)
            const policyResult = await checkAccess(tab.policyId, context.user, resolvedEntityId);
            granted = policyResult.granted;
            reason = policyResult.reason;
          } else if (tab.permission) {
            // Check permission directly
            const hasPermission = await accessStorage.hasPermission(context.user.id, tab.permission);
            // Also check admin bypass
            const isAdmin = await accessStorage.hasPermission(context.user.id, 'admin');
            granted = hasPermission || isAdmin;
            if (!granted) {
              reason = `Missing permission: ${tab.permission}`;
            }
          }
        }

        let visible = granted;
        if (granted) {
          try {
            visible = await alterHooks.run(tabVisibilityHook, true, {
              entityType, entityId: resolvedEntityId, tabId: tab.id,
            });
          } catch {
            visible = false;
          }
        }
        results.push({
          tabId: tab.id,
          granted,
          visible,
          reason,
        });
      }

      res.json({ tabs: results });
    } catch (error) {
      console.error('Error checking tab access:', error);
      res.status(500).json({ message: 'Failed to check tab access' });
    }
  }

  // GET /api/access/tabs - Batch check tab access for an entity (read-only, safe under write fence)
  app.get("/api/access/tabs", setPrivateNoStoreHeaders, requireAuth, async (req, res) => {
    await handleTabAccess(req, res, req.query.entityType, req.query.entityId);
  });

  // POST /api/access/tabs - Backwards-compatible batch check tab access for an entity
  app.post("/api/access/tabs", requireAuth, async (req, res) => {
    await handleTabAccess(req, res, req.body?.entityType, req.body?.entityId);
  });
}
