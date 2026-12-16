/** Run-owned EDI evidence, not source coverage corrections. */

/** Which rule applied when a check or a generated run read coverage. */
export type EdiCoverageRule = "exclude-conflicting" | "refuse-conflicting";

/** Code-defined values kept inside run-owned data; never a stored option. */
export type EdiCoverageExclusionReason =
  | "no-s1-worker"
  | "conflicting-coverage"
  | "subscriber-excluded"
  | "termination-conflict"
  | "termination-subscriber-excluded"
  | "family-member-conflict"
  | "supplemental-conflict";
export type EdiCoverageEntryReason = EdiCoverageExclusionReason | "in-run-conflict";

/** Conflict reasons where an administrator may choose a single source for this run. */
export const CHOOSABLE_COVERAGE_REASONS: readonly EdiCoverageExclusionReason[] = [
  "conflicting-coverage",
  "termination-conflict",
  "family-member-conflict",
  "supplemental-conflict",
];
export function isChoosableCoverageReason(reason: EdiCoverageEntryReason | undefined): reason is EdiCoverageExclusionReason {
  return !!reason && (CHOOSABLE_COVERAGE_REASONS as readonly string[]).includes(reason);
}

/** One wording for the screen, the download and the built-in help. */
export const EDI_COVERAGE_REASONS: Record<EdiCoverageEntryReason, { label: string; meaning: string }> = {
  "no-s1-worker": {
    label: "No S1 worker record (migration placeholder): left off the file until the fund rules on cleanup.",
    meaning: "This coverage record belongs to a migration placeholder worker with no S1 worker record. It cannot be overridden per run and stays off carrier files until the fund rules on data cleanup.",
  },
  "conflicting-coverage": {
    label: "Conflicting coverage",
    meaning: "The person has more than one coverage record for this benefit and month with a different subscriber or dependent source, or a different COBRA classification. Every record for the month was left out of the file.",
  },
  "subscriber-excluded": {
    label: "Subscriber excluded",
    meaning: "The dependent's subscriber was left out of the file for this month because of conflicting coverage, so the dependent was left out as well.",
  },
  "termination-conflict": {
    label: "Termination not reported: conflicting last month",
    meaning: "The person's coverage ended, but their last covered month has conflicting records, so no termination was reported for them.",
  },
  "termination-subscriber-excluded": {
    label: "Termination not reported: subscriber conflict",
    meaning: "The dependent's coverage ended, but the subscriber's coverage for the last covered month has conflicting records, so no termination was reported for the dependent.",
  },
  "family-member-conflict": {
    label: "Family member not counted: conflicting last month",
    meaning: "A family member covered alongside someone whose coverage ended has conflicting records for that last covered month. The family member was left out when the ended family's coverage counts and tier were worked out; the termination itself is still reported.",
  },
  "supplemental-conflict": {
    label: "Supplemental coverage not used",
    meaning: "The member stays in the file. Their conflicting coverage for another benefit was not used to work out plan or tier fields.",
  },
  "in-run-conflict": {
    label: "Earlier conflict in the current coverage run",
    meaning: "An earlier month of the person's current coverage run has conflicting records. A record of the member's own class exists in that month, so the coverage start date is unchanged and the member stays in the file.",
  },
};

/** One coverage record named by an exclusion or a warning. */
export interface EdiCoverageRecord {
  id: string;
  employerId: string;
  employerLabel: string;
  employerSiriusId: string | null;
  /** Null for the person's own (subscriber) coverage. */
  sourceRelationId: string | null;
  subscriberWorkerId: string | null;
  subscriberLabel: string;
  isCobra: boolean;
}
/** One person, benefit and coverage month, with every record involved. */
export interface EdiCoverageEntry {
  kind: "exclusion" | "warning";
  reason: EdiCoverageEntryReason;
  workerId: string;
  personLabel: string;
  benefitId: string;
  benefitLabel: string;
  /** yyyy-mm */
  month: string;
  records: EdiCoverageRecord[];
  /** Digest of the competing candidates; present on choosable conflicts under the exclusion rule. */
  candidateDigest?: string;
}
/** An administrator's run-scoped source choice for one conflicting person-benefit-month. */
export interface EdiCoverageSourceChoice {
  /** `${workerId}|${benefitId}|${month}` (month is yyyy-mm). */
  key: string;
  workerId: string;
  personLabel: string;
  benefitId: string;
  benefitLabel: string;
  /** yyyy-mm */
  month: string;
  /** Conflict reason resolved by this choice. */
  reason: EdiCoverageExclusionReason;
  /** Digest of the exact competing candidate records when chosen. */
  candidateDigest: string;
  /** The chosen coverage record ID included for this run. */
  chosenRecordId: string;
  chosenBy: string;
  chosenAt: string;
  /** Optional note explaining why this source was chosen for the run. */
  note: string | null;
  /** Snapshot of every competing candidate record when chosen. */
  candidates: EdiCoverageRecord[];
}
/** A previously saved choice invalidated because underlying coverage changed. */
export interface EdiCoverageInvalidatedChoice {
  key: string;
  workerId: string;
  personLabel: string;
  benefitId: string;
  benefitLabel: string;
  month: string;
  chosenRecordId: string;
  reason: string;
}
/**
 * A conflict listed outside any feed run (the Conflicting Coverage report).
 * No file is involved, so nothing was excluded and no reason applies.
 */
