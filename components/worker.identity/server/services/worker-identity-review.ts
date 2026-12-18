import { storage } from "../../../../server/storage";
import { runInTransaction } from "../../../../server/storage/transaction-context";
import type { WorkerIdentityReviewView, WorkerMatchIdentity, IdentityReviewCandidate } from "../storage/workers/identity-review";
import { reviewItemCandidates } from "../storage/workers/identity-review";
import { compareMatchScores, normalizeName } from "../../../worker.duplicates/server/services/worker-match";
export interface IdentityReviewUploadBridge {
  previewUploadHoursMove: (request: {
    wizardId: string;
    rowIndex: number;
    fromWorkerId: string;
    to: { workerId: string } | { newWorker: { given: string | null; family: string | null } };
  }) => Promise<UploadHoursMovePreview>;
  runUploadHoursMove: (
    request: {
      wizardId: string;
      rowIndex: number;
      fromWorkerId: string;
      to: { workerId: string } | { newWorker: { given: string | null; family: string | null } };
    },
    options: {
      actorUserId: string | null;
      note: string;
      expectedFingerprint: string;
      createWorker?: (name: { given: string | null; family: string | null; displayName: string }) => Promise<{ id: string }>;
    },
  ) => Promise<UploadHoursMoveResult>;
  normalizeUploadedDate: (raw: unknown) => string | null;
  reportedSsnBelongsToOtherReason: string;
  readScan: (data: Record<string, unknown>) => any;
  readDecisions: (data: Record<string, unknown>) => Record<string, any>;
  leavesSsnQuestion: (result: any) => boolean;
  ssnQuestionReviewReason: (scenario: any, fallback?: string) => string | undefined;
}

let uploadBridge: IdentityReviewUploadBridge | null = null;
export function registerIdentityReviewUploadBridge(bridge: IdentityReviewUploadBridge): void {
  uploadBridge = bridge;
}
function requireUploadBridge(): IdentityReviewUploadBridge {
  if (!uploadBridge) throw new IdentityReviewError("Upload hours bridge is not registered.", 503);
  return uploadBridge;
}
import {
  EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON,
  EMPLOYER_SSN_CHANGE_REPORT_SOURCE,
  SSN_DOCUMENT_FILE_TYPE,
  systemWorkerIdTypeById,
} from "@shared/worker-identity";
import { validateSSN } from "@shared/utils/ssn";
import { WorkerSsnIdentityError } from "../storage/workers/ssn-identity";
import { getEntityFileContext } from "../../../../server/services/entity-files/registry";
import { uploadEntityAttachment } from "../../../../server/services/entity-files/upload";
import type { UploadHoursMovePreview, UploadHoursMoveResult } from "../../../worker.merge/shared/worker-merge";
import {
  IDENTITY_REVIEW_DECISION_LABELS,
  identityReviewScenarioLabel,
  type IdentityReviewCandidateView,
  type IdentityReviewDetail,
  type IdentityReviewListItem,
  type IdentityReviewListResponse,
  type IdentityReviewNeighbors,
  type IdentityReviewQueueFilter,
  type IdentityReviewSort,
  type IdentityReviewStatusFilter,
  type IdentityReviewUploaded,
  type IdentityReviewWorkerSummary,
  type RecentSsnChange,
  type ResolveUploadDecision,
} from "../../shared/worker-identity-review";

/**
 * Worker Identity Review list (duplicate-workers v2, section 6): reading
 * the open items for staff and the actions that close them. Every action
 * locks the item, refuses unless it is still open, does its work and
 * resolves the item in ONE transaction, so an item is never closed without
 * its effect (or the reverse).
 *
 * Items carry the uploaded row in full (SSN included): only last 4 ever
 * leaves this module.
 */

export class IdentityReviewError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
const CANDIDATE_LIMIT = 10;

function last4(value: unknown): string | null {
  const d = String(value ?? "").replace(/\D/g, "");
  return d.length >= 4 ? d.slice(-4) : null;
}

function str(value: unknown): string | null {
  const s = value === null || value === undefined ? "" : String(value).trim();
  return s || null;
}

/** YYYY-MM-DD from the uploaded value, or null when it is not a plain date. */
function isoDate(value: unknown): string | null {
  const s = str(value);
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return null;
}

function uploadedOf(payload: unknown): IdentityReviewUploaded & { ssnDigits: string | null } {
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const given = str(p.firstName);
  const family = str(p.lastName);
  const digits = String(p.ssn ?? "").replace(/\D/g, "");
  return {
    name: [given, family].filter(Boolean).join(" ") || null,
    given,
    family,
    ssnLast4: last4(digits),
    dateOfBirth: isoDate(p.dateOfBirth) ?? str(p.dateOfBirth),
    ssnDigits: digits.length > 0 && digits.length <= 9 ? digits.padStart(9, "0") : null,
  };
}

function provisionalOf(item: { provisional: unknown }): Record<string, any> {
  return (item.provisional && typeof item.provisional === "object" ? item.provisional : {}) as Record<string, any>;
}

/** The worker the row went to (v2 provisional decision, else the item's worker). */
function workerIdOf(item: WorkerIdentityReviewView): string | null {
  return item.workerId ?? (typeof provisionalOf(item).workerId === "string" ? provisionalOf(item).workerId : null);
}

