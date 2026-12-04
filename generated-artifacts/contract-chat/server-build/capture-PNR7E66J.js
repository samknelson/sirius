import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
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
import {
  entityMetadataStorage,
  init_entity_metadata
} from "./chunk-75MDI2AZ.js";
import "./chunk-5NW7UXUA.js";
import "./chunk-VFJF2TO2.js";
import "./chunk-LTVTB7BY.js";
import "./chunk-7WLAAWRF.js";
import "./chunk-MGMNK4CV.js";
import "./chunk-3FHWSXAG.js";
import "./chunk-467LYBH2.js";
import {
  init_event_bus,
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import "./chunk-3S4U5QUF.js";
import "./chunk-HVPAGSF3.js";
import "./chunk-7LNVDT3B.js";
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

// server/services/snapshots/capture.ts
async function isSnapshotCaptureActive(event) {
  try {
    const variable = await storage.variables.getByName(SNAPSHOTS_SETTINGS_VARIABLE);
    if (!variable) return true;
    const value = variable.value;
    const flag = value?.events?.[event];
    return flag !== false;
  } catch (err) {
    logger.error(
      `Failed to read ${SNAPSHOTS_SETTINGS_VARIABLE}: ${err instanceof Error ? err.message : String(err)}`,
      { service: SERVICE_NAME }
    );
    return true;
  }
}
async function captureEntitySnapshot(event, payload) {
  const adapter = adapters.find((candidate) => candidate.event === event);
  if (!adapter) return;
  if (!adapter.shouldCapture(payload)) return;
  if (!await isSnapshotCaptureActive(adapter.event)) return;
  const entityId = adapter.getEntityId(payload);
  const bundle = await adapter.exportEntity(payload);
  if (!bundle) {
    logger.warn(
      `Snapshot capture skipped: ${adapter.entityType} ${entityId} no longer exists`,
      { service: SERVICE_NAME }
    );
    return;
  }
  const metadata = await adapter.getMetadata(payload);
  const snapshot = await storage.snapshots.create({
    entityType: adapter.entityType,
    entityId,
    label: adapter.getLabel(payload),
    data: { ...bundle, metadata }
  });
  logger.info(
    `Captured snapshot ${snapshot.id} of ${adapter.entityType} ${entityId} [${snapshot.label}]`,
    { service: SERVICE_NAME }
  );
}
var SERVICE_NAME, SNAPSHOTS_SETTINGS_VARIABLE, adapters;
var init_capture = __esm({
  "server/services/snapshots/capture.ts"() {
    init_event_bus();
    init_storage();
    init_logger();
    init_entity_metadata();
    SERVICE_NAME = "snapshot-capture";
    SNAPSHOTS_SETTINGS_VARIABLE = "snapshots_settings";
    adapters = [
      {
        event: "edls.sheet.saved" /* EDLS_SHEET_SAVED */,
        entityType: "edls_sheet",
        // Capture only on status transitions (create arrives with
        // previousStatus === null, which counts as a transition).
        shouldCapture: (payload) => payload.previousStatus !== payload.newStatus,
        getEntityId: (payload) => payload.sheetId,
        getLabel: (payload) => payload.previousStatus === null ? `status: \u2192 ${payload.newStatus}` : `status: ${payload.previousStatus} \u2192 ${payload.newStatus}`,
        exportEntity: (payload) => storage.edlsSheets.export(payload.sheetId),
        getMetadata: async (payload) => entityMetadataStorage.getSnapshotMetadata(payload.sheetId)
      }
    ];
  }
});
init_capture();
export {
  SNAPSHOTS_SETTINGS_VARIABLE,
  captureEntitySnapshot,
  isSnapshotCaptureActive
};
