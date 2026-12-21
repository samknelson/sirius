import { alterHooks } from "@shared/alter";
import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { registerWorkerMatchStorageHooks } from "../../../server/storage/worker-match-hooks";
import {
  refreshWorkerMatchIndex,
  refreshWorkerMatchIndexForContacts,
  lockWorkerMatchIdentity,
} from "./storage/workers/match-index";
import { findPossibleDuplicateWorkersImpl } from "./storage/workers/find-duplicates";
import { closeDuplicateCandidatesForMergedWorker } from "./storage/workers/duplicate-candidates";
import { registerPossibleDuplicateWorkerRoutes } from "./modules/workers/possible-duplicates";
import { workerPossibleDuplicatesHelp } from "./help/system/worker-possible-duplicates";

export function register(): void {
  registerWorkerMatchStorageHooks({
    refreshWorkerMatchIndex,
    refreshWorkerMatchIndexForContacts,
    lockWorkerMatchIdentity,
    findPossibleDuplicateWorkers: findPossibleDuplicateWorkersImpl,
    closeDuplicateCandidatesForMergedWorker,
  });
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: "worker.duplicates.system-help",
    component: "worker.duplicates",
    priority: 10,
    metadata: {},
    description: "Offer Possible Duplicate Workers built-in guidance while the component is enabled",
    alter: (entries) => [...entries, ...(Array.isArray(workerPossibleDuplicatesHelp) ? workerPossibleDuplicatesHelp : [workerPossibleDuplicatesHelp])],
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (
  app,
  requireAuth,
  requirePermission,
) => {
  registerPossibleDuplicateWorkerRoutes(app, requireAuth, requirePermission);
};
