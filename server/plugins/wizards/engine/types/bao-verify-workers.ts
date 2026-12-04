/**
 * BAO monthly hours "Verify Workers" data model (duplicate-worker spec,
 * Part D). Shared by the Verify step (which writes it), Preview and Process
 * (which honour it). Pure: no storage.
 *
 * What lives in `wizard.data` is readable by the employer who owns the
 * upload (GET /api/wizards/:id returns the whole data object), so it holds
 * only: the employer's own uploaded identity (SSN masked), match levels,
 * matched worker ids, value-free reasons and the "reported by this employer"
 * flag. Held rows carry no candidate at all — their ids live only on the
 * fund review item. Names, SSN last 4 and staff reasons are added per viewer
 * when the step's data is read.
 */
import { getWorkerMatchSettings, getWorkerMatchSettingsSync } from "../../../../services/worker-match/settings";

/**
 * Whether undecided matches hold rows and block Process: the admin setting
 * `workerMatch.uploadMode` is `stop_and_resolve`. Unset and `post_and_flag`
 * keep matches as warnings until the v2 Verify step implements posting with
 * a flag. (Replaced the WORKER_MATCH_UPLOAD_BLOCKING_ENABLED env variable.)
 */
export function verifyBlockingEnabled(): boolean {
  return getWorkerMatchSettingsSync().uploadMode === "stop_and_resolve";
}

/** Same answer, read fresh (also primes the cache the sync form serves). */
export async function verifyBlockingEnabledFresh(): Promise<boolean> {
  return (await getWorkerMatchSettings()).uploadMode === "stop_and_resolve";
}

export const VERIFY_SCAN_VERSION = 2;

export type VerifyRowKind = "new_ssn" | "known_ssn";
export type VerifyLevel = "strong" | "medium";
export type VerifyDecision = "use_existing" | "ssn_changed" | "create_new" | "remove";
export const VERIFY_DECISIONS: readonly VerifyDecision[] = ["use_existing", "ssn_changed", "create_new", "remove"];

export const HELD_FOR_REVIEW_MESSAGE = "This worker may already be in our system. It has been sent to the fund for review.";
export const SSN_DIFFERENT_PERSON_MESSAGE = "This SSN belongs to a different person in our records";

/** One match on a row: an existing worker, or another row of this file. */
export interface VerifyMatch {
  /** Existing worker (absent for an in-file match). */
  workerId?: string;
  /** Another row of this upload (in-file match). */
  rowIndex?: number;
  level: VerifyLevel;
  name: string;
  ssn: string;
  dob: string;
  /** The worker has hours reported by this upload's employer (always true in-file). */
  reportedByEmployer: boolean;
  /** Employer-safe: how the records agree, never a value from the other record. */
  reasons: string[];
}

export interface VerifyRow {
  rowIndex: number;
  /** Fingerprint of the row's identity; a decision only applies to the same key. */
  rowKey: string;
  kind: VerifyRowKind;
  ssnMasked: string;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  level: VerifyLevel;
  /** known_ssn: the worker who holds the uploaded SSN. */
  ssnWorkerId?: string;
  /** Empty on held rows. */
  matches: VerifyMatch[];
  held: boolean;
  reviewItemId?: string;
}

export interface VerifyScan {
  version: typeof VERIFY_SCAN_VERSION;
  /** Whether blocking was on when this scan ran (holds exist only then). */
  blocking: boolean;
  checkedRows: number;
  rows: VerifyRow[];
  completedAt: string;
}

export interface StoredDecision {
  decision: VerifyDecision;
  workerId?: string | null;
  rowKey: string;
  decidedBy: string | null;
  decidedAt: string;
  /** ssn_changed: the existing worker's SSN change is waiting on the SSN-change document flow. */
  ssnChangePending?: boolean;
}

export function readScan(data: any): VerifyScan | null {
  const scan = data?.verifyNewWorkers;
  return scan && scan.version === VERIFY_SCAN_VERSION && Array.isArray(scan.rows) ? scan as VerifyScan : null;
}

