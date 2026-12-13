/**
 * Possible Duplicate Workers report — shapes shared by the API and the page.
 */

/** Levels the nightly scan stores (the match library's flagged outcomes). */
export const DUPLICATE_CANDIDATE_LEVELS = ["same_worker", "strong", "medium"] as const;
export type DuplicateCandidateLevel = (typeof DUPLICATE_CANDIDATE_LEVELS)[number];

export const DUPLICATE_CANDIDATE_STATUSES = ["open", "merged", "not_duplicate", "worker_deleted"] as const;
export type DuplicateCandidateStatus = (typeof DUPLICATE_CANDIDATE_STATUSES)[number];

export const DUPLICATE_LEVEL_LABELS: Record<DuplicateCandidateLevel, string> = {
  same_worker: "Same person",
  strong: "Strong",
  medium: "Medium",
};

/** Cron plugin id of the nightly scan. */
export const WORKER_DUPLICATE_SCAN_JOB_ID = "worker_duplicate_scan";

export interface DuplicatePairWorker {
  id: string;
  /** False when the worker no longer exists. */
  exists: boolean;
  name: string | null;
  siriusId: string | null;
  ssnLast4: string | null;
  birthDate: string | null;
  hoursRows: number;
  firstHoursMonth: string | null;
  lastHoursMonth: string | null;
  benefitRows: number;
  lastBenefitMonth: string | null;
}

export interface DuplicatePairRow {
  id: string;
  level: DuplicateCandidateLevel;
  reasons: string[];
  firstSeen: string;
  lastSeen: string;
  /** The latest completed scan did not find this pair again. */
  noLongerMatches: boolean;
  workerA: DuplicatePairWorker;
  workerB: DuplicatePairWorker;
}

export interface DuplicateScanSummary {
  /** Latest completed live scan, or null when none has finished yet. */
  lastScanStartedAt: string | null;
  lastScanCompletedAt: string | null;
  lastScanOutput: string | null;
}

export interface DuplicatePairListResponse {
  rows: DuplicatePairRow[];
  total: number;
  page: number;
  pageSize: number;
  countsByLevel: Record<DuplicateCandidateLevel, number>;
  scan: DuplicateScanSummary;
  /** The viewer holds worker.merge (Merge / Not a duplicate / Delete). */
  canAct: boolean;
}

export interface S1LeftoverWorker {
  workerId: string;
  name: string | null;
  siriusId: string | null;
  birthDate: string | null;
  s1Ids: string[];
  /** When the S1 sync first recorded the deletion, if it did. */
  s1DeletedAt: string | null;
}

export interface S1LeftoverListResponse {
  /** False when this database has no S1 identity map (nothing to list). */
  available: boolean;
  rows: S1LeftoverWorker[];
  canAct: boolean;
}

/** Route for the report page. */
export const POSSIBLE_DUPLICATES_PATH = "/workers/possible-duplicates";
