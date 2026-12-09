import { defineStorage } from "../registry";
import { createNoopValidator } from '../utils/validation';
import { getClient } from '../transaction-context';
import {
  denorm,
  type Denorm,
  type InsertDenorm,
  type DenormStatus,
} from "@shared/schema";
import { eq, and, asc, sql, inArray, isNull, or } from "drizzle-orm";
import { enqueueDenormInvalidations } from "./denorm-invalidation";

/**
 * Stub validator - add validation logic here when needed.
 */
export const validate = createNoopValidator<InsertDenorm, Denorm>();

/**
 * Fields the caller supplies when recording a denorm status. `entityType` is a
 * plain plugin-defined string. `computedAt` / `staleAt` / `message` are
 * optional and default to NULL when omitted.
 */
export interface DenormStatusInput {
  entityId: string;
  entityType: string;
  configId: string;
  status: DenormStatus;
  computedAt?: Date | null;
  staleAt?: Date | null;
  message?: string | null;
}

/**
 * A single backfill seed: an (entity, config) pair to enqueue as `stale`.
 * `entityType` comes from the owning plugin. The storage method fills in the
 * status (`stale`), `stale_at` (now), and leaves `computed_at` / `message`
 * null.
 */
export interface DenormStaleSeed {
  entityId: string;
  entityType: string;
  configId: string;
}

/**
 * Per-config breakdown of denorm record counts by status. `total` is the sum
 * of the three status buckets (every denorm row has exactly one status).
 */
export interface DenormStatusCounts {
  ok: number;
  stale: number;
  error: number;
  total: number;
}

/** A stale row leased to exactly one bounded denorm processor. */
export interface DenormClaim extends Denorm {
  claimToken: string;
}