/**
 * A row stopped on an upload that has not been processed yet (v1 held row,
 * or a v2 stop_and_resolve row): nothing has posted, so it is resolved by
 * deciding the row for the upload, not by post-processing actions. Process
 * replaces the item's provisional facts, clearing the marker.
 */
function isHeldRow(item: WorkerIdentityReviewView): boolean {
  const p = provisionalOf(item);
  return p.legacyHeldRow === true || p.stoppedRow === true;
}

function summary(id: string, ident: WorkerMatchIdentity | undefined): IdentityReviewWorkerSummary {
  return {
    id,
    name: ident ? (ident.displayName || [ident.given, ident.family].filter(Boolean).join(" ") || null) : null,
    siriusId: ident?.siriusId ?? null,
    ssnLast4: last4(ident?.ssn),
    birthDate: ident?.birthDate ?? null,
  };
}

function ssnWorkerIdOf(item: { provisional: unknown }): string | null {
  const p = provisionalOf(item);
  return typeof p.ssnWorkerId === "string" && p.ssnWorkerId ? p.ssnWorkerId : null;
}

function toListItem(item: WorkerIdentityReviewView, identities: Map<string, WorkerMatchIdentity>, now: number): IdentityReviewListItem {
  const { ssnDigits: _digits, ...uploaded } = uploadedOf(item.payload);
  const workerId = workerIdOf(item);
  const ssnWorkerId = ssnWorkerIdOf(item);
  const p = provisionalOf(item);
  const created = new Date(item.createdAt);
  let reason: string | null = typeof p.reviewReason === "string" ? p.reviewReason
    : typeof p.reason === "string" ? p.reason
    : p.legacyHeldRow ? "Held until the fund decides which worker this row is" : null;
  if (reason === (uploadBridge?.reportedSsnBelongsToOtherReason ?? 'Reported SSN belongs to another worker') && ssnWorkerId && ssnWorkerId !== workerId) {
    const other = identities.get(ssnWorkerId);
    const otherName = other ? (other.displayName || [other.given, other.family].filter(Boolean).join(" ") || null) : null;
    if (otherName) reason = `${(uploadBridge?.reportedSsnBelongsToOtherReason ?? 'Reported SSN belongs to another worker')} (${otherName})`;
  }
  const rawAck = p.employerAcknowledgment && typeof p.employerAcknowledgment === "object"
    ? p.employerAcknowledgment as Record<string, unknown>
    : null;
  const employerAcknowledgment = rawAck && typeof rawAck.acknowledgedAt === "string"
    ? {
      userId: typeof rawAck.userId === "string" ? rawAck.userId : null,
      userEmail: typeof rawAck.userEmail === "string" ? rawAck.userEmail : null,
      userName: typeof rawAck.userName === "string" ? rawAck.userName : null,
      acknowledgedAt: rawAck.acknowledgedAt,
    }
    : null;
  const documentAttached = typeof p.documentAttached === "boolean" ? p.documentAttached : null;
  const documentFileId = typeof p.documentFileId === "string" && p.documentFileId ? p.documentFileId : null;
  const decision = typeof p.decision === "string" ? p.decision : null;
  const decisionLabel = decision ? IDENTITY_REVIEW_DECISION_LABELS[decision] ?? decision : null;
  return {
    id: item.id,
    scenario: item.scenario,
    scenarioLabel: identityReviewScenarioLabel(item.scenario),
    reason,
    status: item.status,
    resolvedAt: item.resolvedAt ? new Date(item.resolvedAt).toISOString() : null,
    resolvedByEmail: item.resolvedByEmail ?? null,
    decision,
    decisionLabel,
    employerId: item.employerId,
    employerName: item.employerName,
    wizardId: item.wizardId,
    rowIndex: item.rowIndex,
    uploadMonth: item.uploadYear && item.uploadMonth ? `${item.uploadYear}-${String(item.uploadMonth).padStart(2, "0")}` : null,
    uploaded,
    worker: workerId ? summary(workerId, identities.get(workerId)) : null,
    employerWaiting: item.employerWaiting,
    employerAcknowledgment,
    documentAttached,
    documentFileId,
    createdAt: created.toISOString(),
    daysOpen: Math.max(0, Math.floor((now - created.getTime()) / DAY_MS)),
  };
}

export async function listOpenIdentityReviewItems(
  canAct: boolean,
  options?: {
    status?: IdentityReviewStatusFilter;
    filter?: IdentityReviewQueueFilter;
    sort?: IdentityReviewSort;
    search?: string;
    workerId?: string;
    page?: number;
    pageSize?: number;
  },
): Promise<IdentityReviewListResponse> {
  const status = options?.status ?? "open";
  const queueFilter = options?.filter ?? "all";
  const sort = status === "open" ? (options?.sort ?? "urgent") : "urgent";
  const search = options?.search?.trim() || undefined;
  const workerId = options?.workerId?.trim() || undefined;
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 50)));
  const offset = (page - 1) * pageSize;
  const query = {
    status,
    ...(queueFilter !== "all" ? { filter: queueFilter } : {}),
    ...(status === "open" && sort !== "urgent" ? { sort } : {}),
    ...(search ? { search } : {}),
    ...(workerId ? { workerId } : {}),
  };
  const [items, counts] = await Promise.all([
    storage.workerIdentityReview.listView({ ...query, limit: pageSize, offset }),
    typeof storage.workerIdentityReview.countView === "function"
      ? storage.workerIdentityReview.countView(query)
      : Promise.resolve(null),
  ]);
  const identityIds = [...new Set(items.flatMap((i) => [workerIdOf(i), ssnWorkerIdOf(i)]).filter((id): id is string => !!id))];
  const identities = await storage.workerIdentityReview.loadWorkerIdentities(identityIds);
  const now = Date.now();
  const list = items.map((i) => toListItem(i, identities, now));
  return {
    items: list,
    total: counts ? counts.total : list.length,
    waiting: counts ? counts.waiting : list.filter((i) => i.employerWaiting).length,
    ...(counts?.filterCounts ? { filterCounts: counts.filterCounts } : {}),
    page,
    pageSize,
    status,
    canAct,
  };
}

