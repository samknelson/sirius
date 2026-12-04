import {
  getSystemMode,
  init_system_mode,
  isMaintenanceMode
} from "./chunk-YLBNOKLY.js";
import "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import "./chunk-BZPZVCX3.js";
import "./chunk-FG6VY5O7.js";
import "./chunk-HN6H6RFX.js";
import "./chunk-75MDI2AZ.js";
import "./chunk-5NW7UXUA.js";
import "./chunk-VFJF2TO2.js";
import "./chunk-LTVTB7BY.js";
import "./chunk-7WLAAWRF.js";
import "./chunk-MGMNK4CV.js";
import "./chunk-3FHWSXAG.js";
import {
  init_maintenance_flag,
  isMaintenanceActive,
  setMaintenanceActive
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_configuration_revisions,
  readConfigurationSnapshot
} from "./chunk-3S4U5QUF.js";
import {
  init_transaction_context,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  init_db,
  registerPoolCheckoutInitializer
} from "./chunk-7LNVDT3B.js";
import "./chunk-2UOXFU6C.js";
import "./chunk-CGUPOOHA.js";
import "./chunk-LZMCWIKB.js";
import "./chunk-SXDM5BWQ.js";
import "./chunk-FJFQW5GF.js";
import "./chunk-YNIAVKDD.js";
import "./chunk-Z2MP52HR.js";
import "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/maintenance-mode.ts
function invalidateMaintenanceSnapshot() {
  generation++;
}
function applyMaintenanceFlag(active) {
  if (!setMaintenanceActive(active)) return;
  logger.info(
    `Maintenance mode ${active ? "ENTERED \u2014 database writes locked, external services refused" : "exited \u2014 database writes and external services restored"}`,
    { source: "maintenance-mode" }
  );
}
async function refreshMaintenanceFlag(waitForDeferred = true) {
  if (!armed) return;
  const current = ++generation;
  const mode = await readConfigurationSnapshot(() => getSystemMode(true));
  if (current !== generation) return;
  applyMaintenanceFlag(isMaintenanceMode(mode));
  if (!isMaintenanceActive()) {
    const { runDeferredStartupOperations } = await import("./startup-deferrals-YVX2C2WM.js");
    const deferred = runOutsideTransaction(() => runDeferredStartupOperations());
    if (waitForDeferred) await deferred;
    else void deferred.catch((error) => logger.warn("Deferred startup retry failed", {
      source: "maintenance-mode",
      error: String(error)
    }));
  }
}
async function armMaintenanceEnforcement() {
  if (armed) return;
  armed = true;
  registerPoolCheckoutInitializer(async (client) => {
    const desired = isMaintenanceActive();
    const current = client[APPLIED_READ_ONLY] ?? false;
    if (current === desired) return;
    try {
      await client.query(`SET default_transaction_read_only = ${desired ? "on" : "off"}`);
      client[APPLIED_READ_ONLY] = desired;
    } catch (error) {
      client[APPLIED_READ_ONLY] = void 0;
      throw error;
    }
  });
  const mode = await readConfigurationSnapshot(() => getSystemMode(true));
  if (isMaintenanceMode(mode)) {
    applyMaintenanceFlag(true);
  }
  logger.info("Maintenance-mode enforcement armed", {
    source: "startup",
    maintenanceActive: isMaintenanceActive()
  });
}
var armed, generation, APPLIED_READ_ONLY;
var init_maintenance_mode = __esm({
  "server/services/maintenance-mode.ts"() {
    init_db();
    init_logger();
    init_system_mode();
    init_maintenance_flag();
    init_configuration_revisions();
    init_transaction_context();
    armed = false;
    generation = 0;
    APPLIED_READ_ONLY = /* @__PURE__ */ Symbol("maintenanceReadOnlyApplied");
  }
});
init_maintenance_mode();
export {
  armMaintenanceEnforcement,
  invalidateMaintenanceSnapshot,
  isMaintenanceActive,
  refreshMaintenanceFlag
};