export function readDecisions(data: any): Record<string, StoredDecision> {
  const raw = data?.newWorkerDecisions;
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, StoredDecision> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v && typeof v === "object" && typeof (v as any).decision === "string") out[k] = v as StoredDecision;
  }
  return out;
}

/** The decision for a scanned row, only when it was made for this same row identity. */
export function decisionFor(row: VerifyRow, decisions: Record<string, StoredDecision>): StoredDecision | null {
  const d = decisions[String(row.rowIndex)];
  return d && d.rowKey === row.rowKey ? d : null;
}

/** What processing does with one uploaded row. */
export type VerifyRowPlan =
  | { action: "skip"; message: string }
  | { action: "use"; workerId: string; message: string }
  | { action: "create"; warning?: string; row: VerifyRow; reviewItemId?: string }
  | { action: "warn"; warning: string }
  | { action: "block"; message: string };

/**
 * Plan for one row, or null when Verify has nothing to say about it (no
 * scan, or no match): processing then behaves as it always has.
 *
 * `blocking` is the switch's state NOW. A scan made with blocking on keeps
 * its holds even if the switch is later turned off.
 */
export function planRow(data: any, rowIndex: number, blocking: boolean): VerifyRowPlan | null {
  const scan = readScan(data);
  if (!scan) return null;
  const row = scan.rows.find((r) => r.rowIndex === rowIndex);
  if (!row) return null;
  const d = decisionFor(row, readDecisions(data));
  if (d) {
    if (d.decision === "remove") return { action: "skip", message: "Removed from this upload in Verify Workers" };
    if ((d.decision === "use_existing" || d.decision === "ssn_changed") && d.workerId) {
      return { action: "use", workerId: d.workerId, message: d.decision === "ssn_changed"
        ? "Hours posted to the existing worker (SSN change pending)"
        : "Hours posted to the existing worker chosen in Verify Workers" };
    }
    if (d.decision === "create_new") {
      return row.kind === "new_ssn"
        ? { action: "create", row, reviewItemId: row.reviewItemId }
        : { action: "block", message: "A row whose SSN is already on file cannot create a new worker" };
    }
  }
  if (row.held) return { action: "skip", message: `Held for fund review: ${HELD_FOR_REVIEW_MESSAGE}` };
  if (blocking) {
    return { action: "block", message: row.level === "strong"
      ? "A Strong match must be resolved in Verify Workers before this row can be processed"
      : "This row needs a decision in Verify Workers before it can be processed" };
  }
  return row.kind === "known_ssn"
    ? { action: "warn", warning: `warning: ${SSN_DIFFERENT_PERSON_MESSAGE} (not reviewed in Verify Workers)` }
    : { action: "create", row, warning: "warning: new worker created without review — possible existing match found in Verify Workers" };
}

export interface VerifyOutstanding {
  strong: number;
  medium: number;
}

/** Rows (not held) that still need a decision. */
export function outstandingRows(data: any): VerifyOutstanding {
  const scan = readScan(data);
  const out = { strong: 0, medium: 0 };
  if (!scan) return out;
  const decisions = readDecisions(data);
  for (const row of scan.rows) {
    if (row.held || decisionFor(row, decisions)) continue;
    out[row.level]++;
  }
  return out;
}

/**
 * Why Process must not run yet, from Verify's point of view (blocking on
 * only). With blocking off, matches are warnings and never refuse Process.
 */
export function verifyProcessBlocker(data: any, blocking: boolean = verifyBlockingEnabled()): string | undefined {
  if (!blocking) return undefined;
  const scan = readScan(data);
  if (!scan || !scan.blocking) return "Run Verify Workers again before processing: duplicate-worker checks are now required.";
  const { strong, medium } = outstandingRows(data);
  if (strong > 0) {
    return `${strong} row${strong === 1 ? " has a Strong match" : "s have Strong matches"} in Verify Workers. A Strong match cannot be submitted as a new worker until it is resolved.`;
  }
  if (medium > 0) return `${medium} row${medium === 1 ? " needs" : "s need"} a decision in Verify Workers before processing.`;
  return undefined;
}

export function maskSsnDigits(digits: string): string {
  if (digits.length < 4) return "***-**-****";
  return `***-**-${digits.slice(-4)}`;
}
