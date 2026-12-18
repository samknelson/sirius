/**
 * BAO monthly hours "Verify Workers" data model, v2 (duplicate workers v2,
 * sections 3–5). Shared by the Verify step (which writes it), Preview and
 * Process (which honour it). Pure: no storage.
 *
 * No row is ever held. Every flagged row either posts under its provisional
 * decision (`post_and_flag`) or stops the upload until it is resolved
 * (`stop_and_resolve`). With the upload mode unset (production until the
 * fund picks one) rows post exactly as before and matches are warnings.
 *
 * What lives in `wizard.data` is readable by the employer who owns the
 * upload (GET /api/wizards/:id returns the whole data object), so it holds
 * only: the employer's own uploaded identity (SSN masked), scenario and
 * level, opaque worker ids, value-free reasons and impact numbers. Names,
 * SSN last 4 and staff reasons are added per viewer when the step's data is
 * read. Never the row's SSN digits: Process re-reads them from the file.
 */
import { getWorkerMatchSettings, getWorkerMatchSettingsSync } from "../../../../../../worker.duplicates/server/services/worker-match/settings";
import type { AltSsnKind, AltTaxIdSubtype, WorkerMatchUploadMode } from "@shared/worker-identity";

export const VERIFY_SCAN_VERSION = 3;

export type VerifyMode = WorkerMatchUploadMode | null;
export type VerifyScenario = "A" | "B" | "C" | "D" | "exact" | "new_worker";
export type VerifyLevel = "strong" | "medium";

/** The upload mode now (fresh read; also primes the sync cache). */
export async function currentVerifyMode(): Promise<VerifyMode> {
  return (await getWorkerMatchSettings()).uploadMode ?? null;
}

export function currentVerifyModeSync(): VerifyMode {
  return getWorkerMatchSettingsSync().uploadMode ?? null;
}

/** What Process does with a row's worker. The SSN value is re-read from the file. */
export interface VerifyRowDecision {
  action: "attach" | "create" | "reject";
  workerId: string | null;
  recordAlias: boolean;
  recordSystemId: { kind: AltSsnKind; subtype?: AltTaxIdSubtype } | null;
  replaceSsn: boolean;
  /** replaceSsn or employer-reported SSN change: the SSN document (worker entity file id). */
  documentFileId?: string | null;
  createWithoutSsn: boolean;
}

/** Impact facts shown on the panel (numbers from the Preview calculation). */
export interface VerifyImpact {
  hours: number;
  billed: string | null;
  statusName: string | null;
  /** Charges whose amount depends on which worker gets the row (e.g. ECHP). */
  workerDependentCharges: string[];
  /** First-of-month Ymd the hours count toward for benefits, when one rule decides it. */
  benefitMonthYmd: string | null;
  /** Another row of the file posts to the same worker and replaces this one. */
  replacedByLaterRow?: boolean;
}

export interface VerifyRow {
  rowIndex: number;
  /** Fingerprint of the row's identity; a decision only applies to the same key. */
  rowKey: string;
  ssnMasked: string;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  scenario: VerifyScenario;
  /** Shown on the step (scenario A–D or a review item); else an automatic match. */
  flagged: boolean;
  level: VerifyLevel | null;
  openReview: boolean;
  reviewReason: string | null;
  stops: boolean;
  stopReason: string | null;
  /** Hard validation reject (B3/D8) independent of upload mode and stop levels. */
  hardReject?: boolean;
  /** Whether any matched candidate has a near-match SSN (one digit off or transposed). */
  nearSsnMatch?: boolean;
  /** Item 4: matched an Incorrectly reported SSN with agreeing name+DOB; requires confirmation. */
  incorrectlyReportedConfirm?: boolean;
  /** Item 4: matched an Incorrectly reported SSN with disagreeing name or DOB; worker holding that entry. */
  incorrectlyReportedMismatchWorkerId?: string | null;
  /** Item 1: 1-based row number of an earlier provisional new-worker row in the same file that matches this row. */
  sameFileRow?: number | null;
  /** Item 1: 0-based index of the matching earlier row in the same file. */
  sameFileRowIndex?: number | null;
  /** Item 1: employer-supplied summary of the earlier same-file row (safe to show to the employer). */
  sameFileRowSummary?: {
    rowNumber: number;
    firstName: string | null;
    lastName: string | null;
    ssnMasked: string;
    dateOfBirth: string | null;
    nearSsnMatch?: boolean;
  } | null;
  provisional: VerifyRowDecision;
  /** Workers the library matched (ids only). */
  candidateIds: string[];
  /** Of candidateIds (and the provisional worker), the ones this employer reports. */
  reportedWorkerIds: string[];
  /** Worker holding the row's SSN as actual SSN, when any. */
  ssnWorkerId?: string | null;
  /** stop_and_resolve: the "Employer is waiting" review item. */
  reviewItemId?: string;
  impact: VerifyImpact;
}

