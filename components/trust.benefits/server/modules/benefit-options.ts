import type { ComponentStartup } from "../../../../server/services/component/startup-types";
import { storage } from "../../../../server/storage";
import { requireComponent } from "../../../../server/modules/components";

/** Literal remote-options URL must precede Core's /api/options/:type. */
export const registerBenefitOptionRoutes: NonNullable<ComponentStartup["registerEarlyRoutes"]> =
  (app, _auth, _permission, requireAccess) => {
    app.get("/api/options/trust-benefit", requireAccess("authenticated"),
      requireComponent("trust.benefits"), async (_req, res) => {
        try {
          res.json(await storage.trustBenefits.getActiveTrustBenefitOptions());
        } catch {
          res.status(500).json({ message: "Failed to fetch trust benefits" });
        }
      });
  };
