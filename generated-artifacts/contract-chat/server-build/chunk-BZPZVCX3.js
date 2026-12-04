import {
  init_configuration_cache_registry,
  notifyLocalConfigurationCommit
} from "./chunk-FG6VY5O7.js";
import {
  defineLoggingConfig,
  init_logging
} from "./chunk-75MDI2AZ.js";
import {
  eventBus,
  init_event_bus,
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context,
  onAfterCommit
} from "./chunk-HVPAGSF3.js";
import {
  createNoopValidator,
  init_validation
} from "./chunk-SXDM5BWQ.js";
import {
  init_schema11 as init_schema,
  pluginConfigs,
  pluginConfigsBenefitEligibility,
  pluginConfigsCharge,
  pluginConfigsCron,
  pluginConfigsDashboard,
  pluginConfigsDispatch,
  pluginConfigsEventNotifier,
  pluginConfigsFlood,
  pluginConfigsQuicksearch,
  pluginConfigsTrustProviderEdi,
  pluginConfigsWcVendors
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/_core/kinds.ts
function registerPluginKind(registration) {
  if (KINDS.has(registration.kind)) {
    throw new Error(`Plugin kind '${registration.kind}' already registered`);
  }
  KINDS.set(registration.kind, registration);
}
function getPluginKind(kind) {
  return KINDS.get(kind);
}
function listPluginKinds() {
  return Array.from(KINDS.keys());
}
function listPluginKindRegistrations() {
  return Array.from(KINDS.values());
}
function isSingletonPluginType(kind, pluginId) {
  const registration = KINDS.get(kind);
  if (!registration) return false;
  const plugin = registration.registry.get(pluginId);
  if (!plugin) return false;
  return !!registration.registry.getMetadata(plugin).singleton;
}
var KINDS;
var init_kinds = __esm({
  "server/plugins/_core/kinds.ts"() {
    "use strict";
    KINDS = /* @__PURE__ */ new Map();
  }
});

// server/storage/system/plugin-configs-subsidiary.ts
import { eq, isNull, arrayContains, arrayOverlaps, sql } from "drizzle-orm";
function createFloodSubsidiaryStorage() {
  return {
    table: pluginConfigsFlood,
    async get(id) {
      const [row] = await getClient().select().from(pluginConfigsFlood).where(eq(pluginConfigsFlood.id, id));
      return row;
    },
    async upsert(row) {
      const [result] = await getClient().insert(pluginConfigsFlood).values({ id: row.id }).onConflictDoUpdate({ target: pluginConfigsFlood.id, set: { id: row.id } }).returning();
      return result;
    },
    buildConditions() {
      return [];
    }
  };
}
function eqOrNull(out, col, val) {
  if (val === void 0) return;
  out.push(val === null ? isNull(col) : eq(col, val));
}
function containsToken(out, col, val) {
  if (val === void 0) return;
  if (val === null) {
    out.push(isNull(col));
    return;
  }
  out.push(sql`',' || ${col} || ',' LIKE ${`%,${val},%`}`);
}
function createChargeSubsidiaryStorage() {
  return {
    table: pluginConfigsCharge,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsCharge).where(eq(pluginConfigsCharge.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      const [result] = await client.insert(pluginConfigsCharge).values(row).onConflictDoUpdate({
        target: pluginConfigsCharge.id,
        set: {
          scope: row.scope,
          employerId: row.employerId ?? null,
          account: row.account ?? null
        }
      }).returning();
      return result;
    },
    buildConditions(params) {
      const out = [];
      if (params.scope !== void 0) out.push(eq(pluginConfigsCharge.scope, params.scope));
      eqOrNull(out, pluginConfigsCharge.employerId, params.employerId);
      eqOrNull(out, pluginConfigsCharge.account, params.account);
      return out;
    }
  };
}
function createBenefitEligibilitySubsidiaryStorage() {
  return {
    table: pluginConfigsBenefitEligibility,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsBenefitEligibility).where(eq(pluginConfigsBenefitEligibility.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      const [result] = await client.insert(pluginConfigsBenefitEligibility).values(row).onConflictDoUpdate({
        target: pluginConfigsBenefitEligibility.id,
        set: {
          policy: row.policy ?? null,
          benefit: row.benefit ?? null,
          appliesTo: row.appliesTo ?? null
        }
      }).returning();
      return result;
    },
    buildConditions(params) {
      const out = [];
      eqOrNull(out, pluginConfigsBenefitEligibility.policy, params.policy);
      eqOrNull(out, pluginConfigsBenefitEligibility.benefit, params.benefit);
      containsToken(out, pluginConfigsBenefitEligibility.appliesTo, params.appliesTo);
      return out;
    }
  };
}
function createTrustProviderEdiSubsidiaryStorage() {
  return {
    table: pluginConfigsTrustProviderEdi,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsTrustProviderEdi).where(eq(pluginConfigsTrustProviderEdi.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      const [result] = await client.insert(pluginConfigsTrustProviderEdi).values(row).onConflictDoUpdate({
        target: pluginConfigsTrustProviderEdi.id,
        set: {
          providerId: row.providerId ?? null,
          sftpClientId: row.sftpClientId ?? null
        }
      }).returning();
      return result;
    },
    buildConditions(params) {
      const out = [];
      eqOrNull(out, pluginConfigsTrustProviderEdi.providerId, params.providerId);
      eqOrNull(out, pluginConfigsTrustProviderEdi.sftpClientId, params.sftpClientId);
      return out;
    }
  };
}
function createDispatchSubsidiaryStorage() {
  return {
    table: pluginConfigsDispatch,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsDispatch).where(eq(pluginConfigsDispatch.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      const [result] = await client.insert(pluginConfigsDispatch).values(row).onConflictDoUpdate({
        target: pluginConfigsDispatch.id,
        set: { jobType: row.jobType ?? null }
      }).returning();
      return result;
    },
    buildConditions(params) {
      const out = [];
      eqOrNull(out, pluginConfigsDispatch.jobType, params.jobType);
      return out;
    }
  };
}
function createDashboardSubsidiaryStorage() {
  return {
    table: pluginConfigsDashboard,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsDashboard).where(eq(pluginConfigsDashboard.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      const [result] = await client.insert(pluginConfigsDashboard).values(row).onConflictDoUpdate({
        target: pluginConfigsDashboard.id,
        set: {
          roles: row.roles,
          autoRefresh: row.autoRefresh,
          refreshIntervalSeconds: row.refreshIntervalSeconds
        }
      }).returning();
      return result;
    },
    buildConditions(params) {
      const out = [];
      if (params.role !== void 0 && params.role !== null) {
        out.push(arrayContains(pluginConfigsDashboard.roles, [params.role]));
      }
      if (params.roleIn !== void 0) {
        out.push(
          params.roleIn.length > 0 ? arrayOverlaps(pluginConfigsDashboard.roles, params.roleIn) : sql`false`
        );
      }
      return out;
    }
  };
}
function createQuicksearchSubsidiaryStorage() {
  return {
    table: pluginConfigsQuicksearch,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsQuicksearch).where(eq(pluginConfigsQuicksearch.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      const [result] = await client.insert(pluginConfigsQuicksearch).values(row).onConflictDoUpdate({
        target: pluginConfigsQuicksearch.id,
        set: { roles: row.roles }
      }).returning();
      return result;
    },
    buildConditions(params) {
      const out = [];
      if (params.role !== void 0 && params.role !== null) {
        out.push(arrayContains(pluginConfigsQuicksearch.roles, [params.role]));
      }
      if (params.roleIn !== void 0) {
        out.push(
          params.roleIn.length > 0 ? arrayOverlaps(pluginConfigsQuicksearch.roles, params.roleIn) : sql`false`
        );
      }
      return out;
    }
  };
}
function createWcVendorsSubsidiaryStorage() {
  return {
    table: pluginConfigsWcVendors,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsWcVendors).where(eq(pluginConfigsWcVendors.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      await client.insert(pluginConfigsWcVendors).values(row).onConflictDoNothing();
      const [result] = await client.select().from(pluginConfigsWcVendors).where(eq(pluginConfigsWcVendors.id, row.id));
      return result;
    },
    buildConditions() {
      return [];
    }
  };
}
function createEventNotifierSubsidiaryStorage() {
  return {
    table: pluginConfigsEventNotifier,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsEventNotifier).where(eq(pluginConfigsEventNotifier.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      const [result] = await client.insert(pluginConfigsEventNotifier).values(row).onConflictDoUpdate({
        target: pluginConfigsEventNotifier.id,
        set: { media: row.media ?? null }
      }).returning();
      return result;
    },
    buildConditions(params) {
      const out = [];
      containsToken(out, pluginConfigsEventNotifier.media, params.media);
      return out;
    }
  };
}
function createCronSubsidiaryStorage() {
  return {
    table: pluginConfigsCron,
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigsCron).where(eq(pluginConfigsCron.id, id));
      return row || void 0;
    },
    async upsert(row) {
      const client = getClient();
      const [result] = await client.insert(pluginConfigsCron).values(row).onConflictDoUpdate({
        target: pluginConfigsCron.id,
        set: { schedule: row.schedule }
      }).returning();
      return result;
    },
    buildConditions(params) {
      const out = [];
      if (params.schedule !== void 0) out.push(eq(pluginConfigsCron.schedule, params.schedule));
      return out;
    }
  };
}
var init_plugin_configs_subsidiary = __esm({
  "server/storage/system/plugin-configs-subsidiary.ts"() {
    "use strict";
    init_transaction_context();
    init_schema();
    init_schema();
  }
});

