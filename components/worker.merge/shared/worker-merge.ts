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
  benefitRows: number;
  lastBenefitMonth: string | null;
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

export interface WorkerMergeBlockerField {
  label: string;
  value: string;
}

export interface WorkerMergeBlockerRecord {
  id: string;
  side: "keep" | "remove" | "both";
  title: string;
  subtitle?: string;
  fields: WorkerMergeBlockerField[];
  link?: string | null;
}

export interface WorkerMergeElectionRecord {
  id: string;
  workerId: string;
  side: "keep" | "remove";
  employerName: string | null;
  startYmd: string;
  endYmd: string | null;
  enrollmentType: string | null;
  benefits: Array<{ id: string; name: string; conflicting: boolean }>;
  link: string;
}

export interface WorkerMergeHoursRecord {
  id: string;
  workerId: string;
  side: "keep" | "remove";
  employerId: string;
  employerName: string;
  year: number;
  month: number;
  day: number;
  hours: number | null;
  employmentStatusName: string | null;
  home: boolean | null;
  jobTitle: string | null;
  link: string;
}

export interface WorkerMergeMshRecord {
  id: string;
  workerId: string;
  side: "keep" | "remove";
  date: string | null;
  msName: string | null;
  industryName: string | null;
  link: string;
}

export interface WorkerMergeTosRecord {
  id: string;
  workerId: string;
  side: "keep" | "remove";
  startDate: string | null;
  endDate: string | null;
  description: string | null;
  link: string;
}

export interface WorkerMergeSkillRecord {
  id: string;
  workerId: string;
  side: "keep" | "remove";
  skillId: string;
  skillName: string;
  link: string;
}

export interface WorkerMergeRatingRecord {
  id: string;
  workerId: string;
  side: "keep" | "remove";
  ratingId: string;
  ratingName: string;
  value: number | null;
  link: string;
}

export interface WorkerMergeDispatchRecord {
  id: string;
  workerId: string;
  side: "keep" | "remove";
  jobId: string | null;
  jobTitle: string | null;
  employerName: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  link: string;
}

export interface WorkerMergeRelationRecord {
  id: string;
  worker1Id: string;
  worker1Name: string;
  worker2Id: string;
  worker2Name: string;
  relationTypeName: string | null;
  startYmd: string | null;
  endYmd: string | null;
  link: string;
}

export interface WorkerMergeCobraRecord {
  id: string;
  coveredPersonWorkerId: string;
  coveredPersonName: string;
  subscriberWorkerId: string;
  subscriberName: string;
  statusName: string | null;
  cobraEffectiveYmd: string | null;
  source: string | null;
  link: string;
}

export interface WorkerMergeContactRoleRecord {
  id: string;
  organizationId: string | null;
  organizationName: string;
  contactTypeName: string | null;
  position: string | null;
  link: string;
}

export type WorkerMergeBlockerDetail =
  | {
      kind: "active-election-conflict";
      todayYmd: string;
      sharedBenefitIds: string[];
      sharedBenefitNames: string[];
      keep: WorkerMergeElectionRecord;
      remove: WorkerMergeElectionRecord;
    }
  | {
      kind: "self-relation";
      records: WorkerMergeRelationRecord[];
    }
  | {
      kind: "self-cobra";
      records: WorkerMergeCobraRecord[];
    }
  | {
      kind: "hours-collision";
      keep: WorkerMergeHoursRecord;
      remove: WorkerMergeHoursRecord;
    }
  | {
      kind: "msh-collision";
      keep: WorkerMergeMshRecord;
      remove: WorkerMergeMshRecord;
    }
  | {
      kind: "tos-collision";
      todayYmd: string;
      keep: WorkerMergeTosRecord;
      remove: WorkerMergeTosRecord;
    }
  | {
      kind: "skills-collision";
      keep: WorkerMergeSkillRecord;
      remove: WorkerMergeSkillRecord;
    }
  | {
      kind: "ratings-collision";
      keep: WorkerMergeRatingRecord;
      remove: WorkerMergeRatingRecord;
    }
  | {
      kind: "dispatch-collision";
      keep: WorkerMergeDispatchRecord;
      remove: WorkerMergeDispatchRecord;
    }
  | {
      kind: "employer-contact-role";
      records: WorkerMergeContactRoleRecord[];
    }
  | {
      kind: "provider-contact-role";
      records: WorkerMergeContactRoleRecord[];
    }
  | {
      kind: "read-only-collision";
      keep: WorkerMergeBlockerRecord;
      remove: WorkerMergeBlockerRecord;
    }
  | {
      kind: "read-only-records";
      records: WorkerMergeBlockerRecord[];
      actionLink?: { href: string; label: string };
    }
  | {
      kind: "config";
      actionLink: { href: string; label: string };
    };

