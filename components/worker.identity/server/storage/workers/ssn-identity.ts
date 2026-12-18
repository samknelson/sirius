import { and, eq, inArray, ne, sql } from "drizzle-orm";
import {
  entityFiles,
  workerIds,
  workerSsnHistory,
  workers,
  type WorkerId,
  type WorkerSsnHistory,
} from "@shared/schema";
import { parseSSN, validateSSN } from "@shared/utils/ssn";
import {
  EMPLOYER_SSN_CHANGE_REPORT_SOURCE,
  SYSTEM_WORKER_ID_TYPE_BY_KIND,
  SYSTEM_WORKER_ID_TYPES,
  altTaxIdSubtype,
  systemWorkerIdTypeById,
  type AltSsnKind,
  type SystemWorkerIdData,
} from "@shared/worker-identity";
import { ssnLookupDigits } from "../../../../worker.duplicates/server/services/worker-match";
import { getRequestContext } from "../../../../../server/middleware/request-context";
import { getClient, runInTransaction } from "../../../../../server/storage/transaction-context";
import { lockWorkerMatchIdentity, refreshWorkerMatchIndex } from "../../../../worker.duplicates/server/storage/workers/match-index";
import { closeNoValidSsnItemsForWorker } from "./identity-review";
import type { StorageLoggingConfig } from "../../../../../server/storage/middleware/logging";

export type { WorkerSsnHistory };

/**
 * A worker's SSN identity beyond `workers.ssn` (duplicate-workers v2,
 * sections 4 and 7): the four system id types (Reported SSN (unconfirmed),
 * Incorrectly reported SSN, Previous SSN, Alternate Tax ID) and
 * `worker_ssn_history`, plus the two staff operations that change which SSN
 * is the worker's actual one:
 *
 * - Confirm correct SSN — for a Reported SSN (unconfirmed): keep the actual
 *   SSN (the reported value becomes Incorrectly reported SSN), or use the
 *   reported value (it becomes the actual SSN; the old actual becomes
 *   Incorrectly reported SSN). No document: staff confirm a typo.
 * - Replace SSN — a documented change (scenario B): the old actual becomes
 *   Previous SSN. Requires an SSN document attached to the worker.
 *
 * Both refuse when the new SSN belongs to another worker (that is a
 * duplicate pair for the merge wizard), take the identity locks before
 * reading, write history and refresh the match index in ONE transaction.
 *
 * System id values are stored as nine digits. Full SSNs never reach a log:
 * the logging config below records ids and kinds only.
 */

export type WorkerSsnIdentityErrorCode =
  | "worker_not_found"
  | "not_reported_ssn"
  | "invalid_ssn"
  | "same_ssn"
  | "ssn_belongs_to_other_worker"
  | "value_held_by_other_worker"
  | "document_required";

export class WorkerSsnIdentityError extends Error {
  constructor(public readonly code: WorkerSsnIdentityErrorCode, message: string, public readonly otherWorkerId?: string) {
    super(message);
    this.name = "WorkerSsnIdentityError";
  }
}

export type RecordSystemIdResult =
  | { ok: true; row: WorkerId; created: boolean }
  /** The value is already held under this type by another worker (unique on type+value). */
  | { ok: false; reason: "held_by_other_worker"; heldByWorkerId: string }
  | { ok: false; reason: "invalid_value" };

export interface RecordSystemIdInput {
  workerId: string;
  kind: AltSsnKind;
  /** SSN-shaped value as reported (punctuation ignored). */
  value: string;
  data?: Omit<SystemWorkerIdData, "subtype" | "recordedAt">;
}

export type ConfirmCorrectSsnChoice = "keep_actual" | "use_reported";

export interface ConfirmCorrectSsnInput {
  workerId: string;
  /** The worker's Reported SSN (unconfirmed) row. */
  reportedIdRowId: string;
  choice: ConfirmCorrectSsnChoice;
  note?: string | null;
}

export interface ReplaceSsnInput {
  workerId: string;
  newSsn: string;
  /** entity_files id of the SSN card / SSA letter attached to this worker. */
  documentFileId: string;
  employerId?: string | null;
  note?: string | null;
}