export interface VerifyScan {
  version: typeof VERIFY_SCAN_VERSION;
  mode: VerifyMode;
  checkedRows: number;
  workMonthYmd: string | null;
  rows: VerifyRow[];
  completedAt: string;
  /** The decisions the stored impact facts were computed under (see decisionsImpactKey). */
  impactKey?: string;
  /** Uploaded file id the scan was run against. */
  uploadedFileId?: string | null;
  /** Hash of the uploaded file id + parsed row identities at scan time. */
  inputHash?: string;
}

export type VerifyDecisionKind = "attach" | "create" | "ssn_changed" | "acknowledge_a" | "confirm_incorrect_ssn" | "same_file_row" | "provisional" | "review_resolved";
export const VERIFY_DECISION_KINDS: readonly VerifyDecisionKind[] = ["attach", "create", "ssn_changed", "acknowledge_a", "confirm_incorrect_ssn", "same_file_row", "provisional", "review_resolved"];

export interface EmployerAcknowledgment {
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  acknowledgedAt: string;
}

export interface StoredDecision {
  kind: VerifyDecisionKind;
  /** The decision Process applies (computed server-side). */
  result: VerifyRowDecision;
  scenario: VerifyScenario;
  /** Whether a review item still opens for staff when the row posts. */
  openReview: boolean;
  reviewReason: string | null;
  rowKey: string;
  /** Upload mode under which this decision was recorded. */
  mode?: VerifyMode;
  decidedBy: string | null;
  byStaff: boolean;
  decidedAt: string;
  /** Scenario A strong employer acknowledgment (actor + timestamp). */
  employerAcknowledgment?: EmployerAcknowledgment | null;
  /** Scenario B employer SSN change: whether a supporting document was provided. */
  documentAttached?: boolean;
  /** Item 1: when staff choose "Same person as Row N", the 0-based index of the earlier row. */
  sameFileTargetRowIndex?: number | null;
  /** Item 1: when staff choose "new worker" on a same-file pair, record not-duplicate with this earlier row. */
  notDuplicateWithRowIndex?: number | null;
  /** Item 1: rowKey of the earlier row in a same-file pair, so re-uploads remap or drop stale pair decisions. */
  sameFileTargetRowKey?: string | null;
}

export const WHICH_SSN_REVIEW_REASON = "Which SSN is right?";
export const POSSIBLE_CHANGED_SSN_REVIEW_REASON = "New SSN reported for this worker: SSN changed or a different person?";
export const EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON = "Employer reports this worker's SSN changed";
export const REPORTED_SSN_BELONGS_TO_OTHER_REVIEW_REASON = "Reported SSN belongs to another worker";

/** Review title for a row that leaves an unconfirmed reported SSN for staff. */
export function ssnQuestionReviewReason(scenario: VerifyScenario, existingReason?: string | null): string {
  if (scenario === "B") {
    if (existingReason === EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON) {
      return EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON;
    }
    if (existingReason && existingReason.startsWith(REPORTED_SSN_BELONGS_TO_OTHER_REVIEW_REASON)) {
      return existingReason;
    }
    return POSSIBLE_CHANGED_SSN_REVIEW_REASON;
  }
  if (scenario === "A" && existingReason) return existingReason;
  return WHICH_SSN_REVIEW_REASON;
}

/**
 * A decision that posts to an existing worker and saves the row's SSN as
 * Reported SSN (unconfirmed) leaves "Which SSN is right?" for the fund
 * (spec section 4, scenarios A and B without a document). Choosing the
 * worker, by staff or on the review list, does not answer it: Process
 * always opens that question for the row.
 */