export async function getIdentityReviewNeighbors(
  id: string,
  options?: {
    status?: IdentityReviewStatusFilter;
    filter?: IdentityReviewQueueFilter;
    sort?: IdentityReviewSort;
    search?: string;
    workerId?: string;
  },
): Promise<IdentityReviewNeighbors> {
  const status = options?.status ?? "open";
  const queueFilter = options?.filter ?? "all";
  const sort = status === "open" ? (options?.sort ?? "urgent") : "urgent";
  const search = options?.search?.trim() || undefined;
  const workerId = options?.workerId?.trim() || undefined;
  return storage.workerIdentityReview.getNeighbors(id, {
    status,
    ...(queueFilter !== "all" ? { filter: queueFilter } : {}),
    ...(status === "open" && sort !== "urgent" ? { sort } : {}),
    ...(search ? { search } : {}),
    ...(workerId ? { workerId } : {}),
  });
}

async function loadView(id: string): Promise<WorkerIdentityReviewView> {
  const [item] = await storage.workerIdentityReview.listView({ id });
  if (!item) throw new IdentityReviewError("Review item not found.", 404);
  return item;
}

async function reportedSsnsOf(workerId: string | null, uploadDigits: string | null) {
  if (!workerId) return [];
  const ids = await storage.workerSsnIdentity.listSystemIds(workerId);
  return ids
    .filter((r) => systemWorkerIdTypeById(r.typeId)?.kind === "reported_unconfirmed")
    .map((r) => ({ id: r.id, last4: last4(r.value) ?? "", matchesUpload: !!uploadDigits && r.value === uploadDigits }))
    .sort((a, b) => Number(b.matchesUpload) - Number(a.matchesUpload));
}

/** Candidates re-scored now with the match library, plus a held row's stored ones and any other SSN holder. */
async function candidatesFor(item: WorkerIdentityReviewView, workerId: string | null): Promise<IdentityReviewCandidateView[]> {
  const up = uploadedOf(item.payload);
  const found = (up.given || up.family || up.ssnDigits || isoDate(up.dateOfBirth))
    ? await storage.workers.findWorkerMatchCandidates(
        { given: up.given, family: up.family, ssn: up.ssnDigits, birthDate: isoDate(up.dateOfBirth) },
        { scope: "all" })
    : [];
  const scored = found
    .filter((c) => c.score.level !== "none" && c.workerId !== workerId)
    .sort((a, b) => compareMatchScores(a.score, b.score))
    .slice(0, CANDIDATE_LIMIT);
  const stored: IdentityReviewCandidate[] = reviewItemCandidates(item)
    .filter((c) => c.workerId !== workerId && !scored.some((s) => s.workerId === c.workerId));
  let ssnHolderId = ssnWorkerIdOf(item);
  if (!ssnHolderId && up.ssnDigits) {
    const holder = await storage.workers.getWorkerBySSN(up.ssnDigits);
    ssnHolderId = holder?.id ?? null;
  }
  const includeSsnHolder = !!ssnHolderId && ssnHolderId !== workerId
    && !scored.some((s) => s.workerId === ssnHolderId)
    && !stored.some((s) => s.workerId === ssnHolderId);
  const identities = await storage.workerIdentityReview.loadWorkerIdentities([
    ...scored.map((c) => c.workerId),
    ...stored.map((c) => c.workerId),
    ...(includeSsnHolder ? [ssnHolderId!] : []),
  ]);
  return [
    ...(includeSsnHolder && identities.has(ssnHolderId!)
      ? [{ ...summary(ssnHolderId!, identities.get(ssnHolderId!)), level: "strong", reasons: ["Holds the reported SSN on file"] }]
      : []),
    ...scored.map((c) => ({ ...summary(c.workerId, identities.get(c.workerId)), level: c.score.level, reasons: c.score.reasons.staff })),
    ...stored.filter((c) => identities.has(c.workerId)).map((c) => ({
      ...summary(c.workerId, identities.get(c.workerId)), level: c.level,
      reasons: ["Matched when the upload was checked; does not match now"] })),
  ];
}

