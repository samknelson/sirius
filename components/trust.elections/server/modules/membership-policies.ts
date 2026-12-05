import type { ComponentStartup } from "../../../../server/services/component/startup-types";
import { storage } from "../../../../server/storage";
import { requireComponent } from "../../../../server/modules/components";
import { getMembershipColumnSettings } from "../../../../server/plugins/worker-list/settings";

/** Election-authorized membership display; legacy policy_id is not authority. */
export const registerMembershipPolicyRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, requireAuth, requirePermission) => {
    app.post("/api/workers/election-policies", requireAuth, requirePermission("staff"),
      requireComponent("trust.elections"), async (req, res) => {
        try {
          const { workerIds } = req.body;
          if (!Array.isArray(workerIds) || workerIds.length === 0) return res.json({});
          const settings = await getMembershipColumnSettings();
          if (settings?.displayMode !== "authorization") return res.json({});
          const limitedWorkerIds = workerIds
            .filter((id: unknown): id is string => typeof id === "string")
            .slice(0, 100);
          const views = await storage.workerTrustElections.getActiveViewsByWorkers(limitedWorkerIds);
          const out: Record<string, { hasActiveElection: boolean; policyName: string | null }> = {};
          for (const id of limitedWorkerIds) out[id] = { hasActiveElection: false, policyName: null };
          for (const view of views) {
            out[view.workerId] = { hasActiveElection: true, policyName: view.policyName ?? null };
          }
          res.json(out);
        } catch (error) {
          console.error("Failed to fetch election policies:", error);
          res.status(500).json({ message: "Failed to fetch election policies" });
        }
      });
  };
