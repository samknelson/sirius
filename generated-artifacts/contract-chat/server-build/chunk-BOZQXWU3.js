import {
  getComponentMigrations,
  init_migration_runner,
  runComponentMigrations
} from "./chunk-GXL5MAOX.js";
import {
  init_component_cache,
  init_storage,
  init_utils,
  isComponentEnabledSync,
  loadComponentCache,
  storage,
  tableExists,
  tableHasRows
} from "./chunk-ENP6X6TC.js";
import {
  getComponentById,
  getComponentSchemaStateVariableName,
  init_components
} from "./chunk-3FHWSXAG.js";
import {
  init_logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/component-lifecycle.ts
function formatDriftReport(r) {
  const parts = [];
  if (r.missingColumns.length) parts.push(`missing columns: ${r.missingColumns.join(", ")}`);
  if (r.extraColumns.length) parts.push(`extra columns: ${r.extraColumns.join(", ")}`);
  if (r.typeMismatches.length) parts.push(`type mismatches: ${r.typeMismatches.join("; ")}`);
  if (r.missingConstraints.length) parts.push(`missing constraints: ${r.missingConstraints.join("; ")}`);
  if (r.missingIndexes.length) parts.push(`missing indexes: ${r.missingIndexes.join("; ")}`);
  return parts.length ? parts.join("; ") : "unspecified drift";
}
function isDriftError(error) {
  return error instanceof Error && error.name === "ComponentSchemaDriftError" && Array.isArray(error.reports);
}
function summarizeFailedOperations(operations) {
  const failed = operations.filter((op) => !op.success);
  if (failed.length === 0) return "Schema push failed";
  return failed.map((op) => `${op.tableName}: ${op.error ?? "unknown error"}`).join(" | ");
}
function logLifecycleFailure(operation, componentId, error, operations, extra) {
  storageLogger.error(`Component ${operation} failed for ${componentId}: ${error ?? "unknown error"}`, {
    source: "components",
    module: "components",
    operation,
    entity_id: componentId,
    description: error ?? null,
    schema_operations: operations,
    ...extra
  });
}
async function checkSchemaDependencies(component) {
  const deps = component.schemaManifest?.dependsOnComponents ?? component.dependsOnComponents ?? [];
  if (deps.length === 0) return [];
  await loadComponentCache();
  const missing = [];
  for (const depId of deps) {
    const dep = getComponentById(depId);
    const depName = dep?.name ?? depId;
    if (!isComponentEnabledSync(depId)) {
      missing.push({ componentId: depId, componentName: depName, reason: "disabled", missingTables: [] });
      continue;
    }
    const depTables = dep?.schemaManifest?.tables ?? [];
    const missingTables = [];
    for (const tableName of depTables) {
      if (!await tableExists(tableName)) {
        missingTables.push(tableName);
      }
    }
    if (missingTables.length > 0) {
      missing.push({ componentId: depId, componentName: depName, reason: "tables-missing", missingTables });
    }
  }
  return missing;
}
function formatMissingDependencies(componentName, missing) {
  const parts = missing.map(
    (m) => m.reason === "disabled" ? `"${m.componentName}" (${m.componentId}) is not enabled` : `"${m.componentName}" (${m.componentId}) is enabled but its tables are missing: ${m.missingTables.join(", ")}`
  );
  return `Cannot enable "${componentName}" because it depends on other components that are not ready: ` + parts.join("; ") + ". Enable the prerequisite components first, then try again.";
}
async function getSchemaState(componentId) {
  const variableName = getComponentSchemaStateVariableName(componentId);
  const variable = await storage.variables.getByName(variableName);
  if (!variable) {
    return null;
  }
  return variable.value;
}
async function saveSchemaState(componentId, state) {
  const variableName = getComponentSchemaStateVariableName(componentId);
  const existingVariable = await storage.variables.getByName(variableName);
  if (existingVariable) {
    await storage.variables.update(existingVariable.id, {
      name: variableName,
      value: state
    });
  } else {
    await storage.variables.create({
      name: variableName,
      value: state
    });
  }
}
async function deleteSchemaState(componentId) {
  const variableName = getComponentSchemaStateVariableName(componentId);
  const existingVariable = await storage.variables.getByName(variableName);
  if (existingVariable) {
    await storage.variables.delete(existingVariable.id);
  }
}
async function enableComponentSchema(componentId) {
  const component = getComponentById(componentId);
  if (!component) {
    return {
      success: false,
      componentId,
      schemaOperations: [],
      schemaState: null,
      error: `Component not found: ${componentId}`
    };
  }
  const missingDependencies = await checkSchemaDependencies(component);
  if (missingDependencies.length > 0) {
    return {
      success: false,
      componentId,
      schemaOperations: [],
      schemaState: null,
      missingDependencies,
      error: formatMissingDependencies(component.name, missingDependencies)
    };
  }
  if (!component.managesSchema || !component.schemaManifest) {
    return {
      success: true,
      componentId,
      schemaOperations: [],
      schemaState: null
    };
  }
  const operations = [];
  const tableStates = [];
  const driftTables = [];
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let hasError = false;
  try {
    const migrations = getComponentMigrations(componentId);
    if (migrations.length > 0) {
      const existingState = await getSchemaState(componentId);
      const pending = migrations.some((m) => m.version > (existingState?.migrationVersion ?? 0));
      const tables = component.schemaManifest.tables;
      if (pending && tables.length > 0 && (await Promise.all(tables.map((tableName) => tableExists(tableName)))).every(Boolean)) {
        if (!existingState) {
          await saveSchemaState(componentId, {
            manifestVersion: 0,
            lastSyncedAt: now,
            tables: tables.map((tableName) => ({
              tableName,
              status: "pending",
              appliedAt: null,
              droppedAt: null,
              checksum: "v0"
            })),
            drift: null,
            migrationVersion: 0
          });
        }
        const result = await runComponentMigrations(componentId);
        if (result.errors.length > 0) {
          const error2 = `Component migrations failed before schema verification: ${result.errors.join("; ")}`;
          logLifecycleFailure("schema_enable", componentId, error2, operations);
          return { success: false, componentId, schemaOperations: operations, schemaState: null, error: error2 };
        }
      }
    }
    const { pushComponentSchema } = await import("./component-schema-push-Y55NZK6Q.js");
    await pushComponentSchema(componentId);
    for (const tableName of component.schemaManifest.tables) {
      const exists = await tableExists(tableName);
      if (exists) {
        operations.push({
          success: true,
          tableName,
          operation: "push"
        });
        tableStates.push({
          tableName,
          status: "active",
          appliedAt: now,
          droppedAt: null,
          checksum: `v${component.schemaManifest.version ?? 1}`
        });
      } else {
        hasError = true;
        operations.push({
          success: false,
          tableName,
          operation: "push",
          error: `Table ${tableName} was not created by schema push`
        });
      }
    }
  } catch (error2) {
    hasError = true;
    const errorMessage = error2 instanceof Error ? error2.message : String(error2);
    console.error(`Component schema push failed for ${componentId}:`, errorMessage, error2 instanceof Error ? error2.stack : "");
    if (isDriftError(error2)) {
      for (const report of error2.reports) {
        const detail = formatDriftReport(report);
        let hasRows = false;
        try {
          hasRows = await tableHasRows(report.tableName);
        } catch {
          hasRows = true;
        }
        driftTables.push({ tableName: report.tableName, hasRows, detail });
        operations.push({
          success: false,
          tableName: report.tableName,
          operation: "push",
          error: `Table exists but does not match the expected schema \u2014 ${detail}${hasRows ? " (table contains data; requires a migration)" : " (table is empty; safe to repair)"}`
        });
      }
    } else {
      operations.push({
        success: false,
        tableName: component.schemaManifest.schemaPath,
        operation: "push",
        error: errorMessage
      });
    }
  }
  const allSuccessful = !hasError;
  if (allSuccessful) {
    const existingState = await getSchemaState(componentId);
    const schemaState = {
      manifestVersion: component.schemaManifest.version ?? 1,
      lastSyncedAt: now,
      tables: tableStates,
      drift: null,
      migrationVersion: existingState?.migrationVersion ?? 0,
      migrationsApplied: existingState?.migrationsApplied
    };
    await saveSchemaState(componentId, schemaState);
    if (getComponentMigrations(componentId).some((m) => m.version > (schemaState.migrationVersion ?? 0))) {
      const result = await runComponentMigrations(componentId);
      if (result.errors.length > 0) {
        const error2 = `Component schema created, but migrations failed: ${result.errors.join("; ")}`;
        logLifecycleFailure("schema_enable", componentId, error2, operations);
        return {
          success: false,
          componentId,
          schemaOperations: operations,
          schemaState: null,
          error: error2
        };
      }
    }
    const finalState = await getSchemaState(componentId) ?? schemaState;
    return {
      success: true,
      componentId,
      schemaOperations: operations,
      schemaState: finalState
    };
  }
  const error = `Schema push failed: ${summarizeFailedOperations(operations)}`;
  logLifecycleFailure("schema_enable", componentId, error, operations, {
    drift_tables: driftTables.length ? driftTables : void 0
  });
  return {
    success: false,
    componentId,
    schemaOperations: operations,
    schemaState: null,
    error,
    driftTables: driftTables.length ? driftTables : void 0
  };
}
async function repairComponentSchema(componentId) {
  const component = getComponentById(componentId);
  if (!component || !component.managesSchema || !component.schemaManifest) {
    return {
      success: false,
      componentId,
      schemaOperations: [],
      schemaState: null,
      error: component ? `Component ${componentId} does not manage a schema` : `Component not found: ${componentId}`
    };
  }
  const missingDependencies = await checkSchemaDependencies(component);
  if (missingDependencies.length > 0) {
    return {
      success: false,
      componentId,
      schemaOperations: [],
      schemaState: null,
      missingDependencies,
      error: formatMissingDependencies(component.name, missingDependencies)
    };
  }
  let reports = [];
  try {
    const { pushComponentSchema } = await import("./component-schema-push-Y55NZK6Q.js");
    await pushComponentSchema(componentId);
  } catch (error) {
    if (isDriftError(error)) {
      reports = error.reports;
    } else {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logLifecycleFailure("schema_repair", componentId, errorMessage, []);
      return {
        success: false,
        componentId,
        schemaOperations: [],
        schemaState: null,
        error: `Repair failed before any changes were made: ${errorMessage}`
      };
    }
  }
  const blocked = [];
  for (const report of reports) {
    const hasRows = await tableHasRows(report.tableName).catch(() => true);
    if (hasRows) blocked.push(report.tableName);
  }
  if (blocked.length > 0) {
    const error = `Cannot repair: table(s) ${blocked.join(", ")} contain data. Repair only drops empty tables; tables with data require an authored migration.`;
    logLifecycleFailure("schema_repair", componentId, error, []);
    return {
      success: false,
      componentId,
      schemaOperations: [],
      schemaState: null,
      error
    };
  }
  const repairedTables = [];
  const operations = [];
  for (const report of reports) {
    try {
      await storage.rawSql.dropTableIfEmpty(report.tableName);
      repairedTables.push(report.tableName);
      operations.push({ success: true, tableName: report.tableName, operation: "drop", message: "Dropped empty drifted table for repair" });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      operations.push({ success: false, tableName: report.tableName, operation: "drop", error: errorMessage });
      const summary = `Repair aborted while dropping ${report.tableName}: ${errorMessage}`;
      logLifecycleFailure("schema_repair", componentId, summary, operations, { repaired_tables: repairedTables });
      return {
        success: false,
        componentId,
        schemaOperations: operations,
        schemaState: null,
        error: summary,
        repairedTables
      };
    }
  }
  storageLogger.info(
    `Component schema repair for ${componentId}: dropped ${repairedTables.length ? repairedTables.join(", ") : "no tables"}; retrying enable`,
    {
      source: "components",
      module: "components",
      operation: "schema_repair",
      entity_id: componentId,
      repaired_tables: repairedTables,
      drift_reports: reports.map((r) => ({ tableName: r.tableName, detail: formatDriftReport(r) }))
    }
  );
  const enableResult = await enableComponentSchema(componentId);
  return {
    ...enableResult,
    schemaOperations: [...operations, ...enableResult.schemaOperations],
    repairedTables
  };
}
async function disableComponentSchema(componentId, options = {}) {
  const { retainData = true } = options;
  const component = getComponentById(componentId);
  if (!component) {
    return {
      success: false,
      componentId,
      schemaOperations: [],
      schemaState: null,
      error: `Component not found: ${componentId}`
    };
  }
  if (!component.managesSchema || !component.schemaManifest) {
    return {
      success: true,
      componentId,
      schemaOperations: [],
      schemaState: null
    };
  }
  const operations = [];
  let hasError = false;
  if (retainData) {
    for (const tableName of component.schemaManifest.tables) {
      const exists = await tableExists(tableName);
      operations.push({
        success: true,
        tableName,
        operation: "retain",
        message: exists ? "Table retained" : "Table does not exist"
      });
    }
    return {
      success: true,
      componentId,
      schemaOperations: operations,
      schemaState: null,
      message: "Component disabled with tables retained"
    };
  }
  for (const tableName of component.schemaManifest.tables) {
    try {
      const exists = await tableExists(tableName);
      if (exists) {
        await storage.rawSql.execute(`DROP TABLE IF EXISTS ${tableName} CASCADE`);
      }
      operations.push({
        success: true,
        tableName,
        operation: "drop"
      });
    } catch (error) {
      hasError = true;
      const errorMessage = error instanceof Error ? error.message : String(error);
      operations.push({
        success: false,
        tableName,
        operation: "drop",
        error: errorMessage
      });
    }
  }
  if (!hasError) {
    await deleteSchemaState(componentId);
    return {
      success: true,
      componentId,
      schemaOperations: operations,
      schemaState: null
    };
  }
  const disableError = `Some schema operations failed - state not deleted: ${summarizeFailedOperations(operations)}`;
  logLifecycleFailure("schema_disable", componentId, disableError, operations);
  return {
    success: false,
    componentId,
    schemaOperations: operations,
    schemaState: null,
    error: disableError
  };
}
async function checkComponentSchemaDrift(componentId) {
  const component = getComponentById(componentId);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (!component || !component.managesSchema || !component.schemaManifest) {
    return {
      componentId,
      drift: {
        lastCheckAt: now,
        hasUnexpectedTables: false,
        hasMissingTables: false,
        details: []
      },
      schemaState: null
    };
  }
  const schemaState = await getSchemaState(componentId);
  const details = [];
  let hasUnexpectedTables = false;
  let hasMissingTables = false;
  for (const tableName of component.schemaManifest.tables) {
    const exists = await tableExists(tableName);
    const stateEntry = schemaState?.tables.find((t) => t.tableName === tableName);
    if (stateEntry?.status === "active" && !exists) {
      hasMissingTables = true;
      details.push(`Table ${tableName} is marked active but does not exist in database`);
    } else if ((!stateEntry || stateEntry.status === "dropped") && exists) {
      hasUnexpectedTables = true;
      details.push(`Table ${tableName} exists in database but is not tracked as active`);
    }
  }
  const drift = {
    lastCheckAt: now,
    hasUnexpectedTables,
    hasMissingTables,
    details
  };
  if (schemaState) {
    const updatedState = {
      ...schemaState,
      drift
    };
    await saveSchemaState(componentId, updatedState);
    return { componentId, drift, schemaState: updatedState };
  }
  return { componentId, drift, schemaState };
}
async function reconcileComponentPluginConfigs(componentId, enabled) {
  const result = {
    componentId,
    created: [],
    reactivated: [],
    disabled: []
  };
  const component = getComponentById(componentId);
  if (!component?.pluginConfigs?.length) return result;
  for (const managed of component.pluginConfigs) {
    const existing = await storage.pluginConfigs.findBySiriusId(managed.siriusId);
    if (enabled) {
      if (!existing) {
        try {
          await storage.pluginConfigs.create({
            pluginKind: managed.pluginKind,
            pluginId: managed.pluginId,
            siriusId: managed.siriusId,
            name: managed.name ?? null,
            ordering: managed.ordering ?? 0,
            enabled: true,
            data: managed.data ?? {}
          });
          result.created.push(managed.siriusId);
        } catch (error) {
          if (error?.code !== "23505") throw error;
          const created = await storage.pluginConfigs.findBySiriusId(managed.siriusId);
          if (!created) throw error;
          if (!created.enabled) {
            await storage.pluginConfigs.update(created.id, { enabled: true });
            result.reactivated.push(managed.siriusId);
          }
        }
      } else if (!existing.enabled) {
        await storage.pluginConfigs.update(existing.id, { enabled: true });
        result.reactivated.push(managed.siriusId);
      }
    } else if (existing && existing.enabled) {
      await storage.pluginConfigs.update(existing.id, { enabled: false });
      result.disabled.push(managed.siriusId);
    }
  }
  return result;
}
async function getComponentSchemaInfo(component) {
  if (!component.managesSchema || !component.schemaManifest) {
    return {
      hasSchema: false,
      tables: [],
      schemaState: null,
      tablesExist: []
    };
  }
  const tables = component.schemaManifest.tables;
  const schemaState = await getSchemaState(component.id);
  const tablesExist = [];
  for (const tableName of tables) {
    const exists = await tableExists(tableName);
    tablesExist.push(exists);
  }
  return {
    hasSchema: true,
    tables,
    schemaState,
    tablesExist
  };
}
var init_component_lifecycle = __esm({
  "server/services/component-lifecycle.ts"() {
    init_storage();
    init_utils();
    init_logger();
    init_components();
    init_migration_runner();
    init_component_cache();
  }
});

export {
  checkSchemaDependencies,
  enableComponentSchema,
  repairComponentSchema,
  disableComponentSchema,
  checkComponentSchemaDrift,
  reconcileComponentPluginConfigs,
  getComponentSchemaInfo,
  init_component_lifecycle
};