export async function getIdentityReviewDetail(id: string, canAct: boolean): Promise<IdentityReviewDetail> {
  const item = await loadView(id);
  const workerId = workerIdOf(item);
  const ssnWorkerId = ssnWorkerIdOf(item);
  const identityIds = [...new Set([workerId, ssnWorkerId].filter((x): x is string => !!x))];
  const identities = await storage.workerIdentityReview.loadWorkerIdentities(identityIds);
  const base = toListItem(item, identities, Date.now());
  const up = uploadedOf(item.payload);
  const held = isHeldRow(item);
  // A stopped row has not posted: its provisional match is a choice to
  // accept (or not), so it stays among the resolution candidates.
  const [reportedSsns, candidates] = await Promise.all([
    reportedSsnsOf(workerId, up.ssnDigits),
    item.status === "open" ? candidatesFor(item, held ? null : workerId) : Promise.resolve([]),
  ]);
  if (item.status === "open" && held && workerId && !candidates.some((c) => c.id === workerId)) {
    const ident = identities.get(workerId);
    if (ident) {
      candidates.unshift({ ...summary(workerId, ident), level: provisionalOf(item).level ?? "possible",
        reasons: ["Matched when the upload was checked"] } as IdentityReviewCandidateView);
    }
  }
  const p = provisionalOf(item);
  const open = item.status === "open";
  const heldScanRow = open && held ? await heldScanRowOf(item) : null;
  const posted = open && !held && !!workerId && !!identities.get(workerId);
  const rowKnown = !!item.wizardId && item.rowIndex !== null && item.rowIndex !== undefined;
  let employerEarlierUploadCount: number | null = null;
  if (base.employerAcknowledgment && item.employerId && workerId && typeof storage.workerIdentityReview.earlierUploadsForWorker === "function") {
    try {
      const earlier = await storage.workerIdentityReview.earlierUploadsForWorker(item.employerId, workerId, item.wizardId, 1000);
      employerEarlierUploadCount = earlier.length;
    } catch {
      employerEarlierUploadCount = null;
    }
  }
  const incorrectlyReportedMismatchWorkerId = typeof p.incorrectlyReportedMismatchWorkerId === "string"
    ? p.incorrectlyReportedMismatchWorkerId
    : null;
  return {
    ...base,
    note: item.note,
    employerEarlierUploadCount,
    ...(incorrectlyReportedMismatchWorkerId ? { incorrectlyReportedMismatchWorkerId } : {}),
    heldRow: held,
    upload: item.wizardId ? { wizardId: item.wizardId, type: item.wizardType, status: item.wizardStatus, href: `/wizards/${item.wizardId}` } : null,
    reportedSsns,
    candidates,
    actions: {
      confirm: posted,
      confirmSsn: posted && (item.scenario === "A" || item.scenario === "B") && reportedSsns.length > 0,
      moveHours: posted && canAct && rowKnown,
      merge: posted && canAct && candidates.length > 0,
      // Available without candidates: after merging the only candidate it
      // no longer matches, but the item still has to be closed as merged.
      recordMerge: posted && canAct,
      notSamePerson: posted && canAct && rowKnown,
      resolveUpload: open && held && rowKnown && !!heldScanRow,
      resolveCreateNew: open && held && rowKnown && !!heldScanRow,
    },
    canAct,
  };
}

/** The upload's Verify scan row for a held item, or null when it is gone. */
async function heldScanRowOf(item: WorkerIdentityReviewView) {
  if (!item.wizardId || item.rowIndex === null || item.rowIndex === undefined) return null;
  const wizard = await storage.wizards.getById(item.wizardId);
  return (uploadBridge?.readScan ?? (() => null))((wizard?.data as any) || {})?.rows.find((r: any) => r.rowIndex === item.rowIndex) ?? null;
}

/** Lock the item and require it open; returns its view. Call inside a transaction. */
async function lockOpen(id: string): Promise<WorkerIdentityReviewView> {
  const locked = await storage.workerIdentityReview.lockForAction(id);
  if (!locked) throw new IdentityReviewError("Review item not found.", 404);
  if (locked.status !== "open") throw new IdentityReviewError("This item was already closed by someone else. Reload to see what was decided.");
  return loadView(id);
}

async function resolveOrFail(id: string, input: Parameters<typeof storage.workerIdentityReview.resolve>[1]) {
  if (!(await storage.workerIdentityReview.resolve(id, input))) {
    throw new IdentityReviewError("This item was already closed by someone else. Nothing was changed.");
  }
}

function requirePostedWorker(item: WorkerIdentityReviewView): string {
  if (isHeldRow(item)) throw new IdentityReviewError("This row's hours were not posted yet. Resolve it for the employer instead.", 400);
  const workerId = workerIdOf(item);
  if (!workerId) throw new IdentityReviewError("This item has no worker to act on.", 400);
  return workerId;
}

function cleanNote(note: string | null | undefined): string | null {
  const n = (note ?? "").trim();
  return n || null;
}

export async function confirmIdentityReviewItem(id: string, userId: string | null, note?: string | null): Promise<void> {
  await runInTransaction(async () => {
    const item = await lockOpen(id);
    const workerId = requirePostedWorker(item);
    const p = provisionalOf(item);
    // For Scenario D "different person" items where the alias was deferred
    // until staff confirm, record the uploaded name as an alias on X now.
    if (item.scenario === "D" && p.recordAlias === false) {
      const up = uploadedOf(item.payload);
      if (up.given || up.family) {
        const worker = await storage.workers.getWorker(workerId);
        if (worker?.contactId) {
          await storage.contactNames.recordName({
            contactId: worker.contactId,
            given: up.given,
            family: up.family,
            kind: "alias",
            source: "upload",
            employerId: item.employerId ?? null,
          });
        }
      }
    }
    await resolveOrFail(id, { status: "confirmed", resolvedBy: userId, note: cleanNote(note), decision: "confirmed" });
  });
}

