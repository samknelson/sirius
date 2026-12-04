import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  getComponentSchemaStateVariableName,
  init_components
} from "./chunk-3FHWSXAG.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/migration-runner.ts
function registerMigration(migration) {
  registeredMigrations.push(migration);
  registeredMigrations.sort((a, b) => a.version - b.version);
}
function getMigrations() {
  return [...registeredMigrations];
}
function registerComponentMigration(componentId, migration) {
  const list = componentMigrations.get(componentId) ?? [];
  if (list.some((m) => m.version === migration.version)) {
    throw new Error(
      `Duplicate component migration version ${migration.version} for component ${componentId} (name "${migration.name}"). Per-component migration versions must be unique within their component.`
    );
  }
  list.push(migration);
  list.sort((a, b) => a.version - b.version);
  componentMigrations.set(componentId, list);
}
function getComponentMigrations(componentId) {
  return [...componentMigrations.get(componentId) ?? []];
}
function getAllComponentMigrations() {
  const out = /* @__PURE__ */ new Map();
  for (const [id, list] of componentMigrations) {
    out.set(id, [...list]);
  }
  return out;
}
function highestVersion(list) {
  return list.reduce((max, m) => Math.max(max, m.version), 0);
}
function getHighestCoreMigrationVersion() {
  return highestVersion(registeredMigrations.filter((m) => !m.baseline));
}
function getHighestBaselineVersion() {
  return highestVersion(registeredMigrations.filter((m) => m.baseline));
}
function assertBaselinesBelowCore() {
  const highestBaseline = getHighestBaselineVersion();
  const highestCore = getHighestCoreMigrationVersion();
  if (highestBaseline === 0 || highestBaseline <= highestCore) return;
  const offenders = registeredMigrations.filter((m) => m.baseline && m.version > highestCore).map((m) => `${m.version} (${m.name})`).join(", ");
  throw new Error(
    [
      `Baseline migration(s) registered above the highest ordinary core migration (${highestCore}): ${offenders}.`,
      "",
      "The empty-database bootstrap stamps `migrations_version` to the highest",
      "registered core version, so every ordinary migration below a higher-numbered",
      "baseline would be permanently skipped on a freshly created database.",
      "Renumber the baseline below the ordinary sequence (it still runs after the",
      "migrations it was written against, because it is only applied to databases",
      "whose stored version is below it)."
    ].join("\n")
  );
}
async function getCurrentVersion() {
  const variable = await storage.variables.getByName(MIGRATIONS_VARIABLE_NAME);
  if (variable && typeof variable.value === "number") {
    return variable.value;
  }
  return 0;
}
async function setCurrentVersion(version) {
  const existingVariable = await storage.variables.getByName(MIGRATIONS_VARIABLE_NAME);
  if (existingVariable) {
    await storage.variables.update(existingVariable.id, {
      name: MIGRATIONS_VARIABLE_NAME,
      value: version
    });
  } else {
    await storage.variables.create({
      name: MIGRATIONS_VARIABLE_NAME,
      value: version
    });
  }
}
async function applyMigrationVersionResume(requestedRaw) {
  const requestedVersion = Number(requestedRaw);
  if (!Number.isInteger(requestedVersion) || requestedVersion < 0) {
    throw new Error(
      `MIGRATIONS_RESUME_FROM_VERSION must be a non-negative integer (got "${requestedRaw}"). It names the core migration version to resume FROM: every registered migration above it re-applies on this boot.`
    );
  }
  const previousVersion = await getCurrentVersion();
  if (previousVersion === requestedVersion) {
    logger.warn("MIGRATIONS_RESUME_FROM_VERSION matches the stored version \u2014 nothing to change", {
      service: "migration-runner",
      requestedVersion,
      previousVersion
    });
    return { requestedVersion, previousVersion, applied: false };
  }
  const lowering = requestedVersion < previousVersion;
  await setCurrentVersion(requestedVersion);
  logger.warn(
    `ONE-SHOT RECOVERY: ${lowering ? "lowering" : "RAISING"} the stored core migration version on operator request`,
    {
      service: "migration-runner",
      source: "startup",
      requestedVersion,
      previousVersion,
      variable: "MIGRATIONS_RESUME_FROM_VERSION"
    }
  );
  console.warn(
    `[migration-runner] ONE-SHOT RECOVERY: MIGRATIONS_RESUME_FROM_VERSION=${requestedVersion} ${lowering ? "lowered" : "RAISED"} migrations_version from ${previousVersion} to ${requestedVersion}. ` + (lowering ? "Every registered core migration above that version will re-apply on this boot. " : "Every registered core migration at or below that version is now treated as APPLIED and will never run on this database \u2014 only do this for migrations whose work is verifiably already present. ") + "Remove the variable once the boot succeeds, or it will set the stamp again on every restart."
  );
  return { requestedVersion, previousVersion, applied: true };
}
async function runMigrations() {
  const currentVersion = await getCurrentVersion();
  const pendingMigrations = registeredMigrations.filter((m) => m.version > currentVersion);
  if (pendingMigrations.length === 0) {
    logger.debug("No pending migrations", {
      service: "migration-runner",
      currentVersion
    });
    return { ran: 0, skipped: registeredMigrations.length, errors: [], remaining: [] };
  }
  logger.info("Starting migrations", {
    service: "migration-runner",
    currentVersion,
    pendingCount: pendingMigrations.length
  });
  let ran = 0;
  const errors = [];
  let failed;
  for (const migration of pendingMigrations) {
    try {
      logger.info(`Running migration ${migration.version}: ${migration.name}`, {
        service: "migration-runner",
        version: migration.version,
        name: migration.name
      });
      await migration.up();
      await setCurrentVersion(migration.version);
      ran++;
      logger.info(`Migration ${migration.version} completed successfully`, {
        service: "migration-runner",
        version: migration.version,
        name: migration.name
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      errors.push(`Migration ${migration.version} (${migration.name}) failed: ${errorMessage}`);
      failed = { version: migration.version, name: migration.name, error: errorMessage };
      logger.error(`Migration ${migration.version} failed`, {
        service: "migration-runner",
        version: migration.version,
        name: migration.name,
        error: errorMessage
      });
      break;
    }
  }
  return {
    ran,
    skipped: registeredMigrations.length - pendingMigrations.length,
    errors,
    failed,
    remaining: failed ? pendingMigrations.filter((m) => m.version > failed.version) : []
  };
}
async function getMigrationStatus() {
  const currentVersion = await getCurrentVersion();
  const pendingMigrations = registeredMigrations.filter((m) => m.version > currentVersion);
  return {
    currentVersion,
    totalMigrations: registeredMigrations.length,
    pendingMigrations
  };
}
async function collectComponentMigrationStatus() {
  const { getAllComponents } = await import("./components-XFKY6SLQ.js");
  const { isComponentEnabledSync } = await import("./component-cache-XQ7BFIJT.js");
  let enabledCount = 0;
  const schemaManaging = [];
  for (const component of getAllComponents()) {
    if (!isComponentEnabledSync(component.id)) continue;
    enabledCount++;
    const list = componentMigrations.get(component.id) ?? [];
    if (!component.managesSchema && list.length === 0) continue;
    const { state } = await readComponentSchemaState(component.id);
    const storedVersion = state ? state.migrationVersion ?? 0 : null;
    schemaManaging.push({
      componentId: component.id,
      storedVersion,
      highestVersion: highestVersion(list),
      pending: list.filter((m) => m.version > (storedVersion ?? 0)).map((m) => ({ version: m.version, name: m.name }))
    });
  }
  return { enabledCount, schemaManaging };
}
async function readComponentSchemaState(componentId) {
  const name = getComponentSchemaStateVariableName(componentId);
  const variable = await storage.variables.getByName(name);
  if (!variable) return { state: null, variableId: null };
  return { state: variable.value, variableId: variable.id };
}
async function writeComponentSchemaState(componentId, state, existingVariableId) {
  const name = getComponentSchemaStateVariableName(componentId);
  if (existingVariableId) {
    await storage.variables.update(existingVariableId, { name, value: state });
  } else {
    await storage.variables.create({ name, value: state });
  }
}
async function runComponentMigrations(componentId) {
  const list = componentMigrations.get(componentId) ?? [];
  const { state, variableId } = await readComponentSchemaState(componentId);
  if (!state) {
    return {
      componentId,
      ran: 0,
      skipped: list.length,
      fromVersion: 0,
      toVersion: 0,
      errors: list.length > 0 ? [`Component ${componentId} has ${list.length} migration(s) registered but no component_schema_state variable exists yet \u2014 enable the component first.`] : []
    };
  }
  const fromVersion = state.migrationVersion ?? 0;
  const pending = list.filter((m) => m.version > fromVersion);
  if (pending.length === 0) {
    return {
      componentId,
      ran: 0,
      skipped: list.length,
      fromVersion,
      toVersion: fromVersion,
      errors: []
    };
  }
  logger.info(`Running component migrations for ${componentId}`, {
    service: "migration-runner",
    componentId,
    fromVersion,
    pendingCount: pending.length
  });
  let ran = 0;
  let toVersion = fromVersion;
  const errors = [];
  const appliedLog = state.migrationsApplied ? [...state.migrationsApplied] : [];
  for (const migration of pending) {
    try {
      logger.info(`Running component migration ${componentId}:${migration.version} ${migration.name}`, {
        service: "migration-runner",
        componentId,
        version: migration.version,
        name: migration.name
      });
      await migration.up();
      toVersion = migration.version;
      appliedLog.push({
        version: migration.version,
        name: migration.name,
        appliedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      const updated = {
        ...state,
        migrationVersion: toVersion,
        migrationsApplied: appliedLog
      };
      await writeComponentSchemaState(componentId, updated, variableId);
      ran++;
      logger.info(`Component migration ${componentId}:${migration.version} completed`, {
        service: "migration-runner",
        componentId,
        version: migration.version
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`Component migration ${componentId}:${migration.version} (${migration.name}) failed: ${msg}`);
      logger.error(`Component migration failed`, {
        service: "migration-runner",
        componentId,
        version: migration.version,
        name: migration.name,
        error: msg
      });
      break;
    }
  }
  return {
    componentId,
    ran,
    skipped: list.length - ran,
    fromVersion,
    toVersion,
    errors
  };
}
async function runPendingComponentMigrationsAtStartup() {
  const { getAllComponents } = await import("./components-XFKY6SLQ.js");
  const { isComponentEnabledSync } = await import("./component-cache-XQ7BFIJT.js");
  const errors = [];
  let totalRan = 0;
  for (const component of getAllComponents()) {
    if (!component.managesSchema) continue;
    if (!isComponentEnabledSync(component.id)) continue;
    if ((componentMigrations.get(component.id) ?? []).length === 0) continue;
    const { state } = await readComponentSchemaState(component.id);
    if (!state) {
      const { enableComponentSchema } = await import("./component-lifecycle-2F2F6J5K.js");
      let enable = await enableComponentSchema(component.id);
      if (!enable.success && (enable.driftTables?.length ?? 0) > 0 && (componentMigrations.get(component.id) ?? []).length > 0) {
        await writeComponentSchemaState(
          component.id,
          {
            manifestVersion: 0,
            lastSyncedAt: (/* @__PURE__ */ new Date()).toISOString(),
            tables: [],
            drift: null,
            migrationVersion: 0
          },
          null
        );
        logger.info("Seeded minimal schema state to run pending migrations before enable retry", {
          service: "migration-runner",
          componentId: component.id
        });
        const mig = await runComponentMigrations(component.id);
        totalRan += mig.ran;
        if (mig.errors.length === 0) {
          enable = await enableComponentSchema(component.id);
        } else {
          errors.push(...mig.errors);
        }
        if (mig.errors.length > 0 || !enable.success) {
          const { variableId: seededId } = await readComponentSchemaState(component.id);
          if (seededId) {
            await storage.variables.delete(seededId);
            logger.warn("Removed seeded schema state after failed startup recovery", {
              service: "migration-runner",
              componentId: component.id
            });
          }
          if (mig.errors.length > 0) {
            continue;
          }
        }
      }
      if (enable.success) {
        logger.info("Initialized schema state for newly schema-managing enabled component at startup", {
          service: "migration-runner",
          componentId: component.id
        });
      } else {
        errors.push(
          `Component ${component.id}: failed to initialize schema state at startup: ${enable.error ?? "unknown error"}`
        );
      }
      continue;
    }
    const result = await runComponentMigrations(component.id);
    totalRan += result.ran;
    errors.push(...result.errors);
  }
  if (totalRan > 0) {
    logger.info("Startup component migrations applied", {
      service: "migration-runner",
      totalRan
    });
  }
  if (errors.length > 0) {
    throw new Error(`Startup component migrations failed:
  - ${errors.join("\n  - ")}`);
  }
}
var MIGRATIONS_VARIABLE_NAME, registeredMigrations, componentMigrations, CoreMigrationFailedError;
var init_migration_runner = __esm({
  "server/services/migration-runner.ts"() {
    init_storage();
    init_logger();
    init_components();
    MIGRATIONS_VARIABLE_NAME = "migrations_version";
    registeredMigrations = [];
    componentMigrations = /* @__PURE__ */ new Map();
    CoreMigrationFailedError = class extends Error {
      constructor(failed, remaining) {
        super(
          [
            `Core migration ${failed.version} (${failed.name}) FAILED and stopped the boot.`,
            "",
            `  error: ${failed.error}`,
            "",
            remaining.length > 0 ? `Still pending behind it: ${remaining.map((m) => `${m.version} (${m.name})`).join(", ")}.` : "It was the last pending migration.",
            "The database is half-migrated; the app refuses to serve traffic against it.",
            "Fix the cause of the error above (it is the real fault \u2014 the schema drift a",
            "later gate would report is only its symptom) and redeploy."
          ].join("\n")
        );
        this.failed = failed;
        this.remaining = remaining;
        this.name = "CoreMigrationFailedError";
      }
    };
  }
});

export {
  registerMigration,
  getMigrations,
  registerComponentMigration,
  getComponentMigrations,
  getAllComponentMigrations,
  getHighestCoreMigrationVersion,
  getHighestBaselineVersion,
  assertBaselinesBelowCore,
  applyMigrationVersionResume,
  CoreMigrationFailedError,
  runMigrations,
  getMigrationStatus,
  collectComponentMigrationStatus,
  runComponentMigrations,
  runPendingComponentMigrationsAtStartup,
  init_migration_runner
};