export interface WorkerMergeMessage {
  code: string;
  message: string;
  table?: string;
  blocker?: WorkerMergeBlockerDetail;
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

// ---------------------------------------------------------------------------
// Move one upload row's hours to another worker (reassign path).
// ---------------------------------------------------------------------------

/** Where the hours go: an existing worker, or a worker created by the move. */
export type UploadHoursMoveDestination =
  | { workerId: string }
  | { newWorker: { given: string | null; family: string | null } };

export interface UploadHoursMoveRequest {
  wizardId: string;
  /** Zero-based row index in the upload (the row result's rowIndex). */
  rowIndex: number;
  /** The worker the row was attached to. */
  fromWorkerId: string;
  to: UploadHoursMoveDestination;
}

export interface UploadHoursMoveRow {
  hoursId: string;
  employerId: string;
  employerName: string;
  year: number;
  month: number;
  day: number;
  hours: number;
  employmentStatusId: string | null;
  employmentStatusName: string | null;
  /** True for the FMLA top-up row of an FMLA split. */
  fmlaTopUp: boolean;
}

/** A ledger entry recorded against one of the moving hours rows. */
export interface UploadHoursMoveCharge {
  ledgerId: string;
  chargePlugin: string;
  amount: string;
  accountName: string;
  owner: string;
  /**
   * worker-dependent: the amount depends on the worker (ECHP election and
   * buildup threshold, or any entry on a worker account). The move refuses.
   * employer: employer billing; it stays exactly as posted.
   */
  kind: "worker-dependent" | "employer";
  message: string;
}

export interface UploadHoursMoveWithholding {
  allocationId: string;
  amount: string;
  consumedByPaymentId: string | null;
  /** True when the allocation follows the hours to the destination worker. */
  moves: boolean;
}

export interface UploadHoursMovePreview {
  wizardId: string;
  rowIndex: number;
  employerId: string;
  employerName: string;
  year: number;
  month: number;
  from: { id: string; name: string; siriusId: string | null };
  to: { id: string | null; name: string; siriusId: string | null; created: boolean };
  rows: UploadHoursMoveRow[];
  totalHours: number;
  /** Months whose eligibility is recalculated (hours month onward). */
  months: string[];
  charges: UploadHoursMoveCharge[];
  withholding: UploadHoursMoveWithholding | null;
  blocks: WorkerMergeMessage[];
  warnings: WorkerMergeMessage[];
  notices: WorkerMergeMessage[];
  manual: WorkerMergeMessage[];
  /** Employer and worker balances now, and after the move (must match). */
  balancesBefore: WorkerMergeBalance[];
  balancesAfter: WorkerMergeBalance[];
  balancesMatch: boolean;
  fingerprint: string;
  canMove: boolean;
}

export interface UploadHoursMoveResult {
  wizardId: string;
  rowIndex: number;
  employerId: string;
  year: number;
  month: number;
  fromWorkerId: string;
  toWorkerId: string;
  toWorkerCreated: boolean;
  fromName: string;
  toName: string;
  movedHoursIds: string[];
  totalHours: number;
  withholdingMoved: boolean;
  movedAt: string;
  movedBy: string;
  note: string;
  ledger: WorkerMergeLedgerCheck;
  noteIds: { from: string; to: string };
  warnings: WorkerMergeMessage[];
  manual: WorkerMergeMessage[];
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