export interface DenormStorage {
  /** Read the denorm row for a single (entity, config) pair, if any. */
  get(entityId: string, configId: string): Promise<Denorm | undefined>;
  /** All denorm rows in a given status (e.g. `stale` for a recompute sweep). */
  listByStatus(status: DenormStatus): Promise<Denorm[]>;
  /**
   * Of the given `entityIds`, return the subset that already have a denorm row
   * for `configId`. This is the anti-join a plugin's `backfill` uses to avoid
   * re-enqueuing entities it already tracks — the plugin builds its full
   * candidate id set (e.g. open TOS × configured offsets) and subtracts these.
   */
  existingEntityIdsForConfig(configId: string, entityIds: string[]): Promise<string[]>;
  /**
   * Return up to `limit` `entity_id`s that have a denorm row for `configId`.
   * This is the source set for a plugin's `findWidows` scan: the plugin maps
   * these back to their underlying entity and returns the dead ones.
   */
  listEntityIdsForConfig(configId: string, limit: number): Promise<string[]>;
  /**
   * Fetch up to `limit` `stale` denorm rows for a single config, oldest stale
   * first. This is the batch the recompute sweep (`recomputeStaleDenorm`) drains
   * each run; capping per run lets a large backlog drain over successive runs.
   */
  getStaleBatchForConfig(configId: string, limit: number): Promise<Denorm[]>;
  /**
   * Atomically lease up to `limit` unclaimed/expired stale rows. Leases expire
   * after fifteen minutes so a crashed worker cannot strand pending work.
   */
  claimStaleBatchForConfig(configId: string, limit: number, claimToken: string): Promise<DenormClaim[]>;
  /** Lease this exact row for immediate event-path processing. */
  claimStaleForEntity(
    input: Pick<DenormStatusInput, "entityId" | "configId">,
    claimToken: string,
  ): Promise<DenormClaim | undefined>;
  /**
   * Count denorm records grouped by status for a single plugin config. Uses a
   * grouped SQL aggregate (not an in-memory scan). Returns zeros for a config
   * with no records.
   */
  countByStatusForConfig(configId: string): Promise<DenormStatusCounts>;
  /**
   * Count denorm records grouped by status for every plugin config that has at
   * least one denorm row, keyed by `config_id`. One grouped SQL aggregate over
   * the whole table. Configs with no records are absent from the map.
   */
  countByStatusByConfig(): Promise<Record<string, DenormStatusCounts>>;
  /**
   * Upsert the status row for an (entity, config) pair, keyed by the unique
   * (entity_id, config_id) index. Creates the row on first write and overwrites
   * status / entity_type / timestamps / message on subsequent writes.
   */
  upsertStatus(input: DenormStatusInput): Promise<Denorm>;
  /**
   * Transition a stale row to `ok` only when the generation observed before
   * compute still matches. Returns undefined when newer work won the race.
   */
  markComputedIfGeneration(
    input: Omit<DenormStatusInput, "status">,
    generation: number,
    claimToken: string,
  ): Promise<Denorm | undefined>;
  /** Mark an attempted generation errored without overwriting newer work. */
  markErrorIfGeneration(
    input: Omit<DenormStatusInput, "status">,
    generation: number,
    claimToken: string,
    message: string,
  ): Promise<Denorm | undefined>;
  /**
   * Give a failed immediate event-path claim back to the bounded drainer.
   * Generation and token are both required so this can never undo a newer
   * source invalidation or another processor's lease.
   */
  releaseClaimIfGeneration(
    input: Pick<DenormStatusInput, "entityId" | "configId">,
    generation: number,
    claimToken: string,
  ): Promise<Denorm | undefined>;
  /**
   * Bulk-insert backfill seeds as `stale` rows; any (entity, config)
   * pair that already has a row is re-marked stale (`ON CONFLICT DO UPDATE`
   * on the (entity_id, config_id) unique index, setting status/stale_at only).
   * Returns the number of rows inserted or re-marked. This is the enqueue half
   * of the backfill sweep. Re-marking an existing row stale is safe and
   * idempotent: plugins whose backfill anti-joins on "no denorm row" never
   * return ids that conflict, and plugins that scan for live violations
   * (e.g. `dispatch_primary_unavailable`) NEED the re-mark so a re-violation
   * with an old computed row still gets re-enqueued for recompute.
   */
  insertStaleBatch(seeds: DenormStaleSeed[]): Promise<number>;
  /**
   * Delete denorm rows for a config whose entity ids are in `entityIds`,
   * returning the number of rows deleted. This is the widow-cleanup half of the
   * backfill sweep: it removes orphaned denorm rows whose underlying entity no
   * longer exists. Dependent payload rows (e.g. `worker_msh_denorm`) are removed
   * automatically by their `ON DELETE CASCADE` foreign key.
   */
  deleteByEntityIdsForConfig(configId: string, entityIds: string[]): Promise<number>;
  /**
   * Delete every denorm row for a single plugin config, returning the number of
   * rows deleted. This is the operator "clear" tool: it wipes a config's
   * precomputed status so the next backfill sweep re-enqueues all of its
   * entities as `stale`, forcing a full rebuild. Dependent payload rows (e.g.
   * `worker_msh_denorm`) are removed automatically by their `ON DELETE CASCADE`
   * foreign key. A config with no rows is a harmless no-op that returns 0.
   */
  clearForConfig(configId: string): Promise<number>;
  /**
   * Mark every existing denorm row for a config as `stale` (staleAt = now),
   * returning the number of rows updated. Unlike `clearForConfig` this keeps
   * the current payload rows in place while the recompute job refreshes them —
   * the operator tool for "the derivation rule changed, recompute everything
   * without a window of missing data".
   */
  markAllStaleForConfig(configId: string): Promise<number>;
}