export interface SsnChangeResult {
  workerId: string;
  /** The actual SSN changed (a history row was written). */
  ssnChanged: boolean;
  historyId: string | null;
}

export interface WorkerSsnHistoryEntry extends WorkerSsnHistory {
  workerDisplayName: string | null;
  workerSiriusId: string | null;
  changedByEmail: string | null;
  employerName: string | null;
  documentFileName: string | null;
  /** files.id of the attached document (for /api/files/:id/download). */
  documentStorageFileId: string | null;
  checkedByEmail: string | null;
}

export interface WorkerSsnIdentityStorage {
  /**
   * Store a system id value on a worker. Idempotent for the same worker;
   * never throws on the (type, value) unique key — the caller decides what
   * a value held by another worker means (v2: the row goes to review).
   */
  recordSystemId(input: RecordSystemIdInput): Promise<RecordSystemIdResult>;
  /**
   * Remove a system id value from a worker (e.g. when staff decide an
   * Incorrectly reported SSN belongs to a different person) and refresh the
   * match index in the same transaction. Returns true when a row was removed.
   */
  removeSystemId(input: { workerId: string; kind: AltSsnKind; value: string }): Promise<boolean>;
  /** System id rows of a worker. */
  listSystemIds(workerId: string): Promise<WorkerId[]>;
  /**
   * Validate a candidate SSN for an employer SSN-change report before saving
   * any attachment: requires a valid SSN different from the worker's current
   * SSN and not owned/held by another worker. Returns the 9-digit SSN.
   */
  checkSsnAvailableForReport(workerId: string, newSsn: string): Promise<string>;
  confirmCorrectSsn(input: ConfirmCorrectSsnInput): Promise<SsnChangeResult>;
  replaceSsn(input: ReplaceSsnInput): Promise<SsnChangeResult>;
  listHistoryByWorker(workerId: string): Promise<WorkerSsnHistoryEntry[]>;
  /** Changes in the last `days` days, newest first (Recent SSN changes). */
  listRecentHistory(days: number): Promise<WorkerSsnHistoryEntry[]>;
  /** Mark a change spot-checked. False when it does not exist. */
  markHistoryChecked(id: string): Promise<boolean>;
}

const SYSTEM_TYPE_IDS = SYSTEM_WORKER_ID_TYPES.map((t) => t.id);

function actorId(): string | null {
  return getRequestContext()?.userId ?? null;
}

/**
 * Write one actual-SSN change. Must run inside the transaction that changes
 * `workers.ssn`, after the identity locks. No-op when nothing changed.
 */
export async function insertWorkerSsnHistory(entry: {
  workerId: string;
  oldSsn: string | null;
  newSsn: string | null;
  reason: string;
  employerId?: string | null;
  documentFileId?: string | null;
  note?: string | null;
}): Promise<string | null> {
  if ((entry.oldSsn ?? null) === (entry.newSsn ?? null)) return null;
  const [row] = await getClient().insert(workerSsnHistory).values({
    workerId: entry.workerId,
    oldSsn: entry.oldSsn,
    newSsn: entry.newSsn,
    changedBy: actorId(),
    employerId: entry.employerId ?? null,
    documentFileId: entry.documentFileId ?? null,
    reason: entry.reason,
    note: entry.note ?? null,
  }).returning({ id: workerSsnHistory.id });
  // A valid actual SSN settles any "Worker has no valid SSN" review item.
  if (entry.newSsn && validateSSN(entry.newSsn).valid) {
    await closeNoValidSsnItemsForWorker(entry.workerId);
  }
  return row.id;
}

