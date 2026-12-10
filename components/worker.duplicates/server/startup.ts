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
import { duplicateWorkerUploadsSettingsHelp } from "./help/system/duplicate-worker-uploads-settings";
import { registerVariableRule } from "../../../server/modules/system/variable-registry";
import { WORKER_MATCH_SETTING_VARIABLES } from "@shared/worker-identity";
import {
  invalidateWorkerMatchSettings,
  workerMatchAllowInvalidTaxIdSchema,
  workerMatchFundContactEmailSchema,
  workerMatchFundContactPhoneSchema,
  workerMatchStopLevelsSchema,
  workerMatchUploadModeSchema,
} from "./services/worker-match/settings";

export function register(): void {
  registerVariableRule(WORKER_MATCH_SETTING_VARIABLES.uploadMode, { readTier: "admin", writeTier: "admin", schema: workerMatchUploadModeSchema, onWrite: invalidateWorkerMatchSettings });
  registerVariableRule(WORKER_MATCH_SETTING_VARIABLES.stopLevels, { readTier: "admin", writeTier: "admin", schema: workerMatchStopLevelsSchema, onWrite: invalidateWorkerMatchSettings });
  registerVariableRule(WORKER_MATCH_SETTING_VARIABLES.allowInvalidTaxId, { readTier: "admin", writeTier: "admin", schema: workerMatchAllowInvalidTaxIdSchema, onWrite: invalidateWorkerMatchSettings });
  registerVariableRule(WORKER_MATCH_SETTING_VARIABLES.fundContactPhone, { readTier: "admin", writeTier: "admin", schema: workerMatchFundContactPhoneSchema, onWrite: invalidateWorkerMatchSettings });
  registerVariableRule(WORKER_MATCH_SETTING_VARIABLES.fundContactEmail, { readTier: "admin", writeTier: "admin", schema: workerMatchFundContactEmailSchema, onWrite: invalidateWorkerMatchSettings });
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
    alter: (entries) => [...entries, ...(Array.isArray(workerPossibleDuplicatesHelp) ? workerPossibleDuplicatesHelp : [workerPossibleDuplicatesHelp]), duplicateWorkerUploadsSettingsHelp],
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (
  app,
  requireAuth,
  requirePermission,
) => {
  registerPossibleDuplicateWorkerRoutes(app, requireAuth, requirePermission);
};
