import { defineStorage } from "./registry";
import { sql, and, eq, gte, lte, asc, isNull, inArray, type SQL } from 'drizzle-orm';
import { pluginConfigs, pluginConfigsWcVendors, wcStats } from '@shared/schema';
import type { Ymd } from '@shared/utils/date';
import { getClient } from './transaction-context';

/**
 * How many outbound third-party calls we actually made, per day.
 *
 * Deliberately a leaf, for the same reason as `wc-cache`: it imports the
 * transaction context and the schema and nothing else, because the wrapper in
 * `server/services/webclient` reaches it directly rather than through the
 * storage barrel, and the barrel pulls in modules that themselves normalize
 * arguments through code that makes outbound requests.
 *
 * The counter answers a question the cache cannot: the cache holds one row per
 * request key carrying only the last attempt, and an uncached request type
 * writes to it not at all.
 */

/** One day's calls, as counted for the filters asked for. */
export interface WcStatsDay {
  ymd: Ymd;
  calls: number;
}

/** One service's calls, summed over the range asked for. */
export interface WcStatsService {
  service: string;
  calls: number;
}

/** A (service, request type) pair that has at least one counted call. */
export interface WcStatsServiceType {
  service: string;
  requestType: string;
  calls: number;
}

/** Calls for one live configuration and request type. */
export interface WcStatsConfigurationOperation {
  configurationId: string;
  service: string;
  requestType: string;
  calls: number;
  todayCalls: number;
}

/** One stored attribution dimension, including its surviving config metadata. */
export interface WcStatsDimension {
  service: string;
  requestType: string;
  configurationId: string | null;
  configurationName: string | null;
  pluginId: string | null;
}

/** Narrowing for the stats read. Every field is optional. */
export interface WcStatsFilters {
  service?: string;
  requestType?: string;
  /** Undefined means all configurations; null means legacy/unattributed. */
  configurationId?: string | null;
}

export interface WcStatsRangeParams extends WcStatsFilters {
  /** Inclusive first day of the range. */
  start: Ymd;
  /** Inclusive last day of the range. */
  end: Ymd;
}

export interface WcStatsStorage {
  /**
   * Count one call against (service, request type, day).
   *
   * An atomic insert-or-increment on the uniqueness tuple: two calls landing
   * at once cannot read-modify-write over each other and lose a count.
   */
  recordCall(
    service: string,
    requestType: string,
    ymd: Ymd,
    configurationId?: string | null,
  ): Promise<void>;
  /**
   * Add a connection's counts to the unattributed totals, ahead of deleting it.
   * Must run in the deleting transaction: `ON DELETE SET NULL` alone collides
   * with an unattributed row for the same service, request type and day.
   */
  releaseConfiguration(configurationId: string): Promise<void>;
  /** Calls per day inside the range, oldest first. Days with none are absent. */
  countsByDay(params: WcStatsRangeParams): Promise<WcStatsDay[]>;
  /**
   * Calls per (service, request type) inside the range, by service then
   * request type. The finest grouping the counter can answer for a range,
   * and the one {@link WcStatsStorage.countsByService} is rolled up from.
   *
   * Same absence rule as the per-service total: a pair with no calls in the
   * range is simply not there, and a pair the behavior registry no longer
   * knows about still is — this reads the counts, not the registry.
   */
  countsByServiceType(params: WcStatsRangeParams): Promise<WcStatsServiceType[]>;
  /**
   * Calls grouped by configuration and request type. This is intentionally a
   * single grouped read so the WC overview does not issue one stats query per
   * row.
   */
  countsByConfiguration(params: WcStatsRangeParams & {
    configurationIds: string[];
    today?: Ymd;
  }): Promise<WcStatsConfigurationOperation[]>;
  /**
   * Calls per service inside the range, by service name. Services with no
   * calls in the range are absent — including a service that is registered
   * but was never called, and including, conversely, a service that has
   * counts but is no longer registered: this reads the counts, not the
   * behavior registry, so a retired service's calls are still accounted for.
   *
   * Rolled up from the per-(service, request type) read above rather than
   * asking the table a second, coarser question of its own: the dashboard
   * usage widget and the system-status entry both want "the last N days for
   * this service", and only one query is allowed to decide which calls that
   * means, or the two surfaces can quietly disagree.
   */
  countsByService(params: WcStatsRangeParams): Promise<WcStatsService[]>;
  /**
   * Every (service, request type) the table has ever counted.
   *
   * Read from the counts rather than from the behavior registry so a request
   * type a release has since retired stays selectable — its calls are exactly
   * the ones somebody looking at this screen wants to account for.
   */
  listDimensions(): Promise<WcStatsDimension[]>;
}

