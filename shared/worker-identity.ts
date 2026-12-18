/**
 * Worker identity vocabulary shared by server and client (duplicate-workers
 * v2 spec, sections 4 and 7).
 *
 * The four system worker ID types hold SSN-shaped values that are NOT the
 * worker's actual SSN (`workers.ssn`). They are seeded with fixed ids and
 * Sirius IDs by migration 1232 and can never be edited or deleted (the
 * options routes refuse it). Code finds them by these constants, never by
 * name. Ids follow the upstream convention (`system:<slug>`, Sirius ID =
 * id); Alternate Tax ID deliberately uses upstream's exact id, Sirius ID and
 * name, because upstream's own provisioning migration refuses a same-named
 * type with any other identity.
 */

export type AltSsnKind =
  | "reported_unconfirmed"
  | "incorrectly_reported"
  | "previous"
  | "alt_tax_id";

export interface SystemWorkerIdType {
  kind: AltSsnKind;
  /** Fixed `options_worker_id_type.id`. */
  id: string;
  /** Fixed `options_worker_id_type.sirius_id`. */
  siriusId: string;
  name: string;
  /** Plain-language meaning, shown on the worker's IDs tab and in help. */
  description: string;
  /**
   * How an exact hit on this type in a later upload is treated:
   * "strong" — a Strong match to the holder (still waiting for staff);
   * "attach" — the row attaches to the holder automatically, no flag.
   */
  matchesAs: "strong" | "attach";
  sequence: number;
}

export const SYSTEM_WORKER_ID_TYPES: readonly SystemWorkerIdType[] = [
  {
    kind: "reported_unconfirmed",
    id: "system:ssn-reported-unconfirmed",
    siriusId: "system:ssn-reported-unconfirmed",
    name: "Reported SSN (unconfirmed)",
    description: "An SSN an employer reported for this worker that differs from the worker's SSN. Waiting for staff to confirm which one is right.",
    matchesAs: "strong",
    sequence: 900,
  },
  {
    kind: "incorrectly_reported",
    id: "system:ssn-incorrectly-reported",
    siriusId: "system:ssn-incorrectly-reported",
    name: "Incorrectly reported SSN",
    description: "An SSN confirmed wrong for this worker. It is never the worker's SSN. A later file with it is matched to this worker only after the match is confirmed.",
    matchesAs: "attach",
    sequence: 901,
  },
  {
    kind: "previous",
    id: "system:ssn-previous",
    siriusId: "system:ssn-previous",
    name: "Previous SSN",
    description: "The worker's SSN before a documented change. A later file with it is matched to this worker automatically.",
    matchesAs: "attach",
    sequence: 902,
  },
  {
    kind: "alt_tax_id",
    id: "system:alternate-tax-id",
    siriusId: "system:alternate-tax-id",
    name: "Alternate Tax ID",
    description: "An ITIN, or an invalid SSN exactly as an employer reported it. A later file with it is matched to this worker automatically.",
    matchesAs: "attach",
    sequence: 903,
  },
];

export const SYSTEM_WORKER_ID_TYPE_BY_KIND: Readonly<Record<AltSsnKind, SystemWorkerIdType>> =
  Object.fromEntries(SYSTEM_WORKER_ID_TYPES.map((t) => [t.kind, t])) as Record<AltSsnKind, SystemWorkerIdType>;

const SYSTEM_TYPE_BY_ID = new Map(SYSTEM_WORKER_ID_TYPES.map((t) => [t.id, t]));

export function systemWorkerIdTypeById(typeId: string | null | undefined): SystemWorkerIdType | undefined {
  return typeId ? SYSTEM_TYPE_BY_ID.get(typeId) : undefined;
}

export function isSystemWorkerIdType(typeId: string | null | undefined): boolean {
  return !!systemWorkerIdTypeById(typeId);
}

/** Subtype of an Alternate Tax ID value (stored in `worker_ids.data.subtype`). */
export type AltTaxIdSubtype = "itin" | "invalid_ssn";

