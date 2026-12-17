import { defineStorage } from "../registry";
import { createNoopValidator } from "../utils/validation";
import { getClient, runOutsideTransaction } from "../transaction-context";
import {
  cronScheduleState,
  jobRuns,
  processes,
  users,
  type InsertJobRun,
  type JobRun,
  type JobRunStatus,
} from "@shared/schema";
import { PROCESS_STALE_MS } from "@shared/processes";
import {
  computeJobRunPercent,
  jobRunHistoryQuerySchema,
  type JobRunHistoryPage,
  type JobRunHistoryQuery,
  type JobRunScopeFilters,
  type JobRunTerminalStatus,
  type JobRunView,
} from "@shared/job-runs";
import { and, asc, count, desc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

export const validate = createNoopValidator<InsertJobRun, JobRun>();

export type JobRunWithUser = JobRun & {
  userFirstName?: string | null;
  userLastName?: string | null;
  userEmail?: string | null;
};

export interface CreateJobRunInput {
  id?: string;
  processId?: string | null;
  kind: string;
  title: string;
  entityType?: string | null;
  entityId?: string | null;
  configurationId?: string | null;
  pluginKind?: string | null;
  pluginId?: string | null;
  operation?: string | null;
  status?: JobRunStatus;
  mode?: string;
  output?: string | null;
  error?: string | null;
  statusNote?: string | null;
  totalCount?: number | null;
  completeCount?: number;
  errorCount?: number;
  cancelRequested?: boolean;
  triggeredBy?: string | null;
  startedAt?: Date;
  updatedAt?: Date;
  completedAt?: Date | null;
}

export interface UpdateJobRunProgressInput {
  totalCount?: number | null;
  completeCount?: number;
  errorCount?: number;
  statusNote?: string | null;
}

export interface CompleteJobRunInput extends UpdateJobRunProgressInput {
  status: JobRunTerminalStatus;
  output?: string | null;
  error?: string | null;
  completedAt?: Date;
}

function clampNonNegativeInt(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  return Math.max(0, Math.trunc(value));
}

const withUser = {
  id: jobRuns.id,
  processId: jobRuns.processId,
  kind: jobRuns.kind,
  title: jobRuns.title,
  entityType: jobRuns.entityType,
  entityId: jobRuns.entityId,
  configurationId: jobRuns.configurationId,
  pluginKind: jobRuns.pluginKind,
  pluginId: jobRuns.pluginId,
  operation: jobRuns.operation,
  status: jobRuns.status,
  mode: jobRuns.mode,
  output: jobRuns.output,
  error: jobRuns.error,
  statusNote: jobRuns.statusNote,
  totalCount: jobRuns.totalCount,
  completeCount: jobRuns.completeCount,
  errorCount: jobRuns.errorCount,
  cancelRequested: jobRuns.cancelRequested,
  startedAt: jobRuns.startedAt,
  updatedAt: jobRuns.updatedAt,
  completedAt: jobRuns.completedAt,
  triggeredBy: jobRuns.triggeredBy,
  userFirstName: users.firstName,
  userLastName: users.lastName,
  userEmail: users.email,
};

interface JoinedViewRow {
  run: JobRun;
  processName: string | null;
  userFirstName: string | null;
  userLastName: string | null;
  userEmail: string | null;
}

function toView(row: JoinedViewRow): JobRunView {
  const { run, processName, userFirstName, userLastName, userEmail } = row;
  return {
    id: run.id,
    processId: run.processId,
    processName,
    kind: run.kind,
    title: run.title,
    entityType: run.entityType,
    entityId: run.entityId,
    configurationId: run.configurationId,
    pluginKind: run.pluginKind,
    pluginId: run.pluginId,
    operation: run.operation,
    mode: run.mode,
    status: run.status,
    output: run.output,
    error: run.error,
    statusNote: run.statusNote,
    totalCount: run.totalCount,
    completeCount: run.completeCount,
    errorCount: run.errorCount,
    percentComplete: computeJobRunPercent(run.completeCount, run.totalCount, run.status),
    cancelRequested: run.cancelRequested,
    triggeredBy: run.triggeredBy,
    userFirstName,
    userLastName,
    userEmail,
    startedAt: run.startedAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
    completedAt: run.completedAt ? run.completedAt.toISOString() : null,
  };
}

/** Operational job-run telemetry: deliberately no audit-logging wrapper or record metadata. */
export function createJobRunStorage() {
  return {
    async list(filters?: {
      configurationId?: string;
      pluginKind?: string;
      pluginId?: string;
      status?: string;
      limit?: number;
      offset?: number;
      summaryOnly?: boolean;
    }): Promise<JobRunWithUser[]> {
      const conditions = [];
      if (filters?.configurationId) conditions.push(eq(jobRuns.configurationId, filters.configurationId));
      if (filters?.pluginKind) conditions.push(eq(jobRuns.pluginKind, filters.pluginKind));
      if (filters?.pluginId) conditions.push(eq(jobRuns.pluginId, filters.pluginId));
      if (filters?.status) conditions.push(eq(jobRuns.status, filters.status as JobRunStatus));

      const query = getClient()
        .select(filters?.summaryOnly ? {
          ...withUser,
          // Scheduler output starts with timing fields before the potentially
          // huge summary. Extract only that header for list views.
          output: sql<string | null>`json_build_object('executionTimeSec',
            substring(${jobRuns.output} from
              '^[[:space:]]*[{][[:space:]]*"executionTimeMs"[[:space:]]*:[[:space:]]*[0-9]+[[:space:]]*,[[:space:]]*"executionTimeSec"[[:space:]]*:[[:space:]]*"([0-9]+[.][0-9]+)"'
            ))::text`,
          error: sql<string | null>`left(${jobRuns.error}, 500)`,
        } : withUser)
        .from(jobRuns)
        .leftJoin(users, eq(jobRuns.triggeredBy, users.id))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(jobRuns.startedAt), desc(jobRuns.id))
        .$dynamic();
      if (filters?.limit !== undefined) query.limit(filters.limit);
      if (filters?.offset !== undefined) query.offset(filters.offset);
      return query;
    },

    async getById(id: string): Promise<JobRunWithUser | undefined> {
      const [run] = await getClient()
        .select(withUser)
        .from(jobRuns)
        .leftJoin(users, eq(jobRuns.triggeredBy, users.id))
        .where(eq(jobRuns.id, id));
      return run;
    },

    async get(id: string): Promise<JobRunView | null> {
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .select({
            run: jobRuns,
            processName: processes.name,
            userFirstName: users.firstName,
            userLastName: users.lastName,
            userEmail: users.email,
          })
          .from(jobRuns)
          .leftJoin(processes, eq(jobRuns.processId, processes.id))
          .leftJoin(users, eq(jobRuns.triggeredBy, users.id))
          .where(eq(jobRuns.id, id))
          .limit(1);
        return row ? toView(row) : null;
      });
    },

    async getLatestByEntity(entityType: string, entityId: string): Promise<JobRunView | null> {
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .select({
            run: jobRuns,
            processName: processes.name,
            userFirstName: users.firstName,
            userLastName: users.lastName,
            userEmail: users.email,
          })
          .from(jobRuns)
          .leftJoin(processes, eq(jobRuns.processId, processes.id))
          .leftJoin(users, eq(jobRuns.triggeredBy, users.id))
          .where(and(eq(jobRuns.entityType, entityType), eq(jobRuns.entityId, entityId)))
          .orderBy(desc(jobRuns.startedAt), desc(jobRuns.id))
          .limit(1);
        return row ? toView(row) : null;
      });
    },

    async getLatestByConfigurationId(configurationId: string): Promise<JobRunWithUser | undefined> {
      const [run] = await getClient()
        .select(withUser)
        .from(jobRuns)
        .leftJoin(users, eq(jobRuns.triggeredBy, users.id))
        .where(eq(jobRuns.configurationId, configurationId))
        .orderBy(desc(jobRuns.startedAt), desc(jobRuns.id))
        .limit(1);
      return run;
    },

    // Display-only history: legacy rows may have no configuration ID,
    // but still belong to the plugin's timeline. Never use this for dueness.
    async getLatestByPlugin(pluginKind: string, pluginId: string): Promise<JobRunWithUser | undefined> {
      const [run] = await getClient()
        .select(withUser)
        .from(jobRuns)
        .leftJoin(users, eq(jobRuns.triggeredBy, users.id))
        .where(and(eq(jobRuns.pluginKind, pluginKind), eq(jobRuns.pluginId, pluginId)))
        .orderBy(desc(jobRuns.startedAt), desc(jobRuns.id))
        .limit(1);
      return run;
    },

    // Authoritative cron watermark stored separately from disposable run history.
    async getCronLastLiveSuccessAt(configurationId: string): Promise<Date | null> {
      const [row] = await getClient()
        .select({ lastLiveSuccessAt: cronScheduleState.lastLiveSuccessAt })
        .from(cronScheduleState)
        .where(eq(cronScheduleState.configurationId, configurationId))
        .limit(1);
      return row?.lastLiveSuccessAt ?? null;
    },

    async recordCronLiveSuccess(configurationId: string, startedAt: Date, owner?: PoolClient): Promise<void> {
      const now = new Date();
      const executor = owner ? drizzle(owner) : getClient();
      await executor
        .insert(cronScheduleState)
        .values({
          configurationId,
          lastLiveSuccessAt: startedAt,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: cronScheduleState.configurationId,
          set: {
            lastLiveSuccessAt: sql`GREATEST(${cronScheduleState.lastLiveSuccessAt}, EXCLUDED.last_live_success_at)`,
            updatedAt: now,
          },
        });
    },

    async create(input: CreateJobRunInput, owner?: PoolClient): Promise<JobRun> {
      const now = input.startedAt ?? new Date();
      const values: InsertJobRun = {
        ...(input.id ? { id: input.id } : {}),
        processId: input.processId ?? null,
        kind: input.kind,
        title: input.title,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        configurationId: input.configurationId ?? null,
        pluginKind: input.pluginKind ?? null,
        pluginId: input.pluginId ?? null,
        operation: input.operation ?? null,
        status: input.status ?? "running",
        mode: input.mode ?? "live",
        output: input.output ?? null,
        error: input.error ?? null,
        statusNote: input.statusNote ?? null,
        totalCount: input.totalCount ?? null,
        completeCount: clampNonNegativeInt(input.completeCount) ?? 0,
        errorCount: clampNonNegativeInt(input.errorCount) ?? 0,
        cancelRequested: input.cancelRequested ?? false,
        triggeredBy: input.triggeredBy ?? null,
        startedAt: now,
        updatedAt: input.updatedAt ?? now,
        completedAt: input.completedAt ?? null,
      };
      validate.validateOrThrow(values);
      if (owner) {
        const [run] = await drizzle(owner).insert(jobRuns).values(values).returning();
        return run;
      }
      return runOutsideTransaction(async () => {
        const [run] = await getClient().insert(jobRuns).values(values).returning();
        return run;
      });
    },

    async update(id: string, updates: Partial<InsertJobRun>, owner?: PoolClient): Promise<JobRun | undefined> {
      const set: Partial<InsertJobRun> = {
        updatedAt: new Date(),
        ...updates,
      };
      if (owner) {
        const [run] = await drizzle(owner)
          .update(jobRuns)
          .set(set)
          .where(and(eq(jobRuns.id, id), eq(jobRuns.status, "running")))
          .returning();
        return run;
      }
      return runOutsideTransaction(async () => {
        const [run] = await getClient()
          .update(jobRuns)
          .set(set)
          .where(eq(jobRuns.id, id))
          .returning();
        return run;
      });
    },

    async updateProgress(id: string, patch: UpdateJobRunProgressInput): Promise<boolean> {
      return runOutsideTransaction(async () => {
        const set: Partial<InsertJobRun> = {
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
          .update(jobRuns)
          .set(set)
          .where(and(eq(jobRuns.id, id), eq(jobRuns.status, "running")))
          .returning({ id: jobRuns.id });
        return rows.length > 0;
      });
    },

    async heartbeat(id: string): Promise<boolean> {
      return runOutsideTransaction(async () => {
        const rows = await getClient()
          .update(jobRuns)
          .set({ updatedAt: new Date() })
          .where(and(eq(jobRuns.id, id), eq(jobRuns.status, "running")))
          .returning({ id: jobRuns.id });
        return rows.length > 0;
      });
    },

    async complete(id: string, patch: CompleteJobRunInput, owner?: PoolClient): Promise<JobRun | undefined> {
      const completedAt = patch.completedAt ?? new Date();
      const set: Partial<InsertJobRun> = {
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
      if (patch.output !== undefined) {
        set.output = patch.output;
      }
      if (patch.error !== undefined) {
        set.error = patch.error;
      }
      if (owner) {
        const [row] = await drizzle(owner)
          .update(jobRuns)
          .set(set)
          .where(and(eq(jobRuns.id, id), eq(jobRuns.status, "running")))
          .returning();
        return row;
      }
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .update(jobRuns)
          .set(set)
          .where(and(eq(jobRuns.id, id), eq(jobRuns.status, "running")))
          .returning();
        return row;
      });
    },

    async requestCancel(id: string): Promise<JobRunView | null> {
      return runOutsideTransaction(async () => {
        const [run] = await getClient()
          .update(jobRuns)
          .set({ cancelRequested: true, updatedAt: new Date() })
          .where(and(eq(jobRuns.id, id), eq(jobRuns.status, "running")))
          .returning();
        if (!run) return null;
        return this.get(run.id);
      });
    },

    async isCancelRequested(id: string): Promise<{ cancelRequested: boolean; status: JobRunStatus } | null> {
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .select({ cancelRequested: jobRuns.cancelRequested, status: jobRuns.status })
          .from(jobRuns)
          .where(eq(jobRuns.id, id))
          .limit(1);
        return row ?? null;
      });
    },

    async listRunning(filters: JobRunScopeFilters = {}): Promise<JobRunView[]> {
      return runOutsideTransaction(async () => {
        const conditions = [isNull(jobRuns.completedAt), eq(jobRuns.status, "running")];
        if (filters.kind) conditions.push(eq(jobRuns.kind, filters.kind));
        if (filters.pluginKind) conditions.push(eq(jobRuns.pluginKind, filters.pluginKind));
        if (filters.pluginId) conditions.push(eq(jobRuns.pluginId, filters.pluginId));
        if (filters.configurationId) conditions.push(eq(jobRuns.configurationId, filters.configurationId));

        const rows = await getClient()
          .select({
            run: jobRuns,
            processName: processes.name,
            userFirstName: users.firstName,
            userLastName: users.lastName,
            userEmail: users.email,
          })
          .from(jobRuns)
          .leftJoin(processes, eq(jobRuns.processId, processes.id))
          .leftJoin(users, eq(jobRuns.triggeredBy, users.id))
          .where(and(...conditions))
          .orderBy(desc(jobRuns.startedAt), desc(jobRuns.id));
        return rows.map(toView);
      });
    },

    async listHistory(rawQuery: Partial<JobRunHistoryQuery> = {}): Promise<JobRunHistoryPage> {
      const { page, pageSize, status, kind, pluginKind, pluginId, configurationId } =
        jobRunHistoryQuerySchema.parse(rawQuery);
      return runOutsideTransaction(async () => {
        const conditions = [isNotNull(jobRuns.completedAt)];
        if (status) conditions.push(eq(jobRuns.status, status));
        if (kind) conditions.push(eq(jobRuns.kind, kind));
        if (pluginKind) conditions.push(eq(jobRuns.pluginKind, pluginKind));
        if (pluginId) conditions.push(eq(jobRuns.pluginId, pluginId));
        if (configurationId) conditions.push(eq(jobRuns.configurationId, configurationId));
        const whereClause = and(...conditions);

        const [{ total }] = await getClient()
          .select({ total: count() })
          .from(jobRuns)
          .where(whereClause);

        const rows = await getClient()
          .select({
            run: {
              ...jobRuns,
              output: sql<string | null>`null`,
              error: sql<string | null>`left(${jobRuns.error}, 500)`,
            },
            processName: processes.name,
            userFirstName: users.firstName,
            userLastName: users.lastName,
            userEmail: users.email,
          })
          .from(jobRuns)
          .leftJoin(processes, eq(jobRuns.processId, processes.id))
          .leftJoin(users, eq(jobRuns.triggeredBy, users.id))
          .where(whereClause)
          .orderBy(desc(jobRuns.completedAt), desc(jobRuns.id))
          .limit(pageSize)
          .offset((page - 1) * pageSize);

        return {
          entries: rows.map((row) => toView(row as JoinedViewRow)),
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        };
      });
    },

    // Reconcile runs whose owning process exited or stopped heartbeating.
    // Marks them `interrupted` guarded by `status = 'running'`, so this never
    // conflicts with cron's abandoned-run sweep or one-off stale detection.
    async reconcileOrphaned(now = new Date(), staleMs = PROCESS_STALE_MS): Promise<number> {
      const cutoff = new Date(now.getTime() - staleMs);
      return runOutsideTransaction(async () => {
        const orphaned = await getClient()
          .select({ id: jobRuns.id })
          .from(jobRuns)
          .leftJoin(processes, eq(jobRuns.processId, processes.id))
          .where(
            and(
              isNull(jobRuns.completedAt),
              eq(jobRuns.status, "running"),
              or(
                isNotNull(processes.endedTs),
                and(
                  isNull(jobRuns.processId),
                  lt(jobRuns.updatedAt, cutoff),
                ),
                and(
                  lt(processes.updatedTs, cutoff),
                  lt(jobRuns.updatedAt, cutoff),
                ),
              ),
            ),
          );

        if (orphaned.length === 0) return 0;

        let reconciled = 0;
        for (const { id } of orphaned) {
          const updated = await getClient()
            .update(jobRuns)
            .set({
              status: "interrupted",
              completedAt: now,
              updatedAt: now,
              error: "Owning process stopped unexpectedly",
              statusNote: sql`CASE
                WHEN ${jobRuns.statusNote} IS NULL OR ${jobRuns.statusNote} = ''
                  THEN 'Owning process stopped unexpectedly'
                ELSE ${jobRuns.statusNote} || ' — Owning process stopped unexpectedly'
              END`,
            })
            .where(and(eq(jobRuns.id, id), eq(jobRuns.status, "running")))
            .returning({ id: jobRuns.id });
          if (updated.length > 0) reconciled++;
        }
        return reconciled;
      });
    },

    async interruptIfRunning(id: string, error: string): Promise<void> {
      // Independent, bounded coordination write, never overwrite recovery/success.
      const { semaphoreHistoryTransaction } = await import("./semaphores");
      const now = new Date();
      await semaphoreHistoryTransaction(async client => {
        await drizzle(client).update(jobRuns).set({
          status: "interrupted",
          completedAt: now,
          updatedAt: now,
          error,
        }).where(and(eq(jobRuns.id, id), eq(jobRuns.pluginKind, "cron"), eq(jobRuns.status, "running")));
      });
    },

    // Caller has validated and row-locked the semaphore in this transaction. History is
    // created only AFTER acquiring that lock, so every other running execute
    // row is from an older ownership, regardless of clocks/configuration/mode.
    // The lease guard checks database expiry again before commit. Worker units
    // using that same semaphore row fence recovery until they commit/roll back.
    async interruptAbandonedCronRuns(pluginId: string, currentRunId: string, owner: PoolClient): Promise<number> {
      const now = new Date();
      const rows = await drizzle(owner).update(jobRuns).set({
        status: "interrupted",
        completedAt: now,
        updatedAt: now,
        error: "Previous cron execution lost ownership without a recorded result. Partial work may still be finishing; nothing was automatically replayed.",
      }).where(and(
        eq(jobRuns.pluginKind, "cron"),
        eq(jobRuns.pluginId, pluginId),
        eq(jobRuns.operation, "execute"),
        eq(jobRuns.status, "running"),
        sql`${jobRuns.id} <> ${currentRunId}`,
      )).returning({ id: jobRuns.id });
      return rows.length;
    },

    async countExpired(cutoff: Date): Promise<number> {
      return runOutsideTransaction(async () => {
        const [row] = await getClient()
          .select({ total: count() })
          .from(jobRuns)
          .where(and(isNotNull(jobRuns.completedAt), lt(jobRuns.completedAt, cutoff)));
        return row.total;
      });
    },

    async getExpiredIds(cutoff: Date, limit: number): Promise<string[]> {
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
        throw new Error("Invalid job runs cleanup limit");
      }
      return runOutsideTransaction(async () => {
        const rows = await getClient()
          .select({ id: jobRuns.id })
          .from(jobRuns)
          .where(and(isNotNull(jobRuns.completedAt), lt(jobRuns.completedAt, cutoff)))
          .orderBy(asc(jobRuns.completedAt), asc(jobRuns.id))
          .limit(limit);
        return rows.map((row) => row.id);
      });
    },

    async deleteExpired(id: string, cutoff: Date): Promise<boolean> {
      return runOutsideTransaction(async () => {
        const rows = await getClient()
          .delete(jobRuns)
          .where(
            and(
              eq(jobRuns.id, id),
              isNotNull(jobRuns.completedAt),
              lt(jobRuns.completedAt, cutoff),
            ),
          )
          .returning({ id: jobRuns.id });
        return rows.length > 0;
      });
    },

    async delete(id: string): Promise<boolean> {
      const rows = await getClient().delete(jobRuns).where(eq(jobRuns.id, id)).returning();
      return rows.length > 0;
    },
  };
}

export type JobRunStorage = ReturnType<typeof createJobRunStorage>;

export const jobRunStorage = defineStorage({
  name: "jobRuns",
  build: () => createJobRunStorage(),
});
