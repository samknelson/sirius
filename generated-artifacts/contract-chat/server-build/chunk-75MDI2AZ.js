import {
  getRequestContext,
  init_request_context,
  isFrameworkWrite
} from "./chunk-7WLAAWRF.js";
import {
  init_logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context,
  isInTransaction,
  onAfterCommit,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/system/entity-metadata-policy.ts
function isMetadataTableEligible(tableName) {
  const lowerName = tableName.toLowerCase();
  return !lowerName.includes("denorm") && !excludedMetadataTables.has(lowerName);
}
var EXCLUDED_METADATA_TABLES, excludedMetadataTables;
var init_entity_metadata_policy = __esm({
  "server/storage/system/entity-metadata-policy.ts"() {
    "use strict";
    EXCLUDED_METADATA_TABLES = [
      "auth_identities",
      "bulk_participants",
      "comm",
      "comm_tags",
      "job_runs",
      "processes",
      "esigs",
      "event_occurrences",
      "event_participants",
      "grievance_status_history",
      "sessions",
      "snapshots",
      "trust_wmb",
      "worker_aat",
      "worker_msh",
      "worker_wsh",
      "winston_logs",
      "worker_dispatch_asi",
      "worker_dispatch_department",
      "worker_dispatch_dnc",
      "worker_dispatch_eba",
      "worker_dispatch_hfe",
      "worker_dispatch_status",
      "ledger",
      "ledger_ea",
      "ledger_gateway_customers"
    ];
    excludedMetadataTables = new Set(EXCLUDED_METADATA_TABLES);
  }
});

// shared/utils/uuid/index.ts
function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
var UUID_PATTERN;
var init_uuid = __esm({
  "shared/utils/uuid/index.ts"() {
    "use strict";
    UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  }
});

// server/storage/system/entity-metadata-tables.ts
function isRecordId(value) {
  return isUuid(value);
}
function isPlainTableIdentifier(name) {
  return /^[a-z][a-z0-9_]*$/.test(name) && name.length <= 63;
}
function judgeSweepTable(tableName, facts) {
  if (!isPlainTableIdentifier(tableName)) {
    return { sweepable: false, reason: "not a plain table name" };
  }
  if (!facts.exists) {
    return { sweepable: false, reason: "no such table (component disabled, or dropped)" };
  }
  if (facts.idColumnType === null) {
    return { sweepable: false, reason: "no id column to join on" };
  }
  if (!RECORD_ID_COLUMN_TYPES.has(facts.idColumnType)) {
    return {
      sweepable: false,
      reason: `id column is ${facts.idColumnType}, which cannot hold a record id`
    };
  }
  const stranger = facts.sampleIds.find((id) => !isRecordId(id));
  if (stranger !== void 0) {
    return { sweepable: false, reason: "id column does not hold record ids" };
  }
  return { sweepable: true };
}
var RECORD_ID_SQL_PATTERN, RECORD_ID_COLUMN_TYPES;
var init_entity_metadata_tables = __esm({
  "server/storage/system/entity-metadata-tables.ts"() {
    "use strict";
    init_uuid();
    init_entity_metadata_policy();
    RECORD_ID_SQL_PATTERN = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
    RECORD_ID_COLUMN_TYPES = /* @__PURE__ */ new Set(["uuid", "character varying", "text"]);
  }
});

// server/storage/system/entity-metadata.ts
import { sql } from "drizzle-orm";
function acceptsId(entityId, tableName, operation) {
  if (isRecordId(entityId)) return true;
  if (typeof entityId === "string" && entityId.trim() !== "") {
    reportRefusal("logged entity id is not a record id", {
      entityId,
      tableName,
      operation
    });
  }
  return false;
}
function reportRefusal(reason, detail) {
  storageLogger.warn(`Entity metadata: ${reason}`, {
    module: "entityMetadata",
    operation: "refused",
    description: reason,
    meta: detail
  });
}
async function resolveContextForTable(tableName, operation) {
  const { getMetadataContextForTable } = await import("./entity-metadata-record-tables-7YKSERP3.js");
  const context = getMetadataContextForTable(tableName);
  if (!context) {
    reportRefusal("logged table has no eligible metadata context", { tableName, operation });
    return void 0;
  }
  return { contextId: context.contextId, tableName: context.tableName };
}
async function isKnownContext(contextId) {
  const { isMetadataRecordContext } = await import("./entity-metadata-record-tables-7YKSERP3.js");
  return isMetadataRecordContext(contextId);
}
function serialize(entityId, run) {
  const queue = queues.get(entityId) ?? {
    tail: Promise.resolve(),
    outstanding: 0,
    forgotten: false
  };
  queues.set(entityId, queue);
  queue.outstanding += 1;
  const finished = queue.tail.then(() => run(queue));
  queue.tail = finished.then(
    () => void 0,
    () => void 0
  );
  return finished.finally(() => {
    queue.outstanding -= 1;
    if (queue.outstanding === 0 && queues.get(entityId) === queue) {
      queues.delete(entityId);
    }
  });
}
function personNameFrom(row, prefix) {
  const part = (key) => {
    const value = row[`${prefix}_${key}`];
    return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  };
  const full = [part("first_name"), part("last_name")].filter(Boolean).join(" ");
  if (full) return full;
  return part("email");
}
function stampFrom(row, dateColumn, personPrefix) {
  const raw = row[dateColumn];
  const date = raw instanceof Date ? raw : typeof raw === "string" ? new Date(raw) : null;
  return { date, personName: personNameFrom(row, personPrefix) };
}
function viewFrom(row) {
  return {
    seq: Number(row.seq),
    rev: Number(row.rev),
    contextId: String(row.context_id),
    entityId: String(row.entity_id),
    created: stampFrom(row, "created_date", "created"),
    modified: stampFrom(row, "modified_date", "modified"),
    subrecordModified: stampFrom(row, "subrecord_modified_date", "subrecord")
  };
}
function snapshotStamp(stamp) {
  return {
    date: stamp.date?.toISOString() ?? null,
    personName: stamp.personName
  };
}
function snapshotMetadataFromView(metadata) {
  return {
    seq: metadata.seq,
    rev: metadata.rev,
    contextId: metadata.contextId,
    entityId: metadata.entityId,
    created: snapshotStamp(metadata.created),
    modified: snapshotStamp(metadata.modified),
    subrecordModified: snapshotStamp(metadata.subrecordModified)
  };
}
async function hasContextIdColumn() {
  if (contextIdColumnAvailable === true) return true;
  const client = getClient();
  const result = await client.execute(sql`
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'entity_metadata'
      AND column_name = 'context_id'
    LIMIT 1
  `);
  contextIdColumnAvailable = (result.rows?.length ?? 0) > 0;
  return contextIdColumnAvailable;
}
async function forget(contextId, entityId) {
  if (!await hasContextIdColumn()) return false;
  let removed = false;
  await serialize(entityId, async (queue) => {
    queue.forgotten = true;
    const client = getClient();
    const result = await client.execute(sql`
      DELETE FROM entity_metadata
      WHERE entity_id = ${entityId} AND context_id = ${contextId}
    `);
    removed = (result.rowCount ?? result.rows?.length ?? 0) > 0;
  });
  return removed;
}
function createEntityMetadataStorage() {
  async function reportTableMismatch(contextId, entityId) {
    const client = getClient();
    const existing = await client.execute(
      sql`SELECT context_id FROM entity_metadata WHERE entity_id = ${entityId}`
    );
    const held = existing.rows?.[0]?.context_id;
    reportRefusal("record id already belongs to another metadata context", {
      entityId,
      declaredContext: contextId,
      storedContext: held ?? null
    });
  }
  return {
    async get(entityId) {
      if (!isRecordId(entityId)) return void 0;
      const client = getClient();
      const result = await client.execute(sql`
        ${VIEW_SELECT} WHERE m.entity_id = ${entityId}
      `);
      const row = result.rows?.[0];
      return row && await isKnownContext(String(row.context_id)) ? viewFrom(row) : void 0;
    },
    async getByMetadataId(metadataId) {
      if (!isRecordId(metadataId)) return void 0;
      const client = getClient();
      const result = await client.execute(sql`
        ${VIEW_SELECT} WHERE m.id = ${metadataId}
      `);
      const row = result.rows?.[0];
      return row && await isKnownContext(String(row.context_id)) ? viewFrom(row) : void 0;
    },
    async getBySequence(seq) {
      if (!Number.isSafeInteger(seq) || seq <= 0) return void 0;
      const client = getClient();
      const result = await client.execute(sql`
        ${VIEW_SELECT} WHERE m.seq = ${seq}
      `);
      const row = result.rows?.[0];
      return row && await isKnownContext(String(row.context_id)) ? viewFrom(row) : void 0;
    },
    async getMany(entityIds) {
      const byId = /* @__PURE__ */ new Map();
      const ids = Array.from(new Set(entityIds.filter(isRecordId)));
      if (ids.length === 0) return byId;
      const client = getClient();
      const result = await client.execute(sql`
        ${VIEW_SELECT}
        WHERE m.entity_id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
      `);
      for (const raw of result.rows ?? []) {
        const view = viewFrom(raw);
        if (await isKnownContext(view.contextId)) byId.set(view.entityId, view);
      }
      return byId;
    },
    async getSnapshotMetadata(entityId) {
      const metadata = await this.get(entityId);
      if (!metadata) return null;
      return snapshotMetadataFromView(metadata);
    },
    async recordMutation({ tableName, entityId, at, actorId, created }) {
      if (!await hasContextIdColumn()) return;
      const context = await resolveContextForTable(tableName, "mutation");
      if (!context) return;
      const contextId = context.contextId;
      if (!acceptsId(entityId, tableName, "mutation")) return;
      return serialize(entityId, async (queue) => {
        if (queue.forgotten) return;
        const client = getClient();
        const createdBy = created ? actorId ?? null : null;
        const result = await client.execute(sql`
          INSERT INTO entity_metadata (
            context_id, entity_id,
            created_date, created_by,
            modified_date, modified_by
          )
          VALUES (
            ${contextId}, ${entityId},
            ${at}, ${createdBy},
            ${at}, ${actorId ?? null}
          )
          ON CONFLICT (entity_id) DO UPDATE SET
            rev = entity_metadata.rev + 1,
            created_date = LEAST(entity_metadata.created_date, EXCLUDED.created_date),
            created_by = COALESCE(entity_metadata.created_by, EXCLUDED.created_by),
            modified_date = GREATEST(entity_metadata.modified_date, EXCLUDED.modified_date),
            modified_by = CASE
              WHEN entity_metadata.modified_date IS NULL
                OR entity_metadata.modified_date <= EXCLUDED.modified_date
              THEN EXCLUDED.modified_by
              ELSE entity_metadata.modified_by
            END
          WHERE entity_metadata.context_id = EXCLUDED.context_id
          RETURNING id
        `);
        if ((result.rowCount ?? result.rows?.length ?? 0) === 0) {
          await reportTableMismatch(contextId, entityId);
        }
      });
    },
    async recordSubrecordTouch({ tableName, entityId, at, actorId }) {
      if (!await hasContextIdColumn()) return;
      const context = await resolveContextForTable(tableName, "subrecord touch");
      if (!context) return;
      const contextId = context.contextId;
      if (!acceptsId(entityId, tableName, "subrecord touch")) return;
      return serialize(entityId, async (queue) => {
        if (queue.forgotten) return;
        const client = getClient();
        const result = await client.execute(sql`
          INSERT INTO entity_metadata (
            context_id, entity_id,
            created_date,
            modified_date,
            subrecord_modified_date, subrecord_modified_by
          )
          VALUES (
            ${contextId}, ${entityId},
            ${at},
            ${at},
            ${at}, ${actorId ?? null}
          )
          ON CONFLICT (entity_id) DO UPDATE SET
            rev = entity_metadata.rev + 1,
            created_date = LEAST(entity_metadata.created_date, EXCLUDED.created_date),
            -- The record itself did not change, so the modified stamp is not
            -- advanced and no modifier is named. It is only FILLED IN when it
            -- is still empty: the row must never hold an empty created or
            -- modified date, and this is the one write that can create a row
            -- for a record whose own mutations we have never observed.
            modified_date = COALESCE(entity_metadata.modified_date, EXCLUDED.modified_date),
            subrecord_modified_date = GREATEST(
              entity_metadata.subrecord_modified_date,
              EXCLUDED.subrecord_modified_date
            ),
            subrecord_modified_by = CASE
              WHEN entity_metadata.subrecord_modified_date IS NULL
                OR entity_metadata.subrecord_modified_date <= EXCLUDED.subrecord_modified_date
              THEN EXCLUDED.subrecord_modified_by
              ELSE entity_metadata.subrecord_modified_by
            END
          WHERE entity_metadata.context_id = EXCLUDED.context_id
          RETURNING id
        `);
        if ((result.rowCount ?? result.rows?.length ?? 0) === 0) {
          await reportTableMismatch(contextId, entityId);
        }
      });
    },
    async recordFirstObservation({ tableName, entityId, at }) {
      if (!await hasContextIdColumn()) return false;
      const context = await resolveContextForTable(tableName, "first observation");
      if (!context) return false;
      const contextId = context.contextId;
      if (!acceptsId(entityId, tableName, "first observation")) return false;
      let written = false;
      await serialize(entityId, async (queue) => {
        if (queue.forgotten) return;
        const client = getClient();
        const result = await client.execute(sql`
          INSERT INTO entity_metadata (
            context_id, entity_id,
            created_date, modified_date
          )
          VALUES (
            ${contextId}, ${entityId},
            ${at}, ${at}
          )
          ON CONFLICT (entity_id) DO NOTHING
          RETURNING id
        `);
        written = (result.rowCount ?? result.rows?.length ?? 0) > 0;
      });
      return written;
    },
    async recordDeletion({ tableName, entityId }) {
      if (!await hasContextIdColumn()) return;
      const context = await resolveContextForTable(tableName, "deletion");
      if (!context) return;
      if (!acceptsId(entityId, tableName, "deletion")) return;
      await forget(context.contextId, entityId);
    },
    async listContexts() {
      const client = getClient();
      const result = await client.execute(sql`
        SELECT DISTINCT context_id FROM entity_metadata ORDER BY context_id
      `);
      const contextIds = (result.rows ?? []).map(
        (row) => String(row.context_id)
      );
      const known = await Promise.all(contextIds.map(async (contextId) => [contextId, await isKnownContext(contextId)]));
      return known.filter(([, present]) => present).map(([contextId]) => contextId);
    },
    async checkContext(contextId) {
      const context = await import("./entity-metadata-record-tables-7YKSERP3.js").then(
        ({ getMetadataRecordContext }) => getMetadataRecordContext(contextId)
      );
      if (!context) return { sweepable: false, reason: "not a registered metadata context" };
      const tableName = context.tableName;
      if (!isPlainTableIdentifier(tableName)) {
        return judgeSweepTable(tableName, { exists: false, idColumnType: null, sampleIds: [] });
      }
      const client = getClient();
      const catalog = await client.execute(sql`
        SELECT
          EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = ${tableName}
          ) AS table_exists,
          (
            SELECT data_type FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = ${tableName}
              AND column_name = 'id'
          ) AS id_type
      `);
      const row = catalog.rows?.[0] ?? {};
      const exists = row.table_exists === true || row.table_exists === "t";
      const idColumnType = typeof row.id_type === "string" ? row.id_type : null;
      const facts = { exists, idColumnType, sampleIds: [] };
      if (exists && idColumnType !== null) {
        const sample = await client.execute(
          sql`SELECT id::text AS id FROM ${sql.raw(`"${tableName}"`)} WHERE id IS NOT NULL LIMIT ${SAMPLE_SIZE}`
        );
        facts.sampleIds = (sample.rows ?? []).map(
          (r) => String(r.id)
        );
      }
      return judgeSweepTable(tableName, facts);
    },
    async findOrphans(contextId, limit) {
      const context = await import("./entity-metadata-record-tables-7YKSERP3.js").then(
        ({ getMetadataRecordContext }) => getMetadataRecordContext(contextId)
      );
      if (!context) {
        throw new Error(`Refusing to sweep entity_metadata against "${contextId}": not a registered metadata context`);
      }
      const tableName = context.tableName;
      if (!isPlainTableIdentifier(tableName)) {
        throw new Error(`Refusing to sweep entity_metadata against "${tableName}": not a table name`);
      }
      const client = getClient();
      const result = await client.execute(sql`
        SELECT m.entity_id
        FROM entity_metadata m
        WHERE m.context_id = ${contextId}
          AND NOT EXISTS (
            SELECT 1 FROM ${sql.raw(`"${tableName}"`)} t WHERE t.id::text = m.entity_id
          )
        LIMIT ${limit}
      `);
      return (result.rows ?? []).map(
        (row) => String(row.entity_id)
      );
    },
    async removeOrphans(contextId, entityIds) {
      let removed = 0;
      for (const entityId of entityIds) {
        if (!isRecordId(entityId)) continue;
        if (await forget(contextId, entityId)) removed += 1;
      }
      return removed;
    }
  };
}
var queues, VIEW_SELECT, SAMPLE_SIZE, contextIdColumnAvailable, entityMetadataStorage;
var init_entity_metadata = __esm({
  "server/storage/system/entity-metadata.ts"() {
    "use strict";
    init_transaction_context();
    init_logger();
    init_entity_metadata_tables();
    init_entity_metadata_tables();
    queues = /* @__PURE__ */ new Map();
    VIEW_SELECT = sql`
  SELECT
    m.seq, m.rev, m.context_id, m.entity_id,
    m.created_date, m.modified_date, m.subrecord_modified_date,
    cu.first_name AS created_first_name,
    cu.last_name  AS created_last_name,
    cu.email      AS created_email,
    mu.first_name AS modified_first_name,
    mu.last_name  AS modified_last_name,
    mu.email      AS modified_email,
    su.first_name AS subrecord_first_name,
    su.last_name  AS subrecord_last_name,
    su.email      AS subrecord_email
  FROM entity_metadata m
  LEFT JOIN users cu ON cu.id = m.created_by
  LEFT JOIN users mu ON mu.id = m.modified_by
  LEFT JOIN users su ON su.id = m.subrecord_modified_by
`;
    SAMPLE_SIZE = 20;
    entityMetadataStorage = createEntityMetadataStorage();
  }
});

// server/storage/middleware/logging.ts
function getLoggedTableNames() {
  return Array.from(loggedTableNames).sort();
}
function getModulesNamingTablesAtRuntime() {
  return Array.from(modulesNamingTablesAtRuntime).sort();
}
function noteLoggedTable(module, resolver) {
  if (resolver === void 0) return;
  if (typeof resolver === "string") {
    loggedTableNames.add(resolver);
    return;
  }
  modulesNamingTablesAtRuntime.add(module);
}
function defineLoggingConfig(opts) {
  const methods = {};
  for (const key of Object.keys(opts.methods)) {
    const m = opts.methods[key] || {};
    methods[key] = { enabled: true, ...m };
  }
  return {
    module: opts.module,
    table: opts.table,
    hostTable: opts.hostTable,
    metadataMode: opts.metadataMode,
    metadataTiming: opts.metadataTiming,
    useDefaults: true,
    state: opts.state,
    getter: opts.getter,
    hostEntityId: opts.hostEntityId,
    hostEntityIdField: opts.hostEntityIdField,
    methods
  };
}
function withMasqueradeMeta(details, context) {
  if (!context?.originalUserId) return details;
  return {
    ...details,
    masqueradedBy: {
      userId: context.originalUserId,
      userEmail: context.originalUserEmail
    }
  };
}
function resolveHooks(key, methodConfig, config, storage) {
  if (!config.useDefaults) {
    return {
      getEntityId: methodConfig.getEntityId,
      getHostEntityId: methodConfig.getHostEntityId,
      before: methodConfig.before,
      after: methodConfig.after,
      getDescription: methodConfig.getDescription
    };
  }
  const has = (k) => Object.prototype.hasOwnProperty.call(methodConfig, k);
  const lower = key.toLowerCase();
  const isBulkCreate = /^(bulkCreate|createMany)/i.test(key);
  const isBulkUpdate = /^(bulkUpdate|updateMany)/i.test(key);
  const isBulkDelete = /^(bulkDelete|deleteMany)/i.test(key);
  const isBulk = isBulkCreate || isBulkUpdate || isBulkDelete;
  const isCreate = !isBulk && lower.startsWith("create");
  const isUpdate = !isBulk && lower.startsWith("update");
  const isDelete = !isBulk && lower.startsWith("delete");
  const isSingle = isCreate || isUpdate || isDelete;
  const isConventional = isSingle || isBulk;
  const stateKey = config.state?.key;
  const getterName = config.getter || "get";
  const getterFn = typeof storage[getterName] === "function" ? storage[getterName].bind(storage) : null;
  const wrap = (value) => stateKey ? { [stateKey]: value } : value;
  let defaultGetEntityId;
  let defaultBefore;
  let defaultAfter;
  const metadataFn = methodConfig.metadata;
  const state = methodConfig.state;
  const previousStateKey = isUpdate && state?.previousKey ? state.previousKey : void 0;
  const includeAfterOnDelete = isDelete && state?.includeOnDelete === true;
  const entityIdFallback = isCreate ? state?.fallbackId : void 0;
  const hostField = methodConfig.hostEntityIdField ?? config.hostEntityIdField;
  const wrapAfterWithExtras = async (args, result, beforeState, base) => {
    const out = { ...base };
    if (previousStateKey && stateKey && beforeState && stateKey in beforeState) {
      out[previousStateKey] = beforeState[stateKey];
    }
    if (metadataFn) {
      out.metadata = await metadataFn(args, result, beforeState);
    }
    return out;
  };
  if (isSingle) {
    defaultGetEntityId = (args, result) => isCreate ? result?.id ?? entityIdFallback : args[0];
    if (!isCreate && getterFn) {
      defaultBefore = async (args) => wrap(await getterFn(args[0]));
    }
    if (!isDelete) {
      defaultAfter = async (args, result, _storage, beforeState) => stateKey || metadataFn || previousStateKey ? wrapAfterWithExtras(args, result, beforeState, stateKey ? { [stateKey]: result } : { result }) : wrap(result);
    } else if (includeAfterOnDelete && stateKey) {
      defaultAfter = async (args, result, _storage, beforeState) => wrapAfterWithExtras(args, result, beforeState, {
        deleted: result,
        [stateKey]: beforeState?.[stateKey]
      });
    }
  } else if (isBulk) {
    defaultGetEntityId = (args, result) => {
      const items = isBulkCreate ? result : args[0];
      const count = Array.isArray(items) ? items.length : 0;
      return `batch of ${count}`;
    };
    if (!isBulkDelete) {
      defaultAfter = async (_args, result) => ({
        count: Array.isArray(result) ? result.length : result ?? 0
      });
    }
  }
  void isConventional;
  let defaultGetHostEntityId;
  if (hostField) {
    if (isCreate) {
      defaultGetHostEntityId = (_args, result) => result?.[hostField];
    } else {
      defaultGetHostEntityId = (args, result, beforeState) => result?.[hostField] ?? args[0]?.[hostField] ?? (stateKey ? beforeState?.[stateKey]?.[hostField] : beforeState?.[hostField]);
    }
  }
  let defaultGetDescription;
  if (methodConfig.describe && (isCreate || isUpdate || isDelete)) {
    const d = methodConfig.describe;
    const defaultName = d.defaultName ?? "Unknown";
    const readBefore = (beforeState) => stateKey ? beforeState?.[stateKey] : beforeState;
    defaultGetDescription = async (args, result, beforeState) => {
      const beforeRow = readBefore(beforeState);
      const stateRow = isCreate ? result ?? args[0] : isDelete ? beforeRow : result ?? beforeRow;
      const previousRow = isUpdate ? beforeRow : void 0;
      const idPart = d.id ? `[${stateRow?.[d.id] || previousRow?.[d.id] || ""}] ` : "";
      const name = d.name ? stateRow?.[d.name] || previousRow?.[d.name] || defaultName : defaultName;
      if (isCreate) return `Created ${d.label} ${idPart}${name}`;
      if (isDelete) return `Deleted ${d.label} ${idPart}${name}`;
      const oldName = d.name ? previousRow?.[d.name] || defaultName : defaultName;
      if (oldName !== name) {
        return `Updated ${d.label} ${idPart}${oldName} \u2192 ${name}`;
      }
      return `Updated ${d.label} ${idPart}${name}`;
    };
  }
  return {
    getEntityId: has("getEntityId") ? methodConfig.getEntityId : defaultGetEntityId,
    getHostEntityId: has("getHostEntityId") ? methodConfig.getHostEntityId : defaultGetHostEntityId ?? config.hostEntityId,
    before: has("before") ? methodConfig.before : defaultBefore,
    after: has("after") ? methodConfig.after : defaultAfter,
    getDescription: methodConfig.getDescription ?? defaultGetDescription
  };
}
async function resolveMetadataMode(methodKey, methodConfig, configMode, args, result, beforeState) {
  if (typeof methodConfig.metadataMode === "function") {
    return methodConfig.metadataMode(args, result, beforeState);
  }
  if (methodConfig.metadataMode) return methodConfig.metadataMode;
  if (configMode) return configMode;
  if (/^(bulkCreate|createMany|bulkUpdate|updateMany|bulkDelete|deleteMany)/i.test(methodKey)) {
    return "none";
  }
  const lower = methodKey.toLowerCase();
  if (lower.startsWith("create")) return "created";
  if (lower.startsWith("delete")) return "deleted";
  return "modified";
}
function resolveMetadataTiming(methodConfig, config) {
  return methodConfig.metadataTiming ?? config.metadataTiming ?? "afterCommit";
}
async function resolveTable(resolver, args, result, beforeState) {
  if (typeof resolver === "function") return resolver(args, result, beforeState);
  return resolver;
}
async function maintainEntityMetadata(params) {
  const {
    config,
    methodConfig,
    args,
    result,
    beforeState,
    at,
    actorId,
    metadataMode
  } = params;
  const tableName = metadataMode === "none" ? void 0 : await resolveTable(
    methodConfig.table ?? config.table,
    args,
    result,
    beforeState
  );
  const entityId = methodConfig.metadataEntityId ? await methodConfig.metadataEntityId(args, result, beforeState) : params.loggedEntityId;
  const hostTable = await resolveTable(
    methodConfig.hostTable ?? config.hostTable,
    args,
    result,
    beforeState
  );
  const hostEntityId = params.hostEntityId;
  if (metadataMode !== "none" && tableName && entityId !== void 0 && entityId !== null) {
    if (metadataMode === "deleted") {
      await entityMetadataStorage.recordDeletion({ tableName, entityId });
    } else {
      await entityMetadataStorage.recordMutation({
        tableName,
        entityId,
        at,
        actorId,
        created: metadataMode === "created"
      });
    }
  }
  if (hostTable && hostEntityId && hostEntityId !== entityId && (metadataMode !== "none" || methodConfig.metadataHostTouch)) {
    await entityMetadataStorage.recordSubrecordTouch({
      tableName: hostTable,
      entityId: hostEntityId,
      at,
      actorId
    });
  }
}
function withStorageLogging(storage, config) {
  noteLoggedTable(config.module, config.table);
  noteLoggedTable(config.module, config.hostTable);
  for (const methodConfig of Object.values(config.methods)) {
    noteLoggedTable(config.module, methodConfig?.table);
    noteLoggedTable(config.module, methodConfig?.hostTable);
  }
  const wrappedStorage = {};
  for (const key in storage) {
    const method = storage[key];
    const methodConfig = config.methods[key];
    if (typeof method !== "function") {
      wrappedStorage[key] = method;
      continue;
    }
    if (!methodConfig || methodConfig.enabled === false) {
      wrappedStorage[key] = method.bind(storage);
      continue;
    }
    const hooks = resolveHooks(key, methodConfig, config, storage);
    wrappedStorage[key] = async function(...args) {
      let beforeState;
      let afterState;
      let result;
      let error;
      try {
        if (hooks.before) {
          beforeState = await hooks.before(args, storage);
        }
        result = await method.apply(storage, args);
        const completedAt = /* @__PURE__ */ new Date();
        const actorAtCompletion = getRequestContext()?.userId ?? null;
        if (methodConfig.shouldLog && !methodConfig.shouldLog(args, result)) {
          return result;
        }
        if (hooks.after) {
          afterState = await hooks.after(args, result, storage, beforeState);
        }
        const details = {
          args: methodConfig.logArgs ? methodConfig.logArgs(args) : args
        };
        if (beforeState !== void 0) {
          details.before = beforeState;
        }
        if (afterState !== void 0) {
          details.after = afterState;
        }
        const changes = beforeState !== void 0 && afterState !== void 0 ? calculateChanges(beforeState, afterState) : {};
        if (Object.keys(changes).length > 0) {
          details.changes = changes;
        }
        let ids;
        const resolveIds = () => ids ??= (async () => ({
          entityId: hooks.getEntityId ? await hooks.getEntityId(args, result, beforeState) : void 0,
          hostEntityId: hooks.getHostEntityId ? await hooks.getHostEntityId(args, result, beforeState) : void 0
        }))();
        const metadataMode = await resolveMetadataMode(
          String(key),
          methodConfig,
          config.metadataMode,
          args,
          result,
          beforeState
        );
        const metadataTiming = resolveMetadataTiming(methodConfig, config);
        const maintain = async () => {
          const resolved = await resolveIds();
          await maintainEntityMetadata({
            config,
            methodConfig,
            args,
            result,
            beforeState,
            loggedEntityId: resolved.entityId,
            hostEntityId: resolved.hostEntityId,
            at: completedAt,
            actorId: actorAtCompletion,
            metadataMode
          });
        };
        if (metadataTiming === "transactional") {
          if (isInTransaction()) {
            await maintain();
          } else {
            try {
              await runOutsideTransaction(maintain);
            } catch (metadataError) {
              console.error("Error maintaining entity metadata:", metadataError);
            }
          }
        } else {
          onAfterCommit(() => {
            setImmediate(async () => {
              try {
                await runOutsideTransaction(maintain);
              } catch (metadataError) {
                console.error("Error maintaining entity metadata:", metadataError);
              }
            });
          });
        }
        if (isFrameworkWrite()) return result;
        setImmediate(async () => {
          try {
            const context = getRequestContext();
            const { entityId, hostEntityId } = await resolveIds();
            let description;
            if (hooks.getDescription) {
              description = await hooks.getDescription(args, result, beforeState, afterState, storage);
            } else {
              description = generateDescription(
                config.module,
                String(key),
                entityId,
                beforeState,
                afterState,
                changes
              );
            }
            storageLogger.info(`Storage operation: ${config.module}.${String(key)}`, {
              module: config.module,
              operation: String(key),
              entity_id: entityId,
              host_entity_id: hostEntityId,
              description,
              // Audit attribution uses the effective actor (the masqueraded
              // user while masquerading). The real session user, if
              // different, is recorded in meta.masqueradedBy below.
              user_id: context?.userId,
              user_email: context?.userEmail,
              ip_address: context?.ipAddress,
              meta: withMasqueradeMeta(details, context)
              // Nest details under 'meta' to match JSONB column
            });
          } catch (loggingError) {
            console.error("Error in deferred logging:", loggingError);
          }
        });
        return result;
      } catch (err) {
        error = err;
        const details = {
          args: methodConfig.logArgs ? methodConfig.logArgs(args) : args,
          error: error instanceof Error ? {
            message: error.message,
            stack: error.stack,
            name: error.name
          } : error
        };
        if (beforeState !== void 0) {
          details.before = beforeState;
        }
        setImmediate(async () => {
          try {
            const context = getRequestContext();
            const entityId = hooks.getEntityId ? await hooks.getEntityId(args, void 0, beforeState) : void 0;
            const hostEntityId = hooks.getHostEntityId ? await hooks.getHostEntityId(args, void 0, beforeState) : void 0;
            const description = `Failed to ${String(key)} on ${config.module} "${entityId || "unknown"}"`;
            storageLogger.error(`Storage operation failed: ${config.module}.${String(key)}`, {
              module: config.module,
              operation: String(key),
              entity_id: entityId,
              host_entity_id: hostEntityId,
              description,
              // Audit attribution uses the effective actor (the masqueraded
              // user while masquerading). The real session user, if
              // different, is recorded in meta.masqueradedBy below.
              user_id: context?.userId,
              user_email: context?.userEmail,
              ip_address: context?.ipAddress,
              meta: withMasqueradeMeta(details, context)
              // Nest details under 'meta' to match JSONB column
            });
          } catch (loggingError) {
            console.error("Error in deferred error logging:", loggingError);
          }
        });
        throw err;
      }
    };
  }
  return wrappedStorage;
}
function calculateChanges(before, after) {
  if (before === null || before === void 0 || after === null || after === void 0) {
    return {};
  }
  if (typeof before !== "object" || typeof after !== "object") {
    return before !== after ? { value: { from: before, to: after } } : {};
  }
  const changes = {};
  const allKeys = Array.from(/* @__PURE__ */ new Set([...Object.keys(before), ...Object.keys(after)]));
  for (const key of allKeys) {
    const beforeValue = before[key];
    const afterValue = after[key];
    if (JSON.stringify(beforeValue) !== JSON.stringify(afterValue)) {
      changes[key] = { from: beforeValue, to: afterValue };
    }
  }
  return changes;
}
function getEntityType(module) {
  const parts = module.split(".");
  const lastPart = parts[parts.length - 1];
  const singularMap = {
    "variables": "variable",
    "users": "user",
    "workers": "worker",
    "employers": "employer",
    "addresses": "address",
    "phoneNumbers": "phone number",
    "contacts": "contact",
    "options": "option",
    "benefits": "benefit",
    "accounts": "account",
    "trust-providers": "trust provider"
  };
  return singularMap[lastPart] || lastPart;
}
function buildContactDisplayName(contact) {
  if (!contact) return null;
  const parts = [];
  if (contact.title) parts.push(contact.title);
  if (contact.given) parts.push(contact.given);
  if (contact.middle) parts.push(contact.middle);
  if (contact.family) parts.push(contact.family);
  if (contact.generational) parts.push(contact.generational);
  if (contact.credentials) parts.push(contact.credentials);
  return parts.length > 0 ? parts.join(" ") : null;
}
function generateDescription(module, operation, entityId, beforeState, afterState, changes) {
  let entityName;
  if (module === "contacts" || module.startsWith("contacts.")) {
    const state = afterState || beforeState;
    const displayName = buildContactDisplayName(state);
    entityName = displayName || state?.name || entityId || "unknown";
  } else {
    entityName = beforeState?.name || afterState?.name || entityId || "unknown";
  }
  const entityType = getEntityType(module);
  const operationType = operation.toLowerCase();
  if (operationType.includes("create")) {
    return `Created ${entityType} "${entityName}"`;
  }
  if (operationType.includes("delete")) {
    return `Deleted ${entityType} "${entityName}"`;
  }
  if (operationType.includes("update")) {
    const changedFields = Object.keys(changes);
    if (changedFields.length === 0) {
      return `Updated ${entityType} "${entityName}" (no changes detected)`;
    }
    if (changedFields.length === 1 && changedFields[0] === "value") {
      const change = changes.value;
      const fromValue = formatValue(change.from);
      const toValue = formatValue(change.to);
      return `Updated ${entityType} "${entityName}" from ${fromValue} to ${toValue}`;
    }
    const fieldList = changedFields.join(", ");
    return `Updated ${entityType} "${entityName}" (changed: ${fieldList})`;
  }
  return `${operation} on ${entityType} "${entityName}"`;
}
function formatValue(value) {
  if (value === null || value === void 0) {
    return "null";
  }
  if (typeof value === "string") {
    return `"${value}"`;
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}
var loggedTableNames, modulesNamingTablesAtRuntime;
var init_logging = __esm({
  "server/storage/middleware/logging.ts"() {
    "use strict";
    init_logger();
    init_request_context();
    init_transaction_context();
    init_entity_metadata();
    loggedTableNames = /* @__PURE__ */ new Set();
    modulesNamingTablesAtRuntime = /* @__PURE__ */ new Set();
  }
});

export {
  isUuid,
  init_uuid,
  EXCLUDED_METADATA_TABLES,
  isMetadataTableEligible,
  init_entity_metadata_policy,
  RECORD_ID_SQL_PATTERN,
  isRecordId,
  isPlainTableIdentifier,
  init_entity_metadata_tables,
  entityMetadataStorage,
  init_entity_metadata,
  getLoggedTableNames,
  getModulesNamingTablesAtRuntime,
  defineLoggingConfig,
  withStorageLogging,
  init_logging
};
