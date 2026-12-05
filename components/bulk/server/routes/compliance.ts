import type { Express, RequestHandler } from "express";
import { requireComponent } from "../../../../server/modules/components";
import { requireAccess } from "../../../../server/services/access-policy-evaluator";
import { prepareAndEnqueueComplianceReport } from "../../../../server/modules/employer-compliance";

/** The optional delivery owner alone registers the message-preparation route. */
export function registerEmployerComplianceEnqueueRoute(app: Express, requireAuth: RequestHandler) {
  app.post("/api/employer-compliance/queue-bulk",
    requireAuth, requireComponent("ledger"), requireAccess("staff"),
    requireAccess("bulk.edit"), requireComponent("bulk"), prepareAndEnqueueComplianceReport);
}