/** Insert a system id row; ON CONFLICT so a held value never aborts the caller's tx. */
async function insertSystemId(workerId: string, kind: AltSsnKind, digits: string, data: SystemWorkerIdData): Promise<RecordSystemIdResult> {
  const client = getClient();
  const typeId = SYSTEM_WORKER_ID_TYPE_BY_KIND[kind].id;
  const [created] = await client.insert(workerIds)
    .values({ workerId, typeId, value: digits, data })
    .onConflictDoNothing()
    .returning();
  if (created) return { ok: true, row: created, created: true };
  const [held] = await client.select().from(workerIds)
    .where(and(eq(workerIds.typeId, typeId), eq(workerIds.value, digits)));
  if (held && held.workerId === workerId) {
    if (data.source === EMPLOYER_SSN_CHANGE_REPORT_SOURCE) {
      const existingData = (held.data && typeof held.data === "object" ? held.data : {}) as SystemWorkerIdData;
      if (existingData.source !== EMPLOYER_SSN_CHANGE_REPORT_SOURCE) {
        const merged: SystemWorkerIdData = { ...existingData, ...data };
        const [updated] = await client.update(workerIds)
          .set({ data: merged })
          .where(eq(workerIds.id, held.id))
          .returning();
        if (updated) return { ok: true, row: updated, created: false };
      }
    }
    return { ok: true, row: held, created: false };
  }
  return { ok: false, reason: "held_by_other_worker", heldByWorkerId: held?.workerId ?? "" };
}

function systemData(kind: AltSsnKind, digits: string, extra: Omit<SystemWorkerIdData, "subtype" | "recordedAt"> = {}): SystemWorkerIdData {
  return {
    ...extra,
    ...(kind === "alt_tax_id" ? { subtype: altTaxIdSubtype(digits) } : {}),
    recordedAt: new Date().toISOString(),
  };
}

/** A valid nine-digit SSN, or a WorkerSsnIdentityError. */
function requireValidSsn(value: string): string {
  let parsed: string;
  try {
    parsed = parseSSN(value);
  } catch (e) {
    throw new WorkerSsnIdentityError("invalid_ssn", e instanceof Error ? e.message : "Invalid SSN");
  }
  const v = validateSSN(parsed);
  if (!v.valid) throw new WorkerSsnIdentityError("invalid_ssn", v.error || "Invalid SSN");
  return parsed;
}

/**
 * Refuse when `ssn` is another worker's actual SSN or Previous SSN: those
 * belong to that worker, so the two are a duplicate pair for the merge
 * wizard, not an SSN change.
 */
async function refuseOtherWorkersSsn(workerId: string, ssn: string): Promise<void> {
  const client = getClient();
  const [actual] = await client.select({ id: workers.id }).from(workers)
    .where(and(eq(workers.ssn, ssn), ne(workers.id, workerId)));
  if (actual) {
    throw new WorkerSsnIdentityError("ssn_belongs_to_other_worker",
      "This SSN belongs to another worker. Use the merge wizard if they are the same person.", actual.id);
  }
  const [previous] = await client.select({ workerId: workerIds.workerId }).from(workerIds)
    .where(and(eq(workerIds.typeId, SYSTEM_WORKER_ID_TYPE_BY_KIND.previous.id), eq(workerIds.value, ssn), ne(workerIds.workerId, workerId)));
  if (previous) {
    throw new WorkerSsnIdentityError("ssn_belongs_to_other_worker",
      "This SSN is another worker's previous SSN. Use the merge wizard if they are the same person.", previous.workerId);
  }
}

async function lockedWorker(workerId: string): Promise<{ id: string; ssn: string | null }> {
  await lockWorkerMatchIdentity([workerId]);
  const [w] = await getClient().select({ id: workers.id, ssn: workers.ssn }).from(workers).where(eq(workers.id, workerId));
  if (!w) throw new WorkerSsnIdentityError("worker_not_found", "Worker not found");
  return w;
}

function heldError(kind: AltSsnKind, result: RecordSystemIdResult): never {
  const other = result.ok ? undefined : (result as { heldByWorkerId?: string }).heldByWorkerId;
  throw new WorkerSsnIdentityError("value_held_by_other_worker",
    `Another worker already holds this value as ${SYSTEM_WORKER_ID_TYPE_BY_KIND[kind].name}. Review the two workers first.`, other);
}

const HISTORY_SELECT = sql`
  h.*, c.display_name AS "workerDisplayName", w.sirius_id AS "workerSiriusId",
  u.email AS "changedByEmail", e.name AS "employerName", f.file_name AS "documentFileName",
  ef.file_id AS "documentStorageFileId", cu.email AS "checkedByEmail"`;