// server/storage/system/plugin-configs.ts
import { eq as eq2, and } from "drizzle-orm";
function isUniqueViolation(err, constraint) {
  return typeof err === "object" && err !== null && "code" in err && err.code === "23505" && err.constraint === constraint;
}
function emitConfigSaved(kind, id, operation) {
  onAfterCommit(() => {
    notifyLocalConfigurationCommit();
    eventBus.emit("plugin.config.saved" /* PLUGIN_CONFIG_SAVED */, { kind, id, operation }).catch((err) => {
      logger.error("Failed to emit PLUGIN_CONFIG_SAVED", {
        service: "plugin-configs-storage",
        kind,
        id,
        operation,
        error: err instanceof Error ? err.message : String(err)
      });
    });
  });
}
function describeConfig(row) {
  if (!row) return "plugin configuration";
  const named = row.name ? ` "${row.name}"` : "";
  return `${row.pluginKind} configuration ${row.pluginId}${named}`;
}
function createPluginConfigStorage() {
  const subsidiaries = {
    charge: createChargeSubsidiaryStorage(),
    "trust-eligibility": createBenefitEligibilitySubsidiaryStorage(),
    "dispatch-eligibility": createDispatchSubsidiaryStorage(),
    dashboard: createDashboardSubsidiaryStorage(),
    quicksearch: createQuicksearchSubsidiaryStorage(),
    "wc-vendors": createWcVendorsSubsidiaryStorage(),
    "event-notifier": createEventNotifierSubsidiaryStorage(),
    cron: createCronSubsidiaryStorage(),
    flood: createFloodSubsidiaryStorage(),
    "trust-provider-edi": createTrustProviderEdiSubsidiaryStorage()
  };
  async function getSubsidiary(type, id) {
    const ns = subsidiaries[type];
    if (!ns) return null;
    const row = await ns.get(id);
    return row ?? null;
  }
  return {
    // --- Base CRUD -------------------------------------------------------
    async getAll() {
      const client = getClient();
      const rows = await client.select().from(pluginConfigs);
      return rows.sort(
        (a, b) => a.pluginKind.localeCompare(b.pluginKind) || a.ordering - b.ordering || a.pluginId.localeCompare(b.pluginId)
      );
    },
    async get(id) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigs).where(eq2(pluginConfigs.id, id));
      return row || void 0;
    },
    async getByKind(pluginKind) {
      const client = getClient();
      const rows = await client.select().from(pluginConfigs).where(eq2(pluginConfigs.pluginKind, pluginKind)).orderBy(pluginConfigs.ordering, pluginConfigs.pluginId);
      return rows;
    },
    async getByKindAndPlugin(pluginKind, pluginId) {
      const client = getClient();
      const rows = await client.select().from(pluginConfigs).where(and(eq2(pluginConfigs.pluginKind, pluginKind), eq2(pluginConfigs.pluginId, pluginId))).orderBy(pluginConfigs.ordering, pluginConfigs.id);
      return rows;
    },
    async findBySiriusId(siriusId) {
      const client = getClient();
      const [row] = await client.select().from(pluginConfigs).where(eq2(pluginConfigs.siriusId, siriusId));
      return row || void 0;
    },
    async create(insertConfig) {
      validate.validateOrThrow(insertConfig);
      const client = getClient();
      const enforceSingleton = isSingletonPluginType(
        insertConfig.pluginKind,
        insertConfig.pluginId
      );
      if (enforceSingleton) {
        const existing = await client.select({ id: pluginConfigs.id }).from(pluginConfigs).where(
          and(
            eq2(pluginConfigs.pluginKind, insertConfig.pluginKind),
            eq2(pluginConfigs.pluginId, insertConfig.pluginId)
          )
        );
        if (existing.length > 0) {
          throw new SingletonViolationError(
            `A configuration for "${insertConfig.pluginId}" already exists and cannot be duplicated.`
          );
        }
      }
      let row;
      try {
        [row] = await client.insert(pluginConfigs).values({ ...insertConfig, isSingleton: enforceSingleton }).returning();
      } catch (err) {
        if (enforceSingleton && isUniqueViolation(err, "plugin_configs_singleton_uniq")) {
          throw new SingletonViolationError(
            `A configuration for "${insertConfig.pluginId}" already exists and cannot be duplicated.`
          );
        }
        throw err;
      }
      emitConfigSaved(row.pluginKind, row.id, "create");
      return row;
    },
    async update(id, configUpdate) {
      validate.validateOrThrow(id);
      const client = getClient();
      const [row] = await client.update(pluginConfigs).set({ ...configUpdate }).where(eq2(pluginConfigs.id, id)).returning();
      if (row) emitConfigSaved(row.pluginKind, row.id, "update");
      return row || void 0;
    },
    async delete(id) {
      const client = getClient();
      const [existing] = await client.select({
        pluginKind: pluginConfigs.pluginKind,
        pluginId: pluginConfigs.pluginId
      }).from(pluginConfigs).where(eq2(pluginConfigs.id, id));
      if (existing && isSingletonPluginType(existing.pluginKind, existing.pluginId)) {
        throw new SingletonViolationError(
          `"${existing.pluginId}" is a built-in singleton and its configuration cannot be deleted.`
        );
      }
      const result = await client.delete(pluginConfigs).where(eq2(pluginConfigs.id, id)).returning();
      const deleted = result.length > 0;
      if (deleted && existing) emitConfigSaved(existing.pluginKind, id, "delete");
      return deleted;
    },
    // --- Subsidiary access ----------------------------------------------
    async upsertSubsidiary(type, row) {
      const ns = subsidiaries[type];
      if (!ns) return null;
      const result = await ns.upsert(row);
      emitConfigSaved(type, row.id, "update");
      return result;
    },
    // --- Composed read + generic search ---------------------------------
    async getWithSubsidiary(id) {
      const client = getClient();
      const [config] = await client.select().from(pluginConfigs).where(eq2(pluginConfigs.id, id));
      if (!config) return void 0;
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
    async search(type, params = {}) {
      const client = getClient();
      const ns = subsidiaries[type];
      const baseConditions = [eq2(pluginConfigs.pluginKind, type)];
      if (params.pluginId !== void 0) baseConditions.push(eq2(pluginConfigs.pluginId, params.pluginId));
      if (params.enabled !== void 0) baseConditions.push(eq2(pluginConfigs.enabled, params.enabled));
      if (params.siriusId !== void 0 && params.siriusId !== null) {
        baseConditions.push(eq2(pluginConfigs.siriusId, params.siriusId));
      }
      if (!ns) {
        const rows2 = await client.select().from(pluginConfigs).where(and(...baseConditions)).orderBy(pluginConfigs.ordering, pluginConfigs.id);
        return rows2.map((config) => ({ config, subsidiary: null }));
      }
      const table = ns.table;
      const subConditions = ns.buildConditions(params);
      const whereClause = and(...baseConditions, ...subConditions);
      const rows = await client.select({ config: pluginConfigs, subsidiary: table }).from(pluginConfigs).innerJoin(table, eq2(table.id, pluginConfigs.id)).where(whereClause).orderBy(pluginConfigs.ordering, pluginConfigs.id);
      return rows.map((r) => ({
        config: r.config,
        subsidiary: r.subsidiary ?? null
      }));
    }
  };
}
var validate, SingletonViolationError, pluginConfigLoggingConfig;
var init_plugin_configs = __esm({
  "server/storage/system/plugin-configs.ts"() {
    init_validation();
    init_transaction_context();
    init_logging();
    init_schema();
    init_kinds();
    init_event_bus();
    init_logger();
    init_configuration_cache_registry();
    init_plugin_configs_subsidiary();
    validate = createNoopValidator();
    SingletonViolationError = class extends Error {
      constructor(message) {
        super(message);
        this.name = "SingletonViolationError";
      }
    };
    pluginConfigLoggingConfig = defineLoggingConfig({
      module: "pluginConfigs",
      table: "plugin_configs",
      state: { key: "config" },
      methods: {
        create: {
          getDescription: (_args, result) => `Created ${describeConfig(result)}`
        },
        update: {
          getDescription: (_args, result, beforeState) => `Updated ${describeConfig(result ?? beforeState?.config)}`
        },
        delete: {
          getDescription: (_args, _result, beforeState) => `Deleted ${describeConfig(beforeState?.config)}`
        },
        upsertSubsidiary: {
          getEntityId: (args) => args[1]?.id,
          before: async (args, storage) => {
            const envelope = await storage.getWithSubsidiary(args[1]?.id);
            return { config: envelope?.config, subsidiary: envelope?.subsidiary ?? null };
          },
          after: async (_args, result, _storage, beforeState) => ({
            config: beforeState?.config,
            subsidiary: result ?? null
          }),
          // A kind without a subsidiary namespace gets `null` back and no row is
          // written; there is nothing to report and nothing to stamp.
          shouldLog: (_args, result) => result !== null,
          metadataMode: "modified",
          getDescription: (_args, _result, beforeState) => `Updated ${describeConfig(beforeState?.config)} settings`
        }
      }
    });
  }
});

export {
  registerPluginKind,
  getPluginKind,
  listPluginKinds,
  listPluginKindRegistrations,
  isSingletonPluginType,
  init_kinds,
  validate,
  SingletonViolationError,
  pluginConfigLoggingConfig,
  createPluginConfigStorage,
  init_plugin_configs
};
