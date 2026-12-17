import { defineStorage } from "../registry";
import { and, asc, count, desc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { asyncTasks, type AsyncTaskRecord, type AsyncTaskStatus } from "@shared/schema/system/async-tasks-schema";
import { processes } from "@shared/schema/system/processes-schema";
import { PROCESS_STALE_MS } from "@shared/processes";
import {
  asyncTaskHistoryQuerySchema,
  computeAsyncTaskPercent,
  type AsyncTaskHistoryPage,
  type AsyncTaskHistoryQuery,
  type AsyncTaskView,
} from "@shared/async-tasks";
import { getClient, runOutsideTransaction } from "../transaction-context";

export interface CreateAsyncTaskInput {
  id: string;
  processId: string;
  kind: string;
  title: string;
  entityType?: string | null;
  entityId?: string | null;
  createdByUserId?: string | null;
  totalCount?: number | null;
  completeCount?: number;
  errorCount?: number;
  statusNote?: string | null;
  startedAt?: Date;
}

export interface UpdateAsyncTaskProgressInput {
  totalCount?: number | null;
  completeCount?: number;
  errorCount?: number;
  statusNote?: string | null;
}

export interface CompleteAsyncTaskInput extends UpdateAsyncTaskProgressInput {
  status: "complete" | "error" | "canceled";
  completedAt?: Date;
}

interface JoinedRow {
  task: AsyncTaskRecord;
  processName: string | null;
}

function toView(row: JoinedRow): AsyncTaskView {
  const { task, processName } = row;
  return {
    id: task.id,
    processId: task.processId,
    processName,
    kind: task.kind,
    title: task.title,
    entityType: task.entityType,
    entityId: task.entityId,
    createdByUserId: task.createdByUserId,
    totalCount: task.totalCount,
    completeCount: task.completeCount,
    errorCount: task.errorCount,
    percentComplete: computeAsyncTaskPercent(task.completeCount, task.totalCount, task.status),
    startedAt: task.startedAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    statusNote: task.statusNote,
    status: task.status,
    cancelRequested: task.cancelRequested,
  };
}

function clampNonNegativeInt(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  return Math.max(0, Math.trunc(value));
}

/** Operational task telemetry: deliberately no audit-logging wrapper or record metadata. */
export function createAsyncTasksStorage() {
  return {
    async create(input: CreateAsyncTaskInput): Promise<AsyncTaskView> {
      const now = input.startedAt ?? new Date();
      return runOutsideTransaction(async () => {
        const [task] = await getClient()
          .insert(asyncTasks)
          .values({
            id: input.id,
            processId: input.processId,
            kind: input.kind,
            title: input.title,
            entityType: input.entityType ?? null,
            entityId: input.entityId ?? null,
            createdByUserId: input.createdByUserId ?? null,
            totalCount: input.totalCount ?? null,
            completeCount: clampNonNegativeInt(input.completeCount) ?? 0,
            errorCount: clampNonNegativeInt(input.errorCount) ?? 0,
            startedAt: now,
            updatedAt: now,
            completedAt: null,
            statusNote: input.statusNote ?? null,
            status: "running",
            cancelRequested: false,
          })
          .returning();
        const [proc] = await getClient()
          .select({ name: processes.name })
          .from(processes)
          .where(eq(processes.id, input.processId))
          .limit(1);
        return toView({ task, processName: proc?.name ?? null });
      });
    },

    async updateProgress(id: string, patch: UpdateAsyncTaskProgressInput): Promise<boolean> {
      return runOutsideTransaction(async () => {
        const set: Partial<typeof asyncTasks.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (patch.totalCount !== undefined) {
          set.totalCount = patch.totalCount === null ? null : Math.max(0, Math.trunc(patch.totalCount));
        }
        if (patch.completeCount !== undefined) {
          set.completeCount = clampNonNegativeInt(patch.completeCount);
        }
        if (patch.errorCount !== undefined) {
          set.errorCount = clampNonNegativeInt(patch.errorCount);
        }
        if (patch.statusNote !== undefined) {
          set.statusNote = patch.statusNote;
        }
        const rows = await getClient()
          .update(asyncTasks)
          .set(set)
          .where(and(eq(asyncTasks.id, id), eq(asyncTasks.status, "running")))
          .returning({ id: asyncTasks.id });
        return rows.length > 0;
      });
    },

    async heartbeat(id: string): Promise<boolean> {
      return runOutsideTransaction(async () => {
        const rows = await getClient()
          .update(asyncTasks)
          .set({ updatedAt: new Date() })
          .where(and(eq(asyncTasks.id, id), eq(asyncTasks.status, "running")))
          .returning({ id: asyncTasks.id });
        return rows.length > 0;
      });
    },

    async complete(id: string, patch: CompleteAsyncTaskInput): Promise<AsyncTaskRecord | undefined> {
      const completedAt = patch.completedAt ?? new Date();
      return runOutsideTransaction(async () => {
        const set: Partial<typeof asyncTasks.$inferInsert> = {
          status: patch.status,
          completedAt,
          updatedAt: completedAt,
        };
        if (patch.totalCount !== undefined) {
          set.totalCount = patch.totalCount === null ? null : Math.max(0, Math.trunc(patch.totalCount));
        }
        if (patch.completeCount !== undefined) {
          set.completeCount = clampNonNegativeInt(patch.completeCount);
        }
        if (patch.errorCount !== undefined) {
          set.errorCount = clampNonNegativeInt(patch.errorCount);
        }
        if (patch.statusNote !== undefined) {
          set.statusNote = patch.statusNote;
        }
        const [row] = await getClient()
          .update(asyncTasks)
          .set(set)
          .where(and(eq(asyncTasks.id, id), eq(asyncTasks.status, "running")))
          .returning();
        return row;
      });
    },

    async requestCancel(id: string): Promise<AsyncTaskView | null> {
      return runOutsideTransaction(async () => {
        const [task] = await getClient()
          .update(asyncTasks)
          .set({ cancelRequested: true, updatedAt: new Date() })
          .where(and(eq(asyncTasks.id, id), eq(asyncTasks.status, "running")))
          .returning();
        if (!task) return null;
        let processName: string | null = null;
        if (task.processId) {
          const [proc] = await getClient()
            .select({ name: processes.name })
            .from(processes)
            .where(eq(processes.id, task.processId))
            .limit(1);
          processName = proc?.name ?? null;
        }
        return toView({ task, processName });
      });
    },

    async isCancelRequested(id: string): Promise<{ cancelRequested: boolean; status: AsyncTaskStatus } | null> {
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .select({ cancelRequested: asyncTasks.cancelRequested, status: asyncTasks.status })
          .from(asyncTasks)
          .where(eq(asyncTasks.id, id))
          .limit(1);
        return row ?? null;
      });
    },

    async get(id: string): Promise<AsyncTaskView | null> {
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .select({ task: asyncTasks, processName: processes.name })
          .from(asyncTasks)
          .leftJoin(processes, eq(asyncTasks.processId, processes.id))
          .where(eq(asyncTasks.id, id))
          .limit(1);
        return row ? toView(row) : null;
      });
    },

    async getLatestByEntity(entityType: string, entityId: string): Promise<AsyncTaskView | null> {
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .select({ task: asyncTasks, processName: processes.name })
          .from(asyncTasks)
          .leftJoin(processes, eq(asyncTasks.processId, processes.id))
          .where(and(eq(asyncTasks.entityType, entityType), eq(asyncTasks.entityId, entityId)))
          .orderBy(desc(asyncTasks.startedAt), desc(asyncTasks.id))
          .limit(1);
        return row ? toView(row) : null;
      });
    },

    async listRunning(): Promise<AsyncTaskView[]> {
      return runOutsideTransaction(async () => {
        const rows = await getClient()
          .select({ task: asyncTasks, processName: processes.name })
          .from(asyncTasks)
          .leftJoin(processes, eq(asyncTasks.processId, processes.id))
          .where(and(isNull(asyncTasks.completedAt), eq(asyncTasks.status, "running")))
          .orderBy(desc(asyncTasks.startedAt), desc(asyncTasks.id));
        return rows.map(toView);
      });
    },

    async listHistory(rawQuery: Partial<AsyncTaskHistoryQuery> = {}): Promise<AsyncTaskHistoryPage> {
      const { page, pageSize, status, kind } = asyncTaskHistoryQuerySchema.parse(rawQuery);
      return runOutsideTransaction(async () => {
        const conditions = [isNotNull(asyncTasks.completedAt)];
        if (status) conditions.push(eq(asyncTasks.status, status));
        if (kind) conditions.push(eq(asyncTasks.kind, kind));
        const whereClause = and(...conditions);

        const [{ total }] = await getClient()
          .select({ total: count() })
          .from(asyncTasks)
          .where(whereClause);

        const rows = await getClient()
          .select({ task: asyncTasks, processName: processes.name })
          .from(asyncTasks)
          .leftJoin(processes, eq(asyncTasks.processId, processes.id))
          .where(whereClause)
          .orderBy(desc(asyncTasks.completedAt), desc(asyncTasks.id))
          .limit(pageSize)
          .offset((page - 1) * pageSize);

        return {
          entries: rows.map(toView),
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        };
      });
    },

    async reconcileOrphaned(now = new Date(), staleMs = PROCESS_STALE_MS): Promise<number> {
      const cutoff = new Date(now.getTime() - staleMs);
      return runOutsideTransaction(async () => {
        const orphaned = await getClient()
          .select({ id: asyncTasks.id })
          .from(asyncTasks)
          .leftJoin(processes, eq(asyncTasks.processId, processes.id))
          .where(
            and(
              isNull(asyncTasks.completedAt),
              eq(asyncTasks.status, "running"),
              or(
                isNotNull(processes.endedTs),
                and(
                  isNull(asyncTasks.processId),
                  lt(asyncTasks.updatedAt, cutoff),
                ),
                and(
                  lt(processes.updatedTs, cutoff),
                  lt(asyncTasks.updatedAt, cutoff),
                ),
              ),
            ),
          );

        if (orphaned.length === 0) return 0;

        let reconciled = 0;
        for (const { id } of orphaned) {
          const updated = await getClient()
            .update(asyncTasks)
            .set({
              status: "error",
              completedAt: now,
              updatedAt: now,
              statusNote: sql`CASE
                WHEN ${asyncTasks.statusNote} IS NULL OR ${asyncTasks.statusNote} = ''
                  THEN 'Owning process stopped unexpectedly'
                ELSE ${asyncTasks.statusNote} || ' — Owning process stopped unexpectedly'
              END`,
            })
            .where(and(eq(asyncTasks.id, id), eq(asyncTasks.status, "running")))
            .returning({ id: asyncTasks.id });
          if (updated.length > 0) reconciled++;
        }
        return reconciled;
      });
    },

    async countExpired(cutoff: Date): Promise<number> {
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .select({ total: count() })
          .from(asyncTasks)
          .where(and(isNotNull(asyncTasks.completedAt), lt(asyncTasks.completedAt, cutoff)));
        return row.total;
      });
    },

    async getExpiredIds(cutoff: Date, limit: number): Promise<string[]> {
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
        throw new Error("Invalid async task cleanup limit");
      }
      return runOutsideTransaction(async () => {
        const rows = await getClient()
          .select({ id: asyncTasks.id })
          .from(asyncTasks)
          .where(and(isNotNull(asyncTasks.completedAt), lt(asyncTasks.completedAt, cutoff)))
          .orderBy(asc(asyncTasks.completedAt), asc(asyncTasks.id))
          .limit(limit);
        return rows.map((row) => row.id);
      });
    },

    async deleteExpired(id: string, cutoff: Date): Promise<boolean> {
      return runOutsideTransaction(async () => {
        const rows = await getClient()
          .delete(asyncTasks)
          .where(
            and(
              eq(asyncTasks.id, id),
              isNotNull(asyncTasks.completedAt),
              lt(asyncTasks.completedAt, cutoff),
            ),
          )
          .returning({ id: asyncTasks.id });
        return rows.length > 0;
      });
    },
  };
}

export type AsyncTasksStorage = ReturnType<typeof createAsyncTasksStorage>;

export const asyncTasksStorage = defineStorage({
  name: "asyncTasks",
  build: () => createAsyncTasksStorage(),
});