function historyFrom() {
  return sql`
    FROM worker_ssn_history h
    LEFT JOIN workers w ON w.id = h.worker_id
    LEFT JOIN contacts c ON c.id = w.contact_id
    LEFT JOIN users u ON u.id = h.changed_by
    LEFT JOIN users cu ON cu.id = h.checked_by
    LEFT JOIN employers e ON e.id = h.employer_id
    LEFT JOIN entity_files ef ON ef.id = h.document_file_id
    LEFT JOIN files f ON f.id = ef.file_id`;
}

function mapHistory(r: any): WorkerSsnHistoryEntry {
  return {
    id: r.id,
    workerId: r.worker_id,
    oldSsn: r.old_ssn,
    newSsn: r.new_ssn,
    changedBy: r.changed_by,
    changedAt: r.changed_at,
    employerId: r.employer_id,
    documentFileId: r.document_file_id,
    reason: r.reason,
    note: r.note,
    checkedBy: r.checked_by,
    checkedAt: r.checked_at,
    workerDisplayName: r.workerDisplayName ?? null,
    workerSiriusId: r.workerSiriusId ?? null,
    changedByEmail: r.changedByEmail ?? null,
    employerName: r.employerName ?? null,
    documentFileName: r.documentFileName ?? null,
    documentStorageFileId: r.documentStorageFileId ?? null,
    checkedByEmail: r.checkedByEmail ?? null,
  };
}

