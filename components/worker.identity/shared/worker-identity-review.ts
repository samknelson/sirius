/**
 * Worker Identity Review list (duplicate-workers v2, section 6) and Recent
 * SSN changes (v1 Part F): API shapes shared by the staff pages and the
 * server. SSNs never travel in full: last 4 only.
 */

/** Spec scenario names, used verbatim in the UI. */
export const IDENTITY_REVIEW_SCENARIO_LABELS: Record<string, string> = {
  A: "Scenario A: apparent SSN keying error",
  B: "Scenario B: genuinely changed SSN",
  C: "Scenario C: invalid tax ID",
  D: "Scenario D: name variation",
  new_worker: "Possible duplicate",
};

export function identityReviewScenarioLabel(scenario: string): string {
  return IDENTITY_REVIEW_SCENARIO_LABELS[scenario] ?? scenario;
}

export const EMPLOYER_WAITING_LABEL = "Employer is waiting";
export const NO_VALID_SSN_REASON = "Worker has no valid SSN";

/** How an item was closed (stored as provisional.decision). */
export const IDENTITY_REVIEW_DECISION_LABELS: Record<string, string> = {
  confirmed: "Confirmed",
  ssn_keep_actual: "Confirmed the worker's SSN (reported SSN kept as Incorrectly reported SSN)",
  ssn_use_reported: "Confirmed the reported SSN (now the worker's SSN)",
  moved_hours: "Moved the hours to another worker",
  merged: "Merged the workers",
  not_same_person: "Not the same person: hours moved to a new worker",
  auto_valid_ssn: "Closed automatically: the worker now has a valid SSN",
  use_existing: "Resolved for the employer: existing worker",
  ssn_changed: "Resolved for the employer: existing worker whose SSN changed",
  create_new: "Resolved for the employer: new worker",
  remove: "Removed from the upload",
};

export interface IdentityReviewWorkerSummary {
  id: string;
  name: string | null;
  siriusId: string | null;
  ssnLast4: string | null;
  birthDate: string | null;
}

export interface IdentityReviewUploaded {
  name: string | null;
  given: string | null;
  family: string | null;
  ssnLast4: string | null;
  dateOfBirth: string | null;
}

export interface EmployerAcknowledgmentView {
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  acknowledgedAt: string;
}

export type IdentityReviewStatusFilter = "open" | "closed" | "withdrawn" | "all";
export type IdentityReviewQueueFilter = "all" | "waiting" | "employer_says_wrong" | "ssn" | "duplicate" | "name";
export type IdentityReviewSort = "urgent" | "oldest";

export interface IdentityReviewQueueContext {
  status: IdentityReviewStatusFilter;
  filter: IdentityReviewQueueFilter;
  search: string;
  sort: IdentityReviewSort;
  workerId: string | null;
}

export interface IdentityReviewFilterCounts {
  all: number;
  waiting: number;
  employer_says_wrong: number;
  ssn: number;
  duplicate: number;
  name: number;
}

export interface IdentityReviewNeighbors {
  prevId: string | null;
  nextId: string | null;
  position: number | null;
  total: number;
}

export function parseIdentityReviewStatus(raw: unknown): IdentityReviewStatusFilter {
  return raw === "open" || raw === "closed" || raw === "withdrawn" || raw === "all" ? raw : "open";
}

export function parseIdentityReviewQueueFilter(raw: unknown): IdentityReviewQueueFilter {
  return raw === "all" ||
    raw === "waiting" ||
    raw === "employer_says_wrong" ||
    raw === "ssn" ||
    raw === "duplicate" ||
    raw === "name"
    ? raw
    : "all";
}

export function parseIdentityReviewSort(raw: unknown): IdentityReviewSort {
  return raw === "oldest" ? "oldest" : "urgent";
}

export function parseIdentityReviewQueueParams(input: string | URLSearchParams): IdentityReviewQueueContext {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  const status = parseIdentityReviewStatus(params.get("status"));
  const filter = parseIdentityReviewQueueFilter(params.get("filter"));
  const search = params.get("search")?.trim() ?? "";
  const sort = status === "open" ? parseIdentityReviewSort(params.get("sort")) : "urgent";
  const workerId = params.get("workerId")?.trim() || null;
  return { status, filter, search, sort, workerId };
}

