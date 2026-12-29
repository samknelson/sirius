import { registerMergeWizard } from "./wizard";
import { alterHooks } from "@shared/alter";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { workerMergeHelp, workerMergeWizardHelp } from "./help/system/worker-merge";
import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { registerWorkerMergeRoutes } from "./modules/workers/merge";

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (
  app,
  requireAuth,
  requirePermission,
) => {
  registerWorkerMergeRoutes(app, requireAuth, requirePermission);
};

export function register(): void {
  registerMergeWizard();
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "worker.merge.system-help",
    component: "worker.merge",
    priority: 10,
    metadata: {},
    description: "Offer Worker Merge built-in guidance while the component is enabled",
    alter: (entries) => [...entries, workerMergeHelp, workerMergeWizardHelp],
  });
}