function rangeCondition(params: WcStatsRangeParams): SQL {
  // The day is a Postgres `date`, compared against Ymd strings: no timezone
  // gets a chance to move a call to another day, and the range means the same
  // inclusive span it always did.
  const conditions: SQL[] = [gte(wcStats.ymd, params.start), lte(wcStats.ymd, params.end)];
  if (params.service) conditions.push(eq(wcStats.service, params.service));
  if (params.requestType) conditions.push(eq(wcStats.requestType, params.requestType));
  if (params.configurationId === null) conditions.push(isNull(wcStats.configurationId));
  else if (params.configurationId !== undefined) {
    conditions.push(eq(wcStats.configurationId, params.configurationId));
  }
  return and(...conditions) as SQL;
}

/**
 * The one range-grouped read. Both the per-(service, request type) breakdown
 * and the per-service total are answered from this single query, so the two
 * can never disagree about which calls fall inside the window.
 */
async function readCountsByServiceType(
  params: WcStatsRangeParams,
): Promise<WcStatsServiceType[]> {
  const client = getClient();
  const rows = await client
    .select({
      service: wcStats.service,
      requestType: wcStats.requestType,
      calls: sql<number>`sum(${wcStats.calls})::int`,
    })
    .from(wcStats)
    // The same range/filter builder every other read uses.
    .where(rangeCondition(params))
    .groupBy(wcStats.service, wcStats.requestType)
    .orderBy(asc(wcStats.service), asc(wcStats.requestType));
  return rows.map((row) => ({
    service: row.service,
    requestType: row.requestType,
    calls: Number(row.calls ?? 0),
  }));
}