/** Confirm correct SSN through the shared SSN service (scenario A, B with or without a document). */
export async function confirmIdentityReviewSsn(id: string, userId: string | null, input: {
  reportedIdRowId: string;
  choice: "keep_actual" | "use_reported";
  note?: string | null;
  file?: { originalname: string; mimetype: string; size: number; buffer: Buffer };
}): Promise<void> {
  let documentFileId: string | null = null;
  let documentedNewSsn: string | null = null;

  if (input.choice === "use_reported" && input.file) {
    // Validate item, reported SSN row, and ownership BEFORE storing the file
    // so a refused attempt never leaves a stray attachment on the worker.
    const preItem = await loadView(id);
    if (preItem.status !== "open") {
      throw new IdentityReviewError("This item was already closed by someone else. Reload to see what was decided.");
    }
    const preWorkerId = requirePostedWorker(preItem);
    if (preItem.scenario !== "A" && preItem.scenario !== "B") {
      throw new IdentityReviewError("Confirm correct SSN applies to scenario A and B items only.", 400);
    }
    const sysIds = await storage.workerSsnIdentity.listSystemIds(preWorkerId);
    const reported = sysIds.find((r) => r.id === input.reportedIdRowId && systemWorkerIdTypeById(r.typeId)?.kind === "reported_unconfirmed");
    if (!reported) {
      throw new IdentityReviewError("This is not a Reported SSN (unconfirmed) of this worker.", 400);
    }
    if (!validateSSN(reported.value).valid) {
      throw new IdentityReviewError("A changed SSN must be a valid SSN.", 400);
    }
    const otherHolder = await storage.workers.getWorkerBySSN(reported.value);
    if (otherHolder && otherHolder.id !== preWorkerId) {
      throw new IdentityReviewError("This SSN belongs to another worker. Merge the workers instead of replacing the SSN.", 409);
    }
    const context = getEntityFileContext("worker");
    if (!context) throw new IdentityReviewError("Worker files are not available.", 500);
    if (!userId) throw new IdentityReviewError("Not authenticated.", 401);
    const saved = await uploadEntityAttachment({
      context,
      entityId: preWorkerId,
      file: input.file,
      uploadedBy: userId,
      typeId: SSN_DOCUMENT_FILE_TYPE.id,
      name: "SSN document (identity review)",
    });
    documentFileId = (saved as { id: string }).id;
    documentedNewSsn = reported.value;
  }

  await runInTransaction(async () => {
    const item = await lockOpen(id);
    const workerId = requirePostedWorker(item);
    if (item.scenario !== "A" && item.scenario !== "B") {
      throw new IdentityReviewError("Confirm correct SSN applies to scenario A and B items only.", 400);
    }
    if (input.choice === "use_reported" && documentFileId && documentedNewSsn) {
      await storage.workerSsnIdentity.replaceSsn({
        workerId,
        newSsn: documentedNewSsn,
        documentFileId,
        employerId: item.employerId ?? null,
        note: cleanNote(input.note),
      });
    } else {
      await storage.workerSsnIdentity.confirmCorrectSsn({
        workerId, reportedIdRowId: input.reportedIdRowId, choice: input.choice, note: cleanNote(input.note),
      });
    }
    await resolveOrFail(id, {
      status: input.choice === "keep_actual" ? "confirmed" : "changed",
      resolvedBy: userId, note: cleanNote(input.note),
      decision: input.choice === "keep_actual" ? "ssn_keep_actual" : "ssn_use_reported",
    });
  });
}

export type MoveTarget = { workerId: string } | { newWorker: true };

function moveRequest(item: WorkerIdentityReviewView, fromWorkerId: string, to: MoveTarget) {
  if (!item.wizardId || item.rowIndex === null || item.rowIndex === undefined) {
    throw new IdentityReviewError("This item does not name an upload row.", 400);
  }
  const up = uploadedOf(item.payload);
  return {
    wizardId: item.wizardId,
    rowIndex: item.rowIndex,
    fromWorkerId,
    to: "workerId" in to ? { workerId: to.workerId } : { newWorker: { given: up.given, family: up.family } },
  };
}

export async function previewIdentityReviewMove(id: string, to: MoveTarget): Promise<UploadHoursMovePreview> {
  const item = await loadView(id);
  if (item.status !== "open") throw new IdentityReviewError("This item is already closed.");
  const from = requirePostedWorker(item);
  if ("workerId" in to && to.workerId === from) throw new IdentityReviewError("Choose a different worker.", 400);
  return requireUploadBridge().previewUploadHoursMove(moveRequest(item, from, to));
}

/**
 * The row's birth date read with the BAO upload's own date rules (the review
 * payload is the raw uploaded row: two-digit years and Excel serials occur).
 */
async function uploadedBirthDate(payload: unknown): Promise<string | null> {
  const raw = payload && typeof payload === "object" ? (payload as Record<string, unknown>).dateOfBirth : null;
  if (raw === null || raw === undefined || raw === "") return null;
  return uploadBridge ? uploadBridge.normalizeUploadedDate(raw) : null;
}

