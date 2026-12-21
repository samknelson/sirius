import type { WorkerMatchStopLevel, WorkerMatchUploadMode } from "@shared/worker-identity";

/**
 * Hardcoded upload settings for duplicate-worker handling in BAO monthly
 * hours uploads.
 *
 * - `uploadMode`: always `stop_and_resolve` (the upload waits on flagged rows
 *   at the stop levels until resolved).
 * - `stopLevels`: both `strong` and `medium`.
 * - `allowInvalidTaxId`: always `false` (unmatched invalid tax IDs fail
 *   validation).
 * - `fundContactPhone` / `fundContactEmail`: `null` (falls back to the generic
 *   "Contact the fund and mention Row N of this upload." message).
 */

export interface WorkerMatchSettings {
  uploadMode: WorkerMatchUploadMode | null;
  stopLevels: WorkerMatchStopLevel[];
  allowInvalidTaxId: boolean;
  fundContactPhone: string | null;
  fundContactEmail: string | null;
}

export const HARDCODED_WORKER_MATCH_SETTINGS: Readonly<WorkerMatchSettings> = Object.freeze({
  uploadMode: "stop_and_resolve",
  stopLevels: ["strong", "medium"] as WorkerMatchStopLevel[],
  allowInvalidTaxId: false,
  fundContactPhone: null,
  fundContactEmail: null,
});

export const DEFAULT_WORKER_MATCH_SETTINGS: Readonly<WorkerMatchSettings> = HARDCODED_WORKER_MATCH_SETTINGS;

export async function getWorkerMatchSettings(): Promise<WorkerMatchSettings> {
  return getWorkerMatchSettingsSync();
}

export function getWorkerMatchSettingsSync(): WorkerMatchSettings {
  return {
    ...HARDCODED_WORKER_MATCH_SETTINGS,
    stopLevels: [...HARDCODED_WORKER_MATCH_SETTINGS.stopLevels],
  };
}