export function createWcStatsStorage(): WcStatsStorage {
  return {
    async recordCall(
      service: string,
      requestType: string,
      ymd: Ymd,
      configurationId: string | null = null,
    ): Promise<void> {
      const client = getClient();
      // Resolve the attribution in the same statement that increments it.
      // FOR KEY SHARE makes a concurrent configuration delete wait until this
      // count is written; if deletion won first, the scalar subquery yields
      // NULL and the call lands in the historical/unattributed bucket instead
      // of failing its FK and disappearing from the totals.
      const storedConfigurationId =
        configurationId === null
          ? null
          : sql<string | null>`(
              SELECT ${pluginConfigsWcVendors.id}
              FROM ${pluginConfigsWcVendors}
              WHERE ${pluginConfigsWcVendors.id} = ${configurationId}
              FOR KEY SHARE
            )`;
      await client
        .insert(wcStats)
        .values({
          service,
          requestType,
          configurationId: storedConfigurationId,
          ymd,
          calls: 1,
        })
        .onConflictDoUpdate({
          target: [
            wcStats.service,
            wcStats.requestType,
            wcStats.configurationId,
            wcStats.ymd,
          ],
          set: { calls: sql`${wcStats.calls} + 1` },
        });
    },

    async releaseConfiguration(configurationId: string): Promise<void> {
      const client = getClient();
      // Waits for calls being counted against it (their FOR KEY SHARE), and
      // makes later ones wait and then count as unattributed.
      await client
        .select({ id: pluginConfigsWcVendors.id })
        .from(pluginConfigsWcVendors)
        .where(eq(pluginConfigsWcVendors.id, configurationId))
        .for("update");
      await client.execute(sql`
        WITH moved AS (
          DELETE FROM ${wcStats} WHERE ${wcStats.configurationId} = ${configurationId}
          RETURNING service, request_type, ymd, calls
        )
        INSERT INTO ${wcStats} AS total (service, request_type, configuration_id, ymd, calls)
        SELECT service, request_type, NULL, ymd, calls FROM moved
        ON CONFLICT (service, request_type, configuration_id, ymd)
        DO UPDATE SET calls = total.calls + excluded.calls
      `);
    },

    async countsByDay(params: WcStatsRangeParams): Promise<WcStatsDay[]> {
      const client = getClient();
      const rows = await client
        .select({
          ymd: wcStats.ymd,
          calls: sql<number>`sum(${wcStats.calls})::int`,
        })
        .from(wcStats)
        .where(rangeCondition(params))
        .groupBy(wcStats.ymd)
        .orderBy(asc(wcStats.ymd));
      return rows.map((row) => ({ ymd: row.ymd, calls: Number(row.calls ?? 0) }));
    },

    async countsByServiceType(params: WcStatsRangeParams): Promise<WcStatsServiceType[]> {
      return readCountsByServiceType(params);
    },

    async countsByConfiguration(params): Promise<WcStatsConfigurationOperation[]> {
      if (params.configurationIds.length === 0) return [];
      const client = getClient();
      const rows = await client
        .select({
          configurationId: wcStats.configurationId,
          service: wcStats.service,
          requestType: wcStats.requestType,
          calls: sql<number>`sum(${wcStats.calls})::int`,
          todayCalls: sql<number>`sum(case when ${wcStats.ymd} = ${params.today ?? params.end} then ${wcStats.calls} else 0 end)::int`,
        })
        .from(wcStats)
        .where(and(
          rangeCondition(params),
          // Historical/unattributed rows have NULL and therefore cannot match
          // this list. The caller supplies only currently enabled configs.
          inArray(wcStats.configurationId, params.configurationIds),
        ))
        .groupBy(wcStats.configurationId, wcStats.service, wcStats.requestType)
        .orderBy(
          asc(wcStats.configurationId),
          asc(wcStats.service),
          asc(wcStats.requestType),
        );
      return rows.flatMap((row) =>
        row.configurationId
          ? [{
              configurationId: row.configurationId,
              service: row.service,
              requestType: row.requestType,
              calls: Number(row.calls ?? 0),
              todayCalls: Number(row.todayCalls ?? 0),
            }]
          : [],
      );
    },

    async countsByService(params: WcStatsRangeParams): Promise<WcStatsService[]> {
      // A roll-up of the finer grouping, not a second query: summing the
      // request types of a service is exactly the coarser aggregate, and
      // doing it this way leaves one place that decides what the range means.
      const totals = new Map<string, number>();
      for (const row of await readCountsByServiceType(params)) {
        totals.set(row.service, (totals.get(row.service) ?? 0) + row.calls);
      }
      return Array.from(totals, ([service, calls]) => ({ service, calls })).sort((a, b) =>
        a.service.localeCompare(b.service),
      );
    },

    async listDimensions(): Promise<WcStatsDimension[]> {
      const client = getClient();
      const rows = await client
        .select({
          service: wcStats.service,
          requestType: wcStats.requestType,
          configurationId: wcStats.configurationId,
          configurationName: pluginConfigs.name,
          pluginId: pluginConfigs.pluginId,
        })
        .from(wcStats)
        .leftJoin(pluginConfigs, eq(wcStats.configurationId, pluginConfigs.id))
        .groupBy(
          wcStats.service,
          wcStats.requestType,
          wcStats.configurationId,
          pluginConfigs.name,
          pluginConfigs.pluginId,
        )
        .orderBy(
          asc(wcStats.service),
          asc(wcStats.requestType),
          asc(wcStats.configurationId),
        );
      return rows;
    },
  };
}

export const wcStatsStorage = createWcStatsStorage();

export const wcStatsStorageDef = defineStorage({
  name: "wcStats",
  build: () => createWcStatsStorage(),
});