export function createWorkerSsnIdentityStorage(): WorkerSsnIdentityStorage {
  return {
    async recordSystemId(input) {
      const digits = ssnLookupDigits(input.value);
      if (!digits) return { ok: false, reason: "invalid_value" };
      return insertSystemId(input.workerId, input.kind, digits, systemData(input.kind, digits, input.data));
    },

    async listSystemIds(workerId) {
      return getClient().select().from(workerIds)
        .where(and(eq(workerIds.workerId, workerId), inArray(workerIds.typeId, SYSTEM_TYPE_IDS)));
    },

    async checkSsnAvailableForReport(workerId, newSsn) {
      const parsed = requireValidSsn(newSsn);
      const client = getClient();
      const [w] = await client.select({ id: workers.id, ssn: workers.ssn }).from(workers).where(eq(workers.id, workerId));
      if (!w) throw new WorkerSsnIdentityError("worker_not_found", "Worker not found");
      if (w.ssn === parsed) throw new WorkerSsnIdentityError("same_ssn", "This is already the worker's SSN.");
      await refuseOtherWorkersSsn(workerId, parsed);
      const [reportedByOther] = await client.select({ workerId: workerIds.workerId }).from(workerIds)
        .where(and(
          eq(workerIds.typeId, SYSTEM_WORKER_ID_TYPE_BY_KIND.reported_unconfirmed.id),
          eq(workerIds.value, parsed),
          ne(workerIds.workerId, workerId),
        ));
      if (reportedByOther) {
        throw new WorkerSsnIdentityError(
          "value_held_by_other_worker",
          `Another worker already holds this value as ${SYSTEM_WORKER_ID_TYPE_BY_KIND.reported_unconfirmed.name}. Contact the fund for assistance.`,
          reportedByOther.workerId,
        );
      }
      return parsed;
    },

    async confirmCorrectSsn(input) {
      return runInTransaction(async () => {
        const client = getClient();
        const worker = await lockedWorker(input.workerId);
        const [reported] = await client.select().from(workerIds)
          .where(and(eq(workerIds.id, input.reportedIdRowId), eq(workerIds.workerId, input.workerId)))
          .for("update");
        if (!reported || systemWorkerIdTypeById(reported.typeId)?.kind !== "reported_unconfirmed") {
          throw new WorkerSsnIdentityError("not_reported_ssn", "This is not a Reported SSN (unconfirmed) of this worker.");
        }
        const reportedData = (reported.data ?? {}) as SystemWorkerIdData;
        const source = { ...reportedData, source: "confirm_correct_ssn" };

        if (input.choice === "keep_actual") {
          await client.delete(workerIds).where(eq(workerIds.id, reported.id));
          const moved = await insertSystemId(input.workerId, "incorrectly_reported", reported.value,
            systemData("incorrectly_reported", reported.value, source));
          if (!moved.ok) heldError("incorrectly_reported", moved);
          await refreshWorkerMatchIndex([input.workerId]);
          return { workerId: input.workerId, ssnChanged: false, historyId: null };
        }

        const newSsn = requireValidSsn(reported.value);
        if (worker.ssn === newSsn) throw new WorkerSsnIdentityError("same_ssn", "The reported SSN is already the worker's SSN.");
        await refuseOtherWorkersSsn(input.workerId, newSsn);
        await client.delete(workerIds).where(eq(workerIds.id, reported.id));
        await client.update(workers).set({ ssn: newSsn }).where(eq(workers.id, input.workerId));
        if (worker.ssn) {
          const oldDigits = ssnLookupDigits(worker.ssn);
          if (oldDigits) {
            const moved = await insertSystemId(input.workerId, "incorrectly_reported", oldDigits,
              systemData("incorrectly_reported", oldDigits, { source: "confirm_correct_ssn" }));
            if (!moved.ok) heldError("incorrectly_reported", moved);
          }
        }
        const historyId = await insertWorkerSsnHistory({
          workerId: input.workerId, oldSsn: worker.ssn, newSsn,
          reason: "confirmed_reported_ssn", employerId: reportedData.employerId ?? null, note: input.note,
        });
        await refreshWorkerMatchIndex([input.workerId]);
        return { workerId: input.workerId, ssnChanged: true, historyId };
      });
    },

    async replaceSsn(input) {
      if (!input.documentFileId) {
        throw new WorkerSsnIdentityError("document_required", "Replacing a worker's SSN requires an SSN document.");
      }
      const newSsn = requireValidSsn(input.newSsn);
      return runInTransaction(async () => {
        const client = getClient();
        const worker = await lockedWorker(input.workerId);
        const [doc] = await client.select({ id: entityFiles.id }).from(entityFiles)
          .where(and(eq(entityFiles.id, input.documentFileId), eq(entityFiles.contextId, "worker"), eq(entityFiles.entityId, input.workerId)));
        if (!doc) {
          throw new WorkerSsnIdentityError("document_required", "The SSN document must be a file attached to this worker.");
        }
        if (worker.ssn === newSsn) throw new WorkerSsnIdentityError("same_ssn", "This is already the worker's SSN.");
        await refuseOtherWorkersSsn(input.workerId, newSsn);
        // The new SSN may be waiting on this worker as a reported or
        // previous value: it is now the actual SSN, so drop those rows.
        await client.delete(workerIds).where(and(
          eq(workerIds.workerId, input.workerId),
          eq(workerIds.value, newSsn),
          inArray(workerIds.typeId, SYSTEM_TYPE_IDS),
        ));
        await client.update(workers).set({ ssn: newSsn }).where(eq(workers.id, input.workerId));
        if (worker.ssn) {
          const oldDigits = ssnLookupDigits(worker.ssn);
          if (oldDigits) {
            const moved = await insertSystemId(input.workerId, "previous", oldDigits,
              systemData("previous", oldDigits, { source: "ssn_replaced", employerId: input.employerId ?? null }));
            if (!moved.ok) heldError("previous", moved);
          }
        }
        const historyId = await insertWorkerSsnHistory({
          workerId: input.workerId, oldSsn: worker.ssn, newSsn, reason: "documented_change",
          employerId: input.employerId ?? null, documentFileId: input.documentFileId, note: input.note,
        });
        await refreshWorkerMatchIndex([input.workerId]);
        return { workerId: input.workerId, ssnChanged: true, historyId };
      });
    },

    async listHistoryByWorker(workerId) {
      const result = await getClient().execute(sql`
        SELECT ${HISTORY_SELECT} ${historyFrom()}
        WHERE h.worker_id = ${workerId}
        ORDER BY h.changed_at DESC, h.id`);
      return (result.rows as any[]).map(mapHistory);
    },

    async listRecentHistory(days) {
      const result = await getClient().execute(sql`
        SELECT ${HISTORY_SELECT} ${historyFrom()}
        WHERE h.changed_at >= now() - make_interval(days => ${Math.max(1, Math.floor(days))})
        ORDER BY h.changed_at DESC, h.id`);
      return (result.rows as any[]).map(mapHistory);
    },

    async markHistoryChecked(id) {
      const rows = await getClient().update(workerSsnHistory)
        .set({ checkedBy: actorId(), checkedAt: sql`now()` })
        .where(eq(workerSsnHistory.id, id))
        .returning({ id: workerSsnHistory.id });
      return rows.length > 0;
    },

    async removeSystemId(input) {
      const digits = ssnLookupDigits(input.value);
      if (!digits) return false;
      const typeId = SYSTEM_WORKER_ID_TYPE_BY_KIND[input.kind].id;
      return runInTransaction(async () => {
        await lockWorkerMatchIdentity([input.workerId]);
        const deleted = await getClient()
          .delete(workerIds)
          .where(and(
            eq(workerIds.workerId, input.workerId),
            eq(workerIds.typeId, typeId),
            eq(workerIds.value, digits),
          ))
          .returning({ id: workerIds.id });
        if (deleted.length === 0) return false;
        await refreshWorkerMatchIndex([input.workerId]);
        return true;
      });
    },
  };
}

