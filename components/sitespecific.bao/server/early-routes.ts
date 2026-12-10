import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { requireComponent } from "../../../server/modules/components";
import { storage } from "../../../server/storage";

export const registerEarlyRoutes: NonNullable<ComponentStartup["registerEarlyRoutes"]> =
  (app, _requireAuth, _requirePermission, access) => {
    // Facility choices use the ordinary Facilities route and its availability
    // check. BAO requires Facilities; it does not expose disabled retained data.
    app.get("/api/options/policy", access("authenticated"), requireComponent("sitespecific.bao"), async (_req, res) => {
      try {
        const policies = await storage.policies.getAllPolicies();
        res.json(policies.map(policy => ({ id: policy.id, name: policy.name?.trim() || policy.siriusId })));
      } catch {
        res.status(500).json({ message: "Failed to fetch policies" });
      }
    });

    // Payments S1 marked "Defer to S2" (no statement month). Literal path:
    // registered in early-routes before core's /api/ledger/payments/:id.
    app.get(
      "/api/ledger/payments/s1-deferred",
      requireComponent("sitespecific.bao"),
      requireComponent("ledger"),
      access("staff"),
      async (_req, res) => {
        try {
          res.json(await storage.baoLedger.getS1DeferredPayments());
        } catch {
          res.status(500).json({ message: "Failed to fetch deferred payments" });
        }
      },
    );
  };
