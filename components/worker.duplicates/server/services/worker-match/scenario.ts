import {
  EMPLOYER_SSN_CHANGE_REPORT_SOURCE,
  SYSTEM_WORKER_ID_TYPE_BY_KIND,
  altTaxIdSubtype,
  type AltSsnKind,
  type IdentityScenario,
  type WorkerMatchStopLevel,
  type WorkerMatchUploadMode,
} from "@shared/worker-identity";
import type { NormalizedIdentity } from "./normalize";
import { validateSSN } from "@shared/utils/ssn";
import { compareMatchScores, type WorkerMatchScore } from "./score";

/**
 * Upload-row scenario classifier (duplicate-workers v2, section 4). Pure:
 * takes one normalized upload row and the match library's scores against
 * the candidate workers, and returns the scenario, the provisional decision,
 * whether a Worker Identity Review item opens, and whether the row stops the
 * upload in `stop_and_resolve`.
 *
 * Scenarios (names used verbatim in the UI and review list):
 * - C (invalid tax ID): the row's SSN fails SSN validation or is an ITIN.
 *   An exact Alternate Tax ID / Incorrectly reported / Previous SSN hit
 *   attaches with no flag; otherwise a Strong name+DOB match attaches, or a
 *   new worker is created with no actual SSN — both with a "Worker has no
 *   valid SSN" review item. The value is recorded as Alternate Tax ID
 *   (never for placeholders like 000000000 / 123456789, which many people
 *   are reported under). In stop mode, no match stops the row unless
 *   `allowInvalidTaxId`.
 * - exact: the SSN is a worker's actual SSN and the (best) name is exact,
 *   or it is an Incorrectly reported / Previous SSN / Alternate Tax ID of a
 *   worker (automatic attach; a differing name is recorded as an alias).
 * - D (name variation): the SSN is a worker's actual SSN, the name differs.
 *   Attach and record the alias. A review item only when the name level is
 *   `none` AND the DOB is different; that case always stops in stop mode.
 * - A (apparent keying error): one-digit / transposed SSN, name exact,
 *   swapped or subset, DOB exact or missing — or a hit on the worker's
 *   Reported SSN (unconfirmed). Attach, record the SSN as Reported SSN
 *   (unconfirmed), review item "Which SSN is right?".
 * - B (genuinely changed SSN): only by an explicit override on a row. With
 *   a document: the SSN is replaced (old becomes Previous SSN), no review.
 *   Without: exactly like A. Refused when the SSN is another worker's.
 * - new_worker: any other Strong/Medium match — a new worker is created and
 *   a review item lists the possible duplicate. No match at all: a new
 *   worker, no review.
 *
 * Stops (stop_and_resolve only): a row with a review item stops when its
 * level is listed in `stopLevels`; the two named exceptions above stop
 * regardless.
 */

export type ScenarioKind = IdentityScenario | "exact" | "new_worker";

export interface ScenarioCandidate {
  workerId: string;
  /** scoreWorkerMatch(row, worker) — the worker normalized with aliases and system ids. */
  score: WorkerMatchScore;
  /** True when the candidate worker already has a valid actual SSN on file. */
  hasValidSsn?: boolean;
  /** True when the uploading employer has previously reported this worker. */
  reportedByEmployer?: boolean;
}

export interface ScenarioOverride {
  /** "This worker's SSN changed" (scenario B) for this worker. */
  kind: "ssn_changed";
  workerId: string;
  /** An SSN document is attached (staff-only worker file). */
  hasDocument: boolean;
}

export interface ClassifyScenarioInput {
  row: NormalizedIdentity;
  candidates: readonly ScenarioCandidate[];
  settings: {
    uploadMode: WorkerMatchUploadMode | null;
    stopLevels: readonly WorkerMatchStopLevel[];
    allowInvalidTaxId: boolean;
  };
  override?: ScenarioOverride | null;
}

export interface ProvisionalDecision {
  action: "attach" | "create" | "reject";
  /** The worker the row attaches to (attach only). */
  workerId: string | null;
  /** Save the row's name as an alias of the worker. */
  recordAlias: boolean;
  /** Save the row's SSN digits under this system id type. */
  recordSystemId: { kind: AltSsnKind; value: string; subtype?: "itin" | "invalid_ssn" } | null;
  /** Replace the worker's actual SSN with the row's (scenario B with a document). */
  replaceSsn: boolean;
  /** A new worker is created without an actual SSN (scenario C). */
  createWithoutSsn: boolean;
}