export function leavesSsnQuestion(result: VerifyRowDecision): boolean {
  return result.action === "attach" && !!result.workerId && !result.replaceSsn
    && result.recordSystemId?.kind === "reported_unconfirmed";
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
    if (v && typeof v === "object" && typeof (v as any).kind === "string" && (v as any).result) out[k] = v as StoredDecision;
  }
  return out;
}

/** The decision for a scanned row, only when it was made for this same row identity. */
export function decisionFor(row: VerifyRow, decisions: Record<string, StoredDecision>): StoredDecision | null {
  const d = decisions[String(row.rowIndex)];
  return d && d.rowKey === row.rowKey ? d : null;
}

/** The worker a scanned row posts to under its current decision (null: a new worker). */
export function effectiveWorkerId(data: any, rowIndex: number): string | null | undefined {
  const scan = readScan(data);
  const row = scan?.rows.find((r) => r.rowIndex === rowIndex);
  if (!scan || !row || scan.mode === null) return undefined;
  const d = decisionFor(row, readDecisions(data));
  const result = d?.result ?? row.provisional;
  return result.action === "attach" ? result.workerId : null;
}

export interface EffectivePlan {
  row: VerifyRow;
  decision: VerifyRowDecision;
  scenario: VerifyScenario;
  openReview: boolean;
  reviewReason: string | null;
  source: "provisional" | "staff" | "employer" | "review";
  decidedBy?: string | null;
  employerAcknowledgment?: EmployerAcknowledgment | null;
  documentAttached?: boolean;
  sameFileTargetRowIndex?: number | null;
  notDuplicateWithRowIndex?: number | null;
}

/** What processing does with one uploaded row. */
export type VerifyRowPlan =
  | ({ action: "use"; workerId: string; message: string } & EffectivePlan)
  | ({ action: "same_file_row"; sameFileTargetRowIndex: number; message: string } & EffectivePlan)
  | ({ action: "create"; withoutSsn: boolean; message: string } & EffectivePlan)
  | { action: "warn"; warning: string; row: VerifyRow }
  | { action: "block"; message: string; row: VerifyRow };

export const NOT_REVIEWED_WARNING = "possible existing worker found in Verify Workers (upload mode not set: posted as before)";

/**
 * Plan for one row, or null when Verify has nothing to say about it (no
 * scan, or the row matched exactly): processing then behaves as always.
 */
export function planRow(data: any, rowIndex: number): VerifyRowPlan | null {
  const scan = readScan(data);
  if (!scan) return null;
  const row = scan.rows.find((r) => r.rowIndex === rowIndex);
  if (!row) return null;
  const d = decisionFor(row, readDecisions(data));
  if ((row.hardReject || row.provisional.action === "reject") && !d) {
    return { action: "block", row, message: row.stopReason ?? "This SSN belongs to someone with a different name and birth date. Please check your file." };
  }
  if (scan.mode === null) {
    return row.flagged ? { action: "warn", warning: `warning: ${NOT_REVIEWED_WARNING}`, row } : null;
  }
  if (!d && scan.mode === "stop_and_resolve" && row.stops) {
    return { action: "block", row, message: `Stopped in Verify Workers: ${row.stopReason ?? "this row must be resolved first"}` };
  }
  const plan: EffectivePlan = d
    ? {
      row, decision: d.result, scenario: d.scenario, openReview: d.openReview, reviewReason: d.reviewReason,
      source: d.kind === "review_resolved" ? "review" : d.byStaff ? "staff" : "employer",
      decidedBy: d.decidedBy,
      employerAcknowledgment: d.employerAcknowledgment ?? null,
      documentAttached: d.documentAttached,
      sameFileTargetRowIndex: d.sameFileTargetRowIndex ?? null,
      notDuplicateWithRowIndex: d.notDuplicateWithRowIndex ?? null,
    }
    : { row, decision: row.provisional, scenario: row.scenario, openReview: row.openReview,
      reviewReason: row.reviewReason, source: "provisional" };
  const label = scenarioShortLabel(plan.scenario);
  if (plan.decision.action === "reject") {
    return { action: "block", row, message: row.stopReason ?? "This SSN belongs to someone with a different name and birth date. Please check your file." };
  }
  if (d?.kind === "same_file_row" && typeof d.sameFileTargetRowIndex === "number") {
    return {
      ...plan,
      action: "same_file_row",
      sameFileTargetRowIndex: d.sameFileTargetRowIndex,
      message: `${label}: posted to the worker created for Row ${d.sameFileTargetRowIndex + 1}`,
    };
  }
  if (plan.decision.action === "attach" && plan.decision.workerId) {
    return { action: "use", workerId: plan.decision.workerId, ...plan,
      message: `${label}: posted to the existing worker${plan.openReview ? " (flagged for fund review)" : ""}` };
  }
  return { action: "create", withoutSsn: plan.decision.createWithoutSsn, ...plan,
    message: `${label}: new worker${plan.decision.createWithoutSsn ? " created with no actual SSN" : ""}${plan.openReview ? " (flagged for fund review)" : ""}` };
}