/**
 * Audit entries name the worker, the id kind and the operation. Never an
 * SSN: arguments are replaced by ids and kinds.
 */
export const workerSsnIdentityLoggingConfig: StorageLoggingConfig<WorkerSsnIdentityStorage> = {
  module: "workers.ssn-identity",
  table: "worker_ids",
  hostTable: "workers",
  methods: {
    recordSystemId: {
      enabled: true,
      metadataEntityId: (_args, result) => ((result as RecordSystemIdResult)?.ok ? (result as any).row.id : undefined),
      getEntityId: (args, result) => ((result as RecordSystemIdResult)?.ok ? (result as any).row.id : args[0]?.workerId),
      getHostEntityId: (args) => args[0]?.workerId,
      logArgs: (args) => [{ workerId: args[0]?.workerId, kind: args[0]?.kind, employerId: args[0]?.data?.employerId ?? null,
        wizardId: args[0]?.data?.wizardId ?? null, rowIndex: args[0]?.data?.rowIndex ?? null }],
      getDescription: (args, result) => {
        const name = SYSTEM_WORKER_ID_TYPE_BY_KIND[args[0]?.kind as AltSsnKind]?.name ?? "system ID";
        const r = result as RecordSystemIdResult | undefined;
        if (!r?.ok) return `${name} not recorded (${r?.reason ?? "refused"})`;
        return r.created ? `Recorded ${name}` : `${name} already on file`;
      },
    },
    confirmCorrectSsn: {
      enabled: true,
      metadataMode: "none",
      getEntityId: (args) => args[0]?.reportedIdRowId,
      getHostEntityId: (args) => args[0]?.workerId,
      logArgs: (args) => [{ workerId: args[0]?.workerId, reportedIdRowId: args[0]?.reportedIdRowId, choice: args[0]?.choice }],
      getDescription: (args) => args[0]?.choice === "use_reported"
        ? "Confirmed the reported SSN is correct: it is now the worker's SSN; the old SSN is kept as Incorrectly reported SSN"
        : "Confirmed the worker's SSN is correct: the reported SSN is kept as Incorrectly reported SSN",
    },
    replaceSsn: {
      enabled: true,
      metadataMode: "none",
      getEntityId: (args) => args[0]?.workerId,
      getHostEntityId: (args) => args[0]?.workerId,
      logArgs: (args) => [{ workerId: args[0]?.workerId, documentFileId: args[0]?.documentFileId, employerId: args[0]?.employerId ?? null }],
      getDescription: () => "Replaced the worker's SSN with a documented change; the old SSN is kept as Previous SSN",
    },
    markHistoryChecked: {
      enabled: true,
      table: "worker_ssn_history",
      getEntityId: (args) => args[0] as string,
      logArgs: (args) => [{ id: args[0] }],
      getDescription: () => "Marked an SSN change as checked",
    },
    removeSystemId: {
      enabled: true,
      metadataMode: "none",
      getEntityId: (args) => args[0]?.workerId,
      getHostEntityId: (args) => args[0]?.workerId,
      logArgs: (args) => [{ workerId: args[0]?.workerId, kind: args[0]?.kind }],
      getDescription: (args, result) => {
        const name = SYSTEM_WORKER_ID_TYPE_BY_KIND[args[0]?.kind as AltSsnKind]?.name ?? "system ID";
        return result ? `Removed ${name}` : `${name} was not on file`;
      },
    },
  },
};
