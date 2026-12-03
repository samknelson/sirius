import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { isComponentEnabled, requireComponent } from "../../../server/modules/components";
import { storage } from "../../../server/storage";

export const registerEarlyRoutes: NonNullable<ComponentStartup["registerEarlyRoutes"]> =
  (app, _requireAuth, _requirePermission, access) => {
    // This alias remains available to BAO even when the Facilities UI is off.
    // Otherwise let the ordinary Facilities route decide its own availability.
    app.get("/api/options/facility", access("authenticated"), async (_req, res, next) => {
      try {
        if (!await isComponentEnabled("sitespecific.bao")) return next("route");
        const facilities = await storage.facilities.getAll();
        res.json(facilities.map(facility => ({ id: facility.id, name: facility.name })));
      } catch {
        res.status(500).json({ message: "Failed to fetch facilities" });
      }
    });
    app.get("/api/options/policy", access("authenticated"), requireComponent("sitespecific.bao"), async (_req, res) => {
      try {
        const policies = await storage.policies.getAllPolicies();
        res.json(policies.map(policy => ({ id: policy.id, name: policy.name?.trim() || policy.siriusId })));
      } catch {
        res.status(500).json({ message: "Failed to fetch policies" });
      }
    });
  };
