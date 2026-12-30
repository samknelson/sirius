import { getDatabaseError } from "@shared/utils/database-error";
import { preparePluginConfigChange } from "./plugin-config-effects";
import { createNoopValidator } from '../utils/validation';
import { componentPluginConfigSubsidiaries } from "../../generated/component-storage";
import type { ComponentPluginConfigSubsidiaryRows, ComponentSubsidiarySearchParams } from "./plugin-configs-subsidiary";
import { getClient, isInTransaction, onAfterCommit, runInTransaction } from '../transaction-context';
import { defineLoggingConfig } from "../middleware/logging";
import {
  cachedRead,
  invalidatingWrite,
  uncachedRead,
  type StorageReadCacheConfig,
} from "../middleware/read-cache";
import {
  pluginConfigs,
  type PluginConfig,
  type InsertPluginConfig,
  type PluginConfigCharge,
  type PluginConfigDispatch,
  type PluginConfigDashboard,
  type PluginConfigQuicksearch,
  type PluginConfigWcVendors,
  type PluginConfigEventNotifier,
  type PluginConfigCron,
  type PluginConfigFlood,
} from "@shared/schema";
import { eq, and, sql, type SQL } from "drizzle-orm";
import { wcStatsStorage } from "../wc-stats";
// Import the cycle-safe `_core` submodule directly (NOT the `_core/index.ts`
// barrel, which re-exports the singleton seeder that imports storage).
import { isSingletonPluginType } from "../../plugins/_core/kinds";
import { eventBus, EventType } from "../../services/event-bus";
import { logger } from "../../logger";
import { notifyLocalConfigurationCommit } from "../../services/configuration-cache-registry";
import { defineStorage, getStorage } from "../registry";
import {
  createChargeSubsidiaryStorage,
  createDispatchSubsidiaryStorage,
  createDashboardSubsidiaryStorage,
  createQuicksearchSubsidiaryStorage,
  createWcVendorsSubsidiaryStorage,
  createEventNotifierSubsidiaryStorage,
  createCronSubsidiaryStorage,
  createFloodSubsidiaryStorage,
  type SubsidiaryStorage,
} from "./plugin-configs-subsidiary";

/**
 * Stub validator - add validation logic here when needed.
 */
export const validate = createNoopValidator();

/**
 * Thrown when a singleton-plugin invariant is violated: an attempt to create a
 * second config row for a singleton plugin, or to delete the one config row a
 * singleton plugin owns. The generic CRUD routes translate this into a
 * friendly 409 response.
 */
export class SingletonViolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SingletonViolationError";
  }
}

/**
 * True only for a Postgres unique-violation (SQLSTATE 23505) raised by the
 * named constraint/index. Scoping to the constraint name avoids mislabeling an
 * unrelated unique conflict (e.g. `sirius_id`) as a singleton conflict.
 */
function isUniqueViolation(err: unknown, constraint: string): boolean {
  const dbError = getDatabaseError(err);
  return (
    dbError?.code === "23505" &&
    dbError.constraint === constraint
  );
}

/**
 * Emit `PLUGIN_CONFIG_SAVED` so the shared plugin-config cache can invalidate
 * the affected kind's slice. Deferred to after the surrounding transaction
 * commits (via {@link onAfterCommit}; runs immediately when not in a
 * transaction) so the cache can never rebuild from pre-commit data during the
 * open-transaction window and persist stale state. Fire-and-forget: a bus
 * failure must never break the write the caller just performed.
 */
