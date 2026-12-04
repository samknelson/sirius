import {
  checkComponentSchemaDrift,
  disableComponentSchema,
  enableComponentSchema,
  getComponentSchemaInfo,
  init_component_lifecycle,
  reconcileComponentPluginConfigs,
  repairComponentSchema
} from "./chunk-BOZQXWU3.js";
import {
  clearAccessCache,
  init_access_policy_evaluator,
  requireAccess
} from "./chunk-AEREPK3C.js";
import {
  getComponentConfigsFromStorage,
  getEnabledComponentIdsSync,
  init_component_cache,
  init_component_state,
  init_permissions,
  isComponentEnabledSync,
  loadComponentCache,
  permissionRegistry,
  updateComponentCache
} from "./chunk-ENP6X6TC.js";
import {
  componentRegistry,
  getComponentById,
  init_components
} from "./chunk-3FHWSXAG.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/component-permissions.ts
function syncComponentPermissions() {
  const enabledComponents = componentRegistry.filter(
    (component) => isComponentEnabledSync(component.id) && component.permissions && component.permissions.length > 0
  );
  let registeredCount = 0;
  for (const component of enabledComponents) {
    for (const permission of component.permissions) {
      if (!permissionRegistry.exists(permission.key)) {
        const permDef = {
          key: permission.key,
          description: permission.description,
          module: component.id
        };
        permissionRegistry.register(permDef);
        registeredCount++;
        logger.debug(`Registered permission from component`, {
          service: "component-permissions",
          permissionKey: permission.key,
          componentId: component.id
        });
      }
    }
  }
  if (registeredCount > 0) {
    logger.info(`Component permissions registered`, {
      service: "component-permissions",
      count: registeredCount
    });
  }
}
var init_component_permissions = __esm({
  "server/services/component-permissions.ts"() {
    "use strict";
    init_components();
    init_permissions();
    init_component_cache();
    init_logger();
  }
});

// server/modules/components.ts
async function getEnabledComponentIds() {
  await loadComponentCache();
  return getEnabledComponentIdsSync();
}
async function isComponentEnabled(componentId) {
  await loadComponentCache();
  return isComponentEnabledSync(componentId);
}
function requireComponent(componentId) {
  return async (req, res, next) => {
    try {
      const enabled = await isComponentEnabled(componentId);
      if (!enabled) {
        const component = getComponentById(componentId);
        const componentName = component?.name || componentId;
        res.status(403).json({
          message: `Access denied: The "${componentName}" feature is not enabled`,
          error: "component_disabled",
          componentId,
          componentName
        });
        return;
      }
      next();
    } catch (error) {
      res.status(500).json({ message: "Failed to check component status" });
    }
  };
}
function registerComponentRoutes(app, requireAuth, requirePermission) {
  app.get("/api/components/config", requireAuth, async (req, res) => {
    try {
      res.setHeader("Cache-Control", "private, no-store");
      const configs = await getComponentConfigsFromStorage();
      res.json(configs);
    } catch (error) {
      res.status(503).json({ message: "Component status is unavailable. Unable to read current settings from storage." });
    }
  });
  app.get("/api/components/env-vars", requireAccess("admin"), async (_req, res) => {
    try {
      const { listEnvironmentVariables } = await import("./env-registry-4DPQQ6T6.js");
      res.json(listEnvironmentVariables());
    } catch (error) {
      res.status(500).json({ message: "Failed to list environment variables" });
    }
  });
  app.put("/api/components/config/:componentId", requireAccess("admin"), async (req, res) => {
    try {
      const { componentId } = req.params;
      const { enabled, confirmDestructive, retainData } = req.body;
      if (typeof enabled !== "boolean") {
        return res.status(400).json({ message: "enabled must be a boolean" });
      }
      const component = getComponentById(componentId);
      if (!component) {
        return res.status(404).json({ message: "Component not found" });
      }
      const shouldRetainData = retainData !== false;
      if (component.managesSchema && !enabled && !shouldRetainData) {
        const schemaInfo = await getComponentSchemaInfo(component);
        const hasActiveTables = schemaInfo.tablesExist.some((exists) => exists);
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
      if (component.managesSchema) {
        if (enabled) {
          const lifecycleResult = await enableComponentSchema(componentId);
          if (!lifecycleResult.success) {
            if (lifecycleResult.missingDependencies?.length) {
              return res.status(409).json({
                message: lifecycleResult.error,
                error: lifecycleResult.error,
                missingDependencies: lifecycleResult.missingDependencies,
                schemaOperations: lifecycleResult.schemaOperations
              });
            }
            const driftTables = lifecycleResult.driftTables ?? [];
            return res.status(500).json({
              message: lifecycleResult.error ? `Failed to create component tables: ${lifecycleResult.error}` : "Failed to create component tables",
              schemaOperations: lifecycleResult.schemaOperations,
              error: lifecycleResult.error,
              driftTables,
              // Repair is offered only when every drifted table is empty.
              repairable: driftTables.length > 0 && driftTables.every((t) => !t.hasRows)
            });
          }
        } else {
          await updateComponentCache(componentId, false);
          const lifecycleResult = await disableComponentSchema(componentId, { retainData: shouldRetainData });
          if (!lifecycleResult.success) {
            return res.status(500).json({
              message: "Failed to process component tables",
              schemaOperations: lifecycleResult.schemaOperations,
              error: lifecycleResult.error
            });
          }
        }
      }
      await reconcileComponentPluginConfigs(componentId, enabled);
      await updateComponentCache(componentId, enabled);
      syncComponentPermissions();
      clearAccessCache();
      const effectiveEnabled = await isComponentEnabled(componentId);
      res.json({
        componentId,
        enabled: effectiveEnabled,
        managesSchema: component.managesSchema || false,
        message: effectiveEnabled === enabled ? `Component ${effectiveEnabled ? "enabled" : "disabled"} successfully` : "Component state changed during the update; the current state is shown"
      });
    } catch (error) {
      console.error("Failed to update component configuration:", error);
      res.status(500).json({ message: "Failed to update component configuration" });
    }
  });
  app.post("/api/components/config/:componentId/repair", requireAccess("admin"), async (req, res) => {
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
            schemaOperations: lifecycleResult.schemaOperations
          });
        }
        return res.status(500).json({
          message: lifecycleResult.error ? `Repair failed: ${lifecycleResult.error}` : "Repair failed",
          error: lifecycleResult.error,
          schemaOperations: lifecycleResult.schemaOperations,
          repairedTables: lifecycleResult.repairedTables
        });
      }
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
        message: !effectiveEnabled ? "Schema repaired, but the component is currently disabled" : lifecycleResult.repairedTables?.length ? `Repaired ${lifecycleResult.repairedTables.length} table(s) and enabled the component` : "Component enabled successfully (no repair was needed)"
      });
    } catch (error) {
      console.error("Failed to repair component schema:", error);
      res.status(500).json({ message: "Failed to repair component schema" });
    }
  });
  app.get("/api/components/:componentId/schema-info", requireAccess("admin"), async (req, res) => {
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
  app.post("/api/components/:componentId/check-drift", requireAccess("admin"), async (req, res) => {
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
var init_components2 = __esm({
  "server/modules/components.ts"() {
    init_access_policy_evaluator();
    init_components();
    init_component_lifecycle();
    init_component_cache();
    init_component_permissions();
    init_component_state();
  }
});

export {
  syncComponentPermissions,
  init_component_permissions,
  getEnabledComponentIds,
  isComponentEnabled,
  requireComponent,
  registerComponentRoutes,
  init_components2 as init_components
};
