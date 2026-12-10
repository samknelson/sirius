import { registerFloodPlugin } from "../../../../../../../server/plugins/system/flood/registry";
import {
  WMB_IMMEDIATE_SCAN_FLOOD_EVENT, WMB_IMMEDIATE_SCAN_WORKER_FLOOD_EVENT,
} from "../../../../flood-constants";

// Two caps bound the immediate-scan fast path for event-driven WMB scan jobs.
// Callers fail open toward the 5-minute cron: a blocked or failed check means
// "let the cron handle it", never an error for the triggering request.
registerFloodPlugin({
  id: WMB_IMMEDIATE_SCAN_FLOOD_EVENT, name: "Immediate benefit scans (all workers)", singleton: true,
  requiredComponent: "trust.benefits.scan",
  description: "Total immediate benefit scans per window across all instances; the rest wait for the scheduled scan.",
  defaults: { threshold: 30, windowSeconds: 60 },
  // One shared global bucket: the cap is on total immediate scans.
  getIdentifier: () => "global",
});

registerFloodPlugin({
  id: WMB_IMMEDIATE_SCAN_WORKER_FLOOD_EVENT, name: "Immediate benefit scans (per worker)", singleton: true,
  requiredComponent: "trust.benefits.scan",
  description: "Immediate benefit scans per worker per window; the rest wait for the scheduled scan.",
  defaults: { threshold: 1, windowSeconds: 60 },
  getIdentifier(context) {
    if (!context.workerId) throw new Error("workerId is required for wmb-immediate-scan-worker flood event");
    return context.workerId;
  },
  async resolveIdentifierName(identifier) {
    const { storage } = await import("../../../../../../../server/storage");
    const worker = await storage.workers.getWorker(identifier);
    if (!worker) return null;
    return worker.siriusId != null ? `Worker #${worker.siriusId}` : identifier;
  },
});
