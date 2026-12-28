import type { Express, Request, Response, NextFunction } from "express";
import { createUnifiedOptionsStorage } from "../../../../../server/storage/unified-options";
import { requireComponent } from "../../../../../server/modules/components";
import { requireAccess } from "../../../../../server/services/access-policy-evaluator";
import {
  MEMBER_ID_SOURCES_ENDPOINT,
  SIRIUS_ID_SOURCE,
  SSN_SOURCE,
  idTypeSource,
} from "../../plugins/trust/provider-edi/member-lookups";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<any>;

/** Choices for a feed configuration's "Member ID Sources" picker. */
export function registerTrustProviderEdiOptionRoutes(app: Express, requireAuth: AuthMiddleware): void {
  app.get(
    MEMBER_ID_SOURCES_ENDPOINT,
    requireAuth,
    requireComponent("trust.providers.edi"),
    requireAccess("admin"),
    async (_req, res) => {
      try {
        const types = await createUnifiedOptionsStorage().list("worker-id-type");
        res.json([
          { id: SSN_SOURCE, name: "SSN" },
          { id: SIRIUS_ID_SOURCE, name: "Sirius ID" },
          ...types.map((type) => ({ id: idTypeSource(type.name), name: type.name })),
        ]);
      } catch {
        res.status(500).json({ message: "Failed to load member ID sources" });
      }
    },
  );
}