function emitConfigSaved(
  kind: string,
  id: string,
  operation: "create" | "update" | "delete",
): void {
  onAfterCommit(() => {
    notifyLocalConfigurationCommit();
    eventBus
      .emit(EventType.PLUGIN_CONFIG_SAVED, { kind, id, operation })
      .catch((err) => {
        logger.error("Failed to emit PLUGIN_CONFIG_SAVED", {
          service: "plugin-configs-storage",
          kind,
          id,
          operation,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  });
}

/**
 * The opaque subsidiary row shape returned alongside a base config. A kind
 * with no relational dimensions (e.g. "dashboard") has `null`.
 */
export type PluginConfigSubsidiary =
  | ComponentPluginConfigSubsidiaryRows[keyof ComponentPluginConfigSubsidiaryRows]
  | PluginConfigCharge
  | PluginConfigDispatch
  | PluginConfigDashboard
  | PluginConfigQuicksearch
  | PluginConfigWcVendors
  | PluginConfigEventNotifier
  | PluginConfigCron
  | PluginConfigFlood
  | null;

/**
 * A base plugin config row composed with its per-kind subsidiary row (if the
 * kind has one). This is the envelope every read/search returns so callers
 * never have to issue a second query for the relational dimensions.
 */
export interface PluginConfigWithSubsidiary {
  config: PluginConfig;
  subsidiary: PluginConfigSubsidiary;
}

/**
 * Search parameters accepted by `search(type, params)`. Every field is
 * optional; only the ones provided are applied as filters. Unknown keys are
 * ignored by the dispatcher (route-level validation via the per-kind adapter
 * is responsible for rejecting malformed input).
 */
export interface PluginConfigSearchParams extends ComponentSubsidiarySearchParams {
  // Base dimensions (every kind)
  pluginId?: string;
  enabled?: boolean;
  siriusId?: string | null;
  // Charge subsidiary
  scope?: string;
  employerId?: string | null;
  account?: string | null;
  // Dispatch subsidiary
  jobType?: string | null;
  // Dashboard subsidiary: admin single-role filter (`role` — configs whose
  // roles array CONTAINS the role) + render-side viewer role-set filter
  // (`roleIn` — configs whose roles array OVERLAPS the viewer's roles).
  role?: string | null;
  roleIn?: string[];
  // Event-notifier subsidiary: single active medium token.
  media?: string | null;
  // Cron subsidiary: exact cron-expression match.
  schedule?: string;
}

export interface PluginConfigStorage {
  // --- Base CRUD ---------------------------------------------------------
  getAll(): Promise<PluginConfig[]>;
  get(id: string): Promise<PluginConfig | undefined>;
  getByKind(pluginKind: string): Promise<PluginConfig[]>;
  getByKindAndPlugin(pluginKind: string, pluginId: string): Promise<PluginConfig[]>;
  findBySiriusId(siriusId: string): Promise<PluginConfig | undefined>;
  create(config: InsertPluginConfig): Promise<PluginConfig>;
  update(id: string, config: Partial<InsertPluginConfig>): Promise<PluginConfig | undefined>;
  delete(id: string): Promise<boolean>;

  // --- Bulk write (transactional) ---------------------------------------
  /**
   * Create many base configs, each with an optional subsidiary row, in a
   * single transaction. Either every row is committed or none are. `type`
   * selects the subsidiary namespace for the `subsidiary` payloads. Used by
   * the bulk-create route to fan one plugin+settings across many
   * benefit × phase combinations atomically.
   */
  bulkCreateWithSubsidiary(
    type: string,
    rows: Array<{
      base: InsertPluginConfig;
      subsidiary?: ({ id?: string } & Record<string, unknown>) | null;
    }>,
  ): Promise<PluginConfig[]>;

  /**
   * Apply a partial base-config patch to many configs in a single
   * transaction. Either every update is committed or none are. Used by the
   * bulk apply-settings route to push one settings change across a
   * multi-selection of existing configs.
   */
  bulkUpdate(
    updates: Array<{ id: string; patch: Partial<InsertPluginConfig> }>,
  ): Promise<PluginConfig[]>;

  // --- Subsidiary access (1:1 by base id) --------------------------------
  /**
   * Generic subsidiary upsert dispatcher — routes a `{ id, ...cols }` row to
   * the internal subsidiary namespace for `type`. Returns `null` for kinds
   * without a subsidiary (e.g. "dashboard"). Keeps generic CRUD routes thin.
   * Per-kind subsidiary queries live in their own namespaces in
   * `plugin-configs-subsidiary.ts`; this base namespace only dispatches.
   */
  upsertSubsidiary(
    type: string,
    row: { id: string } & Record<string, unknown>,
  ): Promise<PluginConfigSubsidiary>;

  // --- Composed read + generic search ------------------------------------
  getWithSubsidiary(id: string): Promise<PluginConfigWithSubsidiary | undefined>;
  search(type: string, params?: PluginConfigSearchParams): Promise<PluginConfigWithSubsidiary[]>;

  // --- Concurrency guard ---------------------------------------------------
  /**
   * Serialize concurrent config writers on a logical key via a Postgres
   * transaction-scoped advisory lock (`pg_advisory_xact_lock`). Must be
   * called inside `runInTransaction`; the lock is released automatically at
   * commit/rollback. Used by the trust-eligibility phase-conflict guard so a
   * "search then write" check re-run inside the transaction cannot race a
   * simultaneous writer into creating duplicate benefit × phase configs.
   */
  acquireWriteLock(key: string): Promise<void>;
}

/** How one configuration is named where a person reads the log. */
function describeConfig(row: PluginConfig | null | undefined): string {
  if (!row) return "plugin configuration";
  const named = row.name ? ` "${row.name}"` : "";
  return `${row.pluginKind} configuration ${row.pluginId}${named}`;
}

/**
 * Audit + provenance for the unified plugin configuration table.
 *
 * `plugin_configs` is where component, cron, notifier, charge and dashboard
 * settings now live, so "who turned this off" is a question about this table.
 * Every mutation is logged and every mutation stamps the record's
 * `entity_metadata` row: saving, enabling, disabling and reordering all arrive
 * as `update` (there is no separate endpoint for any of them), so the log
 * entry's `changes` is what tells the three apart.
 *
 * `upsertSubsidiary` has to say what it does out loud. The middleware reads
 * create / update / delete out of a method NAME and this one is neither, so
 * without the hooks below a subsidiary write — the relational half of the same
 * configuration — would be logged with no before/after and no diff. It is a
 * modification OF THE CONFIG: the subsidiary row is the config's own second
 * half (its primary key is the config id), not a record of its own. A kind
 * with no subsidiary namespace writes nothing at all, and is not logged.
 */
function canonicalPluginConfigSearchKey(args: any[]): string {
  const [type, params] = args;
  if (!params || typeof params !== "object") {
    return JSON.stringify([type, {}]);
  }
  const normalized: Record<string, unknown> = {};
  for (const key of Object.keys(params).sort()) {
    const value = (params as Record<string, unknown>)[key];
    if (value !== undefined) normalized[key] = value;
  }
  return JSON.stringify([type, normalized]);
}

export const pluginConfigReadCacheConfig: StorageReadCacheConfig<PluginConfigStorage> = {
  module: "pluginConfigs",
  methods: {
    get: cachedRead(),
    getWithSubsidiary: cachedRead(),
    getByKind: cachedRead(),
    getByKindAndPlugin: cachedRead(),
    findBySiriusId: cachedRead(),
    getAll: cachedRead(),
    search: cachedRead(canonicalPluginConfigSearchKey),

    // Transaction-scoped advisory lock; never cached and never mutates rows.
    acquireWriteLock: uncachedRead(),

    create: invalidatingWrite(),
    update: invalidatingWrite(),
    delete: invalidatingWrite(),
    upsertSubsidiary: invalidatingWrite(),
    bulkCreateWithSubsidiary: invalidatingWrite(),
    bulkUpdate: invalidatingWrite(),
  },
};

export const pluginConfigLoggingConfig = defineLoggingConfig<PluginConfigStorage>({
  module: "pluginConfigs",
  table: "plugin_configs",
  state: { key: "config" },
  methods: {
    create: {
      getDescription: (_args, result) => `Created ${describeConfig(result)}`,
    },
    update: {
      getDescription: (_args, result, beforeState) =>
        `Updated ${describeConfig(result ?? beforeState?.config)}`,
    },
    delete: {
      getDescription: (_args, _result, beforeState) =>
        `Deleted ${describeConfig(beforeState?.config)}`,
    },
    upsertSubsidiary: {
      getEntityId: (args) => args[1]?.id,
      before: async (args, storage) => {
        const envelope = await (storage as PluginConfigStorage).getWithSubsidiary(args[1]?.id);
        return { config: envelope?.config, subsidiary: envelope?.subsidiary ?? null };
      },
      after: async (_args, result, _storage, beforeState) => ({
        config: beforeState?.config,
        subsidiary: (result ?? null) as PluginConfigSubsidiary,
      }),
      // A kind without a subsidiary namespace gets `null` back and no row is
      // written; there is nothing to report and nothing to stamp.
      shouldLog: (_args, result) => result !== null,
      metadataMode: "modified",
      getDescription: (_args, _result, beforeState) =>
        `Updated ${describeConfig(beforeState?.config)} settings`,
    },
  },
});

export function createPluginConfigStorageImpl(): PluginConfigStorage {
  /**
   * Internal per-kind subsidiary namespaces, keyed by the PluginKind
   * discriminator (the `:kind` URL segment / `plugin_kind` column value).
   * Kinds absent from this map (e.g. "dashboard") carry no relational
   * dimensions and live entirely in the base table. Each namespace owns the
   * queries for exactly one subsidiary table; this base namespace composes
   * them via the search dispatcher below.
   */
  const subsidiaries: Record<string, SubsidiaryStorage<PluginConfigSubsidiary & object, any>> = {
    charge: createChargeSubsidiaryStorage() as SubsidiaryStorage<any, any>,
    "dispatch-eligibility": createDispatchSubsidiaryStorage() as SubsidiaryStorage<any, any>,
    dashboard: createDashboardSubsidiaryStorage() as SubsidiaryStorage<any, any>,
    quicksearch: createQuicksearchSubsidiaryStorage() as SubsidiaryStorage<any, any>,
    "wc-vendors": createWcVendorsSubsidiaryStorage() as SubsidiaryStorage<any, any>,
    "event-notifier": createEventNotifierSubsidiaryStorage() as SubsidiaryStorage<any, any>,
    cron: createCronSubsidiaryStorage() as SubsidiaryStorage<any, any>,
    flood: createFloodSubsidiaryStorage() as SubsidiaryStorage<any, any>,
  };
  for (const descriptor of componentPluginConfigSubsidiaries) {
    if (Object.hasOwn(subsidiaries, descriptor.kind)) {
      throw new Error(`Duplicate plugin-config subsidiary kind: ${descriptor.kind}`);
    }
    subsidiaries[descriptor.kind] = descriptor.create();
  }

  /** Fetch the subsidiary row for a base config of a given type, if any. */
  async function getSubsidiary(type: string, id: string): Promise<PluginConfigSubsidiary> {
    const ns = subsidiaries[type];
    if (!ns) return null;
    const row = await ns.get(id);
    return (row as PluginConfigSubsidiary) ?? null;
  }

  return {
    // --- Base CRUD -------------------------------------------------------
    async getAll(): Promise<PluginConfig[]> {
      const client = getClient();
      const rows = await client.select().from(pluginConfigs);
      return rows.sort(
        (a, b) =>
          a.pluginKind.localeCompare(b.pluginKind) ||
          a.ordering - b.ordering ||
          a.pluginId.localeCompare(b.pluginId),
      );
    },

    async get(id: string): Promise<PluginConfig | undefined> {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigs).where(eq(pluginConfigs.id, id));
      return row || undefined;
    },

    async getByKind(pluginKind: string): Promise<PluginConfig[]> {
      const client = getClient();
      const rows = await client
        .select()
        .from(pluginConfigs)
        .where(eq(pluginConfigs.pluginKind, pluginKind))
        .orderBy(pluginConfigs.ordering, pluginConfigs.pluginId);
      return rows;
    },

    async getByKindAndPlugin(pluginKind: string, pluginId: string): Promise<PluginConfig[]> {
      const client = getClient();
      const rows = await client
        .select()
        .from(pluginConfigs)
        .where(and(eq(pluginConfigs.pluginKind, pluginKind), eq(pluginConfigs.pluginId, pluginId)))
        .orderBy(pluginConfigs.ordering, pluginConfigs.id);
      return rows;
    },

    async findBySiriusId(siriusId: string): Promise<PluginConfig | undefined> {
      const client = getClient();
      const [row] = await client
        .select()
        .from(pluginConfigs)
        .where(eq(pluginConfigs.siriusId, siriusId));
      return row || undefined;
    },

    async create(insertConfig: InsertPluginConfig): Promise<PluginConfig> {
      validate.validateOrThrow(insertConfig);
      const client = getClient();
      // Singleton-ness is a property of the plugin TYPE, read straight from its
      // manifest for this row's (kind, plugin id) — callers no longer pass it.
      // The boolean is persisted (`is_singleton`) so the partial unique index
      // can key off it, covering every singleton type rather than one kind.
      const enforceSingleton = isSingletonPluginType(
        insertConfig.pluginKind,
        insertConfig.pluginId,
      );
      // Singleton plugins permit exactly one config row (keyed by kind +
      // plugin id). The pre-check gives a friendly error for the common case;
      // the partial unique index `plugin_configs_singleton_uniq` is the
      // race-safe backstop (two concurrent inserts both pass the pre-check but
      // only one survives the index), translated below from a 23505 conflict.
      if (enforceSingleton) {
        const existing = await client
          .select({ id: pluginConfigs.id })
          .from(pluginConfigs)
          .where(
            and(
              eq(pluginConfigs.pluginKind, insertConfig.pluginKind),
              eq(pluginConfigs.pluginId, insertConfig.pluginId),
            ),
          );
        if (existing.length > 0) {
          throw new SingletonViolationError(
            `A configuration for "${insertConfig.pluginId}" already exists and cannot be duplicated.`,
          );
        }
      }
      let row;
      try {
        [row] = await client
          .insert(pluginConfigs)
          .values({ ...insertConfig, isSingleton: enforceSingleton })
          .returning();
      } catch (err) {
        if (
          enforceSingleton &&
          isUniqueViolation(err, "plugin_configs_singleton_uniq")
        ) {
          throw new SingletonViolationError(
            `A configuration for "${insertConfig.pluginId}" already exists and cannot be duplicated.`,
          );
        }
        throw err;
      }
      emitConfigSaved(row.pluginKind, row.id, "create");
      return row;
    },

    async update(id: string, configUpdate: Partial<InsertPluginConfig>): Promise<PluginConfig | undefined> {
      validate.validateOrThrow(id);
      const client = getClient();
      const finishChange = await preparePluginConfigChange({ configId: id, change: "update" });
      const [row] = await client
        .update(pluginConfigs)
        .set({ ...configUpdate })
        .where(eq(pluginConfigs.id, id))
        .returning();
      if (row) {
        emitConfigSaved(row.pluginKind, row.id, "update");
        await finishChange();
      }
      return row || undefined;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      // Read the kind first so the invalidation event can target this kind's
      // cache slice (the delete itself only returns the row count).
      const [existing] = await client
        .select({
          pluginKind: pluginConfigs.pluginKind,
          pluginId: pluginConfigs.pluginId,
        })
        .from(pluginConfigs)
        .where(eq(pluginConfigs.id, id));
      // A singleton plugin's one config row IS the plugin instance; deleting it
      // would orphan the plugin, so the operation is refused. Singleton-ness is
      // read from the plugin TYPE's manifest for this row's (kind, plugin id).
      if (existing && isSingletonPluginType(existing.pluginKind, existing.pluginId)) {
        throw new SingletonViolationError(
          `"${existing.pluginId}" is a built-in singleton and its configuration cannot be deleted.`,
        );
      }
      const finishChange = await preparePluginConfigChange({ configId: id, change: "delete" });
      // Subsidiary rows are removed automatically via ON DELETE CASCADE.
      const result = await runInTransaction(async () => {
        if (existing?.pluginKind === "wc-vendors") await wcStatsStorage.releaseConfiguration(id);
        return getClient().delete(pluginConfigs).where(eq(pluginConfigs.id, id)).returning();
      });
      const deleted = result.length > 0;
      if (deleted && existing) emitConfigSaved(existing.pluginKind, id, "delete");
      if (deleted) await finishChange();
      return deleted;
    },

    // --- Bulk write (transactional) -------------------------------------
    async bulkCreateWithSubsidiary(
      type: string,
      rows: Array<{
        base: InsertPluginConfig;
        subsidiary?: ({ id?: string } & Record<string, unknown>) | null;
      }>,
    ): Promise<PluginConfig[]> {
      if (rows.length === 0) return [];
      const ns = subsidiaries[type];
      return runInTransaction(async () => {
        const client = getClient();
        const created: PluginConfig[] = [];
        for (const { base, subsidiary } of rows) {
          validate.validateOrThrow(base);
          const [row] = await client.insert(pluginConfigs).values(base).returning();
          if (subsidiary && ns) {
            await ns.upsert({ ...subsidiary, id: row.id });
          }
          emitConfigSaved(row.pluginKind, row.id, "create");
          created.push(row);
        }
        return created;
      });
    },

    async bulkUpdate(
      updates: Array<{ id: string; patch: Partial<InsertPluginConfig> }>,
    ): Promise<PluginConfig[]> {
      if (updates.length === 0) return [];
      return runInTransaction(async () => {
        const client = getClient();
        const updated: PluginConfig[] = [];
        for (const { id, patch } of updates) {
          const [row] = await client
            .update(pluginConfigs)
            .set(patch)
            .where(eq(pluginConfigs.id, id))
            .returning();
          if (row) {
            emitConfigSaved(row.pluginKind, row.id, "update");
            updated.push(row);
          }
        }
        return updated;
      });
    },

    // --- Subsidiary access ----------------------------------------------
    async upsertSubsidiary(
      type: string,
      row: { id: string } & Record<string, unknown>,
    ): Promise<PluginConfigSubsidiary> {
      const ns = subsidiaries[type];
      if (!ns) return null;
      const result = (await ns.upsert(row)) as PluginConfigSubsidiary;
      // Covers non-route writers (e.g. the boot-time subsidiary backfill) that
      // touch a config's subsidiary row directly.
      emitConfigSaved(type, row.id, "update");
      return result;
    },

    // --- Composed read + generic search ---------------------------------
    async getWithSubsidiary(id: string): Promise<PluginConfigWithSubsidiary | undefined> {
      const client = getClient();
      const [config] = await client.select().from(pluginConfigs).where(eq(pluginConfigs.id, id));
      if (!config) return undefined;
      const subsidiary = await getSubsidiary(config.pluginKind, id);
      return { config, subsidiary };
    },

    /**
     * Generic search dispatcher. Applies base-table filters (pluginId,
     * enabled) and, for kinds with a subsidiary namespace, joins that table
     * and applies the namespace's own WHERE conditions. Callers pass a plain
     * params object and receive composed envelopes; the per-kind subsidiary
     * SQL lives in each subsidiary namespace.
     */
    async search(type: string, params: PluginConfigSearchParams = {}): Promise<PluginConfigWithSubsidiary[]> {
      const client = getClient();
      const ns = subsidiaries[type];

      // Base conditions shared by every kind.
      const baseConditions: SQL[] = [eq(pluginConfigs.pluginKind, type)];
      if (params.pluginId !== undefined) baseConditions.push(eq(pluginConfigs.pluginId, params.pluginId));
      if (params.enabled !== undefined) baseConditions.push(eq(pluginConfigs.enabled, params.enabled));
      if (params.siriusId !== undefined && params.siriusId !== null) {
        baseConditions.push(eq(pluginConfigs.siriusId, params.siriusId));
      }

      // Kinds without a subsidiary namespace: filter and return base rows only.
      if (!ns) {
        const rows = await client
          .select()
          .from(pluginConfigs)
          .where(and(...baseConditions))
          .orderBy(pluginConfigs.ordering, pluginConfigs.id);
        return rows.map((config) => ({ config, subsidiary: null }));
      }

      const table = ns.table;
      const subConditions = ns.buildConditions(params);
      const whereClause = and(...baseConditions, ...subConditions);
      const rows = await client
        .select({ config: pluginConfigs, subsidiary: table })
        .from(pluginConfigs)
        .innerJoin(table, eq((table as any).id, pluginConfigs.id))
        .where(whereClause)
        .orderBy(pluginConfigs.ordering, pluginConfigs.id);

      return rows.map((r) => ({
        config: r.config,
        subsidiary: (r.subsidiary as PluginConfigSubsidiary) ?? null,
      }));
    },

    // --- Concurrency guard -----------------------------------------------
    async acquireWriteLock(key: string): Promise<void> {
      if (!isInTransaction()) {
        throw new Error(
          "acquireWriteLock must be called inside runInTransaction — a transaction-scoped advisory lock is meaningless outside one",
        );
      }
      const client = getClient();
      // hashtext() maps the logical key to the advisory-lock keyspace; the
      // lock is released automatically when the transaction commits or rolls
      // back. Concurrent writers on the same key queue here, so the caller's
      // in-transaction conflict re-check always sees the previous writer's
      // committed rows.
      await client.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
    },
  };
}

/**
 * Replace raw bulk loops with transactional calls through the already-wrapped
 * per-record methods, so every base and subsidiary mutation receives the same
 * audit and entity-metadata treatment as an individual save.
 */
export function withAuditedPluginConfigBulkOperations(
  storage: PluginConfigStorage,
): PluginConfigStorage {
  return {
    ...storage,
    async bulkCreateWithSubsidiary(type, rows) {
      if (rows.length === 0) return [];
      return runInTransaction(async () => {
        const created: PluginConfig[] = [];
        for (const { base, subsidiary } of rows) {
          const row = await storage.create(base);
          if (subsidiary) {
            await storage.upsertSubsidiary(type, { ...subsidiary, id: row.id });
          }
          created.push(row);
        }
        return created;
      });
    },
    async bulkUpdate(updates) {
      if (updates.length === 0) return [];
      return runInTransaction(async () => {
        const updated: PluginConfig[] = [];
        for (const { id, patch } of updates) {
          const row = await storage.update(id, patch);
          if (row) updated.push(row);
        }
        return updated;
      });
    },
  };
}

export const pluginConfigStorage = defineStorage({
  name: "pluginConfigs",
  readCache: pluginConfigReadCacheConfig,
  logging: pluginConfigLoggingConfig,
  postWrap: withAuditedPluginConfigBulkOperations,
  build: () => createPluginConfigStorageImpl(),
});

/**
 * The composed `storage.pluginConfigs`: one instance, with the logging and
 * read-cache wrappers this module's configs ask for already applied.
 *
 * Call this rather than `createPluginConfigStorageImpl()`, which is assembly-only — an
 * instance built here would silently skip them.
 */
export function createPluginConfigStorage(): PluginConfigStorage {
  return getStorage(pluginConfigStorage);
}