export interface ScenarioResult {
  scenario: ScenarioKind;
  decision: ProvisionalDecision;
  openReview: boolean;
  /** Plain-language title of the review item. */
  reviewReason: string | null;
  /** Match level that drives stop_and_resolve (null: no library level). */
  level: "strong" | "medium" | null;
  /** True in stop_and_resolve when stopped, and always true on hard rejects. */
  stops: boolean;
  /** Message for the employer when the row stops or is hard-rejected. */
  stopReason: string | null;
  /** Hard validation reject (B3/D8) independent of upload mode and stop levels. */
  hardReject: boolean;
  /** Specific hard-reject rule code, when hardReject is true. */
  hardRejectCode: "B3" | "D8" | null;
  /** Override refused (scenario B onto an SSN that belongs to another worker). */
  refused: string | null;
  /** Worker already holding the SSN when a Scenario B override is refused. */
  refusedOwnerWorkerId?: string | null;
  /** Staff reasons from the match library for the chosen candidate. */
  reasons: string[];
  /** Item 4: matched an Incorrectly reported SSN with agreeing name+DOB; requires employer/staff confirmation. */
  incorrectlyReportedConfirm?: boolean;
  /** Item 4: matched an Incorrectly reported SSN whose name or DOB does NOT agree; worker holding that entry. */
  incorrectlyReportedMismatchWorkerId?: string | null;
  /** Item 4: which alternate ID kind hit with a disagreeing name or DOB. */
  altIdMismatchKind?: "incorrectly_reported" | "previous" | "alt_tax_id" | null;
}

const ATTACH_KINDS: ReadonlySet<string> = new Set(["incorrectly_reported", "previous", "alt_tax_id"]);
const NEAR_SSN = new Set(["one_digit", "transposed"]);
const A_NAMES = new Set(["exact", "swapped", "subset"]);

function nameAndDobAgree(score: WorkerMatchScore): boolean {
  return score.name !== "none" && (score.dob === "exact" || score.dob === "missing");
}

export const SCENARIO_REVIEW_REASONS = {
  whichSsn: "Which SSN is right?",
  possibleChangedSsn: "New SSN reported for this worker: SSN changed or a different person?",
  reportedSsnBelongsToOther: "Reported SSN belongs to another worker",
  noValidSsn: "Worker has no valid SSN",
  invalidSsnOnValidWorker: "Employer reported an invalid SSN for this worker",
  differentPerson: "SSN belongs to someone with a different name and birth date",
  crossEmployerNameVariation: "SSN matches a worker this employer hasn't reported before, under a different name",
  possibleDuplicate: "Possible duplicate of an existing worker",
  incorrectlyReportedConfirm: "SSN was confirmed wrong for this worker",
  incorrectlyReportedMismatch: "SSN marked as incorrectly reported for this worker is now reported for a different name or date of birth",
  altIdMismatch: "Alternate SSN or tax ID on file for this worker is now reported for a different name or date of birth",
} as const;

export const SCENARIO_STOP_MESSAGES = {
  invalidSsn: "This SSN isn't valid. Please check your file.",
  differentPerson: "This SSN is in Sirius for someone with a different name and date of birth. Please correct your file. A date of birth can't be changed without documentation; contact the fund if our records are wrong.",
  ssnBelongsToDifferentWorker: "This SSN belongs to a different worker in our records. Please correct the SSN in your file.",
  keyingError: "This SSN differs slightly from a worker already in Sirius. Please check your file.",
  possibleDuplicate: "This worker may already be in our system. Please check your file or contact the fund.",
  incorrectlyReportedConfirm: "This SSN was confirmed wrong for a worker in our records. Please fix your file, or confirm the worker.",
  altIdMismatch: "This SSN doesn't match the name and date of birth we have. Please check your file or contact the fund.",
} as const;

function decision(partial: Partial<ProvisionalDecision> & Pick<ProvisionalDecision, "action">): ProvisionalDecision {
  return {
    workerId: null, recordAlias: false, recordSystemId: null, replaceSsn: false, createWithoutSsn: false,
    ...partial,
  };
}

function best(candidates: readonly ScenarioCandidate[]): ScenarioCandidate | undefined {
  return [...candidates].sort((a, b) => compareMatchScores(a.score, b.score) || (a.workerId < b.workerId ? -1 : 1))[0];
}