export type EdiCoverageConflict = Omit<EdiCoverageEntry, "kind" | "reason">;
/** What the Conflicting Coverage report's Results step reads. */
export type EdiCoverageConflictReport = { generated: false } | {
  generated: true;
  generatedAt: string;
  /** yyyy-mm, inclusive. */
  fromMonth: string;
  toMonth: string;
  conflictCount: number;
  /** Coverage records named by the conflicts. */
  recordCount: number;
  peopleCount: number;
  /** The feed rule in force when the list is viewed. */
  rule: EdiCoverageRule;
  conflicts: EdiCoverageConflict[];
};
export interface EdiCoverageAcknowledgement {
  acknowledgedBy: string;
  acknowledgedAt: string;
  exclusionDigest: string;
  exclusionCount: number;
  rule: EdiCoverageRule;
}
/** Stale (recompute-pending) maintenance counts present when coverage was checked or generated. */
export interface EdiStaleMaintenanceSummary {
  /** Workers with stale worker-benefit-coverage-spans records. */
  coverageSpans: number;
  /** Workers with stale trust-wmb-terminate records (0 when endings are not included). */
  terminationEvents: number;
  /** Total stale records across checked maintenance configurations. */
  total: number;
}
/** Saved with a generated run; small enough to travel with every load. */
export interface EdiCoverageRunSummary {
  evidenceRefreshed?: boolean;
  rule: EdiCoverageRule;
  exclusionCount: number;
  warningCount: number;
  chosenCount?: number;
  byReason: Partial<Record<EdiCoverageEntryReason, number>>;
  fingerprint: string;
  exclusionDigest: string;
  acknowledgement: EdiCoverageAcknowledgement | null;
  /** Run-scoped choices applied to this generated file. */
  chosenSources?: EdiCoverageSourceChoice[];
  maintenanceChanged?: boolean;
  staleMaintenance?: EdiStaleMaintenanceSummary | null;
}

/** A source choice saved by an older run. Shown read-only; no longer accepted. */
export interface EdiCoverageCandidate {
  id: string;
  workerId: string;
  benefitId: string;
  year: number;
  month: number;
  employerId: string;
  employerSiriusId: string | null;
  sourceRelationId: string | null;
  personLabel: string;
  benefitLabel: string;
  employerLabel: string;
  subscriberLabel: string;
  subscriberWorkerId: string | null;
  isCobra: boolean;
  familyIssue: string | null;
}
export interface EdiCoverageDecision {
  key: string;
  evidence: string;
  selectedId: string;
  reason: string;
  decidedBy: string;
  decidedAt: string;
  candidates: EdiCoverageCandidate[];
}

export interface EdiCoverageReview {
  applicable: boolean;
  /** The saved check matches the current settings and rule. */
  ready?: boolean;
  rule?: EdiCoverageRule;
  fingerprint?: string;
  revision?: string;
  checkedAt?: string;
  /** People with coverage in the months the check read. */
  population?: number;
  maintenanceChanged?: boolean;
  staleMaintenance?: EdiStaleMaintenanceSummary | null;
  timings?: { phase: string; milliseconds: number }[];
  exclusionDigest?: string;
  exclusionCount?: number;
  warningCount?: number;
  chosenCount?: number;
  byReason?: Partial<Record<EdiCoverageEntryReason, number>>;
  /** The saved list was shortened for the screen; the download is complete. */
  shown?: { exclusions: number; warnings: number; chosenSources?: number };
  exclusions: EdiCoverageEntry[];
  warnings: EdiCoverageEntry[];
  chosenSources: EdiCoverageSourceChoice[];
  invalidatedChoices?: EdiCoverageInvalidatedChoice[];
  acknowledgement: EdiCoverageAcknowledgement | null;
  /** The list saved with the generated file, when one exists. */
  generated: EdiCoverageRunSummary | null;
  legacyDecisions: EdiCoverageDecision[];
}