export function createDenormStorage(): DenormStorage {
  return {
    async get(entityId: string, configId: string): Promise<Denorm | undefined> {
      const client = getClient();
      const [row] = await client
        .select()
        .from(denorm)
        .where(and(eq(denorm.entityId, entityId), eq(denorm.configId, configId)));
      return row || undefined;
    },

    async listByStatus(status: DenormStatus): Promise<Denorm[]> {
      const client = getClient();
      return client.select().from(denorm).where(eq(denorm.status, status));
    },

    async existingEntityIdsForConfig(configId: string, entityIds: string[]): Promise<string[]> {
      if (entityIds.length === 0) return [];
      const client = getClient();
      const rows = await client
        .select({ entityId: denorm.entityId })
        .from(denorm)
        .where(and(eq(denorm.configId, configId), inArray(denorm.entityId, entityIds)));
      return rows.map((r) => r.entityId);
    },

    async listEntityIdsForConfig(configId: string, limit: number): Promise<string[]> {
      const client = getClient();
      const rows = await client
        .select({ entityId: denorm.entityId })
        .from(denorm)
        .where(eq(denorm.configId, configId))
        .limit(limit);
      return rows.map((r) => r.entityId);
    },

    async getStaleBatchForConfig(configId: string, limit: number): Promise<Denorm[]> {
      const client = getClient();
      return client
        .select()
        .from(denorm)
        .where(and(eq(denorm.configId, configId), eq(denorm.status, "stale")))
        .orderBy(asc(denorm.staleAt))
        .limit(limit);
    },

    async claimStaleBatchForConfig(
      configId: string,
      limit: number,
      claimToken: string,
    ): Promise<DenormClaim[]> {
      const client = getClient();
      const result = await client.execute(sql`
        WITH candidates AS (
          SELECT id
          FROM denorm
          WHERE config_id = ${configId}
            AND status = 'stale'
            AND (claim_at IS NULL OR claim_at < now() - interval '15 minutes')
          ORDER BY stale_at ASC NULLS FIRST, id ASC
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE denorm AS target
        SET claim_token = ${claimToken}, claim_at = now()
        FROM candidates
        WHERE target.id = candidates.id
        RETURNING
          target.id AS "id",
          target.entity_id AS "entityId",
          target.entity_type AS "entityType",
          target.config_id AS "configId",
          target.status AS "status",
          target.computed_at AS "computedAt",
          target.stale_at AS "staleAt",
          target.message AS "message",
          target.generation AS "generation",
          target.claim_token AS "claimToken",
          target.claim_at AS "claimAt"
      `);
      return result.rows as unknown as DenormClaim[];
    },

    async claimStaleForEntity(
      input: Pick<DenormStatusInput, "entityId" | "configId">,
      claimToken: string,
    ): Promise<DenormClaim | undefined> {
      const client = getClient();
      const [row] = await client
        .update(denorm)
        .set({ claimToken, claimAt: new Date() })
        .where(
          and(
            eq(denorm.entityId, input.entityId),
            eq(denorm.configId, input.configId),
            eq(denorm.status, "stale"),
            or(
              isNull(denorm.claimAt),
              sql`${denorm.claimAt} < now() - interval '15 minutes'`,
            ),
          ),
        )
        .returning();
      return row ? row as DenormClaim : undefined;
    },

    async countByStatusForConfig(configId: string): Promise<DenormStatusCounts> {
      const client = getClient();
      const rows = await client
        .select({ status: denorm.status, count: sql<number>`count(*)::int` })
        .from(denorm)
        .where(eq(denorm.configId, configId))
        .groupBy(denorm.status);
      const counts: DenormStatusCounts = { ok: 0, stale: 0, error: 0, total: 0 };
      for (const row of rows) {
        counts[row.status] = row.count;
        counts.total += row.count;
      }
      return counts;
    },

    async countByStatusByConfig(): Promise<Record<string, DenormStatusCounts>> {
      const client = getClient();
      const rows = await client
        .select({
          configId: denorm.configId,
          status: denorm.status,
          count: sql<number>`count(*)::int`,
        })
        .from(denorm)
        .groupBy(denorm.configId, denorm.status);
      const result: Record<string, DenormStatusCounts> = {};
      for (const row of rows) {
        const bucket =
          result[row.configId] ??
          (result[row.configId] = { ok: 0, stale: 0, error: 0, total: 0 });
        bucket[row.status] = row.count;
        bucket.total += row.count;
      }
      return result;
    },

    async upsertStatus(input: DenormStatusInput): Promise<Denorm> {
      const client = getClient();
      const values: InsertDenorm = {
        entityId: input.entityId,
        entityType: input.entityType,
        configId: input.configId,
        status: input.status,
        computedAt: input.computedAt ?? null,
        staleAt: input.staleAt ?? null,
        message: input.message ?? null,
      };
      const [row] = await client
        .insert(denorm)
        .values(values)
        .onConflictDoUpdate({
          target: [denorm.entityId, denorm.configId],
          set: {
            entityType: values.entityType,
            status: values.status,
            computedAt: values.computedAt,
            staleAt: values.staleAt,
            message: values.message,
            claimToken: null,
            claimAt: null,
          },
        })
        .returning();
      return row;
    },

    async markComputedIfGeneration(
      input: Omit<DenormStatusInput, "status">,
      generation: number,
      claimToken: string,
    ): Promise<Denorm | undefined> {
      const client = getClient();
      const [row] = await client
        .update(denorm)
        .set({
          entityType: input.entityType,
          status: "ok",
          computedAt: input.computedAt ?? new Date(),
          staleAt: null,
          message: null,
          claimToken: null,
          claimAt: null,
        })
        .where(
          and(
            eq(denorm.entityId, input.entityId),
            eq(denorm.configId, input.configId),
            eq(denorm.generation, generation),
            eq(denorm.status, "stale"),
            eq(denorm.claimToken, claimToken),
          ),
        )
        .returning();
      return row;
    },

    async markErrorIfGeneration(
      input: Omit<DenormStatusInput, "status">,
      generation: number,
      claimToken: string,
      message: string,
    ): Promise<Denorm | undefined> {
      const client = getClient();
      const [row] = await client
        .update(denorm)
        .set({ status: "error", message, claimToken: null, claimAt: null })
        .where(
          and(
            eq(denorm.entityId, input.entityId),
            eq(denorm.configId, input.configId),
            eq(denorm.generation, generation),
            eq(denorm.status, "stale"),
            eq(denorm.claimToken, claimToken),
          ),
        )
        .returning();
      return row;
    },

    async releaseClaimIfGeneration(
      input: Pick<DenormStatusInput, "entityId" | "configId">,
      generation: number,
      claimToken: string,
    ): Promise<Denorm | undefined> {
      const client = getClient();
      const [row] = await client
        .update(denorm)
        .set({ claimToken: null, claimAt: null })
        .where(
          and(
            eq(denorm.entityId, input.entityId),
            eq(denorm.configId, input.configId),
            eq(denorm.generation, generation),
            eq(denorm.status, "stale"),
            eq(denorm.claimToken, claimToken),
          ),
        )
        .returning();
      return row;
    },

    async insertStaleBatch(seeds: DenormStaleSeed[]): Promise<number> {
      return enqueueDenormInvalidations(seeds);
    },

    async deleteByEntityIdsForConfig(configId: string, entityIds: string[]): Promise<number> {
      if (entityIds.length === 0) return 0;
      const client = getClient();
      const deleted = await client
        .delete(denorm)
        .where(and(eq(denorm.configId, configId), inArray(denorm.entityId, entityIds)))
        .returning({ id: denorm.id });
      return deleted.length;
    },

    async markAllStaleForConfig(configId: string): Promise<number> {
      const client = getClient();
      const updated = await client
        .update(denorm)
        .set({
          status: "stale",
          staleAt: new Date(),
          message: null,
          generation: sql`${denorm.generation} + 1`,
          claimToken: null,
          claimAt: null,
        })
        .where(eq(denorm.configId, configId))
        .returning({ id: denorm.id });
      return updated.length;
    },

    async clearForConfig(configId: string): Promise<number> {
      const client = getClient();
      const result = await client
        .delete(denorm)
        .where(eq(denorm.configId, configId));
      return result.rowCount ?? 0;
    },
  };
}

export const denormStorage = defineStorage({
  name: "denorm",
  build: () => createDenormStorage(),
});
