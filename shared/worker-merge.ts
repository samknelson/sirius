/**
 * Worker merge report shapes shared by the merge engine, its API and the
 * staff wizard. One engine (server/services/worker-merge) produces both the
 * preview and the run result; the S1 merge follow and the duplicates report
 * call the same engine.
 */

export type WorkerMergeSource = "s2-wizard" | "s1-follow";

export interface WorkerMergeWorkerSummary {
  id: string;
  contactId: string;
  siriusId: string | null;
  name: string;
  birthDate: string | null;
  email: string | null;
  hasSsn: boolean;
  /** Last four SSN digits are never returned; only whether both match. */
  hoursRows: number;
  firstHoursMonth: string | null;
  lastHoursMonth: string | null;
  employerCount: number;
  electionCount: number;
  loginCount: number;
}

export interface WorkerMergeCompare {
  workers: WorkerMergeWorkerSummary[];
  sameSsn: boolean | null;
  /** Default keep = the worker with more hours history. */
  suggestedKeepId: string;
}

export interface WorkerMergeMessage {
  code: string;
  message: string;
  table?: string;
}

export interface WorkerMergeMove {
  table: string;
  label: string;
  count: number;
  /** Where the moved rows can be reviewed on the kept worker. */
  link: string | null;
}

export interface WorkerMergeBalance {
  eaId: string;
  accountName: string;
  owner: string;
  balance: string;
  entryCount: number;
}

export interface WorkerMergeDroppedRow {
  table: string;
  reason: string;
  row: Record<string, unknown>;
}

export interface WorkerMergePreview {
  keep: WorkerMergeWorkerSummary;
  remove: WorkerMergeWorkerSummary;
  /** "Fix before merging" — Merge is refused while any exist. */
  blocks: WorkerMergeMessage[];
  /** "Please review" */
  warnings: WorkerMergeMessage[];
  /** "What else will happen" */
  notices: WorkerMergeMessage[];
  /** "What moves to KEPT NAME" */
  moves: WorkerMergeMove[];
  /** "Balances right now" */
  balances: WorkerMergeBalance[];
  /** Rows the merge will delete instead of moving (with their contents). */
  drops: WorkerMergeDroppedRow[];
  /** Things the merge cannot do; staff finish them afterwards. */
  manual: WorkerMergeMessage[];
  /** Per-table reference counts; the run refuses when it changed. */
  counts: Record<string, number>;
  fingerprint: string;
  canMerge: boolean;
}

export interface WorkerMergeLedgerCheck {
  ledgerRowsBefore: number;
  ledgerRowsAfter: number;
  balancesBefore: WorkerMergeBalance[];
  balancesAfter: WorkerMergeBalance[];
  unchanged: boolean;
}

export interface WorkerMergeResult {
  keepId: string;
  removedWorkerId: string;
  removedContactId: string;
  contactDeleted: boolean;
  keptName: string;
  removedName: string;
  removedSiriusId: string | null;
  mergedAt: string;
  mergedBy: string;
  note: string;
  source: WorkerMergeSource;
  moves: WorkerMergeMove[];
  drops: WorkerMergeDroppedRow[];
  notices: WorkerMergeMessage[];
  manual: WorkerMergeMessage[];
  warnings: WorkerMergeMessage[];
  ledger: WorkerMergeLedgerCheck;
  idMapRows: number;
  noteId: string;
  /** Statement-level log for the collapsed "technical log" section. */
  log: string[];
}

export const WORKER_MERGE_PERMISSION = "worker.merge";

/** Wizard URL for a preselected pair (the duplicates report links here). */
export function workerMergeUrl(keepId?: string | null, removeId?: string | null): string {
  const params = new URLSearchParams();
  if (keepId) params.set("keep", keepId);
  if (removeId) params.set("remove", removeId);
  const query = params.toString();
  return `/workers/merge${query ? `?${query}` : ""}`;
}