/**
 * Remove the alias the upload saved on the original worker from this row
 * (same name, reported by the row's employer). Staff decided the row is a
 * different person, so the name is not one the worker is known by.
 */
async function removeRowAlias(item: WorkerIdentityReviewView, workerId: string): Promise<void> {
  const up = uploadedOf(item.payload);
  const rowName = normalizeName({ given: up.given, family: up.family });
  if (rowName.tokens.length === 0) return;
  const names = await storage.contactNames.listByWorker(workerId);
  for (const n of names) {
    if (n.kind !== "alias" || (n.employerId ?? null) !== (item.employerId ?? null)) continue;
    const alias = normalizeName({ given: n.given, middle: n.middle, family: n.family });
    if (alias.given === rowName.given && alias.family === rowName.family
      && alias.tokens.join(" ") === rowName.tokens.join(" ")) {
      await storage.contactNames.delete(n.id);
    }
  }
}

/**
 * Move the row's hours (balance-preview fingerprint required). For "Not the
 * same person" the destination is a new worker and the pair is recorded as
 * different people.
 */
export async function runIdentityReviewMove(id: string, userId: string | null, input: {
  to: MoveTarget; note: string; fingerprint: string; notSamePerson: boolean;
}): Promise<UploadHoursMoveResult> {
  const note = cleanNote(input.note);
  if (!note) throw new IdentityReviewError("A reason is required.", 400);
  if (input.notSamePerson && !("newWorker" in input.to)) {
    throw new IdentityReviewError("Not the same person moves the hours to a new worker.", 400);
  }
  return runInTransaction(async () => {
    const item = await lockOpen(id);
    const from = requirePostedWorker(item);
    if ("workerId" in input.to && input.to.workerId === from) throw new IdentityReviewError("Choose a different worker.", 400);
    // "Not the same person" must end in the same worker records as Stop and
    // resolve's "create new": the new worker carries the row's birth date,
    // and the row's name is not left as an alias on the original worker.
    const birthDate = input.notSamePerson ? await uploadedBirthDate(item.payload) : null;
    const result = await requireUploadBridge().runUploadHoursMove(moveRequest(item, from, input.to), {
      actorUserId: userId, note, expectedFingerprint: input.fingerprint,
      ...(birthDate ? {
        createWorker: async (name) => {
          const created = await storage.workers.createWorkerWithNameParts(name);
          await storage.workers.updateWorkerContactBirthDate(created.id, birthDate);
          return created;
        },
      } : {}),
    });
    if (input.notSamePerson) {
      await removeRowAlias(item, from);
      await storage.workerIdentityReview.recordNotDuplicate(from, result.toWorkerId, userId, note);
    }
    await resolveOrFail(id, {
      status: "changed", resolvedBy: userId, note,
      decision: input.notSamePerson ? "not_same_person" : "moved_hours",
      extra: { movedToWorkerId: result.toWorkerId },
    });
    return result;
  });
}

/**
 * Close the item after the merge wizard merged its worker with another.
 * Refuses unless a merge actually happened on the worker since the item
 * opened (the merge repoints the item to the kept worker).
 */
export async function recordIdentityReviewMerged(id: string, userId: string | null, note?: string | null): Promise<void> {
  await runInTransaction(async () => {
    const item = await lockOpen(id);
    const workerId = requirePostedWorker(item);
    if (!(await storage.workerIdentityReview.hasMergeSinceItem(workerId, id))) {
      throw new IdentityReviewError("No merge has been recorded for this worker since the item opened. Merge the workers first.", 400);
    }
    await resolveOrFail(id, { status: "changed", resolvedBy: userId, note: cleanNote(note), decision: "merged" });
  });
}

/**
 * Stopped upload (v1 held row): staff decide the row for the employer. The
 * decision is written into the upload exactly as the Verify step's own
 * staff submit writes it, so the upload can be submitted and processed.
 */