export function scenarioShortLabel(s: VerifyScenario): string {
  return s === "exact" ? "Matched by an alternate ID" : s === "new_worker" ? "Possible duplicate" : `Scenario ${s}`;
}

/** Stopped rows with no decision yet (stop_and_resolve, plus any hard-reject row in every mode). */
export function blockingRows(data: any): VerifyRow[] {
  const scan = readScan(data);
  if (!scan) return [];
  const decisions = readDecisions(data);
  return scan.rows.filter((r) =>
    (r.hardReject || r.provisional.action === "reject" || (scan.mode === "stop_and_resolve" && r.stops))
    && !decisionFor(r, decisions));
}

/** True when a stored scan no longer matches the current uploaded file or validated rows. */
export function verifyScanOutdated(data: any, currentInputHash?: string): boolean {
  const scan = readScan(data);
  if (!scan) return false;
  if (data?.uploadedFileId && scan.uploadedFileId && scan.uploadedFileId !== data.uploadedFileId) {
    return true;
  }
  if (currentInputHash && scan.inputHash && scan.inputHash !== currentInputHash) {
    return true;
  }
  return false;
}

/**
 * Why Process must not run yet, from Verify's point of view. `mode` is the
 * setting NOW: a scan made under another mode must be redone. With the mode
 * unset nothing is ever refused unless a hard-reject row is present.
 */
export function verifyProcessBlocker(
  data: any,
  mode: VerifyMode = currentVerifyModeSync(),
  currentInputHash?: string,
): string | undefined {
  const scan = readScan(data);
  if (scan && verifyScanOutdated(data, currentInputHash)) {
    return "The file changed since the last check. Run Verify Workers again before processing.";
  }
  if (mode === null) {
    const hardBlocked = blockingRows(data).length;
    if (hardBlocked > 0) {
      return `${hardBlocked} row${hardBlocked === 1 ? " is" : "s are"} rejected in Verify Workers. Fix the file and upload it again.`;
    }
    return undefined;
  }
  if (!scan) return "Run Verify Workers before processing: duplicate-worker checks are required.";
  if (scan.mode !== mode) return "The duplicate-worker upload setting changed. Run Verify Workers again before processing.";
  const blocked = blockingRows(data).length;
  if (blocked > 0) {
    return `${blocked} row${blocked === 1 ? " is" : "s are"} stopped in Verify Workers. Fix the file and re-upload, resolve ${blocked === 1 ? "it" : "them"} on the Verify step, or wait for the fund to resolve ${blocked === 1 ? "it" : "them"}.`;
  }
  return undefined;
}

export function maskSsnDigits(digits: string): string {
  if (digits.length < 4) return "***-**-****";
  return `***-**-${digits.slice(-4)}`;
}

/**
 * Identity of the decisions that affect impact facts (where each row posts).
 * When the current decisions differ from the ones a scan's impacts were
 * computed under, the impacts are stale and must be recomputed.
 */
export function decisionsImpactKey(decisions: Record<string, StoredDecision>): string {
  return JSON.stringify(Object.keys(decisions).sort().map((k) => {
    const r = decisions[k].result;
    return [k, decisions[k].rowKey, r.action, r.workerId, r.createWithoutSsn];
  }));
}
