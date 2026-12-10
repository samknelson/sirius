import { z } from "zod";
import { requireComponent } from "../../../../../server/modules/components";
import { storage } from "../../../../../server/storage";
import { WorkerTrustElectionValidationError } from "../../../../trust.elections/server/storage/trust/elections";
import { getEnrollmentWorkerRefusal } from "../../../../trust.benefits/server/plugins/wizards/enrollment/foundation";
import type { ComponentStartup } from "../../../../../server/services/component/startup-types";

export const registerOpenEnrollmentEligibilityRoute: NonNullable<ComponentStartup["registerRoutes"]> = (app, requireAuth, _permission, access) => {
  // Selected-worker launch availability, never window-administration access.
  app.get("/api/workers/:id/trust-elections/open-enrollment-eligibility",
    requireAuth, requireComponent("trust.elections"), requireComponent("sitespecific.bao"),
    requireComponent("trust.benefits"), access("worker.mine", req => req.params.id),
    async (req, res) => {
      try {
        const refusal = await getEnrollmentWorkerRefusal(storage, req.params.id);
        if (refusal) return void res.json({ eligible: false, reason: refusal });
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        const window = await storage.openEnrollmentWindows.getActiveWindow(today);
        res.json({
          eligible: !!window, planYear: window?.planYear,
          reason: window ? undefined : "Open Enrollment is not currently open.",
        });
      } catch (error) {
        if (error instanceof z.ZodError) return void res.status(400).json({ error: "Invalid data", details: error.errors });
        if (error instanceof WorkerTrustElectionValidationError) return void res.status(400).json({ error: error.message, field: error.field });
        const fallback = "Failed to check Open Enrollment eligibility";
        console.error(fallback, error);
        res.status(500).json({ error: fallback, ...(error instanceof Error ? { details: error.message } : {}) });
      }
    });
};
