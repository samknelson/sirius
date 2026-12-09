import { defineStorage } from "../registry";
import { createNoopValidator } from '../utils/validation';
import { getClient } from '../transaction-context';
import { winstonLogs, variables, type WinstonLog } from "@shared/schema";
import { desc, eq, and, sql, or, like, inArray, getTableColumns, type SQL } from "drizzle-orm";
import { eventBus, EventType } from "../../services/event-bus";
import {
  LOG_RETENTION_VARIABLE, LOG_RETENTION_BATCH_SIZE, logRetentionPolicySchema,
  type LogRetentionPolicy,
} from "@shared/log-retention";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

export interface LogsQueryParams {
  page?: number;
  limit?: number;
  module?: string;
  operation?: string;
  search?: string;
}

export interface LogsResult {
  logs: WinstonLog[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface LogFilters {
  modules: string[];
  operations: string[];
}

export interface ModuleOperationStats {
  module: string | null;
  operation: string | null;
  count: number;
}

export interface HostEntityLogsParams {
  hostEntityIds: string[];
  entityIds?: string[];
  module?: string;
  operation?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
}

export interface LogInsertData {
  level?: string | null;
  message?: string | null;
  source?: string | null;
  meta?: unknown | null;
  module?: string | null;
  operation?: string | null;
  entityId?: string | null;
  hostEntityId?: string | null;
  description?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  ipAddress?: string | null;
}

export interface LogsStorage {
  getLogs(params: LogsQueryParams): Promise<LogsResult>;
  getLogFilters(): Promise<LogFilters>;
  getLogById(id: number): Promise<WinstonLog | undefined>;
  getLogsByHostEntityIds(params: HostEntityLogsParams): Promise<WinstonLog[]>;
  create(data: LogInsertData, options?: { publishEvent?: boolean }): Promise<WinstonLog>;
  getModuleOperationStats(): Promise<ModuleOperationStats[]>;
  getRetentionCandidates(policy: LogRetentionPolicy, now: Date): Promise<number[]>;
  deleteExpiredEntry(id: number, policy: LogRetentionPolicy, now: Date): Promise<boolean>;
}

// now() writes a session-local wall clock into the naive timestamp column.
// Drizzle's default decoder instead labels that wall clock UTC. Interpret it
// in the session zone in SQL, then decode the explicit-offset instant; do not
// change stored history or apply a browser/display-zone correction.
const logTimestampInstant = sql`${winstonLogs.timestamp} AT TIME ZONE current_setting('TimeZone')`;
const logColumns = {
  ...getTableColumns(winstonLogs),
  timestamp: logTimestampInstant.mapWith((value: string | null) =>
    value === null ? null : new Date(value)),
};

/** The timestamp is a session-local wall clock. Move the cutoff, not the indexed column.
 * Days mean elapsed 24-hour periods, including across DST changes.
 * One predicate serves selection, dry runs and the final deletion eligibility check.
 */
function retentionPredicate(policy: LogRetentionPolicy, now: Date): SQL {
  const parsed = logRetentionPolicySchema.parse(policy);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid retention reference time");
  const conditions = parsed.rules.flatMap(rule => {
    if (rule.retentionDays === null) return [];
    const cutoff = new Date(now.getTime() - rule.retentionDays * 86_400_000).toISOString();
    return [and(
      rule.module === null ? sql`${winstonLogs.module} IS NULL` : eq(winstonLogs.module, rule.module),
      rule.operation === null ? sql`${winstonLogs.operation} IS NULL` : eq(winstonLogs.operation, rule.operation),
      sql`${winstonLogs.timestamp} < (${cutoff}::timestamptz AT TIME ZONE current_setting('TimeZone'))`,
    )!];
  });
  return conditions.length ? or(...conditions)! : sql`false`;
}

export function createLogsStorage(): LogsStorage {
  return {
    async getLogs(params: LogsQueryParams): Promise<LogsResult> {
      const client = getClient();
      const page = Math.max(1, params.page ?? 1);
      const limit = Math.min(100, Math.max(1, params.limit ?? 50));
      const offset = (page - 1) * limit;

      const conditions = [];
      if (params.module) {
        conditions.push(eq(winstonLogs.module, params.module));
      }
      if (params.operation) {
        conditions.push(eq(winstonLogs.operation, params.operation));
      }
      if (params.search) {
        conditions.push(
          or(
            like(winstonLogs.description, `%${params.search}%`),
            like(winstonLogs.message, `%${params.search}%`),
            like(winstonLogs.entityId, `%${params.search}%`)
          )
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [{ count }] = await client
        .select({ count: sql<number>`count(*)::int` })
        .from(winstonLogs)
        .where(whereClause);

      const logs = await client
        .select(logColumns)
        .from(winstonLogs)
        .where(whereClause)
        .orderBy(desc(winstonLogs.timestamp), desc(winstonLogs.id))
        .limit(limit)
        .offset(offset);

      return {
        logs,
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit),
        },
      };
    },

    async getLogFilters(): Promise<LogFilters> {
      const client = getClient();
      const [modules, operations] = await Promise.all([
        client.selectDistinct({ module: winstonLogs.module })
          .from(winstonLogs)
          .where(sql`${winstonLogs.module} IS NOT NULL`)
          .orderBy(winstonLogs.module),
        client.selectDistinct({ operation: winstonLogs.operation })
          .from(winstonLogs)
          .where(sql`${winstonLogs.operation} IS NOT NULL`)
          .orderBy(winstonLogs.operation),
      ]);

      return {
        modules: modules.map(m => m.module).filter((m): m is string => m !== null),
        operations: operations.map(o => o.operation).filter((o): o is string => o !== null),
      };
    },

    async getLogById(id: number): Promise<WinstonLog | undefined> {
      const client = getClient();
      const [log] = await client
        .select(logColumns)
        .from(winstonLogs)
        .where(eq(winstonLogs.id, id))
        .limit(1);

      return log || undefined;
    },

    async getLogsByHostEntityIds(params: HostEntityLogsParams): Promise<WinstonLog[]> {
      const client = getClient();
      const idConditions = [];
      
      if (params.hostEntityIds.length > 0) {
        idConditions.push(inArray(winstonLogs.hostEntityId, params.hostEntityIds));
      }
      if (params.entityIds && params.entityIds.length > 0) {
        idConditions.push(inArray(winstonLogs.entityId, params.entityIds));
      }
      
      if (idConditions.length === 0) {
        return [];
      }

      const conditions = [
        idConditions.length === 1 ? idConditions[0] : or(...idConditions)
      ];

      if (params.module) {
        conditions.push(eq(winstonLogs.module, params.module));
      }
      if (params.operation) {
        conditions.push(eq(winstonLogs.operation, params.operation));
      }
      if (params.startDate) {
        conditions.push(sql`${logTimestampInstant} >= ${new Date(params.startDate).toISOString()}::timestamptz`);
      }
      if (params.endDate) {
        conditions.push(sql`${logTimestampInstant} <= ${new Date(params.endDate).toISOString()}::timestamptz`);
      }

      let query = client
        .select(logColumns)
        .from(winstonLogs)
        .where(and(...conditions))
        .orderBy(desc(winstonLogs.timestamp));
      
      if (params.limit) {
        query = query.limit(params.limit) as typeof query;
      }

      return query;
    },

    async create(data: LogInsertData, options?: { publishEvent?: boolean }): Promise<WinstonLog> {
      validate.validateOrThrow(data);
      const client = getClient();
      const [log] = await client
        .insert(winstonLogs)
        .values({
          level: data.level,
          message: data.message,
          source: data.source,
          meta: data.meta,
          module: data.module,
          operation: data.operation,
          entityId: data.entityId,
          hostEntityId: data.hostEntityId,
          description: data.description,
          userId: data.userId,
          userEmail: data.userEmail,
          ipAddress: data.ipAddress,
        })
        .returning(logColumns);

      if (options?.publishEvent !== false) eventBus.emit(EventType.LOG, {
        id: log.id,
        level: log.level,
        message: log.message,
        timestamp: log.timestamp,
        source: log.source,
        meta: log.meta,
        module: log.module,
        operation: log.operation,
        entityId: log.entityId,
        hostEntityId: log.hostEntityId,
        description: log.description,
        userId: log.userId,
        userEmail: log.userEmail,
        ipAddress: log.ipAddress,
      });

      return log;
    },

    async getModuleOperationStats(): Promise<ModuleOperationStats[]> {
      const client = getClient();
      const results = await client
        .select({
          module: winstonLogs.module,
          operation: winstonLogs.operation,
          count: sql<number>`count(*)::int`,
        })
        .from(winstonLogs)
        .groupBy(winstonLogs.module, winstonLogs.operation)
        .orderBy(winstonLogs.module, winstonLogs.operation);

      return results.map(r => ({
        module: r.module,
        operation: r.operation,
        count: r.count,
      }));
    },

    async getRetentionCandidates(policy, now) {
      const parsed = logRetentionPolicySchema.parse(policy);
      const ids: number[] = [];
      // Query exact pairs separately so the composite index can stop after the
      // remaining limit, rather than sorting every expired row across an OR.
      for (const rule of parsed.rules) {
        if (rule.retentionDays === null) continue;
        const rows = await getClient().select({ id: winstonLogs.id }).from(winstonLogs)
          .where(retentionPredicate({ rules: [rule] }, now))
          .orderBy(winstonLogs.timestamp, winstonLogs.id).limit(LOG_RETENTION_BATCH_SIZE + 1 - ids.length);
        ids.push(...rows.map(row => row.id));
        if (ids.length > LOG_RETENTION_BATCH_SIZE) break;
      }
      return ids;
    },

    async deleteExpiredEntry(id, policy, now) {
      // A policy edit after selection invalidates the batch. Never delete using
      // a rule the administrator has since removed or changed to Keep always.
      // This method intentionally has no storage-audit wrapper/event emission:
      // logging every log deletion would create a self-replenishing log stream.
      const result = await getClient().delete(winstonLogs).where(and(
        eq(winstonLogs.id, id),
        retentionPredicate(policy, now),
        sql`EXISTS (SELECT 1 FROM ${variables}
          WHERE ${variables.name} = ${LOG_RETENTION_VARIABLE}
          AND ${variables.value} = ${JSON.stringify(policy)}::jsonb)`,
      ));
      return (result.rowCount ?? 0) === 1;
    },
  };
}

export const logsStorage = defineStorage({
  name: "logs",
  build: () => createLogsStorage(),
});