export async function resolveIdentityReviewUpload(id: string, userId: string | null, input: {
  decision: ResolveUploadDecision; workerId?: string | null; note?: string | null;
}): Promise<void> {
  // Candidates are re-scored outside the transaction (read-only, can be slow).
  const before = await loadView(id);
  const offered = new Set<string>(reviewItemCandidates(before).map((c) => c.workerId));
  const p0 = provisionalOf(before);
  for (const id of Array.isArray(p0.candidateIds) ? p0.candidateIds : []) if (typeof id === "string") offered.add(id);
  if (typeof p0.workerId === "string") offered.add(p0.workerId);
  if (input.decision !== "create_new") {
    for (const c of await candidatesFor(before, null)) offered.add(c.id);
  }
  await runInTransaction(async () => {
    const item = await lockOpen(id);
    if (!isHeldRow(item)) throw new IdentityReviewError("Only rows stopped on an upload are resolved for the employer.", 400);
    if (!item.wizardId || item.rowIndex === null || item.rowIndex === undefined) {
      throw new IdentityReviewError("This item does not name an upload row.", 400);
    }
    let workerId: string | null = null;
    if (input.decision === "use_existing" || input.decision === "ssn_changed") {
      workerId = input.workerId ?? null;
      if (!workerId || !offered.has(workerId)) throw new IdentityReviewError("Choose one of the matched workers shown for this row.", 400);
    }
    // Lock the upload: decisions for different rows are one JSON object, so
    // two resolutions on the same upload must not read-modify-write at once.
    await storage.workerIdentityReview.lockWizard(item.wizardId);
    const wizard = await storage.wizards.getById(item.wizardId);
    if (!wizard) throw new IdentityReviewError("The upload no longer exists.", 404);
    const data = (wizard.data as any) || {};
    const scan = (uploadBridge?.readScan ?? (() => null))(data);
    const row = scan?.rows.find((r: any) => r.rowIndex === item.rowIndex);
    if (!row) throw new IdentityReviewError("The upload was checked again and this row is no longer in its results. Ask the employer to re-run Verify Workers.");
    // Written in the Verify step's own decision shape (staff decision): a
    // new worker whose SSN already belongs to someone is created without it.
    const p = row.provisional;
    const result = input.decision === "create_new"
      ? { ...p, action: "create" as const, workerId: null, recordAlias: false, replaceSsn: false,
          createWithoutSsn: p.createWithoutSsn || !!row.ssnWorkerId }
      : input.decision === "ssn_changed"
        ? { ...p, action: "attach" as const, workerId, recordAlias: false, replaceSsn: false, createWithoutSsn: false,
            recordSystemId: p.recordSystemId ?? { kind: "reported_unconfirmed" as const } }
        : { ...p, action: "attach" as const, workerId, recordAlias: true, replaceSsn: false, createWithoutSsn: false };
    const decisions: Record<string, any> = { ...(uploadBridge?.readDecisions ?? (() => ({})))(data) };
    const nextScenario = input.decision === "ssn_changed" ? "B" : row.scenario;
    decisions[String(row.rowIndex)] = {
      kind: input.decision === "create_new" ? "create" : input.decision === "ssn_changed" ? "ssn_changed" : "attach",
      result,
      scenario: nextScenario,
      // Resolving the stopped row decides the worker only: a reported SSN
      // saved unconfirmed still opens an SSN review item at Process.
      openReview: (uploadBridge?.leavesSsnQuestion ?? (() => false))(result),
      reviewReason: (uploadBridge?.leavesSsnQuestion ?? (() => false))(result) ? (uploadBridge?.ssnQuestionReviewReason ?? ((_s: any, fb?: string) => fb))(nextScenario, row.reviewReason) : row.reviewReason,
      rowKey: row.rowKey,
      decidedBy: userId,
      byStaff: true,
      decidedAt: new Date().toISOString(),
    };
    const updated = await storage.wizards.mergeData(item.wizardId, { newWorkerDecisions: decisions, previewResults: null });
    if (!updated) throw new IdentityReviewError("The upload can no longer be changed (it is processing or was processed).");
    // Item 4: when staff choose "Different person" (create_new) for an
    // Incorrectly reported SSN mismatch, remove the Incorrectly reported SSN
    // entry from the first worker so it never matches them again.
    const mismatchWorkerId = typeof p0.incorrectlyReportedMismatchWorkerId === "string"
      ? p0.incorrectlyReportedMismatchWorkerId
      : (typeof row.incorrectlyReportedMismatchWorkerId === "string" ? row.incorrectlyReportedMismatchWorkerId : null);
    if (input.decision === "create_new" && mismatchWorkerId) {
      const payloadSsn = String((item.payload as Record<string, any> | null)?.ssn ?? "").replace(/\D/g, "");
      if (payloadSsn.length > 0 && payloadSsn.length <= 9) {
        await storage.workerSsnIdentity.removeSystemId({
          workerId: mismatchWorkerId,
          kind: "incorrectly_reported",
          value: payloadSsn.padStart(9, "0"),
        });
      }
    }
    await resolveOrFail(id, {
      status: input.decision === "use_existing" ? "confirmed" : "changed",
      resolvedBy: userId, note: cleanNote(input.note), decision: input.decision,
      ...(workerId ? { extra: { resolvedWorkerId: workerId } } : {}),
    });
  });
}

export async function listRecentSsnChanges(days: number): Promise<RecentSsnChange[]> {
  const rows = await storage.workerSsnIdentity.listRecentHistory(days);
  return rows.map((r) => ({
    id: r.id,
    workerId: r.workerId,
    workerName: r.workerDisplayName,
    workerSiriusId: r.workerSiriusId,
    oldSsnLast4: last4(r.oldSsn),
    newSsnLast4: last4(r.newSsn),
    employerName: r.employerName,
    changedByEmail: r.changedByEmail,
    changedAt: new Date(r.changedAt as any).toISOString(),
    reason: r.reason,
    note: r.note,
    documentName: r.documentFileName,
    documentUrl: r.documentStorageFileId ? `/api/files/${r.documentStorageFileId}/download` : null,
    checkedAt: r.checkedAt ? new Date(r.checkedAt as any).toISOString() : null,
    checkedByEmail: r.checkedByEmail,
  }));
}

export interface EmployerSsnChangeEligibility {
  eligible: boolean;
  employers: Array<{ id: string; name: string }>;
}

/**
 * Employers associated with this user (via `employer` permission and an
 * employer_contacts link) that have reported hours for `workerId`.
 */
