import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_configuration_revisions,
  readConfigurationRevisions
} from "./chunk-3S4U5QUF.js";
import {
  init_transaction_context,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/configuration-coherency.ts
var CONFIGURATION_POLL_INTERVAL_MS, ConfigurationCoherency;
var init_configuration_coherency = __esm({
  "server/services/configuration-coherency.ts"() {
    "use strict";
    CONFIGURATION_POLL_INTERVAL_MS = 5e3;
    ConfigurationCoherency = class {
      constructor(readRevisions, outsideTransaction, reportFailure) {
        this.readRevisions = readRevisions;
        this.outsideTransaction = outsideTransaction;
        this.reportFailure = reportFailure;
        this.participants = [];
        this.completed = /* @__PURE__ */ new Map();
        this.requested = false;
      }
      register(participant) {
        if (this.participants.some((p) => p.id === participant.id)) throw new Error(`Duplicate configuration participant: ${participant.id}`);
        for (const id of participant.after ?? []) {
          if (!this.participants.some((p) => p.id === id)) throw new Error(`Configuration dependency must register first: ${id}`);
        }
        this.participants.push(participant);
      }
      async poll() {
        if (this.flight) return this.flight;
        const work = this.outsideTransaction(async () => {
          const revisions = await this.readRevisions();
          const keys = new Map(this.participants.map((p) => [
            p.id,
            JSON.stringify([revisions.global ?? "0", ...p.scopes.map((s) => revisions[s] ?? "0")])
          ]));
          const pending = this.participants.filter((p) => p.everyPoll || this.completed.get(p.id) !== keys.get(p.id));
          const invalidationFailures = /* @__PURE__ */ new Map();
          for (const p of pending) {
            try {
              p.invalidate?.();
            } catch (error) {
              invalidationFailures.set(p.id, error);
            }
          }
          const failed = /* @__PURE__ */ new Set();
          const results = [];
          for (const p of pending) {
            const started = Date.now();
            try {
              if (invalidationFailures.has(p.id)) throw invalidationFailures.get(p.id);
              if (p.after?.some((id) => failed.has(id))) throw new Error("Configuration dependency refresh failed; retry pending");
              const message = await p.refresh?.();
              this.completed.set(p.id, keys.get(p.id));
              results.push({ id: p.id, label: p.label ?? p.id, ok: true, message: message ?? "Refreshed in this process.", durationMs: Date.now() - started });
            } catch (error) {
              failed.add(p.id);
              results.push({ id: p.id, label: p.label ?? p.id, ok: false, message: String(error), durationMs: Date.now() - started });
              this.reportFailure(error);
            }
          }
          return results;
        });
        this.flight = work;
        try {
          return await work;
        } finally {
          this.flight = void 0;
          if (this.requested) {
            this.requested = false;
            this.requestRefresh();
          }
        }
      }
      /** A committed admin request must not merely join a pre-commit poll. */
      async refreshCommitted() {
        if (this.flight) await this.flight;
        return this.poll();
      }
      /** Coalesce committed local writes; a write during a poll gets another pass. */
      requestRefresh() {
        if (this.flight) {
          this.requested = true;
          return;
        }
        void this.poll().catch(this.reportFailure);
      }
      start() {
        if (this.timer) return;
        this.timer = setInterval(() => this.requestRefresh(), CONFIGURATION_POLL_INTERVAL_MS);
        this.timer.unref();
        this.requestRefresh();
      }
      stop() {
        if (this.timer) clearInterval(this.timer);
        this.timer = void 0;
      }
    };
  }
});

// server/services/configuration-cache-registry.ts
async function initializeConfigurationCoherency(ownsCron) {
  if (initialized) return;
  const { loadComponentCache } = await import("./component-cache-XQ7BFIJT.js");
  const { invalidateAllPluginConfigCaches } = await import("./plugin-config-cache-23K4T4MH.js");
  const { refreshEnvOverrides, invalidateEnvOverrideSnapshot } = await import("./env-overrides-EDDIZZXJ.js");
  const { loadTerminology, invalidateTerminologyCache } = await import("./terminology-54L7W54L.js");
  const { refreshMaintenanceFlag, invalidateMaintenanceSnapshot } = await import("./maintenance-mode-WCEQXR45.js");
  const { cronScheduler } = await import("./scheduler-SFQ6RWYU.js");
  const { getReloadableSubsystem } = await import("./reload-registry-BVJVGZX2.js");
  cronScheduler.setOwnership(ownsCron);
  configurationCoherency.register({
    id: "components",
    label: "Component state and derived gates",
    scopes: [],
    everyPoll: true,
    refresh: async () => {
      await loadComponentCache();
    }
  });
  configurationCoherency.register({
    id: "plugin-configs",
    label: "Enabled plugin configuration caches",
    scopes: ["plugins"],
    invalidate: invalidateAllPluginConfigCaches
  });
  configurationCoherency.register({
    id: "env-overrides",
    label: "Environment override map",
    scopes: ["environment"],
    invalidate: invalidateEnvOverrideSnapshot,
    refresh: refreshEnvOverrides
  });
  configurationCoherency.register({
    id: "maintenance",
    label: "Maintenance enforcement",
    scopes: ["maintenance"],
    invalidate: invalidateMaintenanceSnapshot,
    refresh: () => refreshMaintenanceFlag(false)
  });
  configurationCoherency.register({
    id: "terminology",
    label: "Site terminology",
    scopes: ["terminology"],
    invalidate: invalidateTerminologyCache,
    refresh: async () => {
      await loadTerminology();
    }
  });
  if (ownsCron) configurationCoherency.register({
    id: "cron",
    label: "Cron schedule",
    scopes: ["cron"],
    after: ["plugin-configs", "maintenance"],
    invalidate: () => cronScheduler.invalidateSnapshot(),
    refresh: async () => {
      if (cronScheduler.isStarted()) {
        await cronScheduler.reload();
        return cronScheduler.getScheduleSummary();
      }
      return "Cron startup is deferred in this process; no jobs started.";
    }
  });
  configurationCoherency.register({
    id: "filesystems",
    label: "Filesystem registry",
    scopes: [],
    after: ["env-overrides"],
    refresh: async () => {
      await getReloadableSubsystem("filesystems").reload();
    }
  });
  initialized = true;
  await configurationCoherency.poll();
  configurationCoherency.start();
}
function notifyLocalConfigurationCommit() {
  if (initialized) configurationCoherency.requestRefresh();
}
var configurationCoherency, initialized;
var init_configuration_cache_registry = __esm({
  "server/services/configuration-cache-registry.ts"() {
    init_configuration_coherency();
    init_configuration_revisions();
    init_transaction_context();
    init_logger();
    configurationCoherency = new ConfigurationCoherency(
      readConfigurationRevisions,
      runOutsideTransaction,
      (error) => logger.warn("Configuration refresh failed; retry pending", {
        service: "configuration-coherency",
        error: String(error)
      })
    );
    initialized = false;
  }
});

export {
  CONFIGURATION_POLL_INTERVAL_MS,
  init_configuration_coherency,
  configurationCoherency,
  initializeConfigurationCoherency,
  notifyLocalConfigurationCommit,
  init_configuration_cache_registry
};
