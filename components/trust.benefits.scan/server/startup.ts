import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { alterHooks } from "@shared/alter";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { workerEvidenceChangedHook } from "../../../server/storage/workers/evidence-changed";
import { storage } from "../../../server/storage";
import { requireComponent } from "../../../server/modules/components";
import { initWmbAutoRescan } from "./services/wmb-auto-rescan";
import { registerWorkerBenefitsScanRoutes } from "./modules/worker-benefits-scan";
import { registerWmbScanQueueRoutes } from "./modules/wmb-scan-queue";
import { benefitsScanHelp, scanMonitoringHelp } from "./help";
import { coverageDecisionEvidenceHook, coverageTerminationReplayHook } from "../../trust.benefits/server/services/coverage-spans/decision-evidence";
import { readCoverageDecisionEvidence } from "./storage/coverage-decision-evidence";
import { readTerminationReplay } from "./storage/termination-replay";
import { logger } from "../../../server/logger";

const component = "trust.benefits.scan";
export function register(): void {
  alterHooks.register(coverageTerminationReplayHook, {
    id: `${component}.termination-replay`, component, priority: 10, metadata: {},
    description: "Replay original per-person scan decisions for maintained benefit endings",
    alter: (_evidence, { workerId }) => readTerminationReplay(workerId),
  });
  alterHooks.register(coverageDecisionEvidenceHook, {
    id: `${component}.decision-evidence`, component, priority: 10, metadata: {},
    description: "Supply bounded scan evidence without coupling Benefits or EDI to Scan's tables",
    async alter(evidence, context) {
      return [...evidence, ...await readCoverageDecisionEvidence(context)];
    },
  });
  alterHooks.register(workerEvidenceChangedHook, {
    id: `${component}.worker-evidence`, component, priority: 10, metadata: {},
    description: "Invalidate queued benefit decisions on the evidence writer's connection",
    async alter(notified, { workerId }) {
      await storage.wmbScanQueue.invalidateWorkerScans(workerId);
      return notified + 1;
    },
  });
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: `${component}.help`, component, priority: 10, metadata: {},
    description: "Contribute scan workflow and monitoring guidance",
    alter: entries => entries.map(entry => entry.id === scanMonitoringHelp.id ? scanMonitoringHelp : entry)
      .concat(benefitsScanHelp),
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth, _permission, access) => {
    const gatedAccess: typeof access = (policy, resolver) => {
      const authorize = access(policy, resolver);
      const gate = requireComponent(component);
      return async (req, res, next) => {
        let allowed = false;
        await gate(req, res, error => {
          if (error) next(error);
          else allowed = true;
        });
        if (allowed) return authorize(req, res, next);
        return undefined;
      };
    };
    registerWorkerBenefitsScanRoutes(app, auth, gatedAccess, storage);
    registerWmbScanQueueRoutes(app, auth, gatedAccess, storage);
    app.get("/api/workers/:workerId/wmb-scan-state", auth, gatedAccess("worker.view", req => req.params.workerId), async (req, res) => {
      try {
        const state = await storage.wmbScanQueue.getWorkerScanState(req.params.workerId);
        res.json({
          lastScan: state.lastScan ? {
            month: state.lastScan.month, year: state.lastScan.year,
            status: state.lastScan.status, completedAt: state.lastScan.completedAt,
            triggerSource: state.lastScan.triggerSource,
          } : null,
          queued: state.queued.map(q => ({ month: q.month, year: q.year, status: q.status })),
        });
      } catch (error) {
        console.error("Failed to fetch worker scan state:", error);
        res.status(500).json({ message: "Failed to fetch worker scan state" });
      }
    });
  };
export async function start(): Promise<void> {
  // Subscribe even when disabled; every handler observes the live component cache.
  initWmbAutoRescan();
  logger.info("WMB auto-rescan initialized", { source: "startup" });
}
