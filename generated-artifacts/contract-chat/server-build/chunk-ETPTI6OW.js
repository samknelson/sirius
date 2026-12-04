import {
  init_refusals,
  isWcEndpointPolicyError,
  isWcRateLimitError,
  notRecordableReason
} from "./chunk-5NW7UXUA.js";
import {
  assertExternalServiceAllowed,
  init_maintenance_flag,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  getTodayYmd,
  init_date,
  init_schema11 as init_schema,
  pluginConfigs,
  pluginConfigsWcVendors,
  wcCache,
  wcStats
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/storage/wc-cache.ts
import { createHash } from "crypto";
import { sql, and, eq, lt, desc, ilike, isNull } from "drizzle-orm";
function wcRequestKeyHash(requestKey) {
  return createHash("sha256").update(requestKey, "utf8").digest("hex");
}
function expiryCondition(expiry) {
  return and(
    eq(wcCache.requestType, expiry.requestType),
    sql`(
      (${wcCache.outcome} = 'success' AND ${lt(wcCache.fetchedAt, expiry.successOlderThan)})
      OR (${wcCache.outcome} = 'failure' AND ${lt(wcCache.fetchedAt, expiry.failureOlderThan)})
    )`
  );
}
function listCondition(filters) {
  const conditions = [];
  if (filters.service) conditions.push(eq(wcCache.service, filters.service));
  if (filters.configurationId !== void 0) {
    conditions.push(
      filters.configurationId === null ? isNull(wcCache.configurationId) : eq(wcCache.configurationId, filters.configurationId)
    );
  }
  if (filters.requestType) conditions.push(eq(wcCache.requestType, filters.requestType));
  if (filters.requestKey) {
    conditions.push(ilike(wcCache.requestKey, `%${filters.requestKey}%`));
  }
  if (conditions.length === 0) return void 0;
  return conditions.length === 1 ? conditions[0] : and(...conditions);
}
function createWcCacheStorage() {
  return {
    async read(requestType, requestKey) {
      const client = getClient();
      const [row] = await client.select({
        service: wcCache.service,
        configurationId: wcCache.configurationId,
        requestType: wcCache.requestType,
        requestKey: wcCache.requestKey,
        outcome: wcCache.outcome,
        response: wcCache.response,
        fetchedAt: wcCache.fetchedAt
      }).from(wcCache).where(
        and(
          eq(wcCache.requestType, requestType),
          eq(wcCache.requestKeyHash, wcRequestKeyHash(requestKey))
        )
      );
      return row || void 0;
    },
    async writeSuccess(service, configurationId, requestType, requestKey, response) {
      const client = getClient();
      const fetchedAt = /* @__PURE__ */ new Date();
      await client.insert(wcCache).values({
        service,
        configurationId,
        requestType,
        requestKey,
        requestKeyHash: wcRequestKeyHash(requestKey),
        outcome: "success",
        response,
        fetchedAt
      }).onConflictDoUpdate({
        target: [wcCache.requestType, wcCache.requestKeyHash],
        set: {
          service,
          configurationId,
          requestKey,
          outcome: "success",
          response,
          fetchedAt
        }
      });
    },
    async writeFailure(service, configurationId, requestType, requestKey, error, keepSuccessNewerThan) {
      const client = getClient();
      const fetchedAt = /* @__PURE__ */ new Date();
      await client.insert(wcCache).values({
        service,
        configurationId,
        requestType,
        requestKey,
        requestKeyHash: wcRequestKeyHash(requestKey),
        outcome: "failure",
        response: { error: error ?? null },
        fetchedAt
      }).onConflictDoUpdate({
        target: [wcCache.requestType, wcCache.requestKeyHash],
        set: {
          service,
          configurationId,
          requestKey,
          outcome: "failure",
          response: { error: error ?? null },
          fetchedAt
        },
        setWhere: sql`${wcCache.outcome} <> 'success' OR ${lt(wcCache.fetchedAt, keepSuccessNewerThan)}`
      });
    },
    async canStore() {
      const client = getClient();
      try {
        const result = await client.execute(
          sql`SELECT current_setting('transaction_read_only') AS read_only`
        );
        const rows = (Array.isArray(result) ? result : result.rows) ?? [];
        const value = rows[0]?.read_only;
        return value === "off";
      } catch {
        return false;
      }
    },
    async purgeExpired(expiries) {
      const client = getClient();
      let deleted = 0;
      for (const expiry of expiries) {
        const rows = await client.delete(wcCache).where(expiryCondition(expiry)).returning({ id: wcCache.id });
        deleted += rows.length;
      }
      return deleted;
    },
    async countExpired(expiries) {
      const client = getClient();
      let total = 0;
      for (const expiry of expiries) {
        const [row] = await client.select({ count: sql`count(*)::int` }).from(wcCache).where(expiryCondition(expiry));
        total += Number(row?.count ?? 0);
      }
      return total;
    },
    async listRequestTypes() {
      const client = getClient();
      const rows = await client.select({
        service: wcCache.service,
        configurationId: wcCache.configurationId,
        configurationName: pluginConfigs.name,
        pluginId: pluginConfigs.pluginId,
        requestType: wcCache.requestType,
        rows: sql`count(*)::int`
      }).from(wcCache).leftJoin(
        pluginConfigs,
        and(
          eq(wcCache.configurationId, pluginConfigs.id),
          eq(pluginConfigs.pluginKind, "wc-vendors")
        )
      ).groupBy(
        wcCache.service,
        wcCache.configurationId,
        pluginConfigs.name,
        pluginConfigs.pluginId,
        wcCache.requestType
      );
      return rows.map((r) => ({ ...r, rows: Number(r.rows) }));
    },
    async list(params) {
      const client = getClient();
      const where = listCondition(params);
      const query = client.select({
        id: wcCache.id,
        service: wcCache.service,
        configurationId: wcCache.configurationId,
        configurationName: pluginConfigs.name,
        pluginId: pluginConfigs.pluginId,
        requestType: wcCache.requestType,
        requestKey: wcCache.requestKey,
        outcome: wcCache.outcome,
        fetchedAt: wcCache.fetchedAt,
        createdAt: wcCache.createdAt
      }).from(wcCache).leftJoin(
        pluginConfigs,
        and(
          eq(wcCache.configurationId, pluginConfigs.id),
          eq(pluginConfigs.pluginKind, "wc-vendors")
        )
      );
      return await (where ? query.where(where) : query).orderBy(desc(wcCache.fetchedAt), desc(wcCache.id)).limit(params.pageSize).offset((params.page - 1) * params.pageSize);
    },
    async count(filters) {
      const client = getClient();
      const where = listCondition(filters);
      const query = client.select({ count: sql`count(*)::int` }).from(wcCache);
      const [row] = await (where ? query.where(where) : query);
      return Number(row?.count ?? 0);
    },
    async getById(id) {
      const client = getClient();
      const [row] = await client.select({
        id: wcCache.id,
        service: wcCache.service,
        configurationId: wcCache.configurationId,
        configurationName: pluginConfigs.name,
        pluginId: pluginConfigs.pluginId,
        requestType: wcCache.requestType,
        requestKey: wcCache.requestKey,
        outcome: wcCache.outcome,
        response: wcCache.response,
        fetchedAt: wcCache.fetchedAt,
        createdAt: wcCache.createdAt
      }).from(wcCache).leftJoin(
        pluginConfigs,
        and(
          eq(wcCache.configurationId, pluginConfigs.id),
          eq(pluginConfigs.pluginKind, "wc-vendors")
        )
      ).where(eq(wcCache.id, id));
      return row || void 0;
    },
    async deleteById(id) {
      const client = getClient();
      const rows = await client.delete(wcCache).where(eq(wcCache.id, id)).returning({ id: wcCache.id });
      return rows.length > 0;
    }
  };
}
var wcCacheStorage;
var init_wc_cache = __esm({
  "server/storage/wc-cache.ts"() {
    "use strict";
    init_schema();
    init_transaction_context();
    wcCacheStorage = createWcCacheStorage();
  }
});

// server/storage/wc-stats.ts
import { sql as sql2, and as and2, eq as eq2, gte, lte, asc, isNull as isNull2, inArray } from "drizzle-orm";
function rangeCondition(params) {
  const conditions = [gte(wcStats.ymd, params.start), lte(wcStats.ymd, params.end)];
  if (params.service) conditions.push(eq2(wcStats.service, params.service));
  if (params.requestType) conditions.push(eq2(wcStats.requestType, params.requestType));
  if (params.configurationId === null) conditions.push(isNull2(wcStats.configurationId));
  else if (params.configurationId !== void 0) {
    conditions.push(eq2(wcStats.configurationId, params.configurationId));
  }
  return and2(...conditions);
}
async function readCountsByServiceType(params) {
  const client = getClient();
  const rows = await client.select({
    service: wcStats.service,
    requestType: wcStats.requestType,
    calls: sql2`sum(${wcStats.calls})::int`
  }).from(wcStats).where(rangeCondition(params)).groupBy(wcStats.service, wcStats.requestType).orderBy(asc(wcStats.service), asc(wcStats.requestType));
  return rows.map((row) => ({
    service: row.service,
    requestType: row.requestType,
    calls: Number(row.calls ?? 0)
  }));
}
function createWcStatsStorage() {
  return {
    async recordCall(service, requestType, ymd, configurationId = null) {
      const client = getClient();
      const storedConfigurationId = configurationId === null ? null : sql2`(
              SELECT ${pluginConfigsWcVendors.id}
              FROM ${pluginConfigsWcVendors}
              WHERE ${pluginConfigsWcVendors.id} = ${configurationId}
              FOR KEY SHARE
            )`;
      await client.insert(wcStats).values({
        service,
        requestType,
        configurationId: storedConfigurationId,
        ymd,
        calls: 1
      }).onConflictDoUpdate({
        target: [
          wcStats.service,
          wcStats.requestType,
          wcStats.configurationId,
          wcStats.ymd
        ],
        set: { calls: sql2`${wcStats.calls} + 1` }
      });
    },
    async countsByDay(params) {
      const client = getClient();
      const rows = await client.select({
        ymd: wcStats.ymd,
        calls: sql2`sum(${wcStats.calls})::int`
      }).from(wcStats).where(rangeCondition(params)).groupBy(wcStats.ymd).orderBy(asc(wcStats.ymd));
      return rows.map((row) => ({ ymd: row.ymd, calls: Number(row.calls ?? 0) }));
    },
    async countsByServiceType(params) {
      return readCountsByServiceType(params);
    },
    async countsByConfiguration(params) {
      if (params.configurationIds.length === 0) return [];
      const client = getClient();
      const rows = await client.select({
        configurationId: wcStats.configurationId,
        service: wcStats.service,
        requestType: wcStats.requestType,
        calls: sql2`sum(${wcStats.calls})::int`,
        todayCalls: sql2`sum(case when ${wcStats.ymd} = ${params.today ?? params.end} then ${wcStats.calls} else 0 end)::int`
      }).from(wcStats).where(and2(
        rangeCondition(params),
        // Historical/unattributed rows have NULL and therefore cannot match
        // this list. The caller supplies only currently enabled configs.
        inArray(wcStats.configurationId, params.configurationIds)
      )).groupBy(wcStats.configurationId, wcStats.service, wcStats.requestType).orderBy(
        asc(wcStats.configurationId),
        asc(wcStats.service),
        asc(wcStats.requestType)
      );
      return rows.flatMap(
        (row) => row.configurationId ? [{
          configurationId: row.configurationId,
          service: row.service,
          requestType: row.requestType,
          calls: Number(row.calls ?? 0),
          todayCalls: Number(row.todayCalls ?? 0)
        }] : []
      );
    },
    async countsByService(params) {
      const totals = /* @__PURE__ */ new Map();
      for (const row of await readCountsByServiceType(params)) {
        totals.set(row.service, (totals.get(row.service) ?? 0) + row.calls);
      }
      return Array.from(totals, ([service, calls]) => ({ service, calls })).sort(
        (a, b) => a.service.localeCompare(b.service)
      );
    },
    async listDimensions() {
      const client = getClient();
      const rows = await client.select({
        service: wcStats.service,
        requestType: wcStats.requestType,
        configurationId: wcStats.configurationId,
        configurationName: pluginConfigs.name,
        pluginId: pluginConfigs.pluginId
      }).from(wcStats).leftJoin(pluginConfigs, eq2(wcStats.configurationId, pluginConfigs.id)).groupBy(
        wcStats.service,
        wcStats.requestType,
        wcStats.configurationId,
        pluginConfigs.name,
        pluginConfigs.pluginId
      ).orderBy(
        asc(wcStats.service),
        asc(wcStats.requestType),
        asc(wcStats.configurationId)
      );
      return rows;
    }
  };
}
var wcStatsStorage;
var init_wc_stats = __esm({
  "server/storage/wc-stats.ts"() {
    "use strict";
    init_schema();
    init_transaction_context();
    wcStatsStorage = createWcStatsStorage();
  }
});

// server/services/webclient/registry.ts
function keyOf(service, requestType) {
  return `${service}:${requestType}`;
}
function registerWcRequest(behavior) {
  const key = keyOf(behavior.service, behavior.requestType);
  const existing = behaviors.get(key);
  if (existing && existing !== behavior) {
    throw new Error(
      `Web client request "${key}" is already registered. Two behaviors for one request type means two different answers stored on one row.`
    );
  }
  behaviors.set(key, behavior);
}
function getWcRequest(service, requestType) {
  return behaviors.get(keyOf(service, requestType));
}
function listWcRequests() {
  return Array.from(behaviors.values());
}
async function resolveWcDuration(duration) {
  const value = typeof duration === "function" ? await duration() : duration;
  return Number.isFinite(value) && value > 0 ? value : 0;
}
async function resolveWcCacheDurations(requestType) {
  const matching = Array.from(behaviors.values()).filter(
    (behavior) => behavior.cached && behavior.requestType === requestType
  );
  let resolved;
  for (const behavior of matching) {
    const candidate = {
      freshFor: await resolveWcDuration(behavior.freshFor),
      failureRememberedFor: await resolveWcDuration(behavior.failureRememberedFor)
    };
    if (resolved && (resolved.freshFor !== candidate.freshFor || resolved.failureRememberedFor !== candidate.failureRememberedFor)) {
      throw new Error(
        `Web client request type "${requestType}" has conflicting cache windows`
      );
    }
    resolved = candidate;
  }
  return resolved;
}
var behaviors;
var init_registry = __esm({
  "server/services/webclient/registry.ts"() {
    "use strict";
    behaviors = /* @__PURE__ */ new Map();
  }
});

// server/services/webclient/client.ts
function holdKey(behavior, requestKey) {
  return `${behavior.requestType}:${wcRequestKeyHash(requestKey)}`;
}
function inUnstorableHold(behavior, requestKey) {
  const key = holdKey(behavior, requestKey);
  const until = unstorableHolds.get(key);
  if (until === void 0) return false;
  if (until > Date.now()) return true;
  unstorableHolds.delete(key);
  return false;
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
async function countCall(behavior, configurationId) {
  try {
    await runOutsideTransaction(
      () => wcStatsStorage.recordCall(
        behavior.service,
        behavior.requestType,
        getTodayYmd(),
        configurationId ?? null
      )
    );
  } catch (error) {
    logger.error("Failed to count a web client call", {
      service: "webclient",
      vendor: behavior.service,
      requestType: behavior.requestType,
      error: errorMessage(error)
    });
  }
}
function storedError(response) {
  if (!response || typeof response !== "object") return void 0;
  const value = response.error;
  return typeof value === "string" ? value : void 0;
}
async function wcRequest(options) {
  if ("vendor" in options) {
    const { runWcVendorRequest } = await import("./wc-vendor-context-2Y4CIWJJ.js");
    return runWcVendorRequest(options, wcTransportRequest);
  }
  return wcTransportRequest(options);
}
async function wcTransportRequest(options) {
  const behavior = getWcRequest(options.service, options.requestType);
  if (!behavior) {
    throw new Error(
      `No web client behavior registered for "${options.service}:${options.requestType}". Register one before making the request \u2014 an unregistered request has no canonical key and no idea what to keep.`
    );
  }
  const mode = options.mode ?? "default";
  if (mode === "local") return { source: "none", fresh: false };
  const requestKey = behavior.requestKey(options.args);
  const now = Date.now();
  let entry;
  if (behavior.cached) {
    try {
      entry = await wcCacheStorage.read(behavior.requestType, requestKey);
    } catch (error) {
      logger.error("Failed to read the web client cache", {
        service: "webclient",
        vendor: behavior.service,
        requestType: behavior.requestType,
        error: errorMessage(error)
      });
    }
  }
  const sharedDurations = behavior.cached ? await resolveWcCacheDurations(behavior.requestType) : void 0;
  const freshFor = sharedDurations?.freshFor ?? await resolveWcDuration(behavior.freshFor);
  const failureRememberedFor = sharedDurations?.failureRememberedFor ?? await resolveWcDuration(behavior.failureRememberedFor);
  const window = entry?.outcome === "failure" ? failureRememberedFor : freshFor;
  const fresh = entry ? now - entry.fetchedAt.getTime() < window : false;
  const stored = () => {
    if (!entry) return { source: "none", fresh: false };
    return {
      source: "cache",
      outcome: entry.outcome,
      fresh,
      value: entry.outcome === "success" ? entry.response : void 0,
      fetchedAt: entry.fetchedAt,
      error: entry.outcome === "failure" ? storedError(entry.response) : void 0
    };
  };
  if (mode === "cached-only") return stored();
  if (mode === "default" && entry && fresh) return stored();
  assertExternalServiceAllowed(behavior.service, behavior.operation);
  if (inUnstorableHold(behavior, requestKey)) return stored();
  const needsWritable = behavior.needsWritableDatabase ?? behavior.cached;
  if (needsWritable && !await wcCacheStorage.canStore()) {
    if (entry) return stored();
    return {
      source: "none",
      fresh: false,
      error: notRecordableReason(behavior.service, behavior.operation)
    };
  }
  if (options.vendorId) {
    const { enforceConfiguredFloodLimits, FloodError } = await import("./service-JKA357IO.js");
    const { WcRateLimitError } = await import("./refusals-R3Q7PEUC.js");
    try {
      await enforceConfiguredFloodLimits({ vendorId: options.vendorId, operation: options.requestType });
    } catch (error) {
      if (error instanceof FloodError) throw new WcRateLimitError(
        options.vendorId,
        options.requestType,
        error.pluginConfigurationId,
        error.threshold,
        error.windowSeconds
      );
      logger.warn("Vendor flood protection unavailable; allowing dispatch", {
        service: "webclient",
        vendorId: options.vendorId,
        operation: options.requestType,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  let answer;
  try {
    answer = await options.fetch();
  } catch (error) {
    if (isMaintenanceModeError(error) || isWcRateLimitError(error) || isWcEndpointPolicyError(error)) throw error;
    answer = { answered: false, error: errorMessage(error) };
  }
  await countCall(behavior, options.configurationId);
  if (answer.answered) {
    const fetchedAt = /* @__PURE__ */ new Date();
    if (behavior.cached && (answer.store ?? true)) {
      try {
        await wcCacheStorage.writeSuccess(
          behavior.service,
          options.configurationId ?? null,
          behavior.requestType,
          requestKey,
          answer.value ?? null
        );
      } catch (error) {
        logger.error("Paid for a web client answer that could not be stored", {
          service: "webclient",
          vendor: behavior.service,
          requestType: behavior.requestType,
          error: errorMessage(error)
        });
        unstorableHolds.set(holdKey(behavior, requestKey), Date.now() + failureRememberedFor);
      }
    }
    return {
      source: "network",
      outcome: "success",
      fresh: true,
      value: answer.value,
      fetchedAt
    };
  }
  if (behavior.cached) {
    try {
      await wcCacheStorage.writeFailure(
        behavior.service,
        options.configurationId ?? null,
        behavior.requestType,
        requestKey,
        answer.error,
        new Date(now - freshFor)
      );
    } catch (error) {
      logger.error("Failed to record a web client failure", {
        service: "webclient",
        vendor: behavior.service,
        requestType: behavior.requestType,
        error: errorMessage(error)
      });
    }
  }
  if (entry?.outcome === "success") {
    return { ...stored(), fallback: answer.value, error: answer.error };
  }
  return {
    source: "network",
    outcome: "failure",
    fresh: false,
    fallback: answer.value,
    error: answer.error
  };
}
function resetUnstorableHolds() {
  unstorableHolds.clear();
}
var unstorableHolds;
var init_client = __esm({
  "server/services/webclient/client.ts"() {
    "use strict";
    init_maintenance_flag();
    init_refusals();
    init_logger();
    init_date();
    init_wc_cache();
    init_wc_stats();
    init_transaction_context();
    init_registry();
    unstorableHolds = /* @__PURE__ */ new Map();
  }
});

// server/services/webclient/index.ts
var init_webclient = __esm({
  "server/services/webclient/index.ts"() {
    init_client();
    init_registry();
  }
});

export {
  wcRequestKeyHash,
  createWcCacheStorage,
  wcCacheStorage,
  init_wc_cache,
  createWcStatsStorage,
  wcStatsStorage,
  init_wc_stats,
  registerWcRequest,
  getWcRequest,
  listWcRequests,
  resolveWcDuration,
  resolveWcCacheDurations,
  init_registry,
  wcRequest,
  resetUnstorableHolds,
  init_client,
  init_webclient
};