export const ALT_TAX_ID_SUBTYPE_LABELS: Readonly<Record<AltTaxIdSubtype, string>> = {
  itin: "ITIN",
  invalid_ssn: "Invalid SSN as reported",
};

/** ITIN when the nine digits start with 9; otherwise an invalid SSN as reported. */
export function altTaxIdSubtype(digits: string): AltTaxIdSubtype {
  return digits.startsWith("9") ? "itin" : "invalid_ssn";
}

/**
 * Extra facts on a system worker ID row (`worker_ids.data`). Only ids and
 * dates: the value itself is the row's `value`.
 */
export interface SystemWorkerIdData {
  subtype?: AltTaxIdSubtype;
  /** Employer whose upload reported the value. */
  employerId?: string | null;
  /** Upload wizard and row that reported it. */
  wizardId?: string | null;
  rowIndex?: number | null;
  /** ISO timestamp the value was recorded. */
  recordedAt?: string;
  /** Free-text origin, e.g. "confirm_correct_ssn" or "ssn_replaced". */
  source?: string;
}

/** Origin marker on Reported SSN (unconfirmed) rows from an employer SSN-change report. */
export const EMPLOYER_SSN_CHANGE_REPORT_SOURCE = "employer_ssn_change_report";

/** Review item title when an employer reports a worker's SSN changed. */
export const EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON = "Employer reports this worker's SSN changed";

/** Fixed id/Sirius ID of the staff-only "SSN document" worker file type. */
export const SSN_DOCUMENT_FILE_TYPE = {
  id: "system:ssn-document",
  siriusId: "system:ssn-document",
  name: "SSN document",
  description: "SSN card or SSA letter supporting a change to a worker's SSN. Staff only.",
} as const;

// ---------------------------------------------------------------------------
// Contact names (aliases / preferred name)
// ---------------------------------------------------------------------------

export const CONTACT_NAME_KINDS = ["legal", "preferred", "alias"] as const;
export type ContactNameKind = (typeof CONTACT_NAME_KINDS)[number];

// ---------------------------------------------------------------------------
// Worker Identity Review
// ---------------------------------------------------------------------------

/** Scenario names used verbatim in the UI, the review list and the walkthrough. */
export const IDENTITY_SCENARIOS = ["A", "B", "C", "D"] as const;
export type IdentityScenario = (typeof IDENTITY_SCENARIOS)[number];

export const IDENTITY_SCENARIO_LABELS: Readonly<Record<IdentityScenario, string>> = {
  A: "Scenario A: apparent SSN keying error",
  B: "Scenario B: genuinely changed SSN",
  C: "Scenario C: invalid tax ID",
  D: "Scenario D: name variation",
};

/**
 * Review statuses. `withdrawn` is the internal state of an item whose upload
 * row was rescanned or replaced before submit; it is never shown as a
 * decision.
 */
export const IDENTITY_REVIEW_STATUSES = ["open", "confirmed", "changed", "withdrawn"] as const;
export type IdentityReviewStatus = (typeof IDENTITY_REVIEW_STATUSES)[number];

// ---------------------------------------------------------------------------
// Upload settings
// ---------------------------------------------------------------------------

export const WORKER_MATCH_UPLOAD_MODES = ["post_and_flag", "stop_and_resolve"] as const;
export type WorkerMatchUploadMode = (typeof WORKER_MATCH_UPLOAD_MODES)[number];

export const WORKER_MATCH_STOP_LEVELS = ["strong", "medium"] as const;
export type WorkerMatchStopLevel = (typeof WORKER_MATCH_STOP_LEVELS)[number];

/** Variable names of the admin-only upload settings. */
export const WORKER_MATCH_SETTING_VARIABLES = {
  uploadMode: "workerMatch.uploadMode",
  stopLevels: "workerMatch.stopLevels",
  allowInvalidTaxId: "workerMatch.allowInvalidTaxId",
  fundContactPhone: "workerMatch.fundContactPhone",
  fundContactEmail: "workerMatch.fundContactEmail",
} as const;