export function classifyUploadRowScenario(input: ClassifyScenarioInput): ScenarioResult {
  const { candidates, settings } = input;
  // The match library's normalized SSN only drops placeholders and invalid
  // area prefixes; scenario C covers every SSA-invalid SSN (zero group or
  // serial too). The digits stay available as row.ssnDigits for storage.
  const row: NormalizedIdentity = input.row.ssn && !validateSSN(input.row.ssn).valid
    ? { ...input.row, ssn: null }
    : input.row;
  const stopMode = settings.uploadMode === "stop_and_resolve";
  const levelStops = (level: "strong" | "medium" | null) =>
    stopMode && !!level && settings.stopLevels.includes(level);

  const finish = (
    r: Omit<ScenarioResult, "stops" | "stopReason" | "hardReject" | "hardRejectCode" | "refused" | "refusedOwnerWorkerId"> & {
      forceStop?: string | null;
      stopMessage?: string;
      stopOnLevel?: boolean;
      hardReject?: boolean;
      hardRejectCode?: "B3" | "D8" | null;
    },
  ): ScenarioResult => {
    const { forceStop, stopMessage, stopOnLevel = false, hardReject = false, hardRejectCode = null, ...rest } = r;
    const stops = hardReject || (stopMode && (!!forceStop || ((r.openReview || stopOnLevel) && levelStops(r.level))));
    return {
      ...rest,
      stops,
      stopReason: stops ? (forceStop || stopMessage || SCENARIO_STOP_MESSAGES.possibleDuplicate) : null,
      hardReject,
      hardRejectCode,
      refused: null,
      refusedOwnerWorkerId: null,
    };
  };

  /**
   * Classify a hit on an alternate/system ID (Incorrectly reported SSN,
   * Previous SSN, Alternate Tax ID, or employer-reported SSN change):
   * - Employer-reported SSN change keeps attaching quietly as before.
   * - Incorrectly reported SSN + agreeing name & DOB: keep the match, flag it
   *   at Strong level for confirmation (no staff review item on confirm).
   * - Previous SSN / Alternate Tax ID + agreeing name & DOB: attach quietly.
   * - Any of those three with disagreeing name or DOB: never attach silently;
   *   stop for employer (fix file only) and open a staff review item.
   */
  const classifyAttachHit = (
    hit: ScenarioCandidate,
    quietScenario: ScenarioKind,
    recordAltIfCreate?: { kind: "alt_tax_id"; value: string; subtype: "itin" | "invalid_ssn" } | null,
  ): ScenarioResult => {
    const kind = hit.score.ssnSource;
    if (kind === "reported_unconfirmed" && hit.score.ssnSourceOrigin === EMPLOYER_SSN_CHANGE_REPORT_SOURCE) {
      return finish({
        scenario: quietScenario,
        decision: decision({ action: "attach", workerId: hit.workerId, recordAlias: hit.score.name !== "exact" }),
        openReview: false, reviewReason: null, level: null, reasons: hit.score.reasons.staff,
      });
    }
    if (nameAndDobAgree(hit.score)) {
      if (kind === "incorrectly_reported") {
        return finish({
          scenario: "A",
          decision: decision({ action: "attach", workerId: hit.workerId, recordAlias: hit.score.name !== "exact" }),
          openReview: false,
          reviewReason: SCENARIO_REVIEW_REASONS.incorrectlyReportedConfirm,
          level: "strong",
          stopOnLevel: true,
          stopMessage: SCENARIO_STOP_MESSAGES.incorrectlyReportedConfirm,
          reasons: hit.score.reasons.staff,
          incorrectlyReportedConfirm: true,
        });
      }
      return finish({
        scenario: quietScenario,
        decision: decision({ action: "attach", workerId: hit.workerId, recordAlias: hit.score.name !== "exact" }),
        openReview: false, reviewReason: null, level: null, reasons: hit.score.reasons.staff,
      });
    }
    // Name or DOB disagrees: do not attach silently.
    const mismatchKind = (kind === "incorrectly_reported" || kind === "previous" || kind === "alt_tax_id") ? kind : null;
    return finish({
      scenario: !row.ssn ? "C" : "new_worker",
      decision: decision({
        action: "create",
        createWithoutSsn: !row.ssn,
        recordSystemId: !row.ssn ? (recordAltIfCreate ?? null) : null,
      }),
      openReview: true,
      reviewReason: kind === "incorrectly_reported"
        ? SCENARIO_REVIEW_REASONS.incorrectlyReportedMismatch
        : SCENARIO_REVIEW_REASONS.altIdMismatch,
      level: "strong",
      forceStop: SCENARIO_STOP_MESSAGES.altIdMismatch,
      reasons: hit.score.reasons.staff,
      incorrectlyReportedMismatchWorkerId: kind === "incorrectly_reported" ? hit.workerId : null,
      altIdMismatchKind: mismatchKind,
    });
  };

  const isCleanAttach = (c: ScenarioCandidate) =>
    ATTACH_KINDS.has(c.score.ssnSource)
    || (c.score.ssnSource === "reported_unconfirmed" && c.score.ssnSourceOrigin === EMPLOYER_SSN_CHANGE_REPORT_SOURCE);
  const actualHolder = candidates.find((c) => c.score.ssnSource === "actual" && c.score.ssn === "exact");
  const attachHit = best(candidates.filter(isCleanAttach));
  const reportedHit = best(candidates.filter((c) => c.score.ssnSource === "reported_unconfirmed" && !isCleanAttach(c)));

  // --- Scenario B: an explicit "SSN changed" on a row --------------------
  if (input.override?.kind === "ssn_changed") {
    const { workerId, hasDocument } = input.override;
    const owner = actualHolder && actualHolder.workerId !== workerId ? actualHolder
      : candidates.find((c) => c.workerId !== workerId && c.score.ssnSource === "previous");
    const target = candidates.find((c) => c.workerId === workerId);
    if (owner || !row.ssn) {
      return {
        scenario: "B",
        decision: decision({ action: "attach", workerId }),
        openReview: false, reviewReason: null, level: null, stops: stopMode, stopReason: stopMode ? SCENARIO_STOP_MESSAGES.possibleDuplicate : null,
        hardReject: false,
        hardRejectCode: null,
        refused: owner
          ? "This SSN belongs to another worker. That is a possible duplicate pair for the merge wizard, not an SSN change."
          : "A changed SSN must be a valid SSN.",
        refusedOwnerWorkerId: owner?.workerId ?? null,
        reasons: target?.score.reasons.staff ?? [],
      };
    }
    if (hasDocument) {
      return finish({
        scenario: "B",
        decision: decision({ action: "attach", workerId, replaceSsn: true }),
        openReview: false, reviewReason: null, level: null,
        reasons: target?.score.reasons.staff ?? [],
      });
    }
    return finish({
      scenario: "B",
      decision: decision({ action: "attach", workerId,
        recordSystemId: { kind: "reported_unconfirmed", value: row.ssn } }),
      openReview: true, reviewReason: SCENARIO_REVIEW_REASONS.possibleChangedSsn, level: "strong",
      stopMessage: SCENARIO_STOP_MESSAGES.possibleDuplicate,
      reasons: target?.score.reasons.staff ?? [],
    });
  }

  // --- Scenario C: invalid tax ID --------------------------------------
  if (!row.ssn) {
    const altValue = row.ssnDigits;
    const recordAlt = altValue
      ? { kind: "alt_tax_id" as const, value: altValue, subtype: altTaxIdSubtype(altValue) }
      : null;
    if (attachHit) {
      return classifyAttachHit(attachHit, "C", recordAlt);
    }
    // Name and DOB only (the row has no usable SSN to compare).
    // Matched Scenario C rows attach and flag for review without stopping
    // the upload in stop_and_resolve.
    const nameDob = best(candidates.filter((c) => c.score.level === "strong" && c.score.ssnSource === "actual"));
    if (nameDob) {
      return finish({
        scenario: "C",
        decision: decision({ action: "attach", workerId: nameDob.workerId, recordSystemId: recordAlt,
          recordAlias: nameDob.score.name !== "exact" }),
        openReview: true,
        reviewReason: nameDob.hasValidSsn
          ? SCENARIO_REVIEW_REASONS.invalidSsnOnValidWorker
          : SCENARIO_REVIEW_REASONS.noValidSsn,
        level: null,
        reasons: nameDob.score.reasons.staff,
      });
    }
    return finish({
      scenario: "C",
      decision: decision({ action: "create", recordSystemId: recordAlt, createWithoutSsn: true }),
      openReview: true, reviewReason: SCENARIO_REVIEW_REASONS.noValidSsn, level: null,
      forceStop: settings.allowInvalidTaxId ? null : SCENARIO_STOP_MESSAGES.invalidSsn,
      reasons: [],
    });
  }

  // --- Exact actual SSN: exact or scenario D ------------------------------
  if (actualHolder) {
    const s = actualHolder.score;
    if (s.name === "exact") {
      return finish({
        scenario: "exact",
        decision: decision({ action: "attach", workerId: actualHolder.workerId }),
        openReview: false, reviewReason: null, level: null, reasons: s.reasons.staff,
      });
    }
    const differentPerson = s.name === "none" && s.dob === "different";
    if (differentPerson) {
      if (attachHit && attachHit.workerId !== actualHolder.workerId) {
        return classifyAttachHit(attachHit, "exact");
      }
      const strongNameDob = best(candidates.filter((c) =>
        c.workerId !== actualHolder.workerId
        && c.score.level === "strong"
        && c.score.ssnSource === "actual"
        && c.score.dob === "exact"));
      if (strongNameDob) {
        // B3: SSN belongs to X while name+DOB match a different worker Y.
        // Hard reject in every upload mode; never attach to Y or X.
        return finish({
          scenario: "B",
          decision: decision({ action: "reject" }),
          openReview: false,
          reviewReason: SCENARIO_REVIEW_REASONS.reportedSsnBelongsToOther,
          level: "strong",
          hardReject: true,
          hardRejectCode: "B3",
          forceStop: SCENARIO_STOP_MESSAGES.ssnBelongsToDifferentWorker,
          reasons: s.reasons.staff,
        });
      }
      // D8: SSN matches X exactly while both name and DOB differ.
      // Hard reject in every upload mode; never post to X or save an alias.
      return finish({
        scenario: "D",
        decision: decision({ action: "reject" }),
        openReview: false,
        reviewReason: SCENARIO_REVIEW_REASONS.differentPerson,
        level: "strong",
        hardReject: true,
        hardRejectCode: "D8",
        forceStop: SCENARIO_STOP_MESSAGES.differentPerson,
        reasons: s.reasons.staff,
      });
    }
    const crossEmployer = actualHolder.reportedByEmployer === false;
    return finish({
      scenario: "D",
      decision: decision({
        action: "attach",
        workerId: actualHolder.workerId,
        recordAlias: true,
      }),
      openReview: crossEmployer,
      reviewReason: crossEmployer ? SCENARIO_REVIEW_REASONS.crossEmployerNameVariation : null,
      level: null,
      reasons: s.reasons.staff,
    });
  }

  // --- A system id names the worker -----------------------------------------
  if (attachHit) {
    return classifyAttachHit(attachHit, "exact");
  }
  if (reportedHit) {
    return finish({
      scenario: "A",
      decision: decision({ action: "attach", workerId: reportedHit.workerId }),
      openReview: true, reviewReason: SCENARIO_REVIEW_REASONS.whichSsn, level: "strong",
      stopMessage: SCENARIO_STOP_MESSAGES.keyingError, reasons: reportedHit.score.reasons.staff,
    });
  }

  // --- Scenario A: apparent keying error ----------------------------------
  const keying = best(candidates.filter((c) =>
    c.score.ssnSource === "actual" && NEAR_SSN.has(c.score.ssn) && A_NAMES.has(c.score.name)
    && (c.score.dob === "exact" || c.score.dob === "missing")));
  if (keying) {
    return finish({
      scenario: "A",
      decision: decision({ action: "attach", workerId: keying.workerId,
        recordSystemId: { kind: "reported_unconfirmed", value: row.ssn } }),
      openReview: true, reviewReason: SCENARIO_REVIEW_REASONS.whichSsn,
      level: keying.score.level === "medium" ? "medium" : "strong",
      stopMessage: SCENARIO_STOP_MESSAGES.keyingError, reasons: keying.score.reasons.staff,
    });
  }

  // --- Scenario B (provisional): strong name+DOB match, different SSN -----
  const strongDiffSsn = best(candidates.filter((c) =>
    c.score.level === "strong" && c.score.ssnSource === "actual" && c.score.ssn === "different"));
  if (strongDiffSsn) {
    return finish({
      scenario: "B",
      decision: decision({
        action: "attach",
        workerId: strongDiffSsn.workerId,
        recordSystemId: { kind: "reported_unconfirmed", value: row.ssn },
      }),
      openReview: true,
      reviewReason: SCENARIO_REVIEW_REASONS.possibleChangedSsn,
      level: "strong",
      stopMessage: SCENARIO_STOP_MESSAGES.possibleDuplicate,
      reasons: strongDiffSsn.score.reasons.staff,
    });
  }

  // --- Any other possible duplicate: a new worker, flagged ----------------
  const flagged = best(candidates.filter((c) => c.score.level === "strong" || c.score.level === "medium"));
  if (flagged) {
    return finish({
      scenario: "new_worker",
      decision: decision({ action: "create" }),
      openReview: true, reviewReason: SCENARIO_REVIEW_REASONS.possibleDuplicate,
      level: flagged.score.level as "strong" | "medium",
      stopMessage: SCENARIO_STOP_MESSAGES.possibleDuplicate, reasons: flagged.score.reasons.staff,
    });
  }

  return finish({
    scenario: "new_worker",
    decision: decision({ action: "create" }),
    openReview: false, reviewReason: null, level: null, reasons: [],
  });
}

/** Display name of a system id kind (for impact panels and review items). */
export function systemIdKindName(kind: AltSsnKind): string {
  return SYSTEM_WORKER_ID_TYPE_BY_KIND[kind].name;
}
