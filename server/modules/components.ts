import type { Express, Request, Response, NextFunction } from "express";
import { requireAccess, clearAccessCache } from "../services/access-policy-evaluator";
import { getComponentById } from "../../shared/components";
import {
  enableComponentSchema,
  disableComponentSchema,
  repairComponentSchema,
  reconcileComponentPluginConfigs,
  checkComponentSchemaDrift,
  getComponentSchemaInfo,
  checkComponentDependencies,
  formatMissingDependencies,
  checkComponentDependents,
  formatEnabledDependents,
} from "../services/component/lifecycle";
import {
  isComponentEnabledSync,
  getEnabledComponentIdsSync,
  loadComponentCache,
  updateComponentCache,
} from "../services/component/cache";
import { syncComponentPermissions } from "../services/component/permissions";
import { getComponentConfigsFromStorage } from "../services/component/state";

// Type for middleware functions
type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<any>;
type PermissionMiddleware = (permissionKey: string) => (req: Request, res: Response, next: NextFunction) => void | Promise<any>;

/**
 * Get all enabled component IDs
 * Uses in-memory cache for performance
 */
export async function getEnabledComponentIds(): Promise<string[]> {
  await loadComponentCache({ force: false });
  return getEnabledComponentIdsSync();
}

/**
 * Check if a component is enabled
 * Uses in-memory cache for performance
 */
export async function isComponentEnabled(componentId: string): Promise<boolean> {
  await loadComponentCache({ force: false });
  return isComponentEnabledSync(componentId);
}

/**
 * Middleware factory to require a component to be enabled
 * Returns 403 with descriptive error if component is not enabled
 */
export function requireComponent(componentId: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const enabled = await isComponentEnabled(componentId);
      
      if (!enabled) {
        const component = getComponentById(componentId);
        const componentName = component?.name || componentId;
        
        res.status(403).json({
          message: `Access denied: The "${componentName}" feature is not enabled`,
          error: "component_disabled",
          componentId: componentId,
          componentName: componentName
        });
        return;
      }
      
      next();
    } catch (error) {
      res.status(500).json({ message: "Failed to check component status" });
    }
  };
}

/**
 * Register component configuration routes
 */
