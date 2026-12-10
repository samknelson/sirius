import { alterHooks } from "@shared/alter";
import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { registerWorkerSsnHistoryRecorder } from "../../../server/storage/worker-match-hooks";
import { insertWorkerSsnHistory } from "./storage/workers/ssn-identity";
import { registerWorkerIdentityReviewRoutes } from "./modules/workers/identity-review";
import { workerIdentityReviewHelp } from "./help/system/worker-identity-review";

export function register(): void {
  registerWorkerSsnHistoryRecorder(insertWorkerSsnHistory);
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "worker.identity.system-help",
    component: "worker.identity",
    priority: 10,
    metadata: {},
    description: "Offer Worker Identity Review built-in guidance while the component is enabled",
    alter: (entries) => [...entries, ...(Array.isArray(workerIdentityReviewHelp) ? workerIdentityReviewHelp : [workerIdentityReviewHelp])],
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (
  app,
  requireAuth,
  requirePermission,
) => {
  registerWorkerIdentityReviewRoutes(app, requireAuth, requirePermission);
};
