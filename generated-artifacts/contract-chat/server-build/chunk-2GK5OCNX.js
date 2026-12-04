import {
  init_maintenance_flag,
  isMaintenanceActive
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/startup-deferrals.ts
async function runOrDeferStartupOperation(name, operation) {
  if (!isMaintenanceActive()) {
    await operation();
    logger.info("Startup reconciliation completed", {
      source: "startup-reconciliation",
      operation: name
    });
    return "completed";
  }
  deferredOperations.set(name, operation);
  logger.warn("Startup reconciliation deferred while maintenance is active", {
    source: "startup-reconciliation",
    operation: name,
    maintenanceActive: true
  });
  return "deferred";
}
async function runDeferredStartupOperations() {
  if (isMaintenanceActive() || deferredOperations.size === 0) return;
  if (draining) return draining;
  draining = (async () => {
    for (const [name, operation] of Array.from(deferredOperations.entries())) {
      if (isMaintenanceActive()) {
        logger.warn("Deferred startup reconciliation paused; maintenance is active again", {
          source: "startup-reconciliation",
          remainingOperations: deferredOperations.size
        });
        break;
      }
      try {
        await operation();
        deferredOperations.delete(name);
        logger.info("Deferred startup reconciliation completed", {
          source: "startup-reconciliation",
          operation: name
        });
      } catch (error) {
        logger.error("Deferred startup reconciliation failed", {
          source: "startup-reconciliation",
          operation: name,
          error: error instanceof Error ? error.message : String(error),
          willRetry: "next maintenance exit or normal boot"
        });
      }
    }
  })().finally(() => {
    draining = null;
  });
  return draining;
}
function getDeferredStartupOperationNames() {
  return Array.from(deferredOperations.keys());
}
function resetStartupDeferralsForTest() {
  if (draining) {
    throw new Error("Cannot reset startup deferrals while a drain is in progress");
  }
  deferredOperations.clear();
}
var deferredOperations, draining;
var init_startup_deferrals = __esm({
  "server/services/startup-deferrals.ts"() {
    init_logger();
    init_maintenance_flag();
    deferredOperations = /* @__PURE__ */ new Map();
    draining = null;
  }
});

export {
  runOrDeferStartupOperation,
  runDeferredStartupOperations,
  getDeferredStartupOperationNames,
  resetStartupDeferralsForTest,
  init_startup_deferrals
};