export function buildIdentityReviewQueueSearch(ctx: Partial<IdentityReviewQueueContext>): string {
  const status = ctx.status ?? "open";
  const filter = ctx.filter ?? "all";
  const search = ctx.search?.trim() ?? "";
  const sort = status === "open" ? (ctx.sort ?? "urgent") : "urgent";
  const workerId = ctx.workerId?.trim() || null;
  const params = new URLSearchParams();
  if (status !== "open") params.set("status", status);
  if (filter !== "all") params.set("filter", filter);
  if (search) params.set("search", search);
  if (status === "open" && sort !== "urgent") params.set("sort", sort);
  if (workerId) params.set("workerId", workerId);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const EMPLOYER_SAYS_SSN_WRONG_REASON = "Employer says the SSN on file is wrong";

export interface IdentityReviewListItem {
  id: string;
  scenario: string;
  scenarioLabel: string;
  reason: string | null;
  status: string;
  resolvedAt: string | null;
  resolvedByEmail: string | null;
  decision: string | null;
  decisionLabel: string | null;
  employerId: string | null;
  employerName: string | null;
  wizardId: string | null;
  rowIndex: number | null;
  /** "YYYY-MM" of the upload, when known. */
  uploadMonth: string | null;
  uploaded: IdentityReviewUploaded;
  worker: IdentityReviewWorkerSummary | null;
  employerWaiting: boolean;
  /** Scenario A strong employer acknowledgment (actor and timestamp), when recorded. */
  employerAcknowledgment?: EmployerAcknowledgmentView | null;
  /** Scenario B employer SSN change: whether a supporting document was provided. */
  documentAttached?: boolean | null;
  /** Entity file ID of the attached SSN document, when provided. */
  documentFileId?: string | null;
  createdAt: string;
  daysOpen: number;
}

export interface IdentityReviewListResponse {
  items: IdentityReviewListItem[];
  total: number;
  waiting: number;
  filterCounts?: IdentityReviewFilterCounts;
  page: number;
  pageSize: number;
  status: IdentityReviewStatusFilter;
  canAct: boolean;
}

export interface IdentityReviewCandidateView extends IdentityReviewWorkerSummary {
  level: string;
  reasons: string[];
}

export interface IdentityReviewActions {
  confirm: boolean;
  confirmSsn: boolean;
  moveHours: boolean;
  merge: boolean;
  /** Close the item as merged (after merging in the merge wizard). */
  recordMerge: boolean;
  notSamePerson: boolean;
  resolveUpload: boolean;
  /** Stopped row may be accepted as a new worker (its SSN is new to the system). */
  resolveCreateNew: boolean;
}

export interface IdentityReviewDetail extends IdentityReviewListItem {
  note: string | null;
  /** Item 3: number of earlier uploads by this employer that reported this worker. */
  employerEarlierUploadCount?: number | null;
  /** Item 4: worker holding an Incorrectly reported SSN entry that matched a different name/DOB. */
  incorrectlyReportedMismatchWorkerId?: string | null;
  /** v1 held row: its hours were not posted; the employer's upload decides. */
  heldRow: boolean;
  upload: { wizardId: string; type: string | null; status: string | null; href: string } | null;
  /** The worker's Reported SSN (unconfirmed) rows, for Confirm correct SSN. */
  reportedSsns: Array<{ id: string; last4: string; matchesUpload: boolean }>;
  /** Re-scored on open with the match library (strongest first). */
  candidates: IdentityReviewCandidateView[];
  actions: IdentityReviewActions;
  canAct: boolean;
}

export type ResolveUploadDecision = "use_existing" | "ssn_changed" | "create_new";

export interface RecentSsnChange {
  id: string;
  workerId: string;
  workerName: string | null;
  workerSiriusId: string | null;
  oldSsnLast4: string | null;
  newSsnLast4: string | null;
  employerName: string | null;
  changedByEmail: string | null;
  changedAt: string;
  reason: string;
  note: string | null;
  documentName: string | null;
  /** /api/files/:id/download link, when a document was attached. */
  documentUrl: string | null;
  checkedAt: string | null;
  checkedByEmail: string | null;
}

export const RECENT_SSN_CHANGE_DAYS = 90;

export const SSN_CHANGE_REASON_LABELS: Record<string, string> = {
  edited: "Edited on the worker",
  upload: "Set by an upload",
  confirmed_reported_ssn: "Confirmed reported SSN",
  documented_change: "Documented change",
};
