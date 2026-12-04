import {
  init_env_registry,
  listEnvironmentVariables
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/reload-registry.ts
function listReloadableSubsystems() {
  return reloadable;
}
function listRestartOnlySubsystems() {
  return restartOnly;
}
function getReloadableSubsystem(id) {
  return reloadable.find((entry) => entry.id === id);
}
function listReloadableVariableNames() {
  return Array.from(new Set(reloadable.flatMap((entry) => entry.makesLive))).sort();
}
async function runReloads(ids) {
  const selected = ids ? reloadable.filter((entry) => ids.includes(entry.id)) : reloadable;
  const results = [];
  for (const entry of selected) {
    const startedAt = Date.now();
    try {
      const message = await entry.reload();
      results.push({
        id: entry.id,
        label: entry.label,
        ok: true,
        message,
        durationMs: Date.now() - startedAt
      });
    } catch (error) {
      results.push({
        id: entry.id,
        label: entry.label,
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - startedAt
      });
    }
  }
  return results;
}
function assertReloadClassificationConsistency() {
  const named = new Set(listReloadableVariableNames());
  const classified = new Set(
    listEnvironmentVariables().filter((v) => v.changeTakesEffect === "reload").map((v) => v.name)
  );
  const problems = [];
  for (const name of Array.from(named)) {
    if (!classified.has(name)) {
      problems.push(
        `${name} is named by a reloadable subsystem but is not classified "reload" in the env registry`
      );
    }
  }
  for (const name of Array.from(classified)) {
    if (!named.has(name)) {
      problems.push(
        `${name} is classified "reload" in the env registry but no reloadable subsystem names it`
      );
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `Reloadable-subsystem / environment-variable classification mismatch:
  - ${problems.join(
        "\n  - "
      )}`
    );
  }
}
var reloadable, restartOnly;
var init_reload_registry = __esm({
  "server/services/reload-registry.ts"() {
    init_env_registry();
    reloadable = [
      {
        id: "env-overrides",
        label: "Environment override map",
        reReads: "The in-app environment overrides stored in the variables table, which supply a value for any registered variable that is not set in the real environment.",
        makesLive: [],
        async reload() {
          const { refreshEnvOverrides, getEnvOverrideMap } = await import("./env-overrides-EDDIZZXJ.js");
          await refreshEnvOverrides();
          const count = getEnvOverrideMap().size;
          return `${count} override${count === 1 ? "" : "s"} loaded.`;
        }
      },
      {
        id: "filesystems",
        label: "Filesystem registry",
        reReads: "The FILESYSTEMS environment variable. Configured filesystems are re-parsed and every cached provider is dropped, so the next file operation builds a fresh one.",
        makesLive: ["FILESYSTEMS"],
        async reload() {
          const { initFileSystems, listFileSystemConfigs } = await import("./files-CFMD7AXW.js");
          const { storage } = await import("./storage-MCQFE7ZS.js");
          const { readConfigurationSnapshot } = await import("./configuration-revisions-JPDPRGIY.js");
          const referencedIds = await readConfigurationSnapshot(() => storage.files.listDistinctFileSystemIds());
          initFileSystems(referencedIds);
          const count = listFileSystemConfigs().length;
          return `${count} filesystem${count === 1 ? "" : "s"} configured.`;
        }
      },
      {
        id: "cron",
        label: "Cron schedule",
        reReads: "Every enabled cron plugin configuration. Scheduled jobs are stopped and re-registered from the current configuration.",
        makesLive: [],
        async reload() {
          const { cronScheduler } = await import("./scheduler-SFQ6RWYU.js");
          if (!cronScheduler.isStarted()) return "Cron is not active in this process (non-owning role or deferred startup); no jobs started.";
          await cronScheduler.reload();
          return cronScheduler.getScheduleSummary();
        }
      }
    ];
    restartOnly = [
      {
        id: "module-constants",
        label: "Values captured at module load",
        reReads: "The listening port, the database connection and driver, and the runtime mode.",
        reason: "These are read once, when the module that uses them is first loaded, and become constants for the life of the process. A module load cannot be re-run in place."
      },
      {
        id: "auth-providers",
        label: "Authentication provider wiring",
        reReads: "The enabled provider list and each provider's credentials.",
        reason: "The provider list is resolved during boot and each provider installs its own routes and strategies on the running Express app. Re-reading the configuration would not unregister or re-register any of them. SAML is the exception: its entry point, issuer and certificate are re-read on every sign-in, so changes to those already apply immediately without any action here."
      },
      {
        id: "session",
        label: "Session middleware",
        reReads: "The session signing secret, the session lifetime, and the session store.",
        reason: "The session middleware is constructed once and mounted on the Express app during boot. A new secret or lifetime can only be picked up by a process that builds the middleware afresh."
      }
    ];
  }
});

export {
  listReloadableSubsystems,
  listRestartOnlySubsystems,
  getReloadableSubsystem,
  listReloadableVariableNames,
  runReloads,
  assertReloadClassificationConsistency,
  init_reload_registry
};