export async function getEmployerSsnChangeEligibility(
  workerId: string,
  userId: string | null,
  userEmail: string | null | undefined,
): Promise<EmployerSsnChangeEligibility> {
  if (!userId || !userEmail) return { eligible: false, employers: [] };
  const hasEmployer = await storage.users.userHasPermission(userId, "employer");
  if (!hasEmployer) return { eligible: false, employers: [] };
  const contact = await storage.contacts.getContactByEmail(userEmail);
  if (!contact) return { eligible: false, employers: [] };
  const links = await storage.employerContacts.listByContactId(contact.id);
  const byEmployer = new Map<string, { id: string; name: string }>();
  for (const link of links) {
    if (link.employer?.isActive && !byEmployer.has(link.employerId)) {
      byEmployer.set(link.employerId, { id: link.employerId, name: link.employer.name });
    }
  }
  if (byEmployer.size === 0) return { eligible: false, employers: [] };
  const eligibleEmployers: Array<{ id: string; name: string }> = [];
  for (const emp of byEmployer.values()) {
    const reported = await storage.workerIdentityReview.workersReportedByEmployer(emp.id, [workerId]);
    if (reported.has(workerId)) eligibleEmployers.push(emp);
  }
  return { eligible: eligibleEmployers.length > 0, employers: eligibleEmployers };
}

export interface ReportEmployerSsnChangeInput {
  workerId: string;
  employerId: string;
  newSsn: string;
  userId: string | null;
  file?: { originalname: string; mimetype: string; size: number; buffer: Buffer };
}

export interface ReportEmployerSsnChangeResult {
  reviewItemId: string;
  reportedIdRowId: string;
  ssnLast4: string;
  documentAttached: boolean;
  documentFileId: string | null;
}

/**
 * Employer reports a worker's SSN change outside of an upload:
 * - Verifies the employer reports this worker
 * - Validates the new SSN and refuses conflicting ownership BEFORE saving any attachment
 * - Attaches optional SSN document to the worker (staff-only SSN document file type)
 * - Records Reported SSN (unconfirmed) (never replaces workers.ssn directly)
 * - Opens an "Employer reports this worker's SSN changed" review item
 */
export async function reportEmployerSsnChange(
  input: ReportEmployerSsnChangeInput,
): Promise<ReportEmployerSsnChangeResult> {
  const reported = await storage.workerIdentityReview.workersReportedByEmployer(input.employerId, [input.workerId]);
  if (!reported.has(input.workerId)) {
    throw new IdentityReviewError("You can only report an SSN change for a worker your employer reports.", 403);
  }

  // Validate SSN and refuse conflicting ownership BEFORE storing any file so a
  // refused attempt never leaves a stray attachment on the worker.
  const parsedSsn = await storage.workerSsnIdentity.checkSsnAvailableForReport(input.workerId, input.newSsn);
  const identities = await storage.workerIdentityReview.loadWorkerIdentities([input.workerId]);
  const ident = identities.get(input.workerId);

  let documentFileId: string | null = null;
  if (input.file) {
    const context = getEntityFileContext("worker");
    if (!context) throw new IdentityReviewError("Worker files are not available.", 500);
    if (!input.userId) throw new IdentityReviewError("Not authenticated.", 401);
    const saved = await uploadEntityAttachment({
      context,
      entityId: input.workerId,
      file: input.file,
      uploadedBy: input.userId,
      typeId: SSN_DOCUMENT_FILE_TYPE.id,
      name: "SSN document (employer SSN change report)",
    });
    documentFileId = (saved as { id: string }).id;
  }

  return runInTransaction(async () => {
    // Re-check inside the transaction so concurrent writes cannot violate ownership.
    await storage.workerSsnIdentity.checkSsnAvailableForReport(input.workerId, parsedSsn);
    const rec = await storage.workerSsnIdentity.recordSystemId({
      workerId: input.workerId,
      kind: "reported_unconfirmed",
      value: parsedSsn,
      data: {
        employerId: input.employerId,
        wizardId: null,
        rowIndex: null,
        source: EMPLOYER_SSN_CHANGE_REPORT_SOURCE,
      },
    });
    if (!rec.ok) {
      if (rec.reason === "held_by_other_worker") {
        throw new WorkerSsnIdentityError(
          "value_held_by_other_worker",
          "Another worker already holds this value as Reported SSN (unconfirmed). Contact the fund for assistance.",
          rec.heldByWorkerId,
        );
      }
      throw new WorkerSsnIdentityError("invalid_ssn", "Invalid SSN");
    }

    const reviewItemId = await storage.workerIdentityReview.createDirectItem({
      scenario: "B",
      employerId: input.employerId,
      workerId: input.workerId,
      payload: {
        firstName: ident?.given ?? null,
        lastName: ident?.family ?? null,
        ssn: parsedSsn,
        dateOfBirth: ident?.birthDate ?? null,
      },
      provisional: {
        action: "attach",
        workerId: input.workerId,
        reason: EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON,
        reviewReason: EMPLOYER_REPORTS_SSN_CHANGED_REVIEW_REASON,
        source: EMPLOYER_SSN_CHANGE_REPORT_SOURCE,
        documentAttached: !!documentFileId,
        documentFileId,
        reportedByUserId: input.userId,
        reportedIdRowId: rec.row.id,
        recordSystemId: { kind: "reported_unconfirmed" },
      },
    });

    return {
      reviewItemId,
      reportedIdRowId: rec.row.id,
      ssnLast4: parsedSsn.slice(-4),
      documentAttached: !!documentFileId,
      documentFileId,
    };
  });
}