export function registerComponentRoutes(
  app: Express,
  requireAuth: AuthMiddleware,
  requirePermission: PermissionMiddleware
) {
  // GET /api/components/config - Get component configuration states (read-only for all authenticated users)
  app.get("/api/components/config", requireAuth, async (req, res) => {
    try {
      res.setHeader("Cache-Control", "private, no-store");
      const configs = await getComponentConfigsFromStorage();
      res.json(configs);
    } catch (error) {
      res.status(503).json({ message: "Component status is unavailable. Unable to read current settings from storage." });
    }
  });

  // Read-only operator visibility; never enables prerequisites or repairs tables.
  app.get("/api/components/readiness", requireAccess('admin'), async (_req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const configs = await getComponentConfigsFromStorage();
      const enabledStates = new Map(configs.map(config => [config.componentId, config.enabled]));
      const readiness = [];
      for (const config of configs) {
        if (!config.enabled || config.installed === false || !config.definition?.dependsOnComponents?.length) continue;
        readiness.push({
          componentId: config.componentId,
          missingDependencies: await checkComponentDependencies(config.definition, enabledStates),
        });
      }
      res.json(readiness);
    } catch (error) {
      res.status(503).json({ message: "Prerequisite readiness is unavailable. No component settings were changed." });
    }
  });

  // GET /api/components/env-vars - Declared environment variables (metadata +
  // presence only, never values). Declarations link to components by
  // convention: declaration.category === component.id. Admin-only because
  // variable names/presence hint at the deployment's configuration.
  app.get("/api/components/env-vars", requireAccess('admin'), async (_req, res) => {
    try {
      const { listEnvironmentVariables } = await import("../config/env-registry");
      res.json(listEnvironmentVariables());
    } catch (error) {
      res.status(500).json({ message: "Failed to list environment variables" });
    }
  });

  // PUT /api/components/config/:componentId - Update component enabled state
  app.put("/api/components/config/:componentId", requireAccess('admin'), async (req, res) => {
    try {
      const { componentId } = req.params;
      const { enabled, confirmDestructive, retainData } = req.body;

      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ message: "enabled must be a boolean" });
      }

      const component = getComponentById(componentId);
      if (!component) {
        return res.status(404).json({ message: "Component not found" });
      }

      const shouldRetainData = retainData !== false;

      // Refuse before changing flags, plugin configs, or touching any tables,
      // including when the caller asks to retain the dependency's data.
      if (!enabled) {
        const enabledDependents = await checkComponentDependents(componentId);
        if (enabledDependents.length > 0) {
          const error = formatEnabledDependents(component.name, enabledDependents);
          return res.status(409).json({ message: error, error, enabledDependents, schemaOperations: [] });
        }
      }

      if (component.managesSchema && !enabled && !shouldRetainData) {
        const schemaInfo = await getComponentSchemaInfo(component);
        const hasActiveTables = schemaInfo.tablesExist.some(exists => exists);
        
        if (hasActiveTables && confirmDestructive !== "DELETE") {
          return res.status(400).json({
            message: "This component has active database tables. Disabling it will DELETE all data.",
            requiresConfirmation: true,
            confirmationType: "destructive",
            tables: schemaInfo.tables,
            instructions: "To confirm, send confirmDestructive: 'DELETE' in the request body"
          });
        }
      }

      // Schema-managing components get this check inside enableComponentSchema;
      // every other component is held to the same declared dependency list here.
      if (enabled && !component.managesSchema) {
        const missingDependencies = await checkComponentDependencies(component);
        if (missingDependencies.length > 0) {
          const error = formatMissingDependencies(component.name, missingDependencies);
          return res.status(409).json({ message: error, error, missingDependencies, schemaOperations: [] });
        }
      }

      if (component.managesSchema) {
        if (enabled) {
          const lifecycleResult = await enableComponentSchema(componentId);
          if (!lifecycleResult.success) {
            if (lifecycleResult.missingDependencies?.length) {
              return res.status(409).json({
                message: lifecycleResult.error,
                error: lifecycleResult.error,
                missingDependencies: lifecycleResult.missingDependencies,
                schemaOperations: lifecycleResult.schemaOperations,
              });
            }
            const driftTables = lifecycleResult.driftTables ?? [];
            return res.status(500).json({
              message: lifecycleResult.error
                ? `Failed to create component tables: ${lifecycleResult.error}`
                : "Failed to create component tables",
              schemaOperations: lifecycleResult.schemaOperations,
              error: lifecycleResult.error,
              driftTables,
              // Repair is offered only when every drifted table is empty.
              repairable: driftTables.length > 0 && driftTables.every((t) => !t.hasRows),
            });
          }
        } else {
          // The lifecycle rechecks dependents before publishing "off" and
          // processing tables, including for callers outside this route.
          const lifecycleResult = await disableComponentSchema(componentId, { retainData: shouldRetainData });
          if (!lifecycleResult.success) {
            if (lifecycleResult.enabledDependents?.length) {
              return res.status(409).json({
                message: lifecycleResult.error,
                error: lifecycleResult.error,
                enabledDependents: lifecycleResult.enabledDependents,
                schemaOperations: lifecycleResult.schemaOperations,
              });
            }
            return res.status(500).json({
              message: "Failed to process component tables",
              schemaOperations: lifecycleResult.schemaOperations,
              error: lifecycleResult.error
            });
          }
        }
      }

      if (componentId === "ledger" && enabled) {
        const { installLedgerIdentityProtection } = await import("../storage/ledger/identity-protection");
        await installLedgerIdentityProtection();
      }

      // Materialize / deactivate any plugin_configs this component owns
      // (Task #397). Runs after the schema lifecycle so the rows are only
      // created once the component's tables (if any) are in place.
      await reconcileComponentPluginConfigs(componentId, enabled);

      await updateComponentCache(componentId, enabled);

      if (!enabled) {
        const { componentStartups } = await import("../generated/component-startups");
        for (const contribution of componentStartups) {
          await contribution.onDisable?.(componentId);
        }
      }

      // Sync permissions from enabled components (registers any new permissions)
      syncComponentPermissions();

      // Invalidate access policy cache since policy results depend on component state
      clearAccessCache();

      const effectiveEnabled = await isComponentEnabled(componentId);

      res.json({
        componentId,
        enabled: effectiveEnabled,
        managesSchema: component.managesSchema || false,
        message: effectiveEnabled === enabled
          ? `Component ${effectiveEnabled ? 'enabled' : 'disabled'} successfully`
          : "Component state changed during the update; the current state is shown",
      });
    } catch (error) {
      console.error("Failed to update component configuration:", error);
      res.status(500).json({ message: "Failed to update component configuration" });
    }
  });

  // POST /api/components/config/:componentId/repair - Repair-and-retry a failed
  // component enable (Task #727). Drops ONLY empty drifted tables, then re-runs
  // the normal enable flow. Tables containing data are never touched.
  app.post("/api/components/config/:componentId/repair", requireAccess('admin'), async (req, res) => {
    try {
      const { componentId } = req.params;
      const component = getComponentById(componentId);
      if (!component) {
        return res.status(404).json({ message: "Component not found" });
      }

      const lifecycleResult = await repairComponentSchema(componentId);
      if (!lifecycleResult.success) {
        if (lifecycleResult.missingDependencies?.length) {
          return res.status(409).json({
            message: lifecycleResult.error,
            error: lifecycleResult.error,
            missingDependencies: lifecycleResult.missingDependencies,
            schemaOperations: lifecycleResult.schemaOperations,
          });
        }
        return res.status(500).json({
          message: lifecycleResult.error
            ? `Repair failed: ${lifecycleResult.error}`
            : "Repair failed",
          error: lifecycleResult.error,
          schemaOperations: lifecycleResult.schemaOperations,
          repairedTables: lifecycleResult.repairedTables,
        });
      }

      // Complete the enable exactly like the PUT route does.
      await reconcileComponentPluginConfigs(componentId, true);
      await updateComponentCache(componentId, true);
      syncComponentPermissions();
      clearAccessCache();

      const effectiveEnabled = await isComponentEnabled(componentId);
      res.json({
        componentId,
        enabled: effectiveEnabled,
        managesSchema: true,
        repairedTables: lifecycleResult.repairedTables ?? [],
        message: !effectiveEnabled
          ? "Schema repaired, but the component is currently disabled"
          : lifecycleResult.repairedTables?.length
          ? `Repaired ${lifecycleResult.repairedTables.length} table(s) and enabled the component`
          : "Component enabled successfully (no repair was needed)",
      });
    } catch (error) {
      console.error("Failed to repair component schema:", error);
      res.status(500).json({ message: "Failed to repair component schema" });
    }
  });

  // GET /api/components/:componentId/schema-info - Get schema information for a component
  app.get("/api/components/:componentId/schema-info", requireAccess('admin'), async (req, res) => {
    try {
      const { componentId } = req.params;
      const component = getComponentById(componentId);
      
      if (!component) {
        return res.status(404).json({ message: "Component not found" });
      }

      const schemaInfo = await getComponentSchemaInfo(component);
      res.json({
        componentId,
        ...schemaInfo
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to get component schema info" });
    }
  });

  // POST /api/components/:componentId/check-drift - Check schema drift for a component
  app.post("/api/components/:componentId/check-drift", requireAccess('admin'), async (req, res) => {
    try {
      const { componentId } = req.params;
      const component = getComponentById(componentId);
      
      if (!component) {
        return res.status(404).json({ message: "Component not found" });
      }

      const driftResult = await checkComponentSchemaDrift(componentId);
      res.json(driftResult);
    } catch (error) {
      res.status(500).json({ message: "Failed to check schema drift" });
    }
  });

  // GET /api/components/:componentId/enabled - Check if a specific component is enabled
  app.get("/api/components/:componentId/enabled", requireAuth, async (req, res) => {
    try {
      res.setHeader("Cache-Control", "private, no-store");
      const { componentId } = req.params;
      const enabled = await isComponentEnabled(componentId);
      res.json({ componentId, enabled });
    } catch (error) {
      res.status(500).json({ message: "Failed to check component status" });
    }
  });
}
