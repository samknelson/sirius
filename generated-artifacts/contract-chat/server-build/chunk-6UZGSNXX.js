import {
  banGloballyDenies,
  banIncludesPlugin,
  init_service,
  isBanCurrentlyActive
} from "./chunk-7EGS57M4.js";
import {
  evaluateBenefitEligibility,
  init_executor,
  pluginConfigToEligibilityRule
} from "./chunk-WKPOEABI.js";
import {
  init_undeliverable,
  recordUndeliverableMessage
} from "./chunk-A55LGWZT.js";
import {
  init_fetch,
  isT631ConfigurationError,
  t631Fetch
} from "./chunk-PUD35VBV.js";
import {
  SEMAPHORE_LEASE_MS,
  SemaphoreLost,
  guardSemaphoreTransaction,
  init_semaphores,
  semaphoreStorage
} from "./chunk-TQVA6LMP.js";
import {
  getOptionsType,
  init_options_registry
} from "./chunk-J4F5WVCN.js";
import {
  BULK_PARTICIPANT_ENTITY_KIND,
  BULK_PARTICIPANT_ROOT_NAME,
  EMPLOYER_ROOT_NAME,
  SYSTEM_ROOT_NAME,
  composeBulkParticipantEntity,
  init_bulk_participant,
  init_employer,
  init_system,
  init_tokens as init_tokens2
} from "./chunk-4FQZQRNH.js";
import {
  CONTACT_ROOT_NAME,
  init_contact
} from "./chunk-FPFN6DY3.js";
import {
  WORKER_ROOT_NAME,
  init_worker
} from "./chunk-HPZVPUKN.js";
import {
  init_context_roots,
  registerTokenContextRoot
} from "./chunk-SJYM5MQC.js";
import {
  init_contexts,
  registerTokenContext
} from "./chunk-CZQ5A6RK.js";
import {
  buildTokenPickerEntries,
  createTokenEvalContext,
  evaluateChain,
  renderTokens
} from "./chunk-A2X7LUAR.js";
import {
  init_tokens,
  parseTokenChain
} from "./chunk-YZ7A4MSR.js";
import {
  BULK_MESSAGE_TOKEN_CONTEXT,
  init_token_contexts
} from "./chunk-PJKFXXE2.js";
import {
  init_shape,
  shapeRenderedValue
} from "./chunk-HOO2WCLB.js";
import {
  init_member_status_scan,
  init_wizards,
  scanAllWorkers
} from "./chunk-LS5MREIR.js";
import {
  init_inapp,
  sendInapp
} from "./chunk-YS7V2ESZ.js";
import {
  createDispatchEligibleWorkersStorage,
  init_eligible_workers
} from "./chunk-XNMJ6YIC.js";
import {
  init_charge_config_resolution,
  init_pension_sla,
  pickFirstByAccountOrder,
  reconcileContributionPctYears,
  reconcileVariableContributionForAllWorkers,
  toChargeConfig
} from "./chunk-N6QDHVMJ.js";
import {
  init_sms,
  sendSms
} from "./chunk-U4XMMCA4.js";
import {
  init_email,
  sendEmail
} from "./chunk-UMLUWLC2.js";
import {
  init_postal,
  sendPostal
} from "./chunk-DLORD4YL.js";
import {
  broadcastBadgeGrant,
  init_websocket
} from "./chunk-ENTGFA32.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  wizardPluginRegistry
} from "./chunk-GUXMWZHR.js";
import {
  getEnabledComponentIds,
  init_components,
  isComponentEnabled
} from "./chunk-MDAB2VDS.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  PluginRegistry,
  init_gating,
  isPluginComponentEnabledSync
} from "./chunk-ZCCRDS4B.js";
import {
  WorkerTosConflictError,
  calculateDenormActive,
  createBulkParticipantStorage,
  createDispatchJobStorage,
  createDispatchStorage,
  createEmployerCompanyStorage,
  createT631InterviewsStorage,
  createVariableStorage,
  createWorkerDispatchDepartmentStorage,
  createWorkerDispatchDncStorage,
  createWorkerHoursStorage,
  createWorkerSkillStorage,
  grievantSummary,
  init_companies,
  init_component_cache,
  init_denorm_active,
  init_dispatches,
  init_entity_files_context_tables,
  init_entity_notes_context_tables,
  init_grievant_summary,
  init_interviews,
  init_jobs,
  init_participants,
  init_skills,
  init_storage,
  init_t631_identity,
  init_tos,
  init_variables,
  init_worker_departments,
  init_worker_dnc,
  init_worker_hours,
  isCacheInitialized,
  isComponentEnabledSync,
  isFileContextAvailable,
  isNoteContextAvailable,
  storage,
  t631IdentityValues
} from "./chunk-ENP6X6TC.js";
import {
  createWorkerBanStorage,
  init_worker_bans
} from "./chunk-VFQKRVXE.js";
import {
  createWorkerDispatchStatusStorage,
  init_worker_status
} from "./chunk-A724DKHD.js";
import {
  createCommSmsOptinStorage,
  init_phone,
  schedulePhoneRevalidation
} from "./chunk-RXS2ZUZL.js";
import {
  init_webclient,
  listWcRequests,
  resolveWcCacheDurations
} from "./chunk-ETPTI6OW.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  init_registry as init_registry2,
  init_registry2 as init_registry3,
  listEntityFileContexts,
  listEntityNoteContexts
} from "./chunk-HN6H6RFX.js";
import {
  entityMetadataStorage,
  init_entity_metadata,
  init_logging,
  withStorageLogging
} from "./chunk-75MDI2AZ.js";
import {
  FileSystemOperationError,
  getFileSystemProvider,
  init_base,
  init_files,
  init_registry,
  listFileSystemConfigs
} from "./chunk-VFJF2TO2.js";
import {
  getRequestContext,
  init_request_context,
  requestContext
} from "./chunk-7WLAAWRF.js";
import {
  assertExternalServiceAllowed,
  init_maintenance_flag,
  isMaintenanceActive,
  isMaintenanceModeError
} from "./chunk-467LYBH2.js";
import {
  eventBus,
  init_event_bus,
  init_logger,
  logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  init_configuration_revisions,
  readConfigurationSnapshot
} from "./chunk-3S4U5QUF.js";
import {
  TransactionInterrupted,
  getClient,
  init_transaction_context,
  onAfterCommit,
  runInTransaction,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  getBootIdentity,
  init_boot_identity
} from "./chunk-I4TRMMGS.js";
import {
  createNoopValidator,
  init_validation
} from "./chunk-SXDM5BWQ.js";
import {
  addDaysYmd,
  businessCalendarDataSchema,
  dateToYmd,
  edlsSheets,
  employers,
  flood,
  getTodayYmd,
  init_date,
  init_schema11 as init_schema,
  isYmdBefore,
  jobRuns,
  readTimelineAdjustment,
  snapshots,
  wizardReportData,
  workerDispatchAsi,
  workerDispatchEba,
  workerDispatchHfe,
  ymdToLocalDate
} from "./chunk-FJFQW5GF.js";
import {
  MEDIUM_FIELDS,
  MEDIUM_NAMES,
  applyFieldEligibility,
  authoredFieldValue,
  deriveEmailPlainText,
  init_delivery_fields,
  mediumField,
  tokenCleanerFor,
  undeliverableReason
} from "./chunk-YNIAVKDD.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/system/cron/registry.ts
function registerCronPlugin(plugin2) {
  cronPluginRegistry.register(plugin2);
  logger.info(`Registered cron plugin: ${plugin2.metadata.id}`, {
    service: "cron-registry"
  });
}
async function executeCronPlugin(id, context, assertExecutionOwned = () => {
}) {
  const plugin2 = cronPluginRegistry.get(id);
  if (!plugin2) {
    throw new Error(`Cron plugin "${id}" is not registered`);
  }
  const modePrefix = context.mode === "test" ? "[TEST] " : "";
  const serviceName = `cron-${id}`;
  try {
    assertExecutionOwned();
    const result = await plugin2.execute(context);
    assertExecutionOwned();
    logger.info(`${modePrefix}${result.message}`, {
      service: serviceName,
      jobId: context.jobId,
      mode: context.mode,
      isManual: context.isManual,
      ...result.metadata || {}
    });
    return result;
  } catch (error) {
    logger.error(
      `${modePrefix}Job failed: ${error instanceof Error ? error.message : String(error)}`,
      {
        service: serviceName,
        jobId: context.jobId,
        mode: context.mode,
        isManual: context.isManual,
        error: error instanceof Error ? error.message : String(error)
      }
    );
    throw error;
  }
}
var cronPluginRegistry;
var init_registry4 = __esm({
  "server/plugins/system/cron/registry.ts"() {
    "use strict";
    init_logger();
    init_core();
    cronPluginRegistry = new PluginRegistry({
      kind: "cron",
      getMetadata: (p) => p.metadata,
      toManifestEntry: (p) => ({
        ...p.metadata,
        defaultSchedule: p.defaultSchedule,
        defaultEnabled: p.defaultEnabled,
        configSchema: p.configSchema,
        uiSchema: p.uiSchema
      })
    });
  }
});

// server/plugins/system/cron/types.ts
var init_types = __esm({
  "server/plugins/system/cron/types.ts"() {
    "use strict";
  }
});

// server/plugins/system/data-retention/registry.ts
function registerDataRetentionPlugin(plugin2) {
  dataRetentionPluginRegistry.register(plugin2);
  logger.info(`Registered data-retention plugin: ${plugin2.metadata.id}`, {
    service: "data-retention-registry"
  });
}
var dataRetentionPluginRegistry;
var init_registry5 = __esm({
  "server/plugins/system/data-retention/registry.ts"() {
    "use strict";
    init_logger();
    init_core();
    dataRetentionPluginRegistry = new PluginRegistry({
      kind: "data-retention",
      getMetadata: (p) => p.metadata,
      toManifestEntry: (p) => ({
        ...p.metadata,
        configSchema: p.configSchema,
        uiSchema: p.uiSchema
      })
    });
  }
});

// server/plugins/system/data-retention/plugins/processes.ts
import { z } from "zod";
var settingsSchema, processesRetentionPlugin;
var init_processes = __esm({
  "server/plugins/system/data-retention/plugins/processes.ts"() {
    "use strict";
    init_storage();
    init_registry5();
    settingsSchema = z.object({ retentionDays: z.number().int().min(1).max(36500).default(10) });
    processesRetentionPlugin = {
      metadata: {
        id: "delete-old-processes",
        name: "Process Registry Retention",
        description: "Deletes ended processes by end time and unended processes by last heartbeat; healthy long-lived processes are retained.",
        singleton: true
      },
      defaultEnabled: true,
      getDefaultSettings: () => ({ retentionDays: 10 }),
      configSchema: {
        type: "object",
        properties: { retentionDays: { type: "integer", title: "Retention period (days)", minimum: 1, maximum: 36500, default: 10 } }
      },
      async cleanup(mode, settings = {}) {
        const parsed = settingsSchema.safeParse(settings);
        if (!parsed.success) throw new Error("Process retention requires whole days between 1 and 36500");
        const cutoff = new Date(Date.now() - parsed.data.retentionDays * 864e5);
        const limit = 1e3;
        const metadata = { cutoff: cutoff.toISOString(), limit, retentionDays: parsed.data.retentionDays };
        if (mode === "test") {
          const eligibleCount = await storage.processes.countExpired(cutoff);
          return { count: Math.min(limit, eligibleCount), message: `Would delete up to ${Math.min(limit, eligibleCount)} expired processes`, metadata: { ...metadata, eligibleCount } };
        }
        const ids = await storage.processes.getExpiredIds(cutoff, limit);
        let count = 0;
        for (const id of ids) if (await storage.processes.deleteExpired(id, cutoff)) count++;
        return { count, message: `Deleted ${count} expired processes`, metadata };
      }
    };
    registerDataRetentionPlugin(processesRetentionPlugin);
  }
});

// server/plugins/system/data-retention/types.ts
var init_types2 = __esm({
  "server/plugins/system/data-retention/types.ts"() {
    "use strict";
  }
});

// server/plugins/system/data-retention/sweep.ts
async function runDataRetention(options = {}) {
  const mode = options.mode ?? "live";
  const perPlugin = [];
  let totalDeleted = 0;
  let totalErrored = 0;
  for (const plugin2 of dataRetentionPluginRegistry.list()) {
    const pluginId = plugin2.metadata.id;
    if (options.pluginId && pluginId !== options.pluginId) {
      continue;
    }
    if (!isPluginComponentEnabledSync(plugin2.metadata)) {
      perPlugin.push({ pluginId, count: 0, skipped: "component-disabled" });
      continue;
    }
    try {
      const configs = await storage.pluginConfigs.getByKindAndPlugin(
        "data-retention",
        pluginId
      );
      const config = configs[0];
      if (!config) {
        perPlugin.push({ pluginId, count: 0, skipped: "no-config" });
        continue;
      }
      if (config.enabled === false) {
        perPlugin.push({ pluginId, count: 0, skipped: "config-disabled" });
        continue;
      }
      const result = await plugin2.cleanup(mode, {
        ...plugin2.getDefaultSettings?.() ?? {},
        ...config.data ?? {}
      });
      totalDeleted += result.count;
      perPlugin.push({
        pluginId,
        count: result.count,
        message: result.message,
        metadata: result.metadata
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      totalErrored++;
      perPlugin.push({ pluginId, count: 0, skipped: "error", error: message });
      logger.error(`Data-retention plugin ${pluginId} failed`, {
        service: "data-retention-sweep",
        pluginId,
        mode,
        error: message
      });
    }
  }
  return { totalDeleted, totalErrored, perPlugin };
}
var init_sweep = __esm({
  "server/plugins/system/data-retention/sweep.ts"() {
    "use strict";
    init_logger();
    init_core();
    init_storage();
    init_registry5();
  }
});

// server/storage/dispatch/worker-hfe.ts
import { eq } from "drizzle-orm";
async function getEmployerName(employerId) {
  const client = getClient();
  const [employer] = await client.select({ name: employers.name }).from(employers).where(eq(employers.id, employerId));
  return employer?.name || "Unknown Employer";
}
function createWorkerDispatchHfeStorage() {
  return {
    async getAll() {
      const client = getClient();
      return await client.select().from(workerDispatchHfe);
    },
    async get(id) {
      const client = getClient();
      const [result] = await client.select().from(workerDispatchHfe).where(eq(workerDispatchHfe.id, id));
      return result;
    },
    async getByWorker(workerId) {
      const client = getClient();
      return await client.select().from(workerDispatchHfe).where(eq(workerDispatchHfe.workerId, workerId));
    },
    async getByEmployer(employerId) {
      const client = getClient();
      return await client.select().from(workerDispatchHfe).where(eq(workerDispatchHfe.employerId, employerId));
    },
    async create(hfe) {
      validate.validateOrThrow(hfe);
      const client = getClient();
      const [result] = await client.insert(workerDispatchHfe).values(hfe).returning();
      setImmediate(() => {
        eventBus.emit("dispatch.hfe.saved" /* DISPATCH_HFE_SAVED */, {
          hfeId: result.id,
          workerId: result.workerId,
          employerId: result.employerId
        });
      });
      return result;
    },
    async update(id, hfe) {
      validate.validateOrThrow(id);
      const client = getClient();
      const [result] = await client.update(workerDispatchHfe).set(hfe).where(eq(workerDispatchHfe.id, id)).returning();
      if (result) {
        setImmediate(() => {
          eventBus.emit("dispatch.hfe.saved" /* DISPATCH_HFE_SAVED */, {
            hfeId: result.id,
            workerId: result.workerId,
            employerId: result.employerId
          });
        });
      }
      return result;
    },
    async delete(id) {
      const client = getClient();
      const [deleted] = await client.delete(workerDispatchHfe).where(eq(workerDispatchHfe.id, id)).returning();
      if (deleted) {
        setImmediate(() => {
          eventBus.emit("dispatch.hfe.saved" /* DISPATCH_HFE_SAVED */, {
            hfeId: deleted.id,
            workerId: deleted.workerId,
            employerId: deleted.employerId,
            isDeleted: true
          });
        });
      }
      return !!deleted;
    }
  };
}
var validate, workerDispatchHfeLoggingConfig;
var init_worker_hfe = __esm({
  "server/storage/dispatch/worker-hfe.ts"() {
    "use strict";
    init_validation();
    init_transaction_context();
    init_schema();
    init_event_bus();
    validate = createNoopValidator();
    workerDispatchHfeLoggingConfig = {
      module: "worker-dispatch-hfe",
      table: "worker_dispatch_hfe",
      hostTable: "workers",
      methods: {
        create: {
          enabled: true,
          getEntityId: (args, result) => result?.id || "new dispatch worker hfe",
          getHostEntityId: (args, result) => result?.workerId || args[0]?.workerId,
          getDescription: async (args, result) => {
            const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage2.workers.getWorkerDisplayName(result?.workerId || args[0]?.workerId);
            const employerName = await getEmployerName(result?.employerId || args[0]?.employerId);
            const holdUntil = result?.holdUntil ? new Date(result.holdUntil).toLocaleDateString() : "unspecified";
            return `Created Hold for Employer entry for ${workerName} at ${employerName} until ${holdUntil}`;
          },
          after: async (args, result) => {
            return { hfe: result };
          }
        },
        update: {
          enabled: true,
          getEntityId: (args) => args[0],
          getHostEntityId: async (args, result, beforeState) => {
            return result?.workerId || beforeState?.hfe?.workerId;
          },
          getDescription: async (args, result, beforeState) => {
            const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage2.workers.getWorkerDisplayName(result?.workerId || beforeState?.hfe?.workerId);
            const employerName = await getEmployerName(result?.employerId || beforeState?.hfe?.employerId);
            const holdUntil = result?.holdUntil ? new Date(result.holdUntil).toLocaleDateString() : "unspecified";
            return `Updated Hold for Employer entry for ${workerName} at ${employerName} until ${holdUntil}`;
          },
          before: async (args, storage2) => {
            const hfe = await storage2.get(args[0]);
            return { hfe };
          },
          after: async (args, result) => {
            return { hfe: result };
          }
        },
        delete: {
          enabled: true,
          getEntityId: (args) => args[0],
          getHostEntityId: async (args, result, beforeState) => {
            return beforeState?.hfe?.workerId;
          },
          getDescription: async (args, result, beforeState) => {
            if (beforeState?.hfe) {
              const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
              const workerName = await storage2.workers.getWorkerDisplayName(beforeState.hfe.workerId);
              const employerName = await getEmployerName(beforeState.hfe.employerId);
              return `Deleted Hold for Employer entry for ${workerName} at ${employerName}`;
            }
            return "Deleted Hold for Employer entry";
          },
          before: async (args, storage2) => {
            const hfe = await storage2.get(args[0]);
            return { hfe };
          }
        }
      }
    };
  }
});

// server/plugins/system/data-retention/plugins/expiredHfe.ts
import { lt } from "drizzle-orm";
var init_expiredHfe = __esm({
  "server/plugins/system/data-retention/plugins/expiredHfe.ts"() {
    "use strict";
    init_schema();
    init_storage();
    init_worker_hfe();
    init_logging();
    init_registry5();
    registerDataRetentionPlugin({
      metadata: {
        id: "delete-expired-hfe",
        name: "Delete Expired HFE Entries",
        description: "Deletes Hold for Employer entries where the hold date has passed",
        requiredComponent: "dispatch.hfe",
        needsReadOnlyDb: true,
        singleton: true
      },
      async cleanup(mode) {
        const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
        const expiredEntries = await storage.readOnly.query(
          async (client) => client.select({ id: workerDispatchHfe.id }).from(workerDispatchHfe).where(lt(workerDispatchHfe.holdUntil, today))
        );
        if (mode === "test") {
          return {
            count: expiredEntries.length,
            message: `Would delete ${expiredEntries.length} expired HFE entries`
          };
        }
        const hfeStorage = withStorageLogging(
          createWorkerDispatchHfeStorage(),
          workerDispatchHfeLoggingConfig
        );
        let deletedCount = 0;
        for (const entry of expiredEntries) {
          const deleted = await hfeStorage.delete(entry.id);
          if (deleted) deletedCount++;
        }
        return {
          count: deletedCount,
          message: `Deleted ${deletedCount} expired HFE entries`
        };
      }
    });
  }
});

// server/storage/dispatch/worker-eba.ts
import { eq as eq2, and, inArray } from "drizzle-orm";
function createWorkerDispatchEbaStorage() {
  return {
    async getAll() {
      const client = getClient();
      return await client.select().from(workerDispatchEba);
    },
    async get(id) {
      const client = getClient();
      const [result] = await client.select().from(workerDispatchEba).where(eq2(workerDispatchEba.id, id));
      return result;
    },
    async getByWorker(workerId) {
      const client = getClient();
      return await client.select().from(workerDispatchEba).where(eq2(workerDispatchEba.workerId, workerId));
    },
    async syncDatesForWorker(workerId, dates) {
      const client = getClient();
      const existing = await client.select().from(workerDispatchEba).where(eq2(workerDispatchEba.workerId, workerId));
      const existingDates = new Set(existing.map((e) => e.ymd));
      const desiredDates = new Set(dates);
      const toAdd = dates.filter((d) => !existingDates.has(d));
      const toRemove = existing.filter((e) => !desiredDates.has(e.ymd));
      if (toRemove.length > 0) {
        await client.delete(workerDispatchEba).where(and(
          eq2(workerDispatchEba.workerId, workerId),
          inArray(workerDispatchEba.id, toRemove.map((r) => r.id))
        ));
      }
      if (toAdd.length > 0) {
        await client.insert(workerDispatchEba).values(toAdd.map((ymd) => ({ workerId, ymd })));
      }
      const result = await client.select().from(workerDispatchEba).where(eq2(workerDispatchEba.workerId, workerId));
      eventBus.emit("dispatch.eba.saved" /* DISPATCH_EBA_SAVED */, { workerId });
      return result;
    },
    async delete(id) {
      const client = getClient();
      const [deleted] = await client.delete(workerDispatchEba).where(eq2(workerDispatchEba.id, id)).returning();
      return !!deleted;
    }
  };
}
var validate2, workerDispatchEbaLoggingConfig;
var init_worker_eba = __esm({
  "server/storage/dispatch/worker-eba.ts"() {
    "use strict";
    init_validation();
    init_transaction_context();
    init_schema();
    init_event_bus();
    validate2 = createNoopValidator();
    workerDispatchEbaLoggingConfig = {
      module: "worker-dispatch-eba",
      table: "worker_dispatch_eba",
      hostTable: "workers",
      methods: {
        syncDatesForWorker: {
          enabled: true,
          getEntityId: (args) => args[0],
          getHostEntityId: (args) => args[0],
          getDescription: async (args, result) => {
            const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage2.workers.getWorkerDisplayName(args[0]);
            const dateCount = result?.length ?? 0;
            return `Synced ${dateCount} availability date(s) for ${workerName}`;
          },
          after: async (args, result) => {
            return { dates: result?.map((r) => r.ymd) };
          }
        },
        delete: {
          enabled: true,
          getEntityId: (args) => args[0],
          getHostEntityId: async (args, result, beforeState) => {
            return beforeState?.entry?.workerId;
          },
          getDescription: async (args, result, beforeState) => {
            if (beforeState?.entry) {
              const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
              const workerName = await storage2.workers.getWorkerDisplayName(beforeState.entry.workerId);
              return `Deleted availability date ${beforeState.entry.ymd} for ${workerName}`;
            }
            return "Deleted availability date entry";
          },
          before: async (args, storage2) => {
            const entry = await storage2.get(args[0]);
            return { entry };
          }
        }
      }
    };
  }
});

// server/plugins/system/data-retention/plugins/expiredEba.ts
import { lt as lt2 } from "drizzle-orm";
var EXPIRY_DAYS;
var init_expiredEba = __esm({
  "server/plugins/system/data-retention/plugins/expiredEba.ts"() {
    "use strict";
    init_schema();
    init_storage();
    init_worker_eba();
    init_logging();
    init_registry5();
    EXPIRY_DAYS = 30;
    registerDataRetentionPlugin({
      metadata: {
        id: "dispatch-eba-cleanup",
        name: "Dispatch EBA Cleanup",
        description: "Deletes expired EBA (Employed but Available) dispatch entries older than 30 days",
        requiredComponent: "dispatch.eba",
        needsReadOnlyDb: true,
        singleton: true
      },
      async cleanup(mode) {
        const cutoffDate = /* @__PURE__ */ new Date();
        cutoffDate.setDate(cutoffDate.getDate() - EXPIRY_DAYS);
        const cutoffYmd = `${cutoffDate.getFullYear()}-${String(cutoffDate.getMonth() + 1).padStart(2, "0")}-${String(cutoffDate.getDate()).padStart(2, "0")}`;
        const expiredEntries = await storage.readOnly.query(
          async (client) => client.select({ id: workerDispatchEba.id }).from(workerDispatchEba).where(lt2(workerDispatchEba.ymd, cutoffYmd))
        );
        if (mode === "test") {
          return {
            count: expiredEntries.length,
            message: `Would delete ${expiredEntries.length} expired EBA entries`
          };
        }
        const ebaStorage = withStorageLogging(
          createWorkerDispatchEbaStorage(),
          workerDispatchEbaLoggingConfig
        );
        let deletedCount = 0;
        for (const entry of expiredEntries) {
          const deleted = await ebaStorage.delete(entry.id);
          if (deleted) deletedCount++;
        }
        return {
          count: deletedCount,
          message: `Deleted ${deletedCount} expired EBA entries`
        };
      }
    });
  }
});

// server/plugins/system/data-retention/plugins/expiredFloodEvents.ts
import { lt as lt3 } from "drizzle-orm";
var init_expiredFloodEvents = __esm({
  "server/plugins/system/data-retention/plugins/expiredFloodEvents.ts"() {
    "use strict";
    init_schema();
    init_storage();
    init_registry5();
    registerDataRetentionPlugin({
      metadata: {
        id: "delete-expired-flood-events",
        name: "Delete Expired Flood Events",
        description: "Deletes flood control events that have expired",
        needsReadOnlyDb: true,
        singleton: true
      },
      async cleanup(mode) {
        const now = /* @__PURE__ */ new Date();
        const expiredEvents = await storage.readOnly.query(
          async (client) => client.select({ id: flood.id }).from(flood).where(lt3(flood.expiresAt, now))
        );
        if (mode === "test") {
          return {
            count: expiredEvents.length,
            message: `Would delete ${expiredEvents.length} expired flood events`
          };
        }
        let deletedCount = 0;
        for (const event of expiredEvents) {
          await storage.flood.deleteFloodEvent(event.id);
          deletedCount++;
        }
        return {
          count: deletedCount,
          message: `Deleted ${deletedCount} expired flood events`
        };
      }
    });
  }
});

// server/plugins/system/data-retention/plugins/oldCronLogs.ts
import { and as and2, eq as eq3, lt as lt4 } from "drizzle-orm";
var RETENTION_DAYS;
var init_oldCronLogs = __esm({
  "server/plugins/system/data-retention/plugins/oldCronLogs.ts"() {
    "use strict";
    init_schema();
    init_storage();
    init_registry5();
    RETENTION_DAYS = 30;
    registerDataRetentionPlugin({
      metadata: {
        id: "delete-old-cron-logs",
        name: "Delete Old Cron Logs",
        description: `Deletes cron job run logs that are older than ${RETENTION_DAYS} days`,
        needsReadOnlyDb: true,
        singleton: true
      },
      async cleanup(mode) {
        const cutoffDate = /* @__PURE__ */ new Date();
        cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS);
        const oldRuns = await storage.readOnly.query(
          async (client) => client.select({ id: jobRuns.id }).from(jobRuns).where(and2(eq3(jobRuns.pluginKind, "cron"), lt4(jobRuns.startedAt, cutoffDate)))
        );
        if (mode === "test") {
          return {
            count: oldRuns.length,
            message: `Would delete ${oldRuns.length} cron logs older than ${RETENTION_DAYS} days`,
            metadata: { retentionDays: RETENTION_DAYS, cutoffDate: cutoffDate.toISOString() }
          };
        }
        let deletedCount = 0;
        for (const run of oldRuns) {
          const deleted = await storage.jobRuns.delete(run.id);
          if (deleted) deletedCount++;
        }
        return {
          count: deletedCount,
          message: `Deleted ${deletedCount} cron logs older than ${RETENTION_DAYS} days`,
          metadata: { retentionDays: RETENTION_DAYS, cutoffDate: cutoffDate.toISOString() }
        };
      }
    });
  }
});

// server/plugins/system/data-retention/plugins/expiredReports.ts
import { and as and3, eq as eq4, lt as lt5 } from "drizzle-orm";
function getRetentionDays(retention) {
  switch (retention) {
    case "1day":
      return 1;
    case "7days":
      return 7;
    case "30days":
      return 30;
    case "1year":
      return 365;
    case "always":
      return null;
    // Never delete
    default:
      return null;
  }
}
function getCutoffDate(retentionDays) {
  const cutoff = /* @__PURE__ */ new Date();
  cutoff.setDate(cutoff.getDate() - retentionDays);
  return cutoff;
}
var init_expiredReports = __esm({
  "server/plugins/system/data-retention/plugins/expiredReports.ts"() {
    "use strict";
    init_schema();
    init_storage();
    init_wizards();
    init_registry5();
    registerDataRetentionPlugin({
      metadata: {
        id: "delete-expired-reports",
        name: "Delete Expired Reports",
        description: "Deletes wizard report data that has exceeded its retention period",
        needsReadOnlyDb: true,
        singleton: true
      },
      async cleanup(mode) {
        let totalRunsDeleted = 0;
        const statsByType = {};
        const allWizards = await storage.wizards.listAll();
        const reportWizards = allWizards.filter(
          (wizard) => wizardPluginRegistry.get(wizard.type)?.isReport ?? false
        );
        for (const wizard of reportWizards) {
          if (!statsByType[wizard.type]) {
            const wizardDef = wizardPluginRegistry.get(wizard.type);
            statsByType[wizard.type] = {
              reportType: wizard.type,
              reportTypeName: wizardDef?.name || wizard.type,
              totalReports: 0,
              runsDeleted: 0
            };
          }
          statsByType[wizard.type].totalReports++;
        }
        for (const wizard of reportWizards) {
          const wizardData = wizard.data;
          const retention = wizardData?.retention || "30days";
          const retentionDays = getRetentionDays(retention);
          if (retentionDays === null) {
            continue;
          }
          const cutoffDate = getCutoffDate(retentionDays);
          const expiredRows = await storage.readOnly.query(
            async (client) => client.select({ id: wizardReportData.id }).from(wizardReportData).where(
              and3(
                eq4(wizardReportData.wizardId, wizard.id),
                lt5(wizardReportData.createdAt, cutoffDate)
              )
            )
          );
          if (mode === "test") {
            totalRunsDeleted += expiredRows.length;
            statsByType[wizard.type].runsDeleted += expiredRows.length;
            continue;
          }
          for (const row of expiredRows) {
            const deleted = await storage.wizards.deleteReportDataById(row.id);
            if (deleted) {
              totalRunsDeleted++;
              statsByType[wizard.type].runsDeleted++;
            }
          }
        }
        const reportTypes = Object.values(statsByType);
        const typesWithDeletions = reportTypes.filter((t) => t.runsDeleted > 0);
        const verb = mode === "test" ? "Would delete" : "Deleted";
        const message = totalRunsDeleted > 0 ? `${verb} ${totalRunsDeleted} expired report runs across ${typesWithDeletions.length} report types` : "No expired report data to delete";
        return {
          count: totalRunsDeleted,
          message,
          metadata: {
            reportWizardCount: reportWizards.length,
            reportTypes: typesWithDeletions
          }
        };
      }
    });
  }
});

// server/plugins/system/data-retention/plugins/edlsSheetSnapshots.ts
import { eq as eq5, and as and4, isNull, lt as lt6, or } from "drizzle-orm";
var RETENTION_MONTHS;
var init_edlsSheetSnapshots = __esm({
  "server/plugins/system/data-retention/plugins/edlsSheetSnapshots.ts"() {
    "use strict";
    init_schema();
    init_storage();
    init_registry5();
    RETENTION_MONTHS = 6;
    registerDataRetentionPlugin({
      metadata: {
        id: "edls-sheet-snapshots",
        name: "Delete Old EDLS Sheet Snapshots",
        description: `Deletes edls_sheet snapshots whose sheet date is more than ${RETENTION_MONTHS} months old, and orphaned edls_sheet snapshots whose sheet no longer exists`,
        requiredComponent: "edls",
        needsReadOnlyDb: true,
        singleton: true
      },
      async cleanup(mode) {
        const cutoff = /* @__PURE__ */ new Date();
        cutoff.setMonth(cutoff.getMonth() - RETENTION_MONTHS);
        const cutoffYmd = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
        const expired = await storage.readOnly.query(
          async (client) => client.select({ id: snapshots.id, sheetYmd: edlsSheets.ymd }).from(snapshots).leftJoin(edlsSheets, eq5(edlsSheets.id, snapshots.entityId)).where(
            and4(
              eq5(snapshots.entityType, "edls_sheet"),
              or(
                // Sheet date older than the retention window.
                lt6(edlsSheets.ymd, cutoffYmd),
                // Orphan: parent sheet no longer exists (any age).
                isNull(edlsSheets.id)
              )
            )
          )
        );
        const orphanCount = expired.filter((row) => row.sheetYmd === null).length;
        if (mode === "test") {
          return {
            count: expired.length,
            message: `Would delete ${expired.length} edls_sheet snapshots (${orphanCount} orphaned)`,
            metadata: { orphanCount, cutoffYmd }
          };
        }
        let deletedCount = 0;
        for (const row of expired) {
          const deleted = await storage.snapshots.delete(row.id);
          if (deleted) deletedCount++;
        }
        return {
          count: deletedCount,
          message: `Deleted ${deletedCount} edls_sheet snapshots (${orphanCount} orphaned)`,
          metadata: { orphanCount, cutoffYmd }
        };
      }
    });
  }
});

// server/plugins/system/data-retention/plugins/sessionHistory.ts
import { z as z2 } from "zod";
var DEFAULT_SESSION_HISTORY_RETENTION_DAYS, SESSION_HISTORY_CLEANUP_LIMIT, settingsSchema2, sessionHistoryRetentionPlugin;
var init_sessionHistory = __esm({
  "server/plugins/system/data-retention/plugins/sessionHistory.ts"() {
    "use strict";
    init_storage();
    init_registry5();
    DEFAULT_SESSION_HISTORY_RETENTION_DAYS = 365;
    SESSION_HISTORY_CLEANUP_LIMIT = 1e3;
    settingsSchema2 = z2.object({
      retentionDays: z2.number().int().min(1).max(36500).default(DEFAULT_SESSION_HISTORY_RETENTION_DAYS)
    });
    sessionHistoryRetentionPlugin = {
      metadata: {
        id: "delete-old-session-history",
        name: "Session History Retention",
        description: "Permanently deletes session history older than the configured retention period. Default: 1 year (365 days). Enable to activate cleanup; live sessions are not deleted.",
        requiredComponent: "system.session_history",
        singleton: true
      },
      // This is a new, destructive policy: operators must explicitly opt in.
      defaultEnabled: false,
      getDefaultSettings: () => ({ retentionDays: DEFAULT_SESSION_HISTORY_RETENTION_DAYS }),
      configSchema: {
        type: "object",
        properties: {
          retentionDays: {
            type: "integer",
            title: "Retention period (days)",
            description: "History older than this period is permanently deleted when enabled. Default: 1 year (365 days). At most 1,000 records are deleted per sweep; dry runs make no changes.",
            minimum: 1,
            maximum: 36500,
            default: DEFAULT_SESSION_HISTORY_RETENTION_DAYS
          }
        }
      },
      async cleanup(mode, settings = {}) {
        const parsed = settingsSchema2.safeParse(settings);
        if (!parsed.success) {
          throw new Error("Session history retention must be a whole number of days between 1 and 36500");
        }
        const { retentionDays } = parsed.data;
        const cutoff = /* @__PURE__ */ new Date();
        cutoff.setDate(cutoff.getDate() - retentionDays);
        const metadata = {
          retentionDays,
          cutoffDate: cutoff.toISOString(),
          limit: SESSION_HISTORY_CLEANUP_LIMIT
        };
        if (mode === "test") {
          const eligibleCount = await storage.sessionHistory.countBefore(cutoff);
          const count2 = Math.min(eligibleCount, SESSION_HISTORY_CLEANUP_LIMIT);
          return {
            count: count2,
            message: `Would delete up to ${count2} of ${eligibleCount} expired session history records (retention: ${retentionDays} days)`,
            metadata: { ...metadata, eligibleCount }
          };
        }
        const ids = await storage.sessionHistory.getExpiredIds(cutoff, SESSION_HISTORY_CLEANUP_LIMIT);
        let count = 0;
        for (const id of ids) {
          if (await storage.sessionHistory.deleteExpired(id, cutoff)) count++;
        }
        return {
          count,
          message: `Deleted ${count} expired session history records (retention: ${retentionDays} days; limit: ${SESSION_HISTORY_CLEANUP_LIMIT})`,
          metadata
        };
      }
    };
    registerDataRetentionPlugin(sessionHistoryRetentionPlugin);
  }
});

// server/plugins/system/data-retention/index.ts
import { z as z3 } from "zod";
function registerDataRetentionKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "data-retention",
    registry: dataRetentionPluginRegistry,
    label: "Data Retention",
    description: "Retention plugins that delete expired rows from their domain. All enabled plugins run under the single data-retention sweep cron job.",
    // Managing retention plugins is admin-only infrastructure, mirroring cron.
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.id.localeCompare(b.id),
    validateConfig: async (plugin2, config) => {
      if (!plugin2.configSchema) return { valid: true };
      const { validateAgainstSchema } = await import("./json-schema-validator-3OCVYHDP.js");
      const result = validateAgainstSchema(plugin2.configSchema, config ?? {});
      return { valid: result.valid, errors: result.errors };
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "data-retention",
    configSchema: z3.object({ ...baseConfigSchemaShape }),
    searchParamsSchema: z3.object({ ...baseSearchSchemaShape }),
    toRows: (input) => ({
      base: {
        pluginKind: "data-retention",
        pluginId: input.pluginId,
        enabled: input.enabled,
        name: input.name,
        ordering: input.ordering,
        data: input.data
      }
    }),
    // Retention plugins are singletons, so the boot-time seeder needs a
    // default flat config to insert when a plugin has no row yet.
    seedDefault: (plugin2) => {
      const p = plugin2;
      return {
        pluginId: p.metadata.id,
        name: p.metadata.name,
        enabled: p.defaultEnabled ?? true,
        ordering: 0,
        data: p.getDefaultSettings?.() ?? {}
      };
    }
  });
  kindRegistered = true;
}
function initializeDataRetentionPluginSystem() {
  registerDataRetentionKind();
  logger.info("Data-retention plugins registered", {
    service: "data-retention-plugins",
    plugins: dataRetentionPluginRegistry.listIds()
  });
}
var kindRegistered;
var init_data_retention = __esm({
  "server/plugins/system/data-retention/index.ts"() {
    "use strict";
    init_processes();
    init_logger();
    init_core();
    init_registry5();
    init_types2();
    init_registry5();
    init_sweep();
    init_expiredHfe();
    init_expiredEba();
    init_expiredFloodEvents();
    init_oldCronLogs();
    init_expiredReports();
    init_edlsSheetSnapshots();
    init_sessionHistory();
    kindRegistered = false;
  }
});

// server/plugins/system/cron/plugins/dataRetention.ts
var init_dataRetention = __esm({
  "server/plugins/system/cron/plugins/dataRetention.ts"() {
    "use strict";
    init_data_retention();
    init_registry4();
    registerCronPlugin({
      metadata: {
        id: "data-retention",
        name: "Data Retention Sweep",
        description: "Runs all enabled data-retention plugins, deleting each domain's expired rows (per-plugin counts in the run log).",
        singleton: true
      },
      defaultSchedule: "0 3 * * *",
      // Daily at 3 AM
      defaultEnabled: true,
      async execute(context) {
        const summary = await runDataRetention({ mode: context.mode });
        const verb = context.mode === "test" ? "Would delete" : "Deleted";
        return {
          message: `${verb} ${summary.totalDeleted} rows across ${summary.perPlugin.length} data-retention plugins (${summary.totalErrored} plugin(s) errored)`,
          metadata: {
            totalDeleted: summary.totalDeleted,
            totalErrored: summary.totalErrored,
            perPlugin: summary.perPlugin
          }
        };
      }
    });
  }
});

// server/services/benefits-scan.ts
function getPreviousMonth(month, year) {
  if (month === 1) {
    return { month: 12, year: year - 1 };
  }
  return { month: month - 1, year };
}
async function runBenefitsScan(storage2, workerId, month, year, mode) {
  if (!isComponentEnabledSync("trust.benefits")) {
    throw new Error(
      "Trust Benefits component is disabled; benefits scan cannot run"
    );
  }
  logger.info(`Starting benefits scan for worker ${workerId}`, {
    service: "benefits-scan",
    workerId,
    month,
    year,
    mode
  });
  const worker = await storage2.workers.getWorker(workerId);
  if (!worker) {
    throw new Error(`Worker not found: ${workerId}`);
  }
  const { policy, policySource, employer } = await resolveWorkerPolicy(storage2, worker, month, year);
  if (!policy) {
    throw new Error("No policy found for worker");
  }
  const policyData = policy.data || {};
  const policyBenefitIds = policyData.benefitIds || [];
  const ruleRows = await storage2.pluginConfigs.search("trust-eligibility", {
    policy: policy.id
  });
  const rulesByBenefit = /* @__PURE__ */ new Map();
  for (const row of ruleRows) {
    const benefitId = row.subsidiary?.benefit;
    if (!benefitId) continue;
    const list = rulesByBenefit.get(benefitId) ?? [];
    list.push(pluginConfigToEligibilityRule(row.config));
    rulesByBenefit.set(benefitId, list);
  }
  const allBenefits = await storage2.trustBenefits.getAllTrustBenefits();
  const benefitsMap = new Map(
    allBenefits.map((b) => [b.id, b])
  );
  const workerWmbRecords = await storage2.trust.wmb.getWorkerBenefits(workerId);
  const prevMonth = getPreviousMonth(month, year);
  const previousMonthWmb = workerWmbRecords.filter(
    (wmb) => wmb.month === prevMonth.month && wmb.year === prevMonth.year
  );
  const previousMonthBenefitIds = previousMonthWmb.map((wmb) => wmb.benefitId);
  const currentMonthWmb = workerWmbRecords.filter(
    (wmb) => wmb.month === month && wmb.year === year
  );
  const currentMonthBenefitMap = new Map(
    currentMonthWmb.map((wmb) => [wmb.benefitId, wmb])
  );
  const actions = [];
  for (const benefitId of policyBenefitIds) {
    const benefit = benefitsMap.get(benefitId);
    if (!benefit) {
      logger.warn(`Benefit not found: ${benefitId}`, { service: "benefits-scan" });
      continue;
    }
    const hadPreviousMonth = previousMonthBenefitIds.includes(benefitId);
    const scanType = hadPreviousMonth ? "continue" : "start";
    const rules = rulesByBenefit.get(benefitId) || [];
    const eligibilityResult = await evaluateBenefitEligibility(benefitId, rules, {
      scanType,
      workerId,
      worker,
      asOfMonth: month,
      asOfYear: year,
      stopAfterIneligible: false
    });
    const hasCurrentRecord = currentMonthBenefitMap.has(benefitId);
    let action;
    let actionReason;
    if (eligibilityResult.eligible) {
      if (hasCurrentRecord) {
        action = "none";
        actionReason = "Already has benefit for this month";
      } else {
        action = "create";
        actionReason = `Passed ${scanType} eligibility scan`;
      }
    } else {
      if (hasCurrentRecord) {
        action = "delete";
        actionReason = `Failed ${scanType} eligibility scan - removing existing record`;
      } else {
        action = "none";
        actionReason = `Failed ${scanType} eligibility scan - no record to remove`;
      }
    }
    actions.push({
      benefitId,
      benefitName: benefit.name || benefitId,
      scanType,
      eligible: eligibilityResult.eligible,
      action,
      actionReason,
      pluginResults: eligibilityResult.results
    });
  }
  if (mode === "live") {
    for (const action of actions) {
      try {
        if (action.action === "create") {
          await storage2.trust.wmb.createWorkerBenefit({
            workerId,
            month,
            year,
            employerId: employer?.id || worker.denormHomeEmployerId || "",
            benefitId: action.benefitId
          });
          action.executed = true;
        } else if (action.action === "delete") {
          const existingRecord = currentMonthBenefitMap.get(action.benefitId);
          if (existingRecord) {
            await storage2.trust.wmb.deleteWorkerBenefit(existingRecord.id);
            action.executed = true;
          }
        }
      } catch (error) {
        action.executed = false;
        action.executionError = error instanceof Error ? error.message : String(error);
        logger.error(`Failed to execute action for benefit ${action.benefitId}`, {
          service: "benefits-scan",
          error: action.executionError
        });
      }
    }
  }
  const summary = {
    totalEvaluated: actions.length,
    eligible: actions.filter((a) => a.eligible).length,
    ineligible: actions.filter((a) => !a.eligible).length,
    created: actions.filter((a) => a.action === "create" && (mode === "test" || a.executed)).length,
    deleted: actions.filter((a) => a.action === "delete" && (mode === "test" || a.executed)).length,
    unchanged: actions.filter((a) => a.action === "none").length
  };
  logger.info(`Benefits scan completed for worker ${workerId}`, {
    service: "benefits-scan",
    workerId,
    month,
    year,
    mode,
    summary
  });
  return {
    workerId,
    month,
    year,
    mode,
    policyId: policy.id,
    policyName: policy.name || policy.siriusId,
    policySource,
    employerId: employer?.id || null,
    employerName: employer?.name || null,
    previousMonthBenefitIds,
    actions,
    summary
  };
}
async function resolveWorkerPolicy(storage2, worker, month, year) {
  let employer = null;
  if (worker.denormHomeEmployerId) {
    employer = await storage2.employers.getEmployer(worker.denormHomeEmployerId);
    if (employer) {
      const policyHistory = await storage2.employerPolicyHistory.getEmployerPolicyHistory(employer.id);
      const targetDate = `${year}-${String(month).padStart(2, "0")}-01`;
      const effectiveEntry = policyHistory.filter((entry) => entry.date <= targetDate).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (effectiveEntry?.policy) {
        return {
          policy: effectiveEntry.policy,
          policySource: `Employer policy history (${employer.name || employer.siriusId})`,
          employer
        };
      }
      if (employer.denormPolicyId) {
        const policy = await storage2.policies.getPolicyById(employer.denormPolicyId);
        if (policy) {
          return {
            policy,
            policySource: `Employer current policy (${employer.name || employer.siriusId})`,
            employer
          };
        }
      }
    }
  }
  const defaultPolicyVar = await storage2.variables.getByName("policy_default");
  if (defaultPolicyVar?.value) {
    const policyId = defaultPolicyVar.value;
    const policy = await storage2.policies.getPolicyById(policyId);
    if (policy) {
      return {
        policy,
        policySource: "System default policy",
        employer
      };
    }
  }
  return { policy: null, policySource: "None", employer };
}
var init_benefits_scan = __esm({
  "server/services/benefits-scan.ts"() {
    "use strict";
    init_executor();
    init_logger();
    init_component_cache();
  }
});

// server/services/wmb-scan-queue.ts
async function processNextQueueJob(storage2) {
  const job = await storage2.wmbScanQueue.claimNextJob();
  if (!job) {
    return { processed: false };
  }
  logger.info(`Processing WMB scan job for worker ${job.workerId}`, {
    service: "wmb-scan-queue",
    jobId: job.id,
    workerId: job.workerId,
    month: job.month,
    year: job.year,
    attempt: job.attempts
  });
  try {
    const result = await runBenefitsScan(
      storage2,
      job.workerId,
      job.month,
      job.year,
      "live"
    );
    const jobResultInfo = await storage2.wmbScanQueue.recordJobResult(
      job.id,
      true,
      {
        policyId: result.policyId,
        policyName: result.policyName,
        employerId: result.employerId,
        summary: result.summary,
        actions: result.actions.map((a) => ({
          benefitId: a.benefitId,
          benefitName: a.benefitName,
          scanType: a.scanType,
          eligible: a.eligible,
          action: a.action,
          executed: a.executed,
          pluginResults: a.pluginResults
        }))
      }
    );
    logger.info(`Completed WMB scan job for worker ${job.workerId}`, {
      service: "wmb-scan-queue",
      jobId: job.id,
      summary: result.summary
    });
    try {
      await eventBus.emit("trust.wmb.scan.worker.completed" /* TRUST_WMB_SCAN_WORKER_COMPLETED */, {
        queueId: job.id,
        workerId: job.workerId,
        month: job.month,
        year: job.year,
        actions: result.actions.map((a) => ({
          benefitId: a.benefitId,
          benefitName: a.benefitName,
          scanType: a.scanType,
          eligible: a.eligible,
          action: a.action,
          executed: a.executed,
          pluginResults: a.pluginResults
        }))
      });
    } catch (emitError) {
      logger.error("Failed to emit per-worker WMB scan completion event", {
        service: "wmb-scan-queue",
        jobId: job.id,
        workerId: job.workerId,
        error: emitError?.message ?? String(emitError)
      });
    }
    if (jobResultInfo.scanCompleted && jobResultInfo.completedStatus) {
      setImmediate(() => emitScanCompletedEvent(jobResultInfo.completedStatus));
    }
    return { processed: true, workerId: job.workerId, success: true };
  } catch (error) {
    logger.error(`Failed WMB scan job for worker ${job.workerId}`, {
      service: "wmb-scan-queue",
      jobId: job.id,
      error: error.message
    });
    const jobResultInfo = await storage2.wmbScanQueue.recordJobResult(
      job.id,
      false,
      null,
      error.message
    );
    if (jobResultInfo.scanCompleted && jobResultInfo.completedStatus) {
      setImmediate(() => emitScanCompletedEvent(jobResultInfo.completedStatus));
    }
    return { processed: true, workerId: job.workerId, success: false };
  }
}
async function processBatchQueueJobs(storage2, batchSize = 10) {
  let processed = 0;
  let succeeded = 0;
  let failed = 0;
  for (let i = 0; i < batchSize; i++) {
    const result = await processNextQueueJob(storage2);
    if (!result.processed) {
      break;
    }
    processed++;
    if (result.success) {
      succeeded++;
    } else {
      failed++;
    }
  }
  return { processed, succeeded, failed };
}
async function enqueueMonthScan(storage2, month, year) {
  logger.info(`Enqueuing WMB scan for month ${month}/${year}`, {
    service: "wmb-scan-queue",
    month,
    year
  });
  const result = await storage2.wmbScanQueue.enqueueMonth(month, year);
  logger.info(`Enqueued ${result.queuedCount} workers for WMB scan`, {
    service: "wmb-scan-queue",
    statusId: result.statusId,
    queuedCount: result.queuedCount
  });
  return result;
}
async function invalidateWorkerScans(storage2, workerId) {
  const count = await storage2.wmbScanQueue.invalidateWorkerScans(workerId);
  if (count > 0) {
    logger.info(`Invalidated ${count} WMB scan entries for worker ${workerId}`, {
      service: "wmb-scan-queue",
      workerId,
      invalidatedCount: count
    });
  }
  return count;
}
async function emitScanCompletedEvent(completedStatus) {
  try {
    const successCount = completedStatus.processedSuccess || 0;
    const failedCount = completedStatus.processedFailed || 0;
    await eventBus.emit("trust.wmb.scan.completed" /* TRUST_WMB_SCAN_COMPLETED */, {
      statusId: completedStatus.id,
      month: completedStatus.month,
      year: completedStatus.year,
      totalProcessed: successCount + failedCount,
      successCount,
      failedCount,
      benefitsStarted: completedStatus.benefitsStarted || 0,
      benefitsContinued: completedStatus.benefitsContinued || 0,
      benefitsTerminated: completedStatus.benefitsTerminated || 0
    });
  } catch (error) {
    logger.error("Failed to emit WMB scan completion event", {
      service: "wmb-scan-queue",
      month: completedStatus.month,
      year: completedStatus.year,
      error: error?.message ?? String(error)
    });
  }
}
var init_wmb_scan_queue = __esm({
  "server/services/wmb-scan-queue.ts"() {
    "use strict";
    init_benefits_scan();
    init_logger();
    init_event_bus();
  }
});

// server/plugins/system/cron/plugins/processWmbBatch.ts
import { z as z4 } from "zod";
var settingsSchema3, configSchema, DEFAULT_SETTINGS;
var init_processWmbBatch = __esm({
  "server/plugins/system/cron/plugins/processWmbBatch.ts"() {
    "use strict";
    init_storage();
    init_wmb_scan_queue();
    init_registry4();
    settingsSchema3 = z4.object({
      batchSize: z4.number().int().min(1).max(100).default(10)
    });
    configSchema = {
      type: "object",
      properties: {
        batchSize: {
          type: "integer",
          title: "Batch Size",
          description: "Number of jobs to process per cron run",
          minimum: 1,
          maximum: 100,
          default: 10
        }
      }
    };
    DEFAULT_SETTINGS = {
      batchSize: 10
    };
    registerCronPlugin({
      metadata: {
        id: "process-wmb-batch",
        name: "Process WMB Batch",
        description: "Processes pending WMB scan jobs from the queue in batches",
        requiredComponent: "trust.benefits.scan",
        singleton: true
      },
      defaultSchedule: "*/5 * * * *",
      // Every 5 minutes
      defaultEnabled: false,
      settingsSchema: settingsSchema3,
      configSchema,
      getDefaultSettings: () => DEFAULT_SETTINGS,
      async execute(context) {
        const settings = settingsSchema3.parse({
          ...DEFAULT_SETTINGS,
          ...context.settings
        });
        const getQueueStats = async () => {
          const summary = await storage.wmbScanQueue.getPendingSummary();
          return summary.reduce(
            (acc, row) => ({
              pending: acc.pending + row.pending,
              processing: acc.processing + row.processing,
              success: acc.success + row.success,
              failed: acc.failed + row.failed
            }),
            { pending: 0, processing: 0, success: 0, failed: 0 }
          );
        };
        if (context.mode === "test") {
          const stats2 = await getQueueStats();
          const wouldProcess = Math.min(stats2.pending + stats2.processing, settings.batchSize);
          return {
            message: `Would process ${wouldProcess} WMB scan jobs (${stats2.pending} pending, batch size ${settings.batchSize})`,
            metadata: {
              wouldProcess,
              batchSize: settings.batchSize,
              queueStatus: stats2
            }
          };
        }
        const result = await processBatchQueueJobs(storage, settings.batchSize);
        const stats = await getQueueStats();
        return {
          message: `Processed ${result.processed} jobs: ${result.succeeded} succeeded, ${result.failed} failed`,
          metadata: {
            processed: result.processed,
            succeeded: result.succeeded,
            failed: result.failed,
            batchSize: settings.batchSize,
            queueStatus: stats
          }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/workerCertificationActiveScan.ts
var init_workerCertificationActiveScan = __esm({
  "server/plugins/system/cron/plugins/workerCertificationActiveScan.ts"() {
    "use strict";
    init_storage();
    init_registry4();
    registerCronPlugin({
      metadata: {
        id: "worker-certification-active-scan",
        name: "Worker Certification Active Scan",
        description: "Scans worker certifications and updates their active status based on expiration dates and status",
        singleton: true
      },
      // Not seeded by the legacy bootstrap (no default row existed), so it defaults
      // to disabled. The schedule mirrors the worker-ban scan's daily 6 AM slot.
      defaultSchedule: "0 6 * * *",
      defaultEnabled: false,
      async execute(context) {
        const expiredButActive = await storage.workerCertifications.findExpiredButActive();
        const notExpiredButInactive = await storage.workerCertifications.findNotExpiredButInactive();
        const wouldDeactivate = expiredButActive.length;
        const wouldActivate = notExpiredButInactive.length;
        if (context.mode !== "live") {
          return {
            message: `Would deactivate ${wouldDeactivate} expired certs, activate ${wouldActivate} valid certs`,
            metadata: { wouldDeactivate, wouldActivate }
          };
        }
        let deactivatedCount = 0;
        let activatedCount = 0;
        for (const cert of expiredButActive) {
          await storage.workerCertifications.update(cert.id, {});
          deactivatedCount++;
        }
        for (const cert of notExpiredButInactive) {
          await storage.workerCertifications.update(cert.id, {});
          activatedCount++;
        }
        return {
          message: `Deactivated ${deactivatedCount} expired certs, activated ${activatedCount} valid certs`,
          metadata: { deactivatedCount, activatedCount }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/logCleanup.ts
import { z as z5 } from "zod";
var retentionPolicySchema, settingsSchema4, DEFAULT_SETTINGS2, configSchema2;
var init_logCleanup = __esm({
  "server/plugins/system/cron/plugins/logCleanup.ts"() {
    "use strict";
    init_storage();
    init_registry4();
    retentionPolicySchema = z5.object({
      module: z5.string().nullable().default(null),
      operation: z5.string().nullable().default(null),
      retentionDays: z5.number().int().min(1).max(3650),
      enabled: z5.boolean().default(false)
    });
    settingsSchema4 = z5.object({
      policies: z5.array(retentionPolicySchema).default([])
    });
    DEFAULT_SETTINGS2 = {
      policies: [
        {
          module: "saml_debug",
          operation: null,
          retentionDays: 7,
          enabled: false
        }
      ]
    };
    configSchema2 = {
      type: "object",
      properties: {
        policies: {
          type: "array",
          title: "Retention Policies",
          description: "Purge log entries older than the retention period for each module/operation. Leave module/operation blank to match all.",
          default: [],
          items: {
            type: "object",
            required: ["retentionDays"],
            properties: {
              module: {
                type: ["string", "null"],
                title: "Module",
                default: null
              },
              operation: {
                type: ["string", "null"],
                title: "Operation",
                default: null
              },
              retentionDays: {
                type: "integer",
                title: "Retention Days",
                minimum: 1,
                maximum: 3650
              },
              enabled: {
                type: "boolean",
                title: "Enabled",
                default: false
              }
            }
          }
        }
      }
    };
    registerCronPlugin({
      metadata: {
        id: "log-cleanup",
        name: "Log Cleanup",
        description: "Purges log entries based on configurable retention policies per module/operation combination",
        singleton: true
      },
      defaultSchedule: "0 3 * * *",
      // Daily at 3 AM
      defaultEnabled: false,
      settingsSchema: settingsSchema4,
      configSchema: configSchema2,
      getDefaultSettings: () => DEFAULT_SETTINGS2,
      async execute(context) {
        const settings = settingsSchema4.parse({
          ...DEFAULT_SETTINGS2,
          ...context.settings
        });
        const enabledPolicies = settings.policies.filter((p) => p.enabled);
        if (enabledPolicies.length === 0) {
          return {
            message: "No enabled retention policies configured",
            metadata: { policiesChecked: 0, totalDeleted: 0 }
          };
        }
        const results = [];
        let totalDeleted = 0;
        for (const policy of enabledPolicies) {
          if (context.mode === "test") {
            const count = await storage.logs.countByModuleOperationOlderThan(
              policy.module,
              policy.operation,
              policy.retentionDays
            );
            results.push({
              module: policy.module,
              operation: policy.operation,
              retentionDays: policy.retentionDays,
              count
            });
            totalDeleted += count;
          } else {
            const result = await storage.logs.purgeByModuleOperation(
              policy.module,
              policy.operation,
              policy.retentionDays
            );
            totalDeleted += result.deleted;
            results.push({
              module: policy.module,
              operation: policy.operation,
              retentionDays: policy.retentionDays,
              count: result.deleted
            });
          }
        }
        const verb = context.mode === "test" ? "Would delete" : "Deleted";
        return {
          message: `${verb} ${totalDeleted} log entries across ${enabledPolicies.length} policies`,
          metadata: {
            policiesChecked: enabledPolicies.length,
            totalDeleted,
            details: results
          }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/memberStatusScan.ts
var init_memberStatusScan = __esm({
  "server/plugins/system/cron/plugins/memberStatusScan.ts"() {
    "use strict";
    init_member_status_scan();
    init_registry4();
    registerCronPlugin({
      metadata: {
        id: "member-status-scan",
        name: "Member Status Scan",
        description: "Scans all active workers and updates their member status based on card check and dues payment history",
        singleton: true
      },
      defaultSchedule: "0 7 * * *",
      // Daily at 7 AM
      defaultEnabled: true,
      async execute(context) {
        const result = await scanAllWorkers(context.mode);
        return {
          message: context.mode === "live" ? `Scanned ${result.totalScanned} workers: ${result.changed} updated, ${result.unchanged} unchanged, ${result.errors} errors` : `Would update ${result.changed} of ${result.totalScanned} workers (${result.unchanged} unchanged, ${result.errors} errors)`,
          metadata: {
            totalScanned: result.totalScanned,
            changed: result.changed,
            unchanged: result.unchanged,
            errors: result.errors,
            toMember: result.details.toMember,
            toPending: result.details.toPending,
            toDelinquent: result.details.toDelinquent,
            toNonMember: result.details.toNonMember
          }
        };
      }
    });
  }
});

// server/services/dispatch/poll.ts
async function phaseValidate(ctx) {
  const job = await storage.dispatchJobs.get(ctx.jobId);
  if (!job) {
    ctx.phases.push({
      phase: "validate",
      status: "failed",
      message: "Job not found"
    });
    ctx.exitedAtPhase = "validate";
    ctx.shouldExit = true;
    return;
  }
  const issues = [];
  if (job.status !== "open") {
    issues.push(`Job status is "${job.status}", expected "open"`);
  }
  if (!job.running) {
    issues.push("Job is not running");
  }
  if (issues.length > 0) {
    ctx.phases.push({
      phase: "validate",
      status: "failed",
      message: issues.join("; "),
      details: { status: job.status, running: job.running }
    });
    if (ctx.mode === "live") {
      ctx.exitedAtPhase = "validate";
      ctx.shouldExit = true;
    }
    return;
  }
  ctx.phases.push({
    phase: "validate",
    status: "passed",
    message: "Job is open and running",
    details: { status: job.status, running: job.running }
  });
}
async function phaseFinalize(ctx) {
  const job = await storage.dispatchJobs.getWithRelations(ctx.jobId);
  if (!job) {
    ctx.phases.push({
      phase: "finalize",
      status: "failed",
      message: "Job not found"
    });
    ctx.exitedAtPhase = "finalize";
    ctx.shouldExit = true;
    return;
  }
  const today = getTodayYmd();
  const reportDatePassed = isYmdBefore(job.startYmd, today);
  const acceptedCount = job.acceptedCount ?? 0;
  const workerCount = job.workerCount ?? 0;
  const isFull = workerCount > 0 && acceptedCount >= workerCount;
  if (reportDatePassed || isFull) {
    const reasons = [];
    if (reportDatePassed) reasons.push(`Report date ${job.startYmd} has passed (today: ${today})`);
    if (isFull) reasons.push(`Job is full (${acceptedCount}/${workerCount} accepted)`);
    if (ctx.mode === "live") {
      await storage.dispatchJobs.update(ctx.jobId, {
        status: "closed",
        running: false
      });
      ctx.phases.push({
        phase: "finalize",
        status: "passed",
        message: `Job closed: ${reasons.join("; ")}`,
        details: {
          reportDatePassed,
          isFull,
          acceptedCount,
          workerCount,
          startYmd: job.startYmd,
          today,
          action: "closed"
        }
      });
      logger.info("Poll finalized job", {
        service: SERVICE_NAME,
        jobId: ctx.jobId,
        reasons
      });
    } else {
      ctx.phases.push({
        phase: "finalize",
        status: "passed",
        message: `Would close job: ${reasons.join("; ")}`,
        details: {
          reportDatePassed,
          isFull,
          acceptedCount,
          workerCount,
          startYmd: job.startYmd,
          today,
          action: "would_close"
        }
      });
    }
    ctx.exitedAtPhase = "finalize";
    ctx.shouldExit = true;
    return;
  }
  ctx.phases.push({
    phase: "finalize",
    status: "passed",
    message: "No finalization needed",
    details: {
      reportDatePassed,
      isFull,
      acceptedCount,
      workerCount,
      startYmd: job.startYmd,
      today
    }
  });
}
async function phaseExpire(ctx) {
  const job = await storage.dispatchJobs.getWithRelations(ctx.jobId);
  if (!job) {
    ctx.phases.push({
      phase: "expire",
      status: "failed",
      message: "Job not found"
    });
    ctx.exitedAtPhase = "expire";
    ctx.shouldExit = true;
    return;
  }
  ctx.phases.push({
    phase: "expire",
    status: "passed",
    message: "Batch expiry does not auto-decline \u2014 workers remain in current status until they respond or job fills"
  });
}
async function phaseCreate(ctx) {
  const job = await storage.dispatchJobs.getWithRelations(ctx.jobId);
  if (!job) {
    ctx.phases.push({
      phase: "create",
      status: "failed",
      message: "Job not found"
    });
    ctx.exitedAtPhase = "create";
    ctx.shouldExit = true;
    return;
  }
  const jobData = job.data;
  const jobTypeData = job.jobType?.data;
  const offerRatio = jobData?.offerRatio ?? jobTypeData?.offerRatio;
  if (offerRatio == null) {
    ctx.phases.push({
      phase: "create",
      status: "failed",
      message: "Offer ratio is not configured. Set it on the job or its job type before running the poll.",
      details: { jobId: ctx.jobId, jobTypeId: job.jobTypeId }
    });
    if (ctx.mode === "live") {
      ctx.exitedAtPhase = "create";
      ctx.shouldExit = true;
    }
    return;
  }
  const workerCount = job.workerCount ?? 0;
  if (workerCount <= 0) {
    ctx.phases.push({
      phase: "create",
      status: "passed",
      message: "Job has no positions (workerCount is 0), nothing to create",
      details: { workerCount }
    });
    return;
  }
  const allDispatches = await storage.dispatches.getByJob(ctx.jobId);
  const activeCount = allDispatches.filter(
    (d) => d.status === "pending" || d.status === "notified" || d.status === "accepted"
  ).length;
  const openSlots = workerCount - activeCount;
  if (openSlots <= 0) {
    ctx.phases.push({
      phase: "create",
      status: "passed",
      message: `No open slots (${activeCount} active dispatches for ${workerCount} positions)`,
      details: { workerCount, activeCount, openSlots: 0 }
    });
    return;
  }
  const toCreate = Math.floor(openSlots * offerRatio);
  if (toCreate <= 0) {
    ctx.phases.push({
      phase: "create",
      status: "passed",
      message: `Ratio calculation resulted in 0 dispatches (${openSlots} open slots \xD7 ${offerRatio} ratio)`,
      details: { workerCount, activeCount, openSlots, offerRatio, toCreate: 0 }
    });
    return;
  }
  const eligibleWorkersStorage = createDispatchEligibleWorkersStorage();
  const eligResult = await eligibleWorkersStorage.getEligibleWorkersForJob(
    ctx.jobId,
    toCreate,
    0,
    { excludeWithDispatches: true }
  );
  if (eligResult.workers.length === 0) {
    ctx.phases.push({
      phase: "create",
      status: "passed",
      message: `No eligible workers available (needed ${toCreate})`,
      details: { workerCount, activeCount, openSlots, offerRatio, toCreate, eligibleAvailable: 0 }
    });
    return;
  }
  const workersToDispatch = eligResult.workers.slice(0, toCreate);
  const created = [];
  const errors = [];
  if (ctx.mode === "live") {
    for (const worker of workersToDispatch) {
      try {
        const dispatch = await storage.dispatches.create({
          jobId: ctx.jobId,
          workerId: worker.id,
          status: "pending"
        });
        const statusResult = await storage.dispatches.setStatus(dispatch.id, "notified");
        if (statusResult.success) {
          created.push({ workerId: worker.id, workerName: worker.displayName, dispatchId: dispatch.id });
          logger.info("Poll created and notified dispatch", {
            service: SERVICE_NAME,
            jobId: ctx.jobId,
            dispatchId: dispatch.id,
            workerId: worker.id,
            workerName: worker.displayName
          });
        } else {
          errors.push({ workerId: worker.id, workerName: worker.displayName, error: statusResult.error ?? "Failed to set status to notified" });
        }
      } catch (err) {
        errors.push({
          workerId: worker.id,
          workerName: worker.displayName,
          error: err instanceof Error ? err.message : String(err)
        });
      }
    }
  } else {
    for (const worker of workersToDispatch) {
      created.push({ workerId: worker.id, workerName: worker.displayName, dispatchId: "(test)" });
    }
  }
  const createdNames = created.map((c) => c.workerName);
  const actionWord = ctx.mode === "live" ? "Created" : "Would create";
  const hasErrors = errors.length > 0;
  const phaseStatus = hasErrors ? "failed" : "passed";
  ctx.phases.push({
    phase: "create",
    status: phaseStatus,
    message: created.length > 0 ? `${actionWord} ${created.length} dispatch(es): ${createdNames.join(", ")}${hasErrors ? ` (${errors.length} error(s))` : ""}` : hasErrors ? `Failed to create dispatches (${errors.length} error(s))` : `No dispatches created`,
    details: {
      workerCount,
      activeCount,
      openSlots,
      offerRatio,
      toCreate,
      eligibleAvailable: eligResult.workers.length,
      created,
      errors: errors.length > 0 ? errors : void 0
    }
  });
}
async function runPoll(jobId, mode) {
  const ctx = {
    jobId,
    mode,
    phases: [],
    shouldExit: false
  };
  logger.info("Starting poll", { service: SERVICE_NAME, jobId, mode });
  await phaseValidate(ctx);
  if (!ctx.shouldExit) {
    await phaseFinalize(ctx);
  }
  if (!ctx.shouldExit) {
    await phaseExpire(ctx);
  }
  if (!ctx.shouldExit) {
    await phaseCreate(ctx);
  }
  const result = buildResult(ctx);
  if (mode === "live") {
    await storePollResult(jobId, result);
  }
  return result;
}
function buildResult(ctx) {
  return {
    mode: ctx.mode,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    phases: ctx.phases,
    exitedAtPhase: ctx.exitedAtPhase
  };
}
async function storePollResult(jobId, result) {
  try {
    const job = await storage.dispatchJobs.get(jobId);
    if (!job) return;
    const existingData = job.data || {};
    const updatedData = {
      ...existingData,
      lastPollResult: result
    };
    await storage.dispatchJobs.update(jobId, { data: updatedData });
    logger.info("Stored poll result", { service: SERVICE_NAME, jobId });
  } catch (error) {
    logger.error("Failed to store poll result", {
      service: SERVICE_NAME,
      jobId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
var SERVICE_NAME;
var init_poll = __esm({
  "server/services/dispatch/poll.ts"() {
    "use strict";
    init_storage();
    init_date();
    init_logger();
    init_eligible_workers();
    SERVICE_NAME = "dispatch-poll";
  }
});

// server/plugins/system/cron/plugins/dispatchJobPoll.ts
var init_dispatchJobPoll = __esm({
  "server/plugins/system/cron/plugins/dispatchJobPoll.ts"() {
    "use strict";
    init_registry4();
    init_storage();
    init_poll();
    init_logger();
    registerCronPlugin({
      metadata: {
        id: "dispatch-job-poll",
        name: "Dispatch Job Poll",
        description: "Polls active dispatch jobs and processes pending phases",
        requiredComponent: "dispatch",
        singleton: true
      },
      defaultSchedule: "*/5 * * * *",
      // Every 5 minutes
      defaultEnabled: true,
      async execute(context) {
        const filters = { status: "open", running: true };
        const pageSize = 100;
        let page = 0;
        const jobs = [];
        while (true) {
          const result = await storage.dispatchJobs.getPaginated(page, pageSize, filters);
          jobs.push(...result.data.map((j) => ({ id: j.id, title: j.title })));
          if (jobs.length >= result.total) break;
          page++;
        }
        if (jobs.length === 0) {
          return {
            message: "No open, running dispatch jobs found",
            metadata: { jobCount: 0 }
          };
        }
        const pollResults = [];
        for (const job of jobs) {
          try {
            const pollResult = await runPoll(job.id, context.mode === "test" ? "test" : "live");
            pollResults.push({
              jobId: job.id,
              title: job.title,
              message: pollResult.exitedAtPhase ? `Exited at phase: ${pollResult.exitedAtPhase}` : "Poll completed"
            });
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.error(`Dispatch job poll failed for job ${job.id}`, {
              service: "dispatch-job-poll",
              jobId: job.id,
              error: errorMessage
            });
            pollResults.push({
              jobId: job.id,
              title: job.title,
              message: "Poll failed",
              error: errorMessage
            });
          }
        }
        const succeeded = pollResults.filter((r) => !r.error).length;
        const failed = pollResults.filter((r) => r.error).length;
        return {
          message: `Polled ${jobs.length} job(s): ${succeeded} succeeded, ${failed} failed`,
          metadata: { jobCount: jobs.length, succeeded, failed, results: pollResults }
        };
      }
    });
  }
});

// server/modules/bulk/undeliverable.ts
async function recordBulkUndeliverable(medium, messageId, contactId, blankFields, tagIds) {
  const reason = undeliverableReason(medium, blankFields);
  const comm = await recordUndeliverableMessage({
    medium,
    contactId,
    reason,
    blankFields,
    source: `bulk:${messageId}`,
    tagIds
  });
  return {
    success: false,
    commId: comm?.id,
    comm,
    error: reason,
    // Named for what happened, not for missing configuration: the
    // message HAS content, it just could not be composed for this
    // recipient. Matches the code on the comm row.
    errorCode: "BLANK_REQUIRED_FIELD"
  };
}
var init_undeliverable2 = __esm({
  "server/modules/bulk/undeliverable.ts"() {
    "use strict";
    init_undeliverable();
    init_shape();
  }
});

// server/modules/bulk/deliver-email.ts
async function renderEmailBodyHtmlForDelivery(bodyHtml, ctx) {
  if (!bodyHtml) return "";
  const rendered = (await renderTokens(bodyHtml, ctx, {
    clean: tokenCleanerFor(BODY_HTML_SPEC) ?? void 0,
    strictUnknown: true
  })).output;
  return shapeRenderedValue(BODY_HTML_SPEC, rendered);
}
async function renderEmailSubjectForDelivery(subject, ctx) {
  const rendered = (await renderTokens(subject || "", ctx, {
    clean: tokenCleanerFor(SUBJECT_SPEC) ?? void 0,
    strictUnknown: true
  })).output;
  return shapeRenderedValue(SUBJECT_SPEC, rendered);
}
async function resolveEmailAddress(storage2, contactId) {
  const contact = await storage2.contacts.getContact(contactId);
  if (!contact?.email) return null;
  return { address: contact.email, name: contact.displayName || void 0 };
}
async function deliverEmail(storage2, messageId, contactId, seeds, userId, tagIds, offline) {
  const emailContent = await storage2.bulkMessagesEmail.getByBulkId(messageId);
  if (!emailContent) {
    return { success: false, error: "No email content configured for this message", errorCode: "NO_CONTENT" };
  }
  const resolved = await resolveEmailAddress(storage2, contactId);
  if (!resolved) {
    return { success: false, error: "Contact has no email address", errorCode: "NO_ADDRESS" };
  }
  const ctx = createTokenEvalContext(storage2, contactId, { seeds });
  const renderedSubject = await renderEmailSubjectForDelivery(emailContent.subject || "", ctx);
  if (!renderedSubject) {
    return recordBulkUndeliverable("email", messageId, contactId, ["subject"], tagIds);
  }
  const renderedHtml = emailContent.bodyHtml ? await renderEmailBodyHtmlForDelivery(emailContent.bodyHtml, ctx) : void 0;
  const result = await sendEmail({
    contactId,
    toEmail: resolved.address,
    toName: resolved.name,
    subject: renderedSubject,
    // Derived from this recipient's rendered HTML, never authored — the
    // two parts of the email cannot disagree.
    bodyText: renderedHtml ? deriveEmailPlainText(renderedHtml) : void 0,
    bodyHtml: renderedHtml,
    fromEmail: emailContent.fromAddress || void 0,
    fromName: emailContent.fromName || void 0,
    replyTo: emailContent.replyTo || void 0,
    userId,
    tagIds,
    sendOffline: offline
  });
  return {
    success: result.success,
    commId: result.comm?.id,
    comm: result.comm,
    error: result.error,
    errorCode: result.errorCode,
    resolvedAddress: resolved.address
  };
}
var SUBJECT_SPEC, BODY_HTML_SPEC;
var init_deliver_email = __esm({
  "server/modules/bulk/deliver-email.ts"() {
    "use strict";
    init_email();
    init_tokens2();
    init_shape();
    init_undeliverable2();
    SUBJECT_SPEC = mediumField("email", "subject");
    BODY_HTML_SPEC = mediumField("email", "bodyHtml");
  }
});

// server/modules/bulk/deliver-sms.ts
async function resolvePhoneNumber(storage2, contactId) {
  const phones = await storage2.contacts.phoneNumbers.getPhoneNumbersByContact(contactId);
  const primary = phones.find((p) => p.isPrimary && p.isActive);
  const active = phones.find((p) => p.isActive);
  const phone = primary || active;
  return phone?.phoneNumber || null;
}
async function deliverSms(storage2, messageId, contactId, seeds, userId, tagIds, offline) {
  const smsContent = await storage2.bulkMessagesSms.getByBulkId(messageId);
  if (!smsContent) {
    return { success: false, error: "No SMS content configured for this message", errorCode: "NO_CONTENT" };
  }
  const phone = await resolvePhoneNumber(storage2, contactId);
  if (!phone) {
    return { success: false, error: "Contact has no phone number", errorCode: "NO_ADDRESS" };
  }
  const ctx = createTokenEvalContext(storage2, contactId, { seeds });
  const renderedBody = shapeRenderedValue(
    BODY_SPEC,
    (await renderTokens(smsContent.body || "", ctx, {
      strictUnknown: true,
      clean: tokenCleanerFor(BODY_SPEC) ?? void 0
    })).output
  );
  if (!renderedBody) {
    return recordBulkUndeliverable("sms", messageId, contactId, ["body"], tagIds);
  }
  const result = await sendSms({
    contactId,
    toPhoneNumber: phone,
    message: renderedBody,
    userId,
    tagIds,
    sendOffline: offline
  });
  return {
    success: result.success,
    commId: result.comm?.id,
    comm: result.comm,
    error: result.error,
    errorCode: result.errorCode,
    resolvedAddress: phone
  };
}
var BODY_SPEC;
var init_deliver_sms = __esm({
  "server/modules/bulk/deliver-sms.ts"() {
    "use strict";
    init_sms();
    init_tokens2();
    init_shape();
    init_undeliverable2();
    BODY_SPEC = mediumField("sms", "body");
  }
});

// server/modules/bulk/token-roots.ts
var BULK_RECIPIENT_ROOT_NAMES, BULK_POSTAL_MERGE_ROOT_NAMES;
var init_token_roots = __esm({
  "server/modules/bulk/token-roots.ts"() {
    "use strict";
    init_contact();
    init_worker();
    init_system();
    init_employer();
    init_bulk_participant();
    init_context_roots();
    init_contexts();
    init_token_contexts();
    init_delivery_fields();
    registerTokenContextRoot({
      name: BULK_PARTICIPANT_ROOT_NAME,
      kind: BULK_PARTICIPANT_ENTITY_KIND,
      label: "Bulk participant",
      description: "The send this message is being rendered for"
    });
    BULK_RECIPIENT_ROOT_NAMES = [
      CONTACT_ROOT_NAME,
      WORKER_ROOT_NAME,
      SYSTEM_ROOT_NAME
    ];
    registerTokenContext({
      id: BULK_MESSAGE_TOKEN_CONTEXT,
      name: "Bulk message",
      description: "One message written once and delivered to many recipients, a send at a time.",
      rootNames: [BULK_PARTICIPANT_ROOT_NAME, ...BULK_RECIPIENT_ROOT_NAMES],
      // Bulk authors a template per medium, all four of them; which ones a
      // given message uses is that message's own configured state.
      media: [...MEDIUM_NAMES],
      // The gate on the bulk message screens themselves, so the shared
      // token-graph route answers this context for exactly the people who
      // can open the editor it is drawn in.
      access: "bulk.edit"
    });
    BULK_POSTAL_MERGE_ROOT_NAMES = [
      ...BULK_RECIPIENT_ROOT_NAMES,
      EMPLOYER_ROOT_NAME
    ];
  }
});

// server/modules/bulk/deliver-postal.ts
async function resolvePostalAddress(storage2, contactId) {
  const addresses = await storage2.contacts.addresses.getContactPostalByContact(contactId);
  const primary = addresses.find((a) => a.isPrimary && a.isActive);
  const active = addresses.find((a) => a.isActive);
  const addr = primary || active;
  if (!addr) return null;
  const contact = await storage2.contacts.getContact(contactId);
  return {
    name: contact?.displayName || void 0,
    addressLine1: addr.street,
    city: addr.city,
    state: addr.state,
    zip: addr.postalCode,
    country: addr.country || "US"
  };
}
async function deliverPostal(storage2, messageId, contactId, seeds, userId, tagIds, offline) {
  const postalContent = await storage2.bulkMessagesPostal.getByBulkId(messageId);
  if (!postalContent) {
    return { success: false, error: "No postal content configured for this message", errorCode: "NO_CONTENT" };
  }
  const addr = await resolvePostalAddress(storage2, contactId);
  if (!addr) {
    return { success: false, error: "Contact has no postal address", errorCode: "NO_ADDRESS" };
  }
  const fromAddress = postalContent.fromAddressLine1 ? {
    name: postalContent.fromName || void 0,
    company: postalContent.fromCompany || void 0,
    addressLine1: postalContent.fromAddressLine1,
    addressLine2: postalContent.fromAddressLine2 || void 0,
    city: postalContent.fromCity || "",
    state: postalContent.fromState || "",
    zip: postalContent.fromZip || "",
    country: postalContent.fromCountry || "US"
  } : void 0;
  const ctx = createTokenEvalContext(storage2, contactId, { seeds });
  const renderedDescription = postalContent.description ? (await renderTokens(postalContent.description, ctx, {
    strictUnknown: true,
    clean: tokenCleanerFor(DESCRIPTION_SPEC) ?? void 0
  })).output : void 0;
  const baseMerge = postalContent.mergeVariables || {};
  const tokenMerge = {};
  for (const entry of buildTokenPickerEntries(BULK_POSTAL_MERGE_ROOT_NAMES)) {
    const parsed = parseTokenChain(entry.id);
    if (!parsed.ok) continue;
    const result2 = await evaluateChain(parsed.segments, ctx);
    tokenMerge[entry.id] = result2.status === "ok" && result2.value !== "" ? result2.value : entry.defaultValue;
  }
  const mergedVariables = { ...tokenMerge, ...baseMerge };
  const result = await sendPostal({
    contactId,
    toAddress: addr,
    fromAddress,
    description: renderedDescription,
    file: postalContent.fileUrl || void 0,
    templateId: postalContent.templateId || void 0,
    mergeVariables: mergedVariables,
    mailType: postalContent.mailType === "usps_standard" ? "usps_standard" : "usps_first_class",
    color: postalContent.color || void 0,
    doubleSided: postalContent.doubleSided || void 0,
    userId,
    tagIds,
    sendOffline: offline
  });
  const addrStr = [addr.name, addr.addressLine1, addr.city, addr.state, addr.zip].filter(Boolean).join(", ");
  return {
    success: result.success,
    commId: result.comm?.id,
    comm: result.comm,
    error: result.error,
    errorCode: result.errorCode,
    resolvedAddress: addrStr
  };
}
var DESCRIPTION_SPEC;
var init_deliver_postal = __esm({
  "server/modules/bulk/deliver-postal.ts"() {
    "use strict";
    init_postal();
    init_tokens2();
    init_token_roots();
    init_tokens();
    init_shape();
    DESCRIPTION_SPEC = mediumField("postal", "description");
  }
});

// server/modules/bulk/deliver-inapp.ts
async function resolveUserId(storage2, contactId) {
  const contact = await storage2.contacts.getContact(contactId);
  if (!contact?.email) return null;
  const user = await storage2.users.getUserByEmail(contact.email);
  return user?.id || null;
}
async function renderInappContentForDelivery(content, ctx) {
  const specs = MEDIUM_FIELDS.inapp;
  const shaped = {};
  for (const spec of specs) {
    const raw = authoredFieldValue(
      spec,
      content[spec.key]
    );
    if (raw === void 0) continue;
    const clean = tokenCleanerFor(spec);
    const rendered = clean === null ? raw : (await renderTokens(raw, ctx, { strictUnknown: true, clean })).output;
    shaped[spec.key] = shapeRenderedValue(spec, rendered);
  }
  const { values, blankRequired } = applyFieldEligibility(specs, shaped);
  return {
    title: values.title,
    body: values.body,
    linkUrl: values.linkUrl || void 0,
    linkLabel: values.linkLabel || void 0,
    blankRequired
  };
}
async function deliverInapp(storage2, messageId, contactId, seeds, userId, tagIds) {
  const inappContent = await storage2.bulkMessagesInapp.getByBulkId(messageId);
  if (!inappContent) {
    return { success: false, error: "No in-app content configured for this message", errorCode: "NO_CONTENT" };
  }
  const targetUserId = await resolveUserId(storage2, contactId);
  if (!targetUserId) {
    return { success: false, error: "Contact does not have a linked user account (required for in-app messages)", errorCode: "NO_USER" };
  }
  const ctx = createTokenEvalContext(storage2, contactId, { seeds });
  const rendered = await renderInappContentForDelivery(inappContent, ctx);
  if (rendered.blankRequired.length > 0) {
    return recordBulkUndeliverable(
      "inapp",
      messageId,
      contactId,
      rendered.blankRequired,
      tagIds
    );
  }
  const result = await sendInapp({
    contactId,
    userId: targetUserId,
    title: rendered.title,
    body: rendered.body,
    linkUrl: rendered.linkUrl,
    linkLabel: rendered.linkLabel,
    initiatedBy: userId || "bulk-test",
    tagIds
  });
  return {
    success: result.success,
    commId: result.comm?.id,
    comm: result.comm,
    error: result.error,
    errorCode: result.errorCode,
    resolvedAddress: `user:${targetUserId}`
  };
}
var init_deliver_inapp = __esm({
  "server/modules/bulk/deliver-inapp.ts"() {
    "use strict";
    init_inapp();
    init_tokens2();
    init_shape();
    init_undeliverable2();
  }
});

// server/modules/bulk/deliver.ts
function bulkSendSeeds(send) {
  return [
    {
      name: BULK_PARTICIPANT_ROOT_NAME,
      entity: composeBulkParticipantEntity(send)
    }
  ];
}
async function resolveAddressForMedium(storage2, medium, contactId) {
  switch (medium) {
    case "email": {
      const resolved = await resolveEmailAddress(storage2, contactId);
      return { medium, address: resolved?.address || null, error: resolved ? void 0 : "Contact has no email address" };
    }
    case "sms": {
      const phone = await resolvePhoneNumber(storage2, contactId);
      return { medium, address: phone, error: phone ? void 0 : "Contact has no phone number" };
    }
    case "postal": {
      const addr = await resolvePostalAddress(storage2, contactId);
      if (!addr) return { medium, address: null, error: "Contact has no postal address" };
      const parts = [addr.name, addr.addressLine1, addr.city, addr.state, addr.zip].filter(Boolean);
      return { medium, address: parts.join(", ") };
    }
    case "inapp": {
      const userId = await resolveUserId(storage2, contactId);
      return { medium, address: userId ? `user:${userId}` : null, error: userId ? void 0 : "Contact has no linked user account" };
    }
    default:
      return { medium, address: null, error: `Unsupported medium: ${medium}` };
  }
}
async function resolveTagIdsForMedium(storage2, bulkData, medium) {
  const data = bulkData ?? {};
  const rawTagIds = Array.isArray(data.tagIds) ? data.tagIds.filter((id) => typeof id === "string") : [];
  if (rawTagIds.length === 0) return [];
  const tags = await storage2.commTags.listByIds(rawTagIds);
  return tags.filter((t) => {
    const applies = t.data?.applicableCommTypes;
    if (!applies || applies.length === 0) return true;
    return applies.includes(medium);
  }).map((t) => t.id);
}
async function deliverToContact(storage2, request) {
  const { messageId, contactId, medium, userId, participantId } = request;
  const bulkMessage = await storage2.bulkMessages.getById(messageId);
  if (!bulkMessage) {
    return { success: false, error: "Bulk message not found", errorCode: "NOT_FOUND" };
  }
  const tagIds = await resolveTagIdsForMedium(storage2, bulkMessage.data, medium);
  const bulkData = bulkMessage.data ?? {};
  const offline = bulkData.offline === true;
  const seeds = bulkSendSeeds({ id: participantId, contactId, medium });
  switch (medium) {
    case "email":
      return deliverEmail(storage2, messageId, contactId, seeds, userId, tagIds, offline);
    case "sms":
      return deliverSms(storage2, messageId, contactId, seeds, userId, tagIds, offline);
    case "postal":
      return deliverPostal(storage2, messageId, contactId, seeds, userId, tagIds, offline);
    case "inapp":
      return deliverInapp(storage2, messageId, contactId, seeds, userId, tagIds);
    default:
      return { success: false, error: `Unsupported medium: ${medium}`, errorCode: "UNSUPPORTED_MEDIUM" };
  }
}
async function deliverToParticipant(storage2, messageId, participantId, userId) {
  const participant = await rawParticipantStorage.getById(participantId);
  if (!participant || participant.messageId !== messageId) {
    return { participantId, alreadySent: false, success: false, error: "Participant not found", errorCode: "NOT_FOUND" };
  }
  if (participant.status !== "pending") {
    return { participantId, alreadySent: true, success: false, error: "Participant already processed", errorCode: "ALREADY_SENT" };
  }
  const result = await deliverToContact(storage2, {
    messageId,
    contactId: participant.contactId,
    medium: participant.medium,
    userId,
    participantId
  });
  if (result.commId) {
    await rawParticipantStorage.update(participantId, {
      commId: result.commId,
      status: "see_comm"
    });
  } else if (!result.success) {
    await rawParticipantStorage.update(participantId, {
      status: "send_failed",
      message: result.error || "Unknown delivery error"
    });
  }
  try {
    const { logger: logger2 } = await import("./logger-NU5VDMNX.js");
    const logMeta = {
      module: "bulk_message",
      operation: `send_${participant.medium}`,
      entity_id: messageId,
      host_entity_id: participant.contactId,
      user_id: userId,
      description: result.success ? `Sent ${participant.medium} via bulk message` : `Failed to send ${participant.medium} via bulk message: ${result.error || "unknown error"}`,
      bulk_message_id: messageId,
      participant_id: participantId,
      medium: participant.medium,
      comm_id: result.commId,
      error_code: result.errorCode
    };
    if (result.success) {
      logger2.info(logMeta.description, logMeta);
    } else {
      logger2.warn(logMeta.description, logMeta);
    }
  } catch (logError) {
    console.error("Failed to record bulk-message activity log:", logError);
  }
  return {
    ...result,
    participantId,
    alreadySent: false
  };
}
var rawParticipantStorage;
var init_deliver = __esm({
  "server/modules/bulk/deliver.ts"() {
    "use strict";
    init_participants();
    init_deliver_email();
    init_deliver_sms();
    init_deliver_postal();
    init_deliver_inapp();
    init_bulk_participant();
    rawParticipantStorage = createBulkParticipantStorage();
  }
});

// server/plugins/system/cron/plugins/bulkDeliver.ts
import { z as z6 } from "zod";
function getBatchSizeForMedium(settings, medium) {
  const batchKey = MEDIUM_BATCH_KEY[medium];
  return batchKey ? settings[batchKey] : 25;
}
var settingsSchema5, configSchema3, DEFAULT_SETTINGS3, MEDIUM_BATCH_KEY, rawParticipantStorage2;
var init_bulkDeliver = __esm({
  "server/plugins/system/cron/plugins/bulkDeliver.ts"() {
    "use strict";
    init_storage();
    init_participants();
    init_deliver();
    init_registry4();
    settingsSchema5 = z6.object({
      emailBatchSize: z6.number().int().min(1).max(500).default(25),
      smsBatchSize: z6.number().int().min(1).max(500).default(25),
      postalBatchSize: z6.number().int().min(1).max(500).default(25),
      inappBatchSize: z6.number().int().min(1).max(500).default(50)
    });
    configSchema3 = {
      type: "object",
      properties: {
        emailBatchSize: {
          type: "integer",
          title: "Email Batch Size",
          description: "Number of email participants to deliver per run",
          minimum: 1,
          maximum: 500,
          default: 25
        },
        smsBatchSize: {
          type: "integer",
          title: "SMS Batch Size",
          description: "Number of SMS participants to deliver per run",
          minimum: 1,
          maximum: 500,
          default: 25
        },
        postalBatchSize: {
          type: "integer",
          title: "Postal Batch Size",
          description: "Number of postal participants to deliver per run",
          minimum: 1,
          maximum: 500,
          default: 25
        },
        inappBatchSize: {
          type: "integer",
          title: "In-App Batch Size",
          description: "Number of in-app participants to deliver per run",
          minimum: 1,
          maximum: 500,
          default: 50
        }
      }
    };
    DEFAULT_SETTINGS3 = {
      emailBatchSize: 25,
      smsBatchSize: 25,
      postalBatchSize: 25,
      inappBatchSize: 50
    };
    MEDIUM_BATCH_KEY = {
      email: "emailBatchSize",
      sms: "smsBatchSize",
      postal: "postalBatchSize",
      inapp: "inappBatchSize"
    };
    rawParticipantStorage2 = createBulkParticipantStorage();
    registerCronPlugin({
      metadata: {
        id: "bulk-deliver",
        name: "Bulk Deliver",
        description: "Delivers queued bulk messages to pending participants in batches",
        requiredComponent: "bulk",
        singleton: true
      },
      defaultSchedule: "*/5 * * * *",
      // Every 5 minutes
      defaultEnabled: false,
      settingsSchema: settingsSchema5,
      configSchema: configSchema3,
      getDefaultSettings: () => DEFAULT_SETTINGS3,
      async execute(context) {
        const settings = settingsSchema5.parse({
          ...DEFAULT_SETTINGS3,
          ...context.settings
        });
        const queuedMessages = await storage.bulkMessages.getAll({ status: "queued" });
        const now = /* @__PURE__ */ new Date();
        const eligibleMessages = queuedMessages.filter((msg) => {
          if (!msg.sendDate) return true;
          return new Date(msg.sendDate) <= now;
        });
        if (context.mode === "test") {
          let totalPending = 0;
          const messageSummaries = [];
          for (const msg of eligibleMessages) {
            const totalBatch = msg.medium.reduce((sum, m) => sum + getBatchSizeForMedium(settings, m), 0);
            const pending = await rawParticipantStorage2.getPendingByMessageId(msg.id, totalBatch);
            totalPending += pending.length;
            messageSummaries.push({
              id: msg.id,
              name: msg.name,
              media: msg.medium,
              pendingCount: pending.length
            });
          }
          return {
            message: `Would process ${totalPending} participants across ${eligibleMessages.length} queued messages (${queuedMessages.length - eligibleMessages.length} skipped for future send date)`,
            metadata: {
              queuedMessages: queuedMessages.length,
              eligibleMessages: eligibleMessages.length,
              skippedFuture: queuedMessages.length - eligibleMessages.length,
              totalPending,
              messages: messageSummaries
            }
          };
        }
        let totalSeeComm = 0;
        let totalSendFailed = 0;
        let totalProcessed = 0;
        for (const msg of eligibleMessages) {
          const mediumCounts = {};
          const totalBatch = msg.medium.reduce((sum, m) => sum + getBatchSizeForMedium(settings, m), 0);
          const pendingParticipants = await rawParticipantStorage2.getPendingByMessageId(msg.id, totalBatch);
          for (const participant of pendingParticipants) {
            const participantMedium = participant.medium;
            const batchSize = getBatchSizeForMedium(settings, participantMedium);
            const currentCount = mediumCounts[participantMedium] || 0;
            if (currentCount >= batchSize) continue;
            mediumCounts[participantMedium] = currentCount + 1;
            try {
              const result = await deliverToParticipant(storage, msg.id, participant.id);
              totalProcessed++;
              if (result.commId) {
                totalSeeComm++;
              } else {
                totalSendFailed++;
              }
            } catch {
              totalSendFailed++;
              totalProcessed++;
            }
          }
        }
        return {
          message: `Processed ${totalProcessed} participants across ${eligibleMessages.length} messages: ${totalSeeComm} see_comm, ${totalSendFailed} send_failed`,
          metadata: {
            queuedMessages: queuedMessages.length,
            eligibleMessages: eligibleMessages.length,
            skippedFuture: queuedMessages.length - eligibleMessages.length,
            totalProcessed,
            totalSeeComm,
            totalSendFailed
          }
        };
      }
    });
  }
});

// server/modules/sitespecific/t631/client/sync-job-groups.ts
function extractYmd(datetimeField) {
  const raw = datetimeField?.und?.[0]?.value;
  if (!raw) return null;
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}
function extractSiriusId(record) {
  return record.uuid || record.nid || null;
}
function stableStringify(obj) {
  if (obj === null || obj === void 0) return "null";
  if (typeof obj !== "object") return JSON.stringify(obj);
  if (Array.isArray(obj)) return "[" + obj.map(stableStringify).join(",") + "]";
  const sorted = Object.keys(obj).sort();
  return "{" + sorted.map((k) => JSON.stringify(k) + ":" + stableStringify(obj[k])).join(",") + "}";
}
async function syncJobGroups(responseData, dryRun) {
  const result = { created: 0, updated: 0, unchanged: 0, skipped: 0, errors: 0, details: [] };
  if (!responseData.success || !responseData.data) {
    logger.warn("T631 dispatch group search returned unsuccessful or empty data", {
      service: "t631-sync-job-groups",
      success: responseData.success
    });
    return result;
  }
  const remoteGroups = responseData.data;
  const remoteEntries = Object.values(remoteGroups);
  if (remoteEntries.length === 0) {
    logger.info("No remote groups to sync", { service: "t631-sync-job-groups" });
    return result;
  }
  for (const remote of remoteEntries) {
    const name = remote.title;
    if (!name) {
      result.skipped++;
      result.details.push({ name: "(empty title)", action: "skipped", error: "Missing title" });
      continue;
    }
    const siriusId = extractSiriusId(remote);
    if (!siriusId) {
      result.skipped++;
      result.details.push({ name, action: "skipped", error: "Missing UUID/nid" });
      continue;
    }
    const startYmd = extractYmd(remote.field_sirius_datetime);
    const endYmd = extractYmd(remote.field_sirius_datetime_completed);
    if (!startYmd || !endYmd) {
      result.skipped++;
      result.details.push({ name, action: "skipped", error: `Missing dates: start=${startYmd}, end=${endYmd}` });
      continue;
    }
    const t631Data = { ...remote };
    let existing = await storage.dispatchJobGroups.getBySiriusId(siriusId);
    if (!existing) {
      const byName = await storage.dispatchJobGroups.getByName(name);
      if (byName && !byName.siriusId) {
        existing = byName;
        logger.info(`Linked existing job group "${name}" to siriusId ${siriusId} (name-based fallback)`, {
          service: "t631-sync-job-groups",
          groupId: byName.id,
          siriusId
        });
      }
    }
    try {
      if (existing) {
        const newDataStr = stableStringify(t631Data);
        const existingDataStr = stableStringify(existing.data);
        const needsSiriusId = existing.siriusId !== siriusId;
        const hasChanges = existing.name !== name || existing.startYmd !== startYmd || existing.endYmd !== endYmd || existingDataStr !== newDataStr || needsSiriusId;
        if (!hasChanges) {
          result.unchanged++;
          result.details.push({ name, action: dryRun ? "would_be_unchanged" : "unchanged" });
        } else if (dryRun) {
          result.updated++;
          result.details.push({ name, action: "would_update" });
        } else {
          await storage.dispatchJobGroups.update(existing.id, {
            name,
            startYmd,
            endYmd,
            siriusId,
            data: t631Data
          });
          result.updated++;
          result.details.push({ name, action: "updated" });
        }
      } else {
        if (dryRun) {
          result.created++;
          result.details.push({ name, action: "would_create" });
        } else {
          const insert = {
            name,
            startYmd,
            endYmd,
            siriusId,
            data: t631Data
          };
          await storage.dispatchJobGroups.create(insert);
          result.created++;
          result.details.push({ name, action: "created" });
        }
      }
    } catch (error) {
      result.errors++;
      const errMsg = error instanceof Error ? error.message : String(error);
      result.details.push({ name, action: "error", error: errMsg });
      logger.error(`Failed to sync T631 job group "${name}"`, {
        service: "t631-sync-job-groups",
        error: errMsg
      });
    }
  }
  return result;
}
var init_sync_job_groups = __esm({
  "server/modules/sitespecific/t631/client/sync-job-groups.ts"() {
    "use strict";
    init_storage();
    init_logger();
  }
});

// server/plugins/system/cron/plugins/t631DispatchJobGroupFetch.ts
var init_t631DispatchJobGroupFetch = __esm({
  "server/plugins/system/cron/plugins/t631DispatchJobGroupFetch.ts"() {
    "use strict";
    init_registry4();
    init_fetch();
    init_sync_job_groups();
    registerCronPlugin({
      metadata: {
        id: "sitespecific-t631-dispatch-job-group-fetch",
        name: "T631 Dispatch Job Group Fetch",
        description: "Fetches dispatch job groups from the T631 server and syncs them into the local database",
        requiredComponent: "sitespecific.t631.client",
        singleton: true
      },
      defaultSchedule: "0 8 * * *",
      // Daily at 8 AM
      defaultEnabled: false,
      async execute(context) {
        const isDryRun = context.mode === "test";
        const fetchResult = await t631Fetch("sitespecific.t631.dispatch-group.search");
        if (!fetchResult.success) {
          throw new Error(`T631 fetch failed: ${fetchResult.error || "Unknown error"}`);
        }
        const responseBody = fetchResult.data;
        if (!responseBody || typeof responseBody !== "object") {
          throw new Error("T631 fetch returned empty or non-object response body");
        }
        const typed = responseBody;
        if (!typed.success) {
          throw new Error("T631 response indicates failure (success !== true)");
        }
        if (!typed.data || typeof typed.data !== "object") {
          throw new Error("T631 response missing 'data' field or data is not an object");
        }
        const syncResult = await syncJobGroups(
          responseBody,
          isDryRun
        );
        const prefix = isDryRun ? "[TEST] " : "";
        const message = `${prefix}Synced T631 dispatch job groups: ${syncResult.created} created, ${syncResult.updated} updated, ${syncResult.unchanged} unchanged, ${syncResult.skipped} skipped, ${syncResult.errors} errors`;
        return {
          message,
          metadata: {
            created: syncResult.created,
            updated: syncResult.updated,
            unchanged: syncResult.unchanged,
            skipped: syncResult.skipped,
            errors: syncResult.errors,
            details: syncResult.details
          }
        };
      }
    });
  }
});

// server/modules/sitespecific/t631/client/sync-facilities.ts
async function syncFacilities(responseData, dryRun) {
  const result = { created: 0, updated: 0, unchanged: 0, skipped: 0, errors: 0, details: [] };
  if (!responseData.success || !responseData.data) {
    logger.warn("T631 facility dropdown returned unsuccessful or empty data", {
      service: "t631-sync-facilities",
      success: responseData.success
    });
    return result;
  }
  const remoteEntries = Object.entries(responseData.data);
  if (remoteEntries.length === 0) {
    logger.info("No remote facilities to sync", { service: "t631-sync-facilities" });
    return result;
  }
  for (const [rawSiriusId, rawName] of remoteEntries) {
    const siriusId = (rawSiriusId ?? "").toString().trim();
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!siriusId) {
      result.skipped++;
      result.details.push({ name: name || "(empty)", action: "skipped", error: "Missing siriusId" });
      continue;
    }
    if (!name) {
      result.skipped++;
      result.details.push({ name: `siriusId=${siriusId}`, action: "skipped", error: "Missing name" });
      continue;
    }
    try {
      const existing = await storage.facilities.getBySiriusId(siriusId);
      if (existing) {
        if (existing.name === name) {
          result.unchanged++;
          result.details.push({ name, action: dryRun ? "would_be_unchanged" : "unchanged" });
        } else if (dryRun) {
          result.updated++;
          result.details.push({ name, action: "would_update" });
        } else {
          await storage.facilities.updateContactName(existing.id, name);
          result.updated++;
          result.details.push({ name, action: "updated" });
        }
      } else {
        if (dryRun) {
          result.created++;
          result.details.push({ name, action: "would_create" });
        } else {
          await storage.facilities.create({ name, siriusId });
          result.created++;
          result.details.push({ name, action: "created" });
        }
      }
    } catch (error) {
      result.errors++;
      const errMsg = error instanceof Error ? error.message : String(error);
      result.details.push({ name, action: "error", error: errMsg });
      logger.error(`Failed to sync T631 facility "${name}" (siriusId=${siriusId})`, {
        service: "t631-sync-facilities",
        error: errMsg
      });
    }
  }
  return result;
}
var init_sync_facilities = __esm({
  "server/modules/sitespecific/t631/client/sync-facilities.ts"() {
    "use strict";
    init_storage();
    init_logger();
  }
});

// server/plugins/system/cron/plugins/t631FacilityFetch.ts
var init_t631FacilityFetch = __esm({
  "server/plugins/system/cron/plugins/t631FacilityFetch.ts"() {
    "use strict";
    init_registry4();
    init_fetch();
    init_sync_facilities();
    registerCronPlugin({
      metadata: {
        id: "sitespecific-t631-facility-fetch",
        name: "T631 Facility Fetch",
        description: "Fetches the facility dropdown from the T631 server and syncs facilities into the local database",
        requiredComponent: "sitespecific.t631.client",
        singleton: true
      },
      defaultSchedule: "0 9 * * *",
      // Daily at 9 AM
      defaultEnabled: false,
      async execute(context) {
        const isDryRun = context.mode === "test";
        const fetchResult = await t631Fetch("sitespecific.t631.facility.list");
        if (!fetchResult.success) {
          throw new Error(`T631 fetch failed: ${fetchResult.error || "Unknown error"}`);
        }
        const responseBody = fetchResult.data;
        if (!responseBody || typeof responseBody !== "object") {
          throw new Error("T631 fetch returned empty or non-object response body");
        }
        const typed = responseBody;
        if (!typed.success) {
          throw new Error("T631 response indicates failure (success !== true)");
        }
        if (!typed.data || typeof typed.data !== "object") {
          throw new Error("T631 response missing 'data' field or data is not an object");
        }
        const syncResult = await syncFacilities(
          responseBody,
          isDryRun
        );
        const prefix = isDryRun ? "[TEST] " : "";
        const message = `${prefix}Synced T631 facilities: ${syncResult.created} created, ${syncResult.updated} updated, ${syncResult.unchanged} unchanged, ${syncResult.skipped} skipped, ${syncResult.errors} errors`;
        return {
          message,
          metadata: {
            created: syncResult.created,
            updated: syncResult.updated,
            unchanged: syncResult.unchanged,
            skipped: syncResult.skipped,
            errors: syncResult.errors,
            details: syncResult.details
          }
        };
      }
    });
  }
});

// server/modules/sitespecific/t631/client/sync-tos.ts
function extractDescription(node) {
  const v = node.field_sirius_summary?.und?.[0]?.value;
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  return trimmed === "" ? null : trimmed;
}
function parseStartDate(raw) {
  if (raw === null || raw === void 0) return null;
  const num = typeof raw === "number" ? raw : parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num <= 0) return null;
  const d = new Date(num * 1e3);
  return Number.isNaN(d.getTime()) ? null : d;
}
async function syncTos(responseData, dryRun) {
  const result = {
    created: 0,
    reopened: 0,
    updated: 0,
    unchanged: 0,
    terminated: 0,
    skipped: 0,
    errors: 0,
    details: []
  };
  if (!responseData.success || !responseData.data?.tos_nodes) {
    logger.warn("T631 TOS list returned unsuccessful or empty data", {
      service: "t631-sync-tos",
      success: responseData.success
    });
    return result;
  }
  const tosNodes = responseData.data.tos_nodes;
  if (typeof tosNodes !== "object" || Array.isArray(tosNodes)) {
    const msg = "T631 TOS payload data.tos_nodes must be a non-array object keyed by nid";
    logger.error(msg, { service: "t631-sync-tos" });
    result.errors++;
    result.details.push({ siriusId: "(payload)", action: "error", error: msg });
    return result;
  }
  const t631TypeId = await storage.workerIds.getTypeIdBySiriusId("t631");
  if (!t631TypeId) {
    const msg = "Cannot sync T631 TOS: no options_worker_id_type row with sirius_id='t631'";
    logger.error(msg, { service: "t631-sync-tos" });
    result.errors++;
    result.details.push({ siriusId: "(config)", action: "error", error: msg });
    return result;
  }
  const remoteSiriusIds = /* @__PURE__ */ new Set();
  for (const [, rawNode] of Object.entries(tosNodes)) {
    const node = rawNode;
    const siriusId = node.nid !== void 0 && node.nid !== null ? String(node.nid).trim() : "";
    const remoteWorkerId = node.worker_id !== void 0 && node.worker_id !== null ? String(node.worker_id).trim() : "";
    const startDate = parseStartDate(node.created);
    const description = extractDescription(node);
    if (!siriusId) {
      result.skipped++;
      result.details.push({ siriusId: "(empty)", action: "skipped", error: "Missing nid" });
      continue;
    }
    remoteSiriusIds.add(siriusId);
    if (!remoteWorkerId) {
      result.skipped++;
      result.details.push({ siriusId, action: "skipped", error: "Missing worker_id" });
      continue;
    }
    if (!startDate) {
      result.skipped++;
      result.details.push({ siriusId, action: "skipped", error: "Missing or invalid created date" });
      continue;
    }
    try {
      const candidates = await storage.workerIds.getWorkerIdsByTypeAndValueWithOptionalPrefix(t631TypeId, remoteWorkerId);
      const exact = candidates.find((c) => c.value === remoteWorkerId);
      let workerIdRow = exact;
      if (!workerIdRow) {
        const prefixedWorkerIds = new Set(candidates.map((c) => c.workerId));
        if (prefixedWorkerIds.size > 1) {
          result.skipped++;
          result.details.push({
            siriusId,
            action: "skipped",
            error: `worker_ambiguous (t631=${remoteWorkerId} matches multiple prefixed IDs: ${candidates.map((c) => c.value).join(", ")})`
          });
          continue;
        }
        workerIdRow = candidates[0];
      }
      if (!workerIdRow) {
        result.skipped++;
        result.details.push({ siriusId, action: "skipped", error: `worker_not_found (t631=${remoteWorkerId})` });
        continue;
      }
      const localWorkerId = workerIdRow.workerId;
      const wd = (action, error) => ({ workerId: localWorkerId, siriusId, action, ...error ? { error } : {} });
      const existing = await storage.workerTos.getBySiriusId(siriusId);
      if (existing) {
        const startMs = existing.startDate ? new Date(existing.startDate).getTime() : 0;
        const sameStart = startMs === startDate.getTime();
        const sameDesc = (existing.description ?? null) === description;
        const sameWorker = existing.workerId === localWorkerId;
        const stillActive = existing.endDate === null;
        if (!stillActive) {
          const activeForWorker = await storage.workerTos.getActiveForWorker(localWorkerId);
          if (activeForWorker && activeForWorker.id !== existing.id) {
            result.skipped++;
            result.details.push(wd("skipped", `cannot_reopen: worker has another active record (id=${activeForWorker.id})`));
            continue;
          }
          if (dryRun) {
            result.reopened++;
            result.details.push(wd("would_reopen"));
          } else {
            try {
              await storage.workerTos.update(existing.id, {
                workerId: localWorkerId,
                endDate: null,
                startDate,
                description
              });
              result.reopened++;
              result.details.push(wd("reopened"));
            } catch (err) {
              if (err instanceof WorkerTosConflictError) {
                result.skipped++;
                result.details.push(wd("skipped", `conflict: ${err.message}`));
              } else {
                throw err;
              }
            }
          }
        } else if (sameStart && sameDesc && sameWorker) {
          result.unchanged++;
          result.details.push(wd(dryRun ? "would_be_unchanged" : "unchanged"));
        } else {
          if (!sameWorker) {
            const activeForNew = await storage.workerTos.getActiveForWorker(localWorkerId);
            if (activeForNew && activeForNew.id !== existing.id) {
              result.skipped++;
              result.details.push(wd("skipped", `cannot_reassign: target worker already has active record (id=${activeForNew.id})`));
              continue;
            }
          }
          if (dryRun) {
            result.updated++;
            result.details.push(wd("would_update"));
          } else {
            try {
              await storage.workerTos.update(existing.id, {
                workerId: localWorkerId,
                startDate,
                description
              });
              result.updated++;
              result.details.push(wd("updated"));
            } catch (err) {
              if (err instanceof WorkerTosConflictError) {
                result.skipped++;
                result.details.push(wd("skipped", `conflict: ${err.message}`));
              } else {
                throw err;
              }
            }
          }
        }
      } else {
        const activeForWorker = await storage.workerTos.getActiveForWorker(localWorkerId);
        if (activeForWorker) {
          result.skipped++;
          result.details.push(wd("skipped", `manual_conflict: worker already has active record (id=${activeForWorker.id}, siriusId=${activeForWorker.siriusId ?? "none"})`));
          continue;
        }
        if (dryRun) {
          result.created++;
          result.details.push(wd("would_create"));
        } else {
          try {
            await storage.workerTos.create({
              workerId: localWorkerId,
              siriusId,
              startDate,
              endDate: null,
              description
            });
            result.created++;
            result.details.push(wd("created"));
          } catch (err) {
            if (err instanceof WorkerTosConflictError) {
              result.skipped++;
              result.details.push(wd("skipped", `conflict: ${err.message}`));
            } else {
              throw err;
            }
          }
        }
      }
    } catch (error) {
      result.errors++;
      const errMsg = error instanceof Error ? error.message : String(error);
      result.details.push({ siriusId, action: "error", error: errMsg });
      logger.error(`Failed to sync T631 TOS siriusId=${siriusId}`, {
        service: "t631-sync-tos",
        error: errMsg
      });
    }
  }
  try {
    const activeLocal = await storage.workerTos.listActive();
    for (const row of activeLocal) {
      if (!row.siriusId) continue;
      if (remoteSiriusIds.has(row.siriusId)) continue;
      const wIds = await storage.workerIds.getWorkerIdsByWorkerId(row.workerId);
      const isT631 = wIds.some((w) => w.typeId === t631TypeId);
      if (!isT631) {
        result.skipped++;
        result.details.push({
          workerId: row.workerId,
          siriusId: row.siriusId,
          action: "skipped",
          error: "not_t631_worker"
        });
        continue;
      }
      if (dryRun) {
        result.terminated++;
        result.details.push({ workerId: row.workerId, siriusId: row.siriusId, action: "would_terminate" });
      } else {
        try {
          await storage.workerTos.update(row.id, { endDate: /* @__PURE__ */ new Date() });
          result.terminated++;
          result.details.push({ workerId: row.workerId, siriusId: row.siriusId, action: "terminated" });
        } catch (err) {
          if (err instanceof WorkerTosConflictError) {
            result.skipped++;
            result.details.push({ workerId: row.workerId, siriusId: row.siriusId, action: "skipped", error: `conflict: ${err.message}` });
          } else {
            result.errors++;
            const errMsg = err instanceof Error ? err.message : String(err);
            result.details.push({ workerId: row.workerId, siriusId: row.siriusId, action: "error", error: `terminate_failed: ${errMsg}` });
            logger.error(`Failed to terminate T631 TOS siriusId=${row.siriusId}`, {
              service: "t631-sync-tos",
              error: errMsg
            });
          }
        }
      }
    }
  } catch (error) {
    result.errors++;
    const errMsg = error instanceof Error ? error.message : String(error);
    logger.error("Failed phase-2 termination scan for T631 TOS sync", {
      service: "t631-sync-tos",
      error: errMsg
    });
  }
  return result;
}
var init_sync_tos = __esm({
  "server/modules/sitespecific/t631/client/sync-tos.ts"() {
    "use strict";
    init_storage();
    init_logger();
    init_tos();
  }
});

// server/plugins/system/cron/plugins/t631TosFetch.ts
var init_t631TosFetch = __esm({
  "server/plugins/system/cron/plugins/t631TosFetch.ts"() {
    "use strict";
    init_registry4();
    init_fetch();
    init_sync_tos();
    registerCronPlugin({
      metadata: {
        id: "sitespecific-t631-tos-fetch",
        name: "T631 TOS Fetch",
        description: "Fetches active Time Off Sick records from the T631 server and syncs them into the local worker_tos table",
        requiredComponent: "sitespecific.t631.client",
        singleton: true
      },
      defaultSchedule: "0 10 * * *",
      // Daily at 10 AM
      defaultEnabled: false,
      async execute(context) {
        const isDryRun = context.mode === "test";
        const fetchResult = await t631Fetch("sitespecific.t631.tos.list");
        if (!fetchResult.success) {
          throw new Error(`T631 fetch failed: ${fetchResult.error || "Unknown error"}`);
        }
        const responseBody = fetchResult.data;
        if (!responseBody || typeof responseBody !== "object") {
          throw new Error("T631 fetch returned empty or non-object response body");
        }
        const typed = responseBody;
        if (!typed.success) {
          throw new Error("T631 response indicates failure (success !== true)");
        }
        if (!typed.data || typeof typed.data !== "object") {
          throw new Error("T631 response missing 'data' field or data is not an object");
        }
        if (!typed.data.tos_nodes || typeof typed.data.tos_nodes !== "object" || Array.isArray(typed.data.tos_nodes)) {
          throw new Error("T631 response missing 'data.tos_nodes' field or it is not an object");
        }
        const syncResult = await syncTos(
          responseBody,
          isDryRun
        );
        const prefix = isDryRun ? "[TEST] " : "";
        const message = `${prefix}Synced T631 TOS: ${syncResult.created} created, ${syncResult.reopened} reopened, ${syncResult.updated} updated, ${syncResult.unchanged} unchanged, ${syncResult.terminated} terminated, ${syncResult.skipped} skipped, ${syncResult.errors} errors`;
        return {
          message,
          metadata: {
            created: syncResult.created,
            reopened: syncResult.reopened,
            updated: syncResult.updated,
            unchanged: syncResult.unchanged,
            terminated: syncResult.terminated,
            skipped: syncResult.skipped,
            errors: syncResult.errors,
            details: syncResult.details
          }
        };
      }
    });
  }
});

// server/modules/sitespecific/t631/client/sync-workers.ts
function normalizePhoneDigits(raw) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return null;
}
function parseRemoteWorkerName(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const commaIdx = trimmed.indexOf(",");
  if (commaIdx === -1) {
    return { given: null, family: trimmed, displayName: trimmed };
  }
  const family = trimmed.slice(0, commaIdx).trim();
  const given = trimmed.slice(commaIdx + 1).trim();
  const displayName = [given, family].filter(Boolean).join(" ") || trimmed;
  return { given: given || null, family: family || null, displayName };
}
async function buildMemberStatusSyncContext() {
  const ctx = {
    syncedBySirius: /* @__PURE__ */ new Map(),
    knownSiriusIds: /* @__PURE__ */ new Set(),
    syncedMsIds: [],
    seenWorkerIds: /* @__PURE__ */ new Set()
  };
  const variable = await storage.variables.getByName(MS_TO_SYNC_VARIABLE);
  const raw = variable?.value;
  const selectedIds = new Set(
    Array.isArray(raw) ? raw.filter((v) => typeof v === "string") : []
  );
  const allMs = await getOptionsType("worker-ms").getAll();
  for (const ms of allMs) {
    const sirius = (ms.siriusId ?? "").trim();
    if (!sirius) continue;
    ctx.knownSiriusIds.add(sirius);
    if (selectedIds.has(ms.id)) {
      ctx.syncedBySirius.set(sirius, { id: ms.id, industryId: ms.industryId, name: ms.name });
      ctx.syncedMsIds.push(ms.id);
    }
  }
  return ctx;
}
async function syncMemberStatus(opts) {
  const { ctx, workerId, remoteWorkerId, remoteMsRaw, dryRun, result } = opts;
  const detail = (action, error) => {
    result.details.push({ workerId, remoteWorkerId, action, ...error ? { error } : {} });
  };
  const code = remoteMsRaw.trim();
  if (!code) return;
  const synced = ctx.syncedBySirius.get(code);
  if (!synced) {
    if (!ctx.knownSiriusIds.has(code)) {
      detail("ms_unmatched", `remote worker_ms "${code}" does not match any local member status sirius_id; status and EDLS untouched`);
    }
    return;
  }
  ctx.seenWorkerIds.add(workerId);
  const currentIds = await storage.workerMsh.getCurrentMemberStatusIds(workerId);
  if (currentIds.includes(synced.id)) {
    detail(dryRun ? "would_keep_status" : "kept_status", `already current: ${synced.name}`);
  } else {
    const today = getTodayYmd();
    if (dryRun) {
      result.statusesSet++;
      detail("would_set_status", `${synced.name} (${code}) dated ${today}`);
    } else {
      const history = await storage.workerMsh.getWorkerMsh(workerId);
      const sameDay = history.find(
        (h) => h.date === today && h.industryId === synced.industryId
      );
      if (sameDay) {
        await storage.workerMsh.updateWorkerMsh(sameDay.id, { msId: synced.id });
      } else {
        await storage.workerMsh.createWorkerMsh({
          workerId,
          date: today,
          msId: synced.id,
          industryId: synced.industryId,
          data: { source: "t631-sync" }
        });
      }
      result.statusesSet++;
      detail("set_status", `${synced.name} (${code}) dated ${today}`);
    }
  }
  const edls = await storage.workerEdls.getByWorker(workerId);
  if (!edls?.active) {
    if (dryRun) {
      result.edlsActivated++;
      detail("would_edls_activate");
    } else {
      await storage.workerEdls.setActive(workerId, true);
      result.edlsActivated++;
      detail("edls_activated");
    }
  }
}
async function deactivateMissingWorkers(ctx, dryRun, result, runUnit) {
  if (ctx.syncedMsIds.length === 0) return;
  const holders = await storage.workerMsh.getWorkerIdsWithCurrentMs(ctx.syncedMsIds, true);
  const candidateIds = new Set(
    holders.map((h) => h.workerId).filter((id) => !ctx.seenWorkerIds.has(id))
  );
  for (const workerId of candidateIds) {
    const before = { ...result };
    const detailCount = result.details.length;
    try {
      await runUnit(async () => {
        const edls = await storage.workerEdls.getByWorker(workerId);
        if (!edls?.active) return;
        const currentIds = await storage.workerMsh.getCurrentMemberStatusIds(workerId);
        if (!currentIds.some((id) => ctx.syncedMsIds.includes(id))) return;
        if (dryRun) {
          result.edlsDeactivated++;
          result.details.push({ workerId, remoteWorkerId: "(absent)", action: "would_edls_deactivate", error: "holds a synced status but is not in the incoming remote list" });
        } else {
          await storage.workerEdls.setActive(workerId, false);
          result.edlsDeactivated++;
          result.details.push({ workerId, remoteWorkerId: "(absent)", action: "edls_deactivated", error: "holds a synced status but is not in the incoming remote list" });
        }
      });
    } catch (error) {
      if (error instanceof SyncInterrupted || error instanceof SyncRunRefusal || isMaintenanceModeError(error)) throw error;
      if (runUnit !== unguardedUnit) {
        Object.assign(result, before);
        result.details.length = detailCount;
      }
      result.errors++;
      const errMsg = error instanceof Error ? error.message : String(error);
      result.details.push({ workerId, remoteWorkerId: "(absent)", action: "error", error: errMsg });
    }
  }
}
async function mirrorWorkerPhone(opts) {
  const { contactId, remotePhoneRaw, workerId, remoteWorkerId, dryRun, result } = opts;
  const followUpContext = { ...getRequestContext() };
  const detail = (action, error) => {
    result.details.push({ workerId, remoteWorkerId, action, ...error ? { error } : {} });
  };
  const remoteTrimmed = remotePhoneRaw.trim();
  const remoteDigits = normalizePhoneDigits(remoteTrimmed);
  if (remoteTrimmed && !remoteDigits) {
    detail("phone_invalid", `remote phone "${remoteTrimmed}" is not a valid 10-digit US number; phone left untouched`);
    return;
  }
  const localNumbers = await storage.contacts.phoneNumbers.getPhoneNumbersByContact(contactId);
  if (!remoteTrimmed) {
    for (const local of localNumbers) {
      if (dryRun) {
        result.phonesDeleted++;
        detail("would_delete_phone", `remote phone blank; would delete ${local.phoneNumber}`);
      } else {
        await storage.contacts.phoneNumbers.deletePhoneNumber(local.id);
        result.phonesDeleted++;
        detail("deleted_phone", `remote phone blank; deleted ${local.phoneNumber}`);
      }
    }
    return;
  }
  const e164 = `+1${remoteDigits}`;
  const match = localNumbers.find(
    (p) => p.isActive && normalizePhoneDigits(p.phoneNumber) === remoteDigits
  );
  for (const local of localNumbers) {
    if (match && local.id === match.id) continue;
    if (dryRun) {
      result.phonesDeleted++;
      detail("would_delete_phone", `would delete ${local.phoneNumber} (does not match remote ${e164})`);
    } else {
      await storage.contacts.phoneNumbers.deletePhoneNumber(local.id);
      result.phonesDeleted++;
      detail("deleted_phone", `deleted ${local.phoneNumber} (does not match remote ${e164})`);
    }
  }
  if (match) {
    result.phonesUnchanged++;
    detail(dryRun ? "would_keep_phone" : "kept_phone", `matches remote ${e164}`);
  } else if (dryRun) {
    result.phonesCreated++;
    detail("would_create_phone", `would create ${e164}`);
  } else {
    await storage.contacts.phoneNumbers.createPhoneNumber({
      contactId,
      phoneNumber: e164,
      isPrimary: true,
      isActive: true
    });
    onAfterCommit(() => requestContext.run(
      followUpContext,
      () => runOutsideTransaction(() => schedulePhoneRevalidation(e164))
    ));
    result.phonesCreated++;
    detail("created_phone", `created ${e164}`);
  }
  const existingOptin = await smsOptinStorage.getSmsOptinByPhoneNumber(e164);
  if (existingOptin?.optin) {
    return;
  }
  if (dryRun) {
    result.optins++;
    detail("would_optin", `${e164} would be marked SMS opted-in`);
    return;
  }
  let optinId;
  if (existingOptin) {
    const updated = await smsOptinStorage.updateSmsOptin(existingOptin.id, {
      optin: true,
      optinDate: /* @__PURE__ */ new Date(),
      optinUser: null,
      optinIp: null
    });
    optinId = updated?.id ?? existingOptin.id;
  } else {
    const created = await smsOptinStorage.createSmsOptin({
      phoneNumber: e164,
      optin: true,
      optinDate: /* @__PURE__ */ new Date(),
      allowlist: false
    });
    optinId = created.id;
  }
  result.optins++;
  detail("opted_in", `${e164} marked SMS opted-in`);
  onAfterCommit(() => requestContext.run(followUpContext, () => runOutsideTransaction(() => {
    setImmediate(() => {
      storageLogger.info(`Storage operation: comm.smsOptin.syncOptin`, {
        module: "comm.smsOptin",
        operation: "syncOptin",
        entity_id: optinId,
        host_entity_id: contactId,
        description: `${e164}: ${OPTIN_SYNC_NOTE}`,
        meta: { phoneNumber: e164, remoteWorkerId, workerId, previousOptin: existingOptin?.optin ?? null }
      });
    });
  })));
}
async function syncWorkerEins(responseData, dryRun, runUnit = unguardedUnit) {
  const result = {
    rowCounts: { received: 0, changed: 0, unchanged: 0 },
    created: 0,
    updated: 0,
    deleted: 0,
    unchanged: 0,
    skipped: 0,
    errors: 0,
    workersCreated: 0,
    phonesCreated: 0,
    phonesDeleted: 0,
    phonesUnchanged: 0,
    optins: 0,
    statusesSet: 0,
    edlsActivated: 0,
    edlsDeactivated: 0,
    details: []
  };
  if (!responseData.success || !responseData.data) {
    logger.warn("T631 worker list returned unsuccessful or empty data", {
      service: "t631-sync-workers",
      success: responseData.success
    });
    return result;
  }
  const rawWorkers = responseData.data.workers;
  let rows;
  if (Array.isArray(rawWorkers)) {
    rows = rawWorkers;
  } else if (rawWorkers && typeof rawWorkers === "object") {
    rows = Object.values(rawWorkers);
  } else {
    const msg = "T631 worker list payload data.workers must be an array or object of worker rows";
    logger.error(msg, { service: "t631-sync-workers" });
    result.errors++;
    result.details.push({ remoteWorkerId: "(payload)", action: "error", error: msg });
    return result;
  }
  result.rowCounts.received = rows.length;
  const t631TypeId = await storage.workerIds.getTypeIdBySiriusId("t631");
  if (!t631TypeId) {
    const msg = "Cannot sync T631 worker EINs: no options_worker_id_type row with sirius_id='t631'";
    logger.error(msg, { service: "t631-sync-workers" });
    result.errors++;
    result.details.push({ remoteWorkerId: "(config)", action: "error", error: msg });
    return result;
  }
  const einTypeId = await storage.workerIds.getTypeIdBySiriusId("freeman_ein");
  if (!einTypeId) {
    const msg = "Cannot sync T631 worker EINs: no options_worker_id_type row with sirius_id='freeman_ein'";
    logger.error(msg, { service: "t631-sync-workers" });
    result.errors++;
    result.details.push({ remoteWorkerId: "(config)", action: "error", error: msg });
    return result;
  }
  const seenEins = /* @__PURE__ */ new Map();
  const plannedLinks = /* @__PURE__ */ new Map();
  const msCtx = await buildMemberStatusSyncContext();
  const sourceEins = /* @__PURE__ */ new Map();
  const einClaimants = /* @__PURE__ */ new Map();
  for (const row of rows) {
    if (!row || typeof row !== "object") {
      result.errors++;
      result.details.push({ remoteWorkerId: "(payload)", action: "error", error: "Invalid worker row; sync refused" });
      return result;
    }
    const id = String(row.worker_id ?? "").trim();
    if (!id) continue;
    const key = t631IdentityValues(id).sort()[0];
    const values = sourceEins.get(key) ?? /* @__PURE__ */ new Set();
    values.add(String(row.worker_ein ?? "").trim());
    sourceEins.set(key, values);
    const incomingEin = String(row.worker_ein ?? "").trim();
    if (incomingEin) {
      const claimants = einClaimants.get(incomingEin) ?? /* @__PURE__ */ new Set();
      claimants.add(key);
      einClaimants.set(incomingEin, claimants);
    }
  }
  for (const row of rows) {
    const before = { ...result };
    const detailCount = result.details.length;
    const remoteWorkerId = row.worker_id !== void 0 && row.worker_id !== null ? String(row.worker_id).trim() : "";
    const rawEin = row.worker_ein !== void 0 && row.worker_ein !== null ? String(row.worker_ein).trim() : "";
    const remotePhoneRaw = row.worker_phone !== void 0 && row.worker_phone !== null ? String(row.worker_phone) : "";
    const remoteMsRaw = row.worker_ms !== void 0 && row.worker_ms !== null ? String(row.worker_ms) : "";
    if (!remoteWorkerId) {
      result.skipped++;
      result.details.push({ remoteWorkerId: "(empty)", action: "skipped", error: "Missing worker_id" });
      continue;
    }
    try {
      await runUnit(async () => {
        const reconcile = async () => {
          const ein = rawEin || remoteWorkerId;
          const matches = await storage.workerIds.getByTypeAndValues(t631TypeId, t631IdentityValues(remoteWorkerId));
          for (const match of matches) msCtx.seenWorkerIds.add(match.workerId);
          if (rawEin && (einClaimants.get(rawEin)?.size ?? 0) > 1) {
            result.skipped++;
            result.details.push({ remoteWorkerId, action: "skipped", error: "conflicting_source_t631_ids: EIN claimed by multiple T631 identities; no identity changes made" });
            return;
          }
          if (sourceEins.get(t631IdentityValues(remoteWorkerId).sort()[0]).size > 1) {
            result.skipped++;
            result.details.push({ remoteWorkerId, action: "skipped", error: "conflicting_source_eins: repeated worker_id has different EINs" });
            return;
          }
          if (matches.length && !rawEin) {
            result.skipped++;
            result.details.push({ remoteWorkerId, action: "skipped", error: "blank_ein: existing worker IDs left untouched" });
            return;
          }
          const firstClaimant = seenEins.get(ein);
          if (firstClaimant !== void 0) {
            result.skipped++;
            result.details.push({
              remoteWorkerId,
              action: "skipped",
              error: `duplicate_ein: EIN ${ein} already appeared on remote worker_id=${firstClaimant}`
            });
            return;
          }
          let t631Row;
          try {
            t631Row = await storage.workerIds.resolveT631Identity(t631TypeId, remoteWorkerId, einTypeId, rawEin, dryRun);
            if (t631Row && plannedLinks.has(t631Row.workerId) && !t631IdentityValues(remoteWorkerId).includes(plannedLinks.get(t631Row.workerId))) {
              throw new Error("t631_conflict: EIN-matched worker already has a proposed T631 ID");
            }
          } catch (error) {
            if (error instanceof Error && /^(ambiguous_t631_identity|ein_conflict|t631_conflict):/.test(error.message)) {
              result.skipped++;
              result.details.push({ remoteWorkerId, action: "skipped", error: error.message });
              return;
            }
            throw error;
          }
          if (t631Row) {
            msCtx.seenWorkerIds.add(t631Row.workerId);
            if (t631Row.linked) {
              if (dryRun) plannedLinks.set(t631Row.workerId, remoteWorkerId);
              result.details.push({ workerId: t631Row.workerId, remoteWorkerId, action: dryRun ? "would_link_t631" : "linked_t631" });
            }
          }
          if (!t631Row) {
            const rawName = row.worker_name !== void 0 && row.worker_name !== null ? String(row.worker_name) : "";
            const nameParts = parseRemoteWorkerName(rawName);
            if (!nameParts) {
              result.skipped++;
              result.details.push({ remoteWorkerId, action: "skipped", error: `worker_not_found_no_name: no local worker (t631=${remoteWorkerId}) and worker_name is blank; cannot create` });
              return;
            }
            const conflictHolder = await storage.workerIds.getWorkerIdByTypeAndValue(einTypeId, ein);
            if (conflictHolder) {
              result.skipped++;
              result.details.push({ remoteWorkerId, action: "skipped", error: `ein_conflict: EIN ${ein} already held by another worker (workerId=${conflictHolder.workerId}); worker not created` });
              return;
            }
            seenEins.set(ein, remoteWorkerId);
            if (dryRun) {
              result.workersCreated++;
              result.created++;
              result.details.push({ remoteWorkerId, action: "would_create_worker" });
              const remoteTrimmed = remotePhoneRaw.trim();
              if (remoteTrimmed) {
                const digits = normalizePhoneDigits(remoteTrimmed);
                if (digits) {
                  result.phonesCreated++;
                  result.optins++;
                  result.details.push({ remoteWorkerId, action: "would_create_phone", error: `would create +1${digits}` });
                  result.details.push({ remoteWorkerId, action: "would_optin", error: `+1${digits} would be marked SMS opted-in` });
                } else {
                  result.details.push({ remoteWorkerId, action: "phone_invalid", error: `remote phone "${remoteTrimmed}" is not a valid 10-digit US number` });
                }
              }
              const wouldSync = msCtx.syncedBySirius.get(remoteMsRaw.trim());
              if (wouldSync) {
                result.statusesSet++;
                result.edlsActivated++;
                result.details.push({ remoteWorkerId, action: "would_set_status", error: `${wouldSync.name} (${remoteMsRaw.trim()}) dated ${getTodayYmd()}` });
                result.details.push({ remoteWorkerId, action: "would_edls_activate" });
              } else if (remoteMsRaw.trim() && !msCtx.knownSiriusIds.has(remoteMsRaw.trim())) {
                result.details.push({ remoteWorkerId, action: "ms_unmatched", error: `remote worker_ms "${remoteMsRaw.trim()}" does not match any local member status sirius_id; status and EDLS untouched` });
              }
              return;
            }
            const newWorker = await runInTransaction(async () => {
              const worker = await storage.workers.createWorkerWithNameParts(nameParts);
              await storage.workerIds.createWorkerId({ workerId: worker.id, typeId: t631TypeId, value: remoteWorkerId });
              await storage.workerIds.createWorkerId({ workerId: worker.id, typeId: einTypeId, value: ein });
              return worker;
            });
            result.workersCreated++;
            result.created++;
            result.details.push({ workerId: newWorker.id, remoteWorkerId, action: "created_worker" });
            await mirrorWorkerPhone({
              contactId: newWorker.contactId,
              remotePhoneRaw,
              workerId: newWorker.id,
              remoteWorkerId,
              dryRun,
              result
            });
            await syncMemberStatus({ ctx: msCtx, workerId: newWorker.id, remoteWorkerId, remoteMsRaw, dryRun, result });
            return;
          }
          const localWorkerId = t631Row.workerId;
          const wd = (action, error) => ({
            workerId: localWorkerId,
            remoteWorkerId,
            action,
            ...error ? { error } : {}
          });
          const existingHolder = await storage.workerIds.getWorkerIdByTypeAndValue(einTypeId, ein);
          if (existingHolder && existingHolder.workerId !== localWorkerId) {
            result.skipped++;
            result.details.push(wd("skipped", `ein_conflict: EIN ${ein} already held by another worker (workerId=${existingHolder.workerId})`));
            return;
          }
          seenEins.set(ein, remoteWorkerId);
          const repaired = dryRun && t631Row.linked ? { deleted: 0, created: 0 } : await storage.workerIds.reconcileWorkerId(
            localWorkerId,
            einTypeId,
            ein,
            dryRun,
            { typeId: t631TypeId, value: t631Row.value }
          );
          result.deleted += repaired.deleted;
          result.created += repaired.created;
          if (repaired.deleted) result.updated++;
          if (!repaired.deleted && !repaired.created) result.unchanged++;
          result.details.push(wd(
            dryRun ? "would_reconcile_ein" : "reconciled_ein",
            `${repaired.deleted} deleted, ${repaired.created} created; exactly one matching EIN retained`
          ));
          const contactId = await storage.workers.getWorkerContactId(localWorkerId);
          if (contactId) {
            await mirrorWorkerPhone({
              contactId,
              remotePhoneRaw,
              workerId: localWorkerId,
              remoteWorkerId,
              dryRun,
              result
            });
          } else {
            result.details.push(wd("phone_skipped", "local worker row not found for phone mirroring"));
          }
          await syncMemberStatus({ ctx: msCtx, workerId: localWorkerId, remoteWorkerId, remoteMsRaw, dryRun, result });
        };
        if (dryRun) await reconcile();
        else await storage.workerIds.withLockedIdentityReads(reconcile);
      });
      if (result.skipped === before.skipped) {
        const changed = [
          "created",
          "deleted",
          "workersCreated",
          "phonesCreated",
          "phonesDeleted",
          "optins",
          "statusesSet",
          "edlsActivated"
        ].some((key) => result[key] !== before[key]) || result.details.slice(detailCount).some((d) => d.action === "linked_t631" || d.action === "would_link_t631");
        if (changed) result.rowCounts.changed++;
        else result.rowCounts.unchanged++;
      }
    } catch (error) {
      if (error instanceof SyncInterrupted || error instanceof SyncRunRefusal || isMaintenanceModeError(error)) throw error;
      if (!dryRun || runUnit !== unguardedUnit) {
        Object.assign(result, before);
        result.details.length = detailCount;
      }
      result.errors++;
      const errMsg = error instanceof Error ? error.message : String(error);
      result.details.push({ remoteWorkerId, action: "error", error: errMsg });
      logger.error(`Failed to sync T631 worker EIN for worker_id=${remoteWorkerId}`, {
        service: "t631-sync-workers",
        error: errMsg
      });
    }
  }
  await deactivateMissingWorkers(msCtx, dryRun, result, runUnit);
  return result;
}
var MS_TO_SYNC_VARIABLE, smsOptinStorage, OPTIN_SYNC_NOTE, SyncInterrupted, SyncRunRefusal, unguardedUnit;
var init_sync_workers = __esm({
  "server/modules/sitespecific/t631/client/sync-workers.ts"() {
    "use strict";
    init_storage();
    init_phone();
    init_logger();
    init_options_registry();
    init_transaction_context();
    init_request_context();
    init_t631_identity();
    init_date();
    init_maintenance_flag();
    MS_TO_SYNC_VARIABLE = "sitespecific.t631.ms_to_sync";
    smsOptinStorage = createCommSmsOptinStorage();
    OPTIN_SYNC_NOTE = "opted in via sync from Teamsters 631";
    SyncInterrupted = class extends Error {
    };
    SyncRunRefusal = class extends Error {
    };
    unguardedUnit = (work) => work();
  }
});

// server/services/t631-worker-sync.ts
function validateT631Workers(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new RemoteFailure();
  const body = value;
  if (body.success !== true || !body.data || typeof body.data !== "object") throw new RemoteFailure();
  const workers = body.data.workers;
  if (!workers || typeof workers !== "object" || Object.values(workers).some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
    throw new RemoteFailure();
  }
}
async function checkEnabled() {
  assertExternalServiceAllowed("T631", "sync workers");
  if (!await isComponentEnabled("edls") || !await isComponentEnabled("sitespecific.t631.client")) {
    throw new SyncRunRefusal("T631 sync requires both EDLS and the T631 client component.");
  }
}
async function executeT631WorkerSync(context) {
  const owner = context.execution;
  if (!owner) throw new Error("T631 worker sync requires cron execution authority.");
  const unit = async (work) => {
    try {
      owner.assertOwned();
      await runOutsideTransaction(() => runInTransaction(() => owner.inTransaction(async () => {
        await checkEnabled();
        await work();
      }), WORKER_LIMITS));
    } catch (error) {
      if (error instanceof SemaphoreLost || error instanceof TransactionInterrupted) throw new SyncInterrupted();
      throw error;
    }
  };
  const actorContext = {
    ...requestContext.getStore(),
    userId: context.triggeredBy && context.triggeredBy !== "scheduler" ? context.triggeredBy : void 0
  };
  return requestContext.run(actorContext, () => runOutsideTransaction(async () => {
    try {
      await checkEnabled();
      owner.assertOwned();
      const fetchStart = performance.now();
      const remote = await t631Fetch("sitespecific.t631.worker.list");
      const fetchMs = performance.now() - fetchStart;
      owner.assertOwned();
      if (!remote.success) throw new RemoteFailure();
      validateT631Workers(remote.data);
      const reconcileStart = performance.now();
      const result = await syncWorkerEins(remote.data, context.mode === "test", unit);
      owner.assertOwned();
      logger.info("T631 sync phase timings", {
        service: "t631-sync-workers",
        dryRun: context.mode === "test",
        fetchMs,
        remoteTimings: remote.timings,
        reconciliationMs: performance.now() - reconcileStart,
        rowCounts: result.rowCounts,
        skipped: result.skipped,
        errors: result.errors,
        edlsDeactivated: result.edlsDeactivated
      });
      return result;
    } catch (error) {
      if (error instanceof SemaphoreLost) throw error;
      if (error instanceof SyncInterrupted || error instanceof TransactionInterrupted) throw new SemaphoreLost();
      const message = isMaintenanceModeError(error) ? "Maintenance refusal: sync stopped because the site is in maintenance mode." : isT631ConfigurationError(error) || error instanceof SyncRunRefusal ? "Configuration refusal: check the T631 connection, credentials, and enabled components." : error instanceof RemoteFailure ? "Remote failure: T631 timed out, could not be reached, or returned an invalid/unsuccessful worker response." : "Sync failed. Partial live changes may remain; review before starting another run.";
      throw new Error(message);
    }
  }));
}
var WORKER_LIMITS, RemoteFailure;
var init_t631_worker_sync = __esm({
  "server/services/t631-worker-sync.ts"() {
    "use strict";
    init_request_context();
    init_transaction_context();
    init_semaphores();
    init_maintenance_flag();
    init_components();
    init_fetch();
    init_sync_workers();
    init_logger();
    WORKER_LIMITS = {
      statementMs: 6e4,
      idleMs: 15e3,
      applicationName: "t631:worker-unit"
    };
    RemoteFailure = class extends Error {
    };
  }
});

// server/plugins/system/cron/plugins/t631WorkerFetch.ts
var init_t631WorkerFetch = __esm({
  "server/plugins/system/cron/plugins/t631WorkerFetch.ts"() {
    "use strict";
    init_registry4();
    init_t631_worker_sync();
    registerCronPlugin({
      metadata: {
        id: "sitespecific-t631-worker-fetch",
        name: "T631 Worker EIN Fetch",
        description: "Fetches the worker list from the T631 server and syncs each worker's EIN into the freeman_ein worker ID type",
        requiredComponent: "sitespecific.t631.client",
        singleton: true
      },
      defaultSchedule: "0 9 * * *",
      // Daily at 9 AM
      defaultEnabled: false,
      async execute(context) {
        const isDryRun = context.mode === "test";
        const syncResult = await executeT631WorkerSync(context);
        const prefix = isDryRun ? "[TEST] " : "";
        const message = `${prefix}Synced T631 worker EINs: ${syncResult.created} created, ${syncResult.updated} updated, ${syncResult.deleted} deleted, ${syncResult.unchanged} unchanged, ${syncResult.skipped} skipped, ${syncResult.errors} errors`;
        return {
          message,
          metadata: {
            dryRun: isDryRun,
            ...syncResult
          }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/gbhetPensionSlaReconcile.ts
import { z as z7 } from "zod";
async function resolveConfigId() {
  const globalConfig = pickFirstByAccountOrder(
    (await storage.pluginConfigs.search("charge", {
      pluginId: CONTRIBUTION_PLUGIN_ID,
      scope: "global",
      employerId: null
    })).map(toChargeConfig)
  );
  if (globalConfig?.id) return globalConfig.id;
  const batchConfig = pickFirstByAccountOrder(
    (await storage.pluginConfigs.search("charge", {
      pluginId: CONTRIBUTION_PLUGIN_ID,
      scope: "batch",
      employerId: null
    })).map(toChargeConfig)
  );
  if (batchConfig?.id) return batchConfig.id;
  return "batch";
}
var settingsSchema6, CONTRIBUTION_PLUGIN_ID;
var init_gbhetPensionSlaReconcile = __esm({
  "server/plugins/system/cron/plugins/gbhetPensionSlaReconcile.ts"() {
    "use strict";
    init_pension_sla();
    init_storage();
    init_charge_config_resolution();
    init_registry4();
    settingsSchema6 = z7.object({});
    CONTRIBUTION_PLUGIN_ID = "gbhet-pension-sla-contribution";
    registerCronPlugin({
      metadata: {
        id: "gbhet-pension-sla-reconcile",
        name: "GBHET Pension SLA Reconcile",
        description: "Reconciles GBHET VDB pension SLA contribution-percent ledger entries (replaces former cascade plugin)",
        requiredComponent: "sitespecific.gbhet.pension",
        singleton: true
      },
      defaultSchedule: "30 2 * * *",
      // Daily at 2:30 AM
      defaultEnabled: false,
      settingsSchema: settingsSchema6,
      getDefaultSettings: () => ({}),
      async execute(context) {
        if (context.mode === "test") {
          const configId2 = await resolveConfigId();
          return {
            message: `Would reconcile VDB SLA contribution entries (configId=${configId2})`,
            metadata: { configId: configId2, dryRun: true }
          };
        }
        const configId = await resolveConfigId();
        const result = await reconcileContributionPctYears(configId);
        return {
          message: `SLA contribution reconciled: ${result.created} created, ${result.updated} updated, ${result.skipped} skipped, ${result.errors} errors, ${result.orphansDeleted ?? 0} orphans deleted`,
          metadata: {
            configId,
            processed: result.processed,
            created: result.created,
            updated: result.updated,
            skipped: result.skipped,
            errors: result.errors,
            orphansDeleted: result.orphansDeleted ?? 0,
            knownKeyCount: result.producedKeys?.length ?? 0,
            ...result.errorDetails.length > 0 ? { errorDetails: result.errorDetails.slice(0, 10) } : {}
          }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/gbhetPensionSharesReconcile.ts
import { z as z8 } from "zod";
async function resolveConfigId2() {
  const globalConfig = pickFirstByAccountOrder(
    (await storage.pluginConfigs.search("charge", {
      pluginId: VAR_CONTRIB_PLUGIN_ID,
      scope: "global",
      employerId: null
    })).map(toChargeConfig)
  );
  if (globalConfig?.id) return globalConfig.id;
  const batchConfig = pickFirstByAccountOrder(
    (await storage.pluginConfigs.search("charge", {
      pluginId: VAR_CONTRIB_PLUGIN_ID,
      scope: "batch",
      employerId: null
    })).map(toChargeConfig)
  );
  if (batchConfig?.id) return batchConfig.id;
  return "batch";
}
var settingsSchema7, VAR_CONTRIB_PLUGIN_ID;
var init_gbhetPensionSharesReconcile = __esm({
  "server/plugins/system/cron/plugins/gbhetPensionSharesReconcile.ts"() {
    "use strict";
    init_pension_sla();
    init_storage();
    init_charge_config_resolution();
    init_registry4();
    settingsSchema7 = z8.object({});
    VAR_CONTRIB_PLUGIN_ID = "gbhet-pension-variable-contribution";
    registerCronPlugin({
      metadata: {
        id: "gbhet-pension-shares-reconcile",
        name: "GBHET Pension Shares Reconcile",
        description: "Reconciles GBHET VDB pension share-based variable contribution ledger entries for all workers (replaces former cascade plugin)",
        requiredComponent: "sitespecific.gbhet.pension",
        singleton: true
      },
      defaultSchedule: "45 2 * * *",
      // Daily at 2:45 AM
      defaultEnabled: false,
      settingsSchema: settingsSchema7,
      getDefaultSettings: () => ({}),
      async execute(context) {
        const configId = await resolveConfigId2();
        if (context.mode === "test") {
          return {
            message: `Would reconcile VDB shares for all workers (configId=${configId})`,
            metadata: { configId, dryRun: true }
          };
        }
        const result = await reconcileVariableContributionForAllWorkers();
        return {
          message: `VDB shares reconciled: ${result.created} created, ${result.updated} updated, ${result.skipped} skipped, ${result.errors} errors, ${result.orphansDeleted ?? 0} orphans deleted`,
          metadata: {
            configId,
            processed: result.processed,
            created: result.created,
            updated: result.updated,
            skipped: result.skipped,
            errors: result.errors,
            orphansDeleted: result.orphansDeleted ?? 0,
            knownKeyCount: result.producedKeys?.length ?? 0,
            ...result.errorDetails.length > 0 ? { errorDetails: result.errorDetails.slice(0, 10) } : {}
          }
        };
      }
    });
  }
});

// server/plugins/system/denorm/apply.ts
async function applyComputed(plugin2, configId, entityId, payload) {
  await runInTransaction(async () => {
    const before = await plugin2.beforeApply?.(entityId, payload, configId);
    if (plugin2.replaceOnCompute) {
      await storage.denorm.deleteByEntityIdsForConfig(configId, [entityId]);
      if (payload === null) return;
    }
    const row = await storage.denorm.upsertStatus({
      entityId,
      entityType: plugin2.entityType,
      configId,
      status: "ok",
      computedAt: /* @__PURE__ */ new Date(),
      staleAt: null
    });
    if (plugin2.beforeApply) {
      await plugin2.write(entityId, payload, row.id, before);
    } else {
      await plugin2.write(entityId, payload, row.id);
    }
  });
}
var init_apply = __esm({
  "server/plugins/system/denorm/apply.ts"() {
    "use strict";
    init_storage();
    init_transaction_context();
  }
});

// server/plugins/system/denorm/registry.ts
function registerDenormPlugin(plugin2) {
  denormPluginRegistry.register(plugin2);
}
function getDenormPlugin(id) {
  return denormPluginRegistry.get(id);
}
async function recomputeDenormEntity(pluginId, entityId) {
  const plugin2 = denormPluginRegistry.get(pluginId);
  if (!plugin2) throw new Error(`Unknown denorm plugin: ${pluginId}`);
  if (!isPluginComponentEnabledSync(plugin2.metadata)) return;
  const configs = await storage.pluginConfigs.getByKindAndPlugin(
    "denorm",
    pluginId
  );
  if (!configs.length) throw new Error(`No denorm config found for plugin ${pluginId}`);
  for (const config of configs) {
    if (config.enabled === false) continue;
    await applyComputed(plugin2, config.id, entityId, await plugin2.compute(entityId, config));
  }
}
var DenormPluginRegistry, denormPluginRegistry;
var init_registry6 = __esm({
  "server/plugins/system/denorm/registry.ts"() {
    "use strict";
    init_logger();
    init_component_cache();
    init_event_bus();
    init_storage();
    init_core();
    init_apply();
    DenormPluginRegistry = class extends PluginRegistry {
      constructor() {
        super({
          kind: "denorm",
          getMetadata: (p) => p.metadata,
          toManifestEntry: (p) => ({
            ...p.metadata,
            entityType: p.entityType,
            reads: p.reads,
            writes: p.writes,
            configSchema: p.configSchema,
            uiSchema: p.uiSchema
          }),
          allowOverwrite: true
        });
        this.subscribedHandlerIds = /* @__PURE__ */ new Map();
        eventBus.on({
          name: "denorm-source-config-invalidation",
          description: "Invalidates source-owned derivations after their configuration changes.",
          event: "plugin.config.saved" /* PLUGIN_CONFIG_SAVED */,
          handler: async ({ kind, id, operation }) => {
            if (kind !== "denorm" || operation !== "update" || !isCacheInitialized()) return;
            const config = await storage.pluginConfigs.get(id);
            const plugin2 = config && this.get(config.pluginId);
            if (plugin2?.replaceOnCompute && isPluginComponentEnabledSync(plugin2.metadata)) {
              await storage.denorm.clearForConfig(id);
            }
          }
        });
      }
      register(plugin2) {
        if (this.has(plugin2.metadata.id)) {
          this.unsubscribePluginHandlers(plugin2.metadata.id);
        }
        super.register(plugin2);
        logger.info(`Denorm plugin registered: ${plugin2.metadata.id}`, {
          service: "denorm-registry"
        });
        if (plugin2.eventHandlers && plugin2.eventHandlers.length > 0) {
          this.subscribePluginHandlers(plugin2);
        }
      }
      subscribePluginHandlers(plugin2) {
        if (!plugin2.eventHandlers) return;
        const handlerIds = [];
        for (const eventHandler of plugin2.eventHandlers) {
          const handlerId = eventBus.on({
            name: `denorm:${plugin2.metadata.id}`,
            description: plugin2.metadata.description || `Updates ${plugin2.metadata.id} denorm data for affected entities.`,
            event: eventHandler.event,
            handler: async (payload) => {
              if (!isCacheInitialized()) {
                logger.warn(
                  `Component cache not initialized, skipping ${plugin2.metadata.id} denorm update`,
                  { service: "denorm-registry", pluginId: plugin2.metadata.id }
                );
                return;
              }
              if (!isPluginComponentEnabledSync(plugin2.metadata)) {
                logger.debug(
                  `${plugin2.metadata.requiredComponent} component not enabled, skipping denorm update`,
                  { service: "denorm-registry", pluginId: plugin2.metadata.id }
                );
                return;
              }
              try {
                const entityId = eventHandler.getEntityId(payload);
                if (!entityId || typeof entityId !== "string") {
                  logger.error(
                    `getEntityId returned invalid value for denorm plugin ${plugin2.metadata.id}`,
                    { service: "denorm-registry", pluginId: plugin2.metadata.id, entityId }
                  );
                  return;
                }
                const configs = await storage.pluginConfigs.getByKindAndPlugin(
                  "denorm",
                  plugin2.metadata.id
                );
                if (!configs.length) {
                  logger.error(
                    `No denorm config found for plugin ${plugin2.metadata.id}; skipping update`,
                    { service: "denorm-registry", pluginId: plugin2.metadata.id }
                  );
                  return;
                }
                for (const config of configs) {
                  if (config.enabled === false) continue;
                  try {
                    const data = eventHandler.getPayload ? eventHandler.getPayload(payload, config) : await plugin2.compute(entityId, config);
                    await applyComputed(plugin2, config.id, entityId, data);
                  } catch (error) {
                    logger.error("Denorm event failed for configuration", {
                      service: "denorm-registry",
                      pluginId: plugin2.metadata.id,
                      configId: config.id,
                      entityId,
                      error: error instanceof Error ? error.message : String(error)
                    });
                  }
                }
              } catch (error) {
                logger.error(
                  `Denorm plugin ${plugin2.metadata.id} failed to update from event ${eventHandler.event}`,
                  {
                    service: "denorm-registry",
                    pluginId: plugin2.metadata.id,
                    event: eventHandler.event,
                    error: error instanceof Error ? error.message : String(error)
                  }
                );
              }
            }
          });
          handlerIds.push(handlerId);
        }
        this.subscribedHandlerIds.set(plugin2.metadata.id, handlerIds);
      }
      unsubscribePluginHandlers(pluginId) {
        const handlerIds = this.subscribedHandlerIds.get(pluginId);
        if (handlerIds) {
          for (const handlerId of handlerIds) {
            eventBus.off(handlerId);
          }
          this.subscribedHandlerIds.delete(pluginId);
        }
      }
    };
    denormPluginRegistry = new DenormPluginRegistry();
  }
});

// server/plugins/system/denorm/types.ts
var init_types3 = __esm({
  "server/plugins/system/denorm/types.ts"() {
    "use strict";
  }
});

// server/plugins/system/denorm/backfill.ts
async function backfillAllDenorm(options = {}) {
  const limit = options.limit ?? DEFAULT_BACKFILL_LIMIT;
  const mode = options.mode ?? "live";
  const perPlugin = [];
  let totalEnqueued = 0;
  let totalDeleted = 0;
  for (const plugin2 of denormPluginRegistry.list()) {
    const pluginId = plugin2.metadata.id;
    if (options.pluginId && pluginId !== options.pluginId) {
      continue;
    }
    if (!plugin2.backfill && !plugin2.findWidows) {
      perPlugin.push({ pluginId, enqueued: 0, deleted: 0, skipped: "no-backfill" });
      continue;
    }
    if (!isPluginComponentEnabledSync(plugin2.metadata)) {
      perPlugin.push({ pluginId, enqueued: 0, deleted: 0, skipped: "component-disabled" });
      continue;
    }
    try {
      const configs = await storage.pluginConfigs.getByKindAndPlugin("denorm", pluginId);
      if (!configs.length) {
        perPlugin.push({ pluginId, enqueued: 0, deleted: 0, skipped: "no-config" });
        continue;
      }
      const enabledConfigs = configs.filter((config) => config.enabled !== false);
      if (!enabledConfigs.length) {
        perPlugin.push({ pluginId, enqueued: 0, deleted: 0, skipped: "config-disabled" });
        continue;
      }
      let enqueued = 0;
      let deleted = 0;
      const errors = [];
      for (const config of enabledConfigs) {
        try {
          if (plugin2.backfill && enqueued < limit) {
            const staleIds = await plugin2.backfill(config.id, limit - enqueued, config);
            if (staleIds.length > 0) {
              enqueued += mode === "live" ? await storage.denorm.insertStaleBatch(staleIds.map((entityId) => ({
                entityId,
                entityType: plugin2.entityType,
                configId: config.id
              }))) : staleIds.length;
            }
          }
          if (plugin2.findWidows && deleted < limit) {
            const widowIds = await plugin2.findWidows(config.id, limit - deleted, config);
            if (widowIds.length > 0) {
              deleted += mode === "live" ? await storage.denorm.deleteByEntityIdsForConfig(config.id, widowIds) : widowIds.length;
            }
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          errors.push(`${config.id}: ${message}`);
          logger.error("Denorm backfill failed for configuration", {
            service: "denorm-backfill",
            pluginId,
            configId: config.id,
            error: message
          });
        }
      }
      totalEnqueued += enqueued;
      totalDeleted += deleted;
      perPlugin.push({
        pluginId,
        enqueued,
        deleted,
        ...errors.length ? { skipped: "error", error: errors.join("; ") } : {}
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Denorm backfill failed for plugin ${pluginId}`, {
        service: "denorm-backfill",
        pluginId,
        error: message
      });
      perPlugin.push({ pluginId, enqueued: 0, deleted: 0, skipped: "error", error: message });
    }
  }
  logger.info(
    `Denorm backfill ${mode === "live" ? "enqueued" : "would enqueue"} ${totalEnqueued} stale rows and ${mode === "live" ? "deleted" : "would delete"} ${totalDeleted} widow rows`,
    { service: "denorm-backfill", mode, totalEnqueued, totalDeleted }
  );
  return { totalEnqueued, totalDeleted, perPlugin };
}
var DEFAULT_BACKFILL_LIMIT;
var init_backfill = __esm({
  "server/plugins/system/denorm/backfill.ts"() {
    "use strict";
    init_logger();
    init_core();
    init_storage();
    init_registry6();
    DEFAULT_BACKFILL_LIMIT = 5e3;
  }
});

// server/plugins/system/denorm/recompute.ts
async function recomputeStaleDenorm(options = {}) {
  const limit = options.limit ?? DEFAULT_RECOMPUTE_LIMIT;
  const mode = options.mode ?? "live";
  const perPlugin = [];
  let totalRecomputed = 0;
  let totalErrored = 0;
  for (const plugin2 of denormPluginRegistry.list()) {
    const pluginId = plugin2.metadata.id;
    if (options.pluginId && pluginId !== options.pluginId) {
      continue;
    }
    if (!isPluginComponentEnabledSync(plugin2.metadata)) {
      perPlugin.push({ pluginId, recomputed: 0, errored: 0, skipped: "component-disabled" });
      continue;
    }
    try {
      const configs = await storage.pluginConfigs.getByKindAndPlugin("denorm", pluginId);
      if (!configs.length) {
        perPlugin.push({ pluginId, recomputed: 0, errored: 0, skipped: "no-config" });
        continue;
      }
      const enabledConfigs = configs.filter((config) => config.enabled !== false);
      if (!enabledConfigs.length) {
        perPlugin.push({ pluginId, recomputed: 0, errored: 0, skipped: "config-disabled" });
        continue;
      }
      let recomputed = 0;
      let errored = 0;
      const configErrors = [];
      for (const config of enabledConfigs) {
        if (recomputed + errored >= limit) break;
        let staleRows;
        try {
          staleRows = await storage.denorm.getStaleBatchForConfig(config.id, limit - recomputed - errored);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          configErrors.push(`${config.id}: ${message}`);
          logger.error("Denorm recompute failed for configuration", {
            service: "denorm-recompute",
            pluginId,
            configId: config.id,
            error: message
          });
          continue;
        }
        if (mode === "test") {
          recomputed += staleRows.length;
          continue;
        }
        for (const row of staleRows) {
          try {
            const payload = await plugin2.compute(row.entityId, config);
            await applyComputed(plugin2, config.id, row.entityId, payload);
            recomputed++;
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            errored++;
            logger.error(`Denorm recompute failed for plugin ${pluginId} entity ${row.entityId}`, {
              service: "denorm-recompute",
              pluginId,
              entityId: row.entityId,
              error: message
            });
            try {
              await storage.denorm.upsertStatus({
                entityId: row.entityId,
                entityType: plugin2.entityType,
                configId: config.id,
                status: "error",
                message
              });
            } catch (markError) {
              logger.error("Failed to mark denorm row error", {
                service: "denorm-recompute",
                pluginId,
                entityId: row.entityId,
                error: markError instanceof Error ? markError.message : String(markError)
              });
            }
          }
        }
      }
      totalRecomputed += recomputed;
      totalErrored += errored;
      perPlugin.push({
        pluginId,
        recomputed,
        errored,
        ...configErrors.length ? { skipped: "error", error: configErrors.join("; ") } : {}
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Denorm recompute failed for plugin ${pluginId}`, {
        service: "denorm-recompute",
        pluginId,
        error: message
      });
      perPlugin.push({ pluginId, recomputed: 0, errored: 0, skipped: "error", error: message });
    }
  }
  logger.info(
    `Denorm recompute ${mode === "live" ? "recomputed" : "would recompute"} ${totalRecomputed} stale rows (${totalErrored} errored)`,
    { service: "denorm-recompute", mode, totalRecomputed, totalErrored }
  );
  return { totalRecomputed, totalErrored, perPlugin };
}
var DEFAULT_RECOMPUTE_LIMIT;
var init_recompute = __esm({
  "server/plugins/system/denorm/recompute.ts"() {
    "use strict";
    init_logger();
    init_core();
    init_storage();
    init_apply();
    init_registry6();
    DEFAULT_RECOMPUTE_LIMIT = 1e3;
  }
});

// server/plugins/system/denorm/plugins/workerMs.ts
var workerMsDenormPlugin;
var init_workerMs = __esm({
  "server/plugins/system/denorm/plugins/workerMs.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    workerMsDenormPlugin = {
      metadata: {
        id: "worker_ms",
        name: "Worker Member Statuses",
        description: "Keeps a worker's denormalized current member statuses (latest status per industry) in sync from member-status history.",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerMsh"],
      writes: [{ storage: "workerMshDenorm", soleWriter: true }],
      eventHandlers: [
        {
          event: "worker.msh.saved" /* WORKER_MSH_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const msIds = await storage.workerMsh.getCurrentMemberStatusIds(workerId);
        return { msIds };
      },
      async backfill(configId, limit) {
        return storage.workers.findIdsMissingDenorm(configId, limit);
      },
      async findWidows(configId, limit) {
        return storage.workers.findDenormWidowIds(configId, limit);
      },
      async write(workerId, payload, denormRowId) {
        await storage.workerMshDenorm.replaceForWorker(workerId, denormRowId, payload.msIds);
      }
    };
    registerDenormPlugin(workerMsDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/workerWs.ts
var workerWsDenormPlugin;
var init_workerWs = __esm({
  "server/plugins/system/denorm/plugins/workerWs.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    workerWsDenormPlugin = {
      metadata: {
        id: "worker_ws",
        name: "Worker Work Status",
        description: "Keeps a worker's denormalized current work status (latest work status) in sync from work-status history.",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerWsh"],
      writes: [{ storage: "workerWshDenorm", soleWriter: true }],
      eventHandlers: [
        {
          event: "worker.wsh.saved" /* WORKER_WSH_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const wsId = await storage.workerWsh.getCurrentWorkStatusId(workerId);
        return { wsId };
      },
      async backfill(configId, limit) {
        return storage.workers.findIdsMissingDenorm(configId, limit);
      },
      async findWidows(configId, limit) {
        return storage.workers.findDenormWidowIds(configId, limit);
      },
      async write(workerId, payload, denormRowId) {
        await storage.workerWshDenorm.setForWorker(workerId, denormRowId, payload.wsId);
      }
    };
    registerDenormPlugin(workerWsDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/workerEmployment.ts
var workerEmploymentDenormPlugin;
var init_workerEmployment = __esm({
  "server/plugins/system/denorm/plugins/workerEmployment.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    workerEmploymentDenormPlugin = {
      metadata: {
        id: "worker_employment",
        name: "Worker Employment",
        description: "Keeps a worker's denormalized current employment (latest employment per employer, home employer, and job title) in sync from hours history.",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerHours"],
      writes: [{ storage: "workerEmploymentDenorm", soleWriter: true }],
      eventHandlers: [
        {
          event: "hours.saved" /* HOURS_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const rows = await storage.workerHours.getCurrentEmployment(workerId);
        return { rows };
      },
      async backfill(configId, limit) {
        return storage.workers.findIdsMissingDenorm(configId, limit);
      },
      async findWidows(configId, limit) {
        return storage.workers.findDenormWidowIds(configId, limit);
      },
      async write(workerId, payload, denormRowId) {
        await storage.workerEmploymentDenorm.replaceForWorker(workerId, denormRowId, payload.rows);
      }
    };
    registerDenormPlugin(workerEmploymentDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/grievanceName.ts
var grievanceNameDenormPlugin;
var init_grievanceName = __esm({
  "server/plugins/system/denorm/plugins/grievanceName.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    init_grievant_summary();
    grievanceNameDenormPlugin = {
      metadata: {
        id: "grievance_name_denorm",
        name: "Grievance Name",
        description: "Keeps a denormalized display name for each grievance in sync from its Grievance ID, employers, and workers.",
        requiredComponent: "grievance",
        singleton: true
      },
      entityType: "grievance",
      reads: ["grievances"],
      writes: [{ storage: "grievanceNameDenorm", soleWriter: true }],
      eventHandlers: [
        {
          event: "grievance.saved" /* GRIEVANCE_SAVED */,
          getEntityId: (payload) => payload.grievanceId
        }
      ],
      async compute(grievanceId) {
        const grievance = await storage.grievances.get(grievanceId);
        if (!grievance) return { name: "" };
        const employers2 = await storage.grievances.listEmployers(grievanceId);
        const workers = await storage.grievances.getWorkersForName(grievanceId);
        const part1 = (grievance.siriusId ?? "").trim();
        const part2 = employers2.length > 0 ? employers2[0].name.trim() : "";
        const part3 = grievantSummary(
          grievance.cardinality,
          workers,
          grievance.classDescription
        );
        const name = [part1, part2, part3].map((s) => s.trim()).filter(Boolean).join(" - ");
        return { name };
      },
      async backfill(configId, limit) {
        return storage.grievances.findIdsMissingDenorm(configId, limit);
      },
      async findWidows(configId, limit) {
        return storage.grievances.findDenormWidowIds(configId, limit);
      },
      async write(grievanceId, payload, denormRowId) {
        await storage.grievanceNameDenorm.replaceForGrievance(grievanceId, denormRowId, payload.name);
      }
    };
    registerDenormPlugin(grievanceNameDenormPlugin);
  }
});

// server/services/business-calendar.ts
import Holidays from "date-holidays";
function parseYmd(ymd) {
  const [y, m, d] = ymd.split("-").map((v) => parseInt(v, 10));
  return { year: y, month: m, day: d };
}
function ymdToUtcDate(ymd) {
  const { year, month, day } = parseYmd(ymd);
  return new Date(Date.UTC(year, month - 1, day));
}
function utcDateToYmd(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function addDays(ymd, days) {
  const date = ymdToUtcDate(ymd);
  date.setUTCDate(date.getUTCDate() + days);
  return utcDateToYmd(date);
}
function isoWeekday(ymd) {
  const dow = ymdToUtcDate(ymd).getUTCDay();
  return dow === 0 ? 7 : dow;
}
function buildHolidaysInstance(region) {
  if (!region) return void 0;
  const [country, state, sub] = region.split("-");
  const hd = sub !== void 0 ? new Holidays(country, state, sub) : state !== void 0 ? new Holidays(country, state) : new Holidays(country);
  const countries = hd.getCountries();
  if (!countries || Object.keys(countries).length === 0) return void 0;
  return hd;
}
function toSortedOptions(record) {
  return Object.entries(record || {}).map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
}
function getHolidayRegionOptions(country, state) {
  const cacheKey = `${country?.toLowerCase() ?? ""}|${state?.toLowerCase() ?? ""}`;
  if (regionOptionsCache.has(cacheKey)) return regionOptionsCache.get(cacheKey);
  const hd = new Holidays();
  let result;
  if (!country) {
    result = toSortedOptions(hd.getCountries());
  } else {
    const countries = hd.getCountries() || {};
    const countryKey = Object.keys(countries).find(
      (k) => k.toLowerCase() === country.toLowerCase()
    );
    if (!countryKey) return void 0;
    if (!state) {
      result = toSortedOptions(hd.getStates(countryKey));
    } else {
      const states = hd.getStates(countryKey) || {};
      const stateKey = Object.keys(states).find((k) => k.toLowerCase() === state.toLowerCase());
      if (!stateKey) return void 0;
      result = toSortedOptions(hd.getRegions(countryKey, stateKey));
    }
  }
  regionOptionsCache.set(cacheKey, result);
  return result;
}
function validateRegion(region) {
  if (!region) return void 0;
  const parts = region.split("-");
  if (parts.length > 3) return `Region "${region}" has too many segments (max country-state-region)`;
  try {
    const hd = new Holidays();
    const countries = hd.getCountries() || {};
    const [country, state, sub] = parts;
    const countryKey = Object.keys(countries).find(
      (k) => k.toLowerCase() === country.toLowerCase()
    );
    if (!countryKey) return `Unknown country "${country}" in region "${region}"`;
    if (state !== void 0) {
      const states = hd.getStates(countryKey) || {};
      const stateKey = Object.keys(states).find((k) => k.toLowerCase() === state.toLowerCase());
      if (!stateKey) return `Unknown state "${state}" for country "${countryKey}"`;
      if (sub !== void 0) {
        const regions = hd.getRegions(countryKey, stateKey) || {};
        const regionKey = Object.keys(regions).find((k) => k.toLowerCase() === sub.toLowerCase());
        if (!regionKey) return `Unknown region "${sub}" for "${countryKey}-${stateKey}"`;
      }
    }
    return void 0;
  } catch (err) {
    return `Region "${region}" is not recognized: ${err instanceof Error ? err.message : String(err)}`;
  }
}
function isBusinessDay(cal, ymd) {
  return new CalendarComputer(cal).isBusinessDay(ymd);
}
function addBusinessDays(cal, startYmd, n) {
  return new CalendarComputer(cal).addBusinessDays(startYmd, n);
}
function explainRange(cal, startYmd, endYmd) {
  return new CalendarComputer(cal).explainRange(startYmd, endYmd);
}
var DEFAULT_WEEKENDS, MAX_SCAN_DAYS, HOLIDAY_TYPE_BY_SOURCE, regionOptionsCache, MAX_EXPLAIN_DAYS, CalendarComputer;
var init_business_calendar = __esm({
  "server/services/business-calendar.ts"() {
    "use strict";
    init_schema();
    DEFAULT_WEEKENDS = [6, 7];
    MAX_SCAN_DAYS = 3660;
    HOLIDAY_TYPE_BY_SOURCE = {
      "date-holiday-public": "public",
      "date-holiday-bank": "bank",
      "date-holiday-observance": "observance",
      "date-holiday-school": "school",
      "date-holiday-optional": "optional"
    };
    regionOptionsCache = /* @__PURE__ */ new Map();
    MAX_EXPLAIN_DAYS = 366;
    CalendarComputer = class {
      constructor(cal) {
        this.cal = cal;
        this.hd = null;
        this.holidayCache = /* @__PURE__ */ new Map();
        this.sources = new Set(cal.calendar.sources);
        const parsed = businessCalendarDataSchema.safeParse(cal.calendar.data ?? {});
        this.data = parsed.success ? parsed.data : {};
        this.weekends = new Set(this.data.weekends?.length ? this.data.weekends : DEFAULT_WEEKENDS);
        this.manualClosed = new Set(cal.manualByday.map((r) => r.ymd));
        this.manualOpen = new Set(cal.manualOpen.map((r) => r.ymd));
        this.vacations = cal.manualVacations.map((r) => ({ start: r.startYmd, end: r.endYmd }));
        this.holidayTypes = new Set(
          [...this.sources].map((s) => HOLIDAY_TYPE_BY_SOURCE[s]).filter((t) => Boolean(t))
        );
      }
      getHolidays(year) {
        if (this.holidayTypes.size === 0) return [];
        if (this.hd === null) {
          this.hd = buildHolidaysInstance(this.data.region);
        }
        if (!this.hd) return [];
        const cached = this.holidayCache.get(year);
        if (cached) return cached;
        const raw = this.hd.getHolidays(year) || [];
        const entries = raw.map((h) => ({
          ymd: String(h.date).slice(0, 10),
          type: h.type,
          name: typeof h.name === "string" ? h.name : void 0
        }));
        this.holidayCache.set(year, entries);
        return entries;
      }
      isBusinessDay(ymd) {
        if (this.sources.has("manual-open") && this.manualOpen.has(ymd)) return true;
        if (this.sources.has("weekends") && this.weekends.has(isoWeekday(ymd))) return false;
        if (this.sources.has("manual-byday") && this.manualClosed.has(ymd)) return false;
        if (this.sources.has("manual-vacation") && this.vacations.some((v) => v.start <= ymd && ymd <= v.end)) {
          return false;
        }
        if (this.holidayTypes.size > 0) {
          const { year } = parseYmd(ymd);
          const holidays = this.getHolidays(year);
          if (holidays.some((h) => h.ymd === ymd && this.holidayTypes.has(h.type))) return false;
        }
        return true;
      }
      explainDay(ymd) {
        if (this.sources.has("manual-open") && this.manualOpen.has(ymd)) {
          return { ymd, isBusinessDay: true, rule: "manual-open" };
        }
        if (this.sources.has("weekends") && this.weekends.has(isoWeekday(ymd))) {
          return { ymd, isBusinessDay: false, rule: "weekend" };
        }
        if (this.sources.has("manual-byday") && this.manualClosed.has(ymd)) {
          return { ymd, isBusinessDay: false, rule: "manual-byday" };
        }
        if (this.sources.has("manual-vacation")) {
          const vac = this.vacations.find((v) => v.start <= ymd && ymd <= v.end);
          if (vac) {
            return {
              ymd,
              isBusinessDay: false,
              rule: "vacation",
              vacationStart: vac.start,
              vacationEnd: vac.end
            };
          }
        }
        if (this.holidayTypes.size > 0) {
          const { year } = parseYmd(ymd);
          const holidays = this.getHolidays(year);
          const hit = holidays.find((h) => h.ymd === ymd && this.holidayTypes.has(h.type));
          if (hit) {
            return { ymd, isBusinessDay: false, rule: "holiday", holidayName: hit.name };
          }
        }
        return { ymd, isBusinessDay: true };
      }
      explainRange(startYmd, endYmd) {
        const result = [];
        let current = startYmd;
        while (current <= endYmd) {
          result.push(this.explainDay(current));
          if (result.length > MAX_EXPLAIN_DAYS) {
            throw new Error(`explainRange: range exceeds ${MAX_EXPLAIN_DAYS} days`);
          }
          current = addDays(current, 1);
        }
        return result;
      }
      addBusinessDays(startYmd, n) {
        if (n === 0) return startYmd;
        const step = n > 0 ? 1 : -1;
        let remaining = Math.abs(n);
        let current = startYmd;
        let scanned = 0;
        while (remaining > 0) {
          current = addDays(current, step);
          scanned += 1;
          if (scanned > MAX_SCAN_DAYS) {
            throw new Error(
              `addBusinessDays: scanned ${MAX_SCAN_DAYS} days from ${startYmd} without finding ${Math.abs(n)} business days \u2014 calendar may be closed every day`
            );
          }
          if (this.isBusinessDay(current)) remaining -= 1;
        }
        return current;
      }
    };
  }
});

// server/plugins/system/denorm/plugins/grievanceTimeline.ts
async function getDefaultCalendar() {
  const variable = await storage.variables.getByName(DEFAULT_CALENDAR_VARIABLE);
  const calendarId = typeof variable?.value === "string" && variable.value ? variable.value : void 0;
  if (!calendarId) return void 0;
  return storage.businessCalendars.getCalendarWithRules(calendarId);
}
async function getCalendarForGrievance(grievanceId) {
  const linkedEmployers = await storage.grievances.listEmployers(grievanceId);
  const calendarIds = /* @__PURE__ */ new Set();
  for (const link of linkedEmployers) {
    const employer = await storage.employers.getEmployer(link.employerId);
    if (employer?.businessCalendarId) calendarIds.add(employer.businessCalendarId);
  }
  if (calendarIds.size === 1) {
    const calendarId = calendarIds.values().next().value;
    const calendar = await storage.businessCalendars.getCalendarWithRules(calendarId);
    if (calendar) return calendar;
  }
  return getDefaultCalendar();
}
var DEFAULT_CALENDAR_VARIABLE, grievanceTimelinePlugin;
var init_grievanceTimeline = __esm({
  "server/plugins/system/denorm/plugins/grievanceTimeline.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    init_date();
    init_schema();
    init_business_calendar();
    DEFAULT_CALENDAR_VARIABLE = "business-calendar.default";
    grievanceTimelinePlugin = {
      metadata: {
        id: "grievance_timeline",
        name: "Grievance Timeline",
        description: "Keeps each grievance's computed timeline steps (started/due/completed dates and the current step) in sync from its timeline template and status history.",
        requiredComponent: "grievance",
        singleton: true
      },
      entityType: "grievance",
      reads: [
        "grievances",
        "grievanceTimelineTemplates",
        "grievanceStatusHistory",
        "employers",
        "variables",
        "businessCalendars"
      ],
      writes: [{ storage: "grievanceStepsDenorm", soleWriter: true }],
      eventHandlers: [
        {
          event: "grievance.status-history.saved" /* GRIEVANCE_STATUS_HISTORY_SAVED */,
          getEntityId: (payload) => payload.grievanceId
        },
        {
          event: "grievance.timeline.changed" /* GRIEVANCE_TIMELINE_CHANGED */,
          getEntityId: (payload) => payload.grievanceId
        }
      ],
      async compute(grievanceId) {
        const grievance = await storage.grievances.get(grievanceId);
        if (!grievance || !grievance.timelineTemplateId) return { rows: [] };
        const steps = await storage.grievanceTimelineTemplates.listSteps(
          grievance.timelineTemplateId
        );
        if (steps.length === 0) return { rows: [] };
        const history = [...await storage.grievanceStatusHistory.list(grievanceId)].sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
        );
        const calendar = await getCalendarForGrievance(grievanceId);
        const addBusiness = (ymd, days) => calendar ? addBusinessDays(calendar, ymd, days) : addDaysYmd(ymd, days);
        const rows = [];
        for (const step of steps) {
          const fromSet = new Set(step.fromStatuses);
          const toSet = new Set(step.toStatuses);
          let cursor = 0;
          while (cursor < history.length) {
            const startIdx = history.findIndex(
              (h, i) => i >= cursor && fromSet.has(h.statusId)
            );
            if (startIdx === -1) break;
            const startEntry = history[startIdx];
            const startedYmd = dateToYmd(new Date(startEntry.date));
            const startTime = new Date(startEntry.date).getTime();
            const completeIdx = history.findIndex(
              (h, i) => i >= startIdx && new Date(h.date).getTime() >= startTime && (toSet.has(h.statusId) || h.statusOpen === false)
            );
            const completeEntry = completeIdx === -1 ? void 0 : history[completeIdx];
            const computedDueYmd = step.dayType === "business" ? addBusiness(startedYmd, step.days) : addDaysYmd(startedYmd, step.days);
            const adjustment = readTimelineAdjustment(startEntry.data);
            let dueYmd = computedDueYmd;
            if (adjustment) {
              dueYmd = adjustment.kind === "explicit" ? adjustment.date : step.dayType === "business" ? addBusiness(computedDueYmd, adjustment.days) : addDaysYmd(computedDueYmd, adjustment.days);
            }
            rows.push({
              stepId: step.stepId,
              startedYmd,
              dueYmd,
              completedYmd: completeEntry ? dateToYmd(new Date(completeEntry.date)) : null,
              isCurrent: false,
              sequence: step.sequence,
              startStatusId: startEntry.statusId,
              completeStatusId: completeEntry ? completeEntry.statusId : null,
              ...adjustment ? { adjustment, originalDueYmd: computedDueYmd } : {}
            });
            if (completeIdx === -1) break;
            cursor = completeIdx + 1;
          }
        }
        const incomplete = rows.filter((r) => r.completedYmd === null && r.startedYmd !== null).sort((a, b) => a.startedYmd < b.startedYmd ? -1 : a.startedYmd > b.startedYmd ? 1 : 0);
        if (incomplete.length > 0) incomplete[0].isCurrent = true;
        return { rows };
      },
      async backfill(configId, limit) {
        return storage.grievanceStepsDenorm.findIdsMissingDenorm(configId, limit);
      },
      async findWidows(configId, limit) {
        return storage.grievanceStepsDenorm.findDenormWidowIds(configId, limit);
      },
      async write(grievanceId, payload, denormRowId) {
        await storage.grievanceStepsDenorm.replaceForGrievance(
          grievanceId,
          denormRowId,
          payload.rows
        );
      }
    };
    registerDenormPlugin(grievanceTimelinePlugin);
  }
});

// server/plugins/system/denorm/plugins/tosAbsenceReminder.ts
function makeUniqueId(tosId, offset) {
  return `${ENTITY_TYPE}:${tosId}:${offset}`;
}
function parseUniqueId(entityId) {
  const parts = entityId.split(":");
  if (parts.length !== 3 || parts[0] !== ENTITY_TYPE) return null;
  const tosId = parts[1];
  const offset = Number(parts[2]);
  if (!tosId || !Number.isFinite(offset)) return null;
  return { tosId, offset };
}
async function resolveOffsets() {
  const configs = await storage.pluginConfigs.getByKindAndPlugin("denorm", PLUGIN_ID);
  const data = configs[0]?.data ?? {};
  const raw = data.offsets;
  if (!Array.isArray(raw)) return DEFAULT_OFFSETS;
  const offsets = raw.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n >= 0);
  return offsets.length > 0 ? offsets : DEFAULT_OFFSETS;
}
function midnightPlusDays(date, days) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}
function reminderWindow(startDate, offset) {
  const sendOn = midnightPlusDays(startDate, offset);
  const dontSendAfter = midnightPlusDays(sendOn, DONT_SEND_AFTER_DAYS);
  return { sendOn, dontSendAfter };
}
var ENTITY_TYPE, PLUGIN_ID, DEFAULT_OFFSETS, configSchema4, DONT_SEND_AFTER_DAYS, tosAbsenceReminderPlugin;
var init_tosAbsenceReminder = __esm({
  "server/plugins/system/denorm/plugins/tosAbsenceReminder.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    ENTITY_TYPE = "tos-reminder";
    PLUGIN_ID = "tos_absence_reminder";
    DEFAULT_OFFSETS = [1, 3, 11];
    configSchema4 = {
      type: "object",
      properties: {
        offsets: {
          type: "array",
          title: "Reminder lead-times (days after absence start)",
          description: "Send a reminder this many days after a worker's absence start date. Add one entry per reminder. Whole days only. Leave empty to use the defaults (1, 3, 11).",
          default: DEFAULT_OFFSETS,
          items: {
            type: "integer",
            title: "Days after absence start",
            minimum: 0
          }
        }
      }
    };
    DONT_SEND_AFTER_DAYS = 2;
    tosAbsenceReminderPlugin = {
      metadata: {
        id: PLUGIN_ID,
        name: "TOS Absence Reminders",
        description: "Schedules absence reminders that fire a configurable number of days after a worker's absence start date (default 1, 3, 11).",
        requiredComponent: "worker.tos",
        singleton: true
      },
      entityType: ENTITY_TYPE,
      reads: ["workerTos", "workers"],
      writes: [{ storage: "ebs", soleWriter: false }],
      configSchema: configSchema4,
      async compute(entityId) {
        const parsed = parseUniqueId(entityId);
        if (!parsed) {
          throw new Error(`Invalid TOS reminder entity id: ${entityId}`);
        }
        const { tosId, offset } = parsed;
        const tos = await storage.workerTos.get(tosId);
        if (!tos) {
          throw new Error(`TOS ${tosId} no longer exists`);
        }
        if (tos.endDate) {
          throw new Error(`TOS ${tosId} has ended; no reminder to schedule`);
        }
        const worker = await storage.workers.getWorker(tos.workerId);
        const contactId = worker?.contactId ?? null;
        const startDate = new Date(tos.startDate);
        const { sendOn, dontSendAfter } = reminderWindow(startDate, offset);
        const event = {
          tosId,
          workerId: tos.workerId,
          contactId,
          offset,
          absenceStartDate: startDate.toISOString().slice(0, 10)
        };
        return { event, subjectId: tos.workerId, sendOn, dontSendAfter };
      },
      async backfill(configId, limit) {
        const offsets = await resolveOffsets();
        const active = await storage.workerTos.listActive();
        const now = /* @__PURE__ */ new Date();
        const candidates = [];
        for (const tos of active) {
          const startDate = new Date(tos.startDate);
          for (const offset of offsets) {
            if (reminderWindow(startDate, offset).dontSendAfter < now) continue;
            candidates.push(makeUniqueId(tos.id, offset));
          }
        }
        if (candidates.length === 0) return [];
        const existing = new Set(
          await storage.denorm.existingEntityIdsForConfig(configId, candidates)
        );
        const missing = [];
        for (const id of candidates) {
          if (!existing.has(id)) {
            missing.push(id);
            if (missing.length >= limit) break;
          }
        }
        return missing;
      },
      async findWidows(configId, limit) {
        const entityIds = await storage.denorm.listEntityIdsForConfig(configId, limit);
        if (entityIds.length === 0) return [];
        const now = /* @__PURE__ */ new Date();
        const startById = /* @__PURE__ */ new Map();
        for (const tos of await storage.workerTos.listActive()) {
          startById.set(tos.id, new Date(tos.startDate));
        }
        const widows = [];
        for (const entityId of entityIds) {
          const parsed = parseUniqueId(entityId);
          if (!parsed) {
            widows.push(entityId);
            continue;
          }
          const startDate = startById.get(parsed.tosId);
          if (!startDate) {
            widows.push(entityId);
            continue;
          }
          if (reminderWindow(startDate, parsed.offset).dontSendAfter < now) {
            widows.push(entityId);
          }
        }
        return widows;
      },
      async isScheduledEventLive(uniqueId) {
        const parsed = parseUniqueId(uniqueId);
        if (!parsed) return false;
        const tos = await storage.workerTos.get(parsed.tosId);
        if (!tos || tos.endDate) return false;
        const worker = await storage.workers.getWorker(tos.workerId);
        if (!worker) return false;
        return true;
      },
      async write(entityId, payload, denormRowId) {
        await storage.ebs.replaceForEntity({
          denormId: denormRowId,
          uniqueId: entityId,
          pluginId: PLUGIN_ID,
          subjectId: payload.subjectId,
          eventType: "tos.absence.reminder" /* TOS_ABSENCE_REMINDER */,
          payload: payload.event,
          sendOn: payload.sendOn,
          dontSendAfter: payload.dontSendAfter
        });
      }
    };
    registerDenormPlugin(tosAbsenceReminderPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/jobEvent.ts
var PLUGIN_ID2, dispatchJobEventDenormPlugin;
var init_jobEvent = __esm({
  "server/plugins/system/denorm/plugins/dispatch/jobEvent.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    PLUGIN_ID2 = "dispatch_job_event";
    dispatchJobEventDenormPlugin = {
      metadata: {
        id: PLUGIN_ID2,
        name: "Bullpen Job Events",
        description: "Automatically creates and links an event (of the job type's configured bullpen event type) for every dispatch job whose type hosts a bullpen.",
        requiredComponent: "dispatch.bullpen",
        singleton: true
      },
      entityType: "dispatch-job",
      reads: [],
      writes: [{ storage: "dispatchJobEvents", soleWriter: true }],
      eventHandlers: [
        {
          event: "dispatch.job.saved" /* DISPATCH_JOB_SAVED */,
          getEntityId: (payload) => payload.jobId
        }
      ],
      async compute(jobId) {
        return { jobId };
      },
      async backfill(_configId, limit) {
        return storage.dispatchJobEvents.listHostJobIdsMissingEvent(limit);
      },
      async findWidows(configId, limit) {
        const entityIds = await storage.denorm.listEntityIdsForConfig(configId, limit);
        if (entityIds.length === 0) return [];
        const stillHosts = new Set(
          await storage.dispatchJobEvents.filterHostJobIds(entityIds)
        );
        return entityIds.filter((id) => !stillHosts.has(id));
      },
      async write(entityId, _payload, denormRowId) {
        await storage.dispatchJobEvents.upsertForJob(entityId, denormRowId);
      }
    };
    registerDenormPlugin(dispatchJobEventDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/grievanceDeadlineReminder.ts
function makeUniqueId2(grievanceId, stepId, offset, dueYmd) {
  return `${ENTITY_TYPE2}:${grievanceId}:${stepId}:${offset}:${dueYmd}`;
}
function parseUniqueId2(entityId) {
  const parts = entityId.split(":");
  if (parts.length !== 5 || parts[0] !== ENTITY_TYPE2) return null;
  const [, grievanceId, stepId, offsetRaw, dueYmd] = parts;
  const offset = Number(offsetRaw);
  if (!grievanceId || !stepId || !dueYmd || !Number.isFinite(offset)) return null;
  return { grievanceId, stepId, offset, dueYmd };
}
async function resolveOffsets2() {
  const configs = await storage.pluginConfigs.getByKindAndPlugin("denorm", PLUGIN_ID3);
  const data = configs[0]?.data ?? {};
  const raw = data.offsets;
  if (!Array.isArray(raw)) return DEFAULT_OFFSETS2;
  const offsets = raw.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n >= 0);
  return offsets.length > 0 ? offsets : DEFAULT_OFFSETS2;
}
function midnightPlusDays2(date, days) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}
function reminderWindow2(dueYmd, offset) {
  const sendOn = midnightPlusDays2(ymdToLocalDate(dueYmd), -offset);
  const dontSendAfter = midnightPlusDays2(sendOn, DONT_SEND_AFTER_DAYS2);
  return { sendOn, dontSendAfter };
}
function candidatesForSteps(steps, offsets, now) {
  const candidates = [];
  for (const step of steps) {
    for (const offset of offsets) {
      if (reminderWindow2(step.dueYmd, offset).dontSendAfter < now) continue;
      candidates.push(makeUniqueId2(step.grievanceId, step.stepId, offset, step.dueYmd));
    }
  }
  return candidates;
}
async function enqueueForGrievance(grievanceId) {
  if (!isCacheInitialized()) return;
  if (!isPluginComponentEnabledSync(grievanceDeadlineReminderPlugin.metadata)) return;
  try {
    const configs = await storage.pluginConfigs.getByKindAndPlugin("denorm", PLUGIN_ID3);
    const config = configs[0];
    if (!config || config.enabled === false) return;
    const offsets = await resolveOffsets2();
    const steps = await storage.grievanceStepsDenorm.listOpenStepsWithDueDate(grievanceId);
    const candidates = candidatesForSteps(steps, offsets, /* @__PURE__ */ new Date());
    if (candidates.length === 0) return;
    const existing = new Set(
      await storage.denorm.existingEntityIdsForConfig(config.id, candidates)
    );
    const missing = candidates.filter((id) => !existing.has(id));
    if (missing.length === 0) return;
    await storage.denorm.insertStaleBatch(
      missing.map((entityId) => ({
        entityId,
        entityType: ENTITY_TYPE2,
        configId: config.id
      }))
    );
  } catch (error) {
    logger.error("Failed to eagerly enqueue grievance deadline reminders", {
      service: "grievance-deadline-reminder",
      grievanceId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
var ENTITY_TYPE2, PLUGIN_ID3, DEFAULT_OFFSETS2, configSchema5, DONT_SEND_AFTER_DAYS2, grievanceDeadlineReminderPlugin;
var init_grievanceDeadlineReminder = __esm({
  "server/plugins/system/denorm/plugins/grievanceDeadlineReminder.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    init_core();
    init_component_cache();
    init_logger();
    init_date();
    ENTITY_TYPE2 = "grievance-deadline-reminder";
    PLUGIN_ID3 = "grievance_deadline_reminder";
    DEFAULT_OFFSETS2 = [2, 11, 14];
    configSchema5 = {
      type: "object",
      properties: {
        offsets: {
          type: "array",
          title: "Reminder lead-times (days before due date)",
          description: "Send a reminder this many days before a grievance step's due date. Add one entry per reminder. Whole days only. Leave empty to use the defaults (2, 11, 14).",
          default: DEFAULT_OFFSETS2,
          items: {
            type: "integer",
            title: "Days before due date",
            minimum: 0
          }
        }
      }
    };
    DONT_SEND_AFTER_DAYS2 = 2;
    grievanceDeadlineReminderPlugin = {
      metadata: {
        id: PLUGIN_ID3,
        name: "Grievance Deadline Reminders",
        description: "Schedules reminders that fire a configurable number of days before a grievance step's due date (default 2, 11, 14).",
        requiredComponent: "grievance",
        singleton: true
      },
      entityType: ENTITY_TYPE2,
      reads: ["grievanceStepsDenorm"],
      writes: [{ storage: "ebs", soleWriter: false }],
      configSchema: configSchema5,
      async compute(entityId) {
        const parsed = parseUniqueId2(entityId);
        if (!parsed) {
          throw new Error(`Invalid grievance deadline reminder entity id: ${entityId}`);
        }
        const { grievanceId, stepId, offset, dueYmd } = parsed;
        const step = await storage.grievanceStepsDenorm.getOpenStep(grievanceId, stepId);
        if (!step) {
          throw new Error(`Grievance step ${stepId} on ${grievanceId} has no open due date`);
        }
        if (step.dueYmd !== dueYmd) {
          throw new Error(
            `Grievance step ${stepId} due date moved (${dueYmd} \u2192 ${step.dueYmd}); reminder stale`
          );
        }
        const { sendOn, dontSendAfter } = reminderWindow2(dueYmd, offset);
        const event = {
          grievanceId,
          stepId,
          stepName: step.stepName,
          dueDate: dueYmd,
          offset
        };
        return { event, subjectId: grievanceId, sendOn, dontSendAfter };
      },
      async backfill(configId, limit) {
        const offsets = await resolveOffsets2();
        const steps = await storage.grievanceStepsDenorm.listOpenStepsWithDueDate();
        const candidates = candidatesForSteps(steps, offsets, /* @__PURE__ */ new Date());
        if (candidates.length === 0) return [];
        const existing = new Set(
          await storage.denorm.existingEntityIdsForConfig(configId, candidates)
        );
        const missing = [];
        for (const id of candidates) {
          if (!existing.has(id)) {
            missing.push(id);
            if (missing.length >= limit) break;
          }
        }
        return missing;
      },
      async findWidows(configId, limit) {
        const entityIds = await storage.denorm.listEntityIdsForConfig(configId, limit);
        if (entityIds.length === 0) return [];
        const now = /* @__PURE__ */ new Date();
        const liveByKey = /* @__PURE__ */ new Map();
        for (const step of await storage.grievanceStepsDenorm.listOpenStepsWithDueDate()) {
          liveByKey.set(`${step.grievanceId}:${step.stepId}`, step.dueYmd);
        }
        const widows = [];
        for (const entityId of entityIds) {
          const parsed = parseUniqueId2(entityId);
          if (!parsed) {
            widows.push(entityId);
            continue;
          }
          const liveDueYmd = liveByKey.get(`${parsed.grievanceId}:${parsed.stepId}`);
          if (!liveDueYmd) {
            widows.push(entityId);
            continue;
          }
          if (liveDueYmd !== parsed.dueYmd) {
            widows.push(entityId);
            continue;
          }
          if (reminderWindow2(parsed.dueYmd, parsed.offset).dontSendAfter < now) {
            widows.push(entityId);
          }
        }
        return widows;
      },
      async isScheduledEventLive(uniqueId) {
        const parsed = parseUniqueId2(uniqueId);
        if (!parsed) return false;
        const step = await storage.grievanceStepsDenorm.getOpenStep(
          parsed.grievanceId,
          parsed.stepId
        );
        if (!step) return false;
        if (step.dueYmd !== parsed.dueYmd) return false;
        return true;
      },
      async write(entityId, payload, denormRowId) {
        await storage.ebs.replaceForEntity({
          denormId: denormRowId,
          uniqueId: entityId,
          pluginId: PLUGIN_ID3,
          subjectId: payload.subjectId,
          eventType: "grievance.deadline.reminder" /* GRIEVANCE_DEADLINE_REMINDER */,
          payload: payload.event,
          sendOn: payload.sendOn,
          dontSendAfter: payload.dontSendAfter
        });
      }
    };
    registerDenormPlugin(grievanceDeadlineReminderPlugin);
    eventBus.on({
      name: `denorm:${PLUGIN_ID3}:timeline-changed`,
      description: "Eagerly enqueue a grievance's deadline reminders when its timeline template changes (latency optimization; correctness is owned by the backfill/widow sweep).",
      event: "grievance.timeline.changed" /* GRIEVANCE_TIMELINE_CHANGED */,
      handler: async (payload) => {
        const grievanceId = payload.grievanceId;
        if (!grievanceId || typeof grievanceId !== "string") return;
        await enqueueForGrievance(grievanceId);
      }
    });
  }
});

// server/plugins/system/denorm/plugins/employerMonthly.ts
function makeUniqueId3(employerId, month) {
  return `${ENTITY_TYPE3}:${employerId}:${month}`;
}
function parseUniqueId3(entityId) {
  const parts = entityId.split(":");
  if (parts.length !== 3 || parts[0] !== ENTITY_TYPE3) return null;
  const [, employerId, month] = parts;
  if (!employerId || !/^\d{4}-\d{2}$/.test(month)) return null;
  return { employerId, month };
}
function toMonthKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}
function monthWindow(month) {
  const [y, m] = month.split("-").map((s) => Number(s));
  const sendOn = new Date(y, m - 1, SEND_ON_DAY, 0, 0, 0, 0);
  const dontSendAfter = new Date(y, m - 1, DONT_SEND_AFTER_DAY, 0, 0, 0, 0);
  return { sendOn, dontSendAfter };
}
function horizonMonths(now) {
  const baseY = now.getFullYear();
  const baseM = now.getMonth();
  const months = [];
  for (let k = 0; k < HORIZON_MONTHS; k++) {
    months.push(toMonthKey(new Date(baseY, baseM + k, 1)));
  }
  return months;
}
var ENTITY_TYPE3, PLUGIN_ID4, HORIZON_MONTHS, SEND_ON_DAY, DONT_SEND_AFTER_DAY, employerMonthlyPlugin;
var init_employerMonthly = __esm({
  "server/plugins/system/denorm/plugins/employerMonthly.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    ENTITY_TYPE3 = "employer-monthly";
    PLUGIN_ID4 = "employer_monthly";
    HORIZON_MONTHS = 3;
    SEND_ON_DAY = 1;
    DONT_SEND_AFTER_DAY = 25;
    employerMonthlyPlugin = {
      metadata: {
        id: PLUGIN_ID4,
        name: "Employer Monthly Events",
        description: "Schedules a monthly event for each active employer (current month plus the next two), firing on the 1st of each month.",
        singleton: true
      },
      entityType: ENTITY_TYPE3,
      reads: ["employers"],
      writes: [{ storage: "ebs", soleWriter: false }],
      async compute(entityId) {
        const parsed = parseUniqueId3(entityId);
        if (!parsed) {
          throw new Error(`Invalid employer monthly entity id: ${entityId}`);
        }
        const { employerId, month } = parsed;
        const employer = await storage.employers.getEmployer(employerId);
        if (!employer) {
          throw new Error(`Employer ${employerId} no longer exists`);
        }
        const { sendOn, dontSendAfter } = monthWindow(month);
        const event = { employerId, month };
        return { event, subjectId: employerId, sendOn, dontSendAfter };
      },
      async backfill(configId, limit) {
        const now = /* @__PURE__ */ new Date();
        const months = horizonMonths(now);
        const active = await storage.employers.listActive();
        const candidates = [];
        for (const employer of active) {
          for (const month of months) {
            if (monthWindow(month).dontSendAfter < now) continue;
            candidates.push(makeUniqueId3(employer.id, month));
          }
        }
        if (candidates.length === 0) return [];
        const existing = new Set(
          await storage.denorm.existingEntityIdsForConfig(configId, candidates)
        );
        const missing = [];
        for (const id of candidates) {
          if (!existing.has(id)) {
            missing.push(id);
            if (missing.length >= limit) break;
          }
        }
        return missing;
      },
      async findWidows(configId, limit) {
        const entityIds = await storage.denorm.listEntityIdsForConfig(configId, limit);
        if (entityIds.length === 0) return [];
        const now = /* @__PURE__ */ new Date();
        const parsedById = /* @__PURE__ */ new Map();
        for (const entityId of entityIds) {
          const parsed = parseUniqueId3(entityId);
          if (parsed) parsedById.set(entityId, parsed);
        }
        const employerIds = Array.from(
          new Set(Array.from(parsedById.values()).map((p) => p.employerId))
        );
        const existing = new Set(
          (await storage.employers.getByIds(employerIds)).map((e) => e.id)
        );
        const widows = [];
        for (const entityId of entityIds) {
          const parsed = parsedById.get(entityId);
          if (!parsed) {
            widows.push(entityId);
            continue;
          }
          if (!existing.has(parsed.employerId)) {
            widows.push(entityId);
            continue;
          }
          if (monthWindow(parsed.month).dontSendAfter < now) {
            widows.push(entityId);
          }
        }
        return widows;
      },
      async write(entityId, payload, denormRowId) {
        await storage.ebs.replaceForEntity({
          denormId: denormRowId,
          uniqueId: entityId,
          pluginId: PLUGIN_ID4,
          subjectId: payload.subjectId,
          eventType: "employer.monthly" /* EMPLOYER_MONTHLY */,
          payload: payload.event,
          sendOn: payload.sendOn,
          dontSendAfter: payload.dontSendAfter
        });
      }
    };
    registerDenormPlugin(employerMonthlyPlugin);
  }
});

// server/plugins/system/denorm/plugins/trustWmbStart.ts
var EVENT_TYPE, trustWmbStartDenormPlugin;
var init_trustWmbStart = __esm({
  "server/plugins/system/denorm/plugins/trustWmbStart.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    EVENT_TYPE = "start";
    trustWmbStartDenormPlugin = {
      metadata: {
        id: "trust-wmb-start",
        name: "Trust WMB Start Events",
        description: "Maintains one 'start' event per worker/benefit in trust_wmb_events, pointing at the earliest month of WMB coverage.",
        singleton: true,
        requiredComponent: "trust.benefits"
      },
      entityType: "worker",
      reads: ["workers"],
      writes: [{ storage: "trustWmbEvents", soleWriter: false }],
      eventHandlers: [
        {
          event: "wmb.saved" /* WMB_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const coverage = await storage.trustWmbEvents.getWorkerBenefitCoverage(workerId);
        const earliest = /* @__PURE__ */ new Map();
        for (const row of coverage) {
          const current = earliest.get(row.benefitId);
          if (!current || row.year * 12 + row.month < current.year * 12 + current.month) {
            earliest.set(row.benefitId, { year: row.year, month: row.month });
          }
        }
        const events = Array.from(earliest.entries()).map(
          ([benefitId, { year, month }]) => ({ benefitId, year, month })
        );
        return { events };
      },
      async backfill(configId, limit) {
        return storage.workers.findIdsMissingDenorm(configId, limit);
      },
      async findWidows(configId, limit) {
        return storage.workers.findDenormWidowIds(configId, limit);
      },
      async write(workerId, payload) {
        await storage.trustWmbEvents.replaceForWorkerAndType(workerId, EVENT_TYPE, payload.events);
      }
    };
    registerDenormPlugin(trustWmbStartDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/trustWmbRestart.ts
var EVENT_TYPE2, trustWmbRestartDenormPlugin;
var init_trustWmbRestart = __esm({
  "server/plugins/system/denorm/plugins/trustWmbRestart.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    EVENT_TYPE2 = "restart";
    trustWmbRestartDenormPlugin = {
      metadata: {
        id: "trust-wmb-restart",
        name: "Trust WMB Restart Events",
        description: "Maintains 'restart' events in trust_wmb_events \u2014 one per coverage-run start month for each worker/benefit.",
        singleton: true,
        requiredComponent: "trust.benefits"
      },
      entityType: "worker",
      reads: ["workers"],
      writes: [{ storage: "trustWmbEvents", soleWriter: false }],
      eventHandlers: [
        {
          event: "wmb.saved" /* WMB_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const coverage = await storage.trustWmbEvents.getWorkerBenefitCoverage(workerId);
        const byBenefit = /* @__PURE__ */ new Map();
        for (const row of coverage) {
          const key = row.year * 12 + row.month;
          let set = byBenefit.get(row.benefitId);
          if (!set) {
            set = /* @__PURE__ */ new Set();
            byBenefit.set(row.benefitId, set);
          }
          set.add(key);
        }
        const events = [];
        for (const [benefitId, periods] of Array.from(byBenefit.entries())) {
          for (const key of Array.from(periods)) {
            if (!periods.has(key - 1)) {
              const month = key % 12 === 0 ? 12 : key % 12;
              const year = (key - month) / 12;
              events.push({ benefitId, year, month });
            }
          }
        }
        return { events };
      },
      async backfill(configId, limit) {
        return storage.workers.findIdsMissingDenorm(configId, limit);
      },
      async findWidows(configId, limit) {
        return storage.workers.findDenormWidowIds(configId, limit);
      },
      async write(workerId, payload) {
        await storage.trustWmbEvents.replaceForWorkerAndType(workerId, EVENT_TYPE2, payload.events);
      }
    };
    registerDenormPlugin(trustWmbRestartDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/trustWmbTerminate.ts
var EVENT_TYPE3, trustWmbTerminateDenormPlugin;
var init_trustWmbTerminate = __esm({
  "server/plugins/system/denorm/plugins/trustWmbTerminate.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    EVENT_TYPE3 = "terminate";
    trustWmbTerminateDenormPlugin = {
      metadata: {
        id: "trust-wmb-terminate",
        name: "Trust WMB Terminate Events",
        description: "Maintains 'terminate' events in trust_wmb_events from WMB scan results, with the failed eligibility plugins in the event data.",
        singleton: true,
        requiredComponent: "trust.benefits"
      },
      entityType: "worker",
      reads: ["workers"],
      writes: [{ storage: "trustWmbEvents", soleWriter: false }],
      eventHandlers: [
        {
          event: "trust.wmb.scan.worker.completed" /* TRUST_WMB_SCAN_WORKER_COMPLETED */,
          getEntityId: (payload) => payload.workerId
        },
        {
          // Coverage saved/deleted for a month can add or clear terminate events
          // (a benefit cannot terminate in a month it has coverage).
          event: "wmb.saved" /* WMB_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const [scanRows, coverage] = await Promise.all([
          storage.trustWmbEvents.getWorkerScanResults(workerId),
          storage.trustWmbEvents.getWorkerBenefitCoverage(workerId)
        ]);
        const coveredKeys = new Set(
          coverage.map((c) => `${c.benefitId}:${c.year}:${c.month}`)
        );
        const byKey = /* @__PURE__ */ new Map();
        for (const row of scanRows) {
          const actions = Array.isArray(row.resultSummary?.actions) ? row.resultSummary.actions : [];
          for (const action of actions) {
            if (!action.benefitId) continue;
            if (action.scanType !== "continue" || action.action !== "delete") continue;
            const key = `${action.benefitId}:${row.year}:${row.month}`;
            if (coveredKeys.has(key)) continue;
            const failedPlugins = (action.pluginResults ?? []).filter((r) => r && r.eligible === false).map((r) => ({ pluginKey: r.pluginKey, reason: r.reason }));
            byKey.set(key, {
              benefitId: action.benefitId,
              year: row.year,
              month: row.month,
              data: { failedPlugins }
            });
          }
        }
        return { events: Array.from(byKey.values()) };
      },
      async backfill(configId, limit) {
        return storage.workers.findIdsMissingDenorm(configId, limit);
      },
      async findWidows(configId, limit) {
        return storage.workers.findDenormWidowIds(configId, limit);
      },
      async write(workerId, payload) {
        await storage.trustWmbEvents.replaceForWorkerAndType(workerId, EVENT_TYPE3, payload.events);
      }
    };
    registerDenormPlugin(trustWmbTerminateDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/_shared.ts
function dispatchEligBackfill(configId, limit) {
  return storage.workers.findIdsMissingDenorm(configId, limit);
}
function dispatchEligFindWidows(configId, limit) {
  return storage.workers.findDenormWidowIds(configId, limit);
}
async function writeDispatchElig(_workerId, payload, denormRowId) {
  await storage.workerDispatchEligDenorm.replaceForDenorm(denormRowId, payload.entries);
}
var init_shared = __esm({
  "server/plugins/system/denorm/plugins/dispatch/_shared.ts"() {
    "use strict";
    init_storage();
  }
});

// server/plugins/system/denorm/plugins/dispatch/accepted.ts
var ACCEPTED_CATEGORY, dispatchAcceptedDenormPlugin;
var init_accepted = __esm({
  "server/plugins/system/denorm/plugins/dispatch/accepted.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_dispatches();
    init_jobs();
    init_shared();
    ACCEPTED_CATEGORY = "accepted";
    dispatchAcceptedDenormPlugin = {
      metadata: {
        id: "dispatch_accepted",
        name: "Accepted Dispatch Tracker",
        description: "Maintains denormalized records of which jobs each worker has accepted. Used by other plugins for exemption logic.",
        hidden: true,
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "dispatches", "dispatchJobs"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "dispatch.saved" /* DISPATCH_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const dispatchStorage = createDispatchStorage();
        const jobStorage = createDispatchJobStorage();
        const allDispatches = await dispatchStorage.getByWorker(workerId);
        const acceptedDispatches = allDispatches.filter((d) => d.status === "accepted");
        const entries = [];
        for (const dispatch of acceptedDispatches) {
          const job = await jobStorage.getWithRelations(dispatch.jobId);
          if (job) {
            entries.push({ workerId, category: ACCEPTED_CATEGORY, value: job.id });
          }
        }
        return { entries };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchAcceptedDenormPlugin);
  }
});

// server/storage/dispatch/worker-asi.ts
import { eq as eq6 } from "drizzle-orm";
function createWorkerDispatchAsiStorage() {
  return {
    async getByWorker(workerId) {
      const client = getClient();
      const [entry] = await client.select().from(workerDispatchAsi).where(eq6(workerDispatchAsi.workerId, workerId));
      return entry;
    },
    async upsertByWorker(workerId, asi) {
      const client = getClient();
      const [result] = await client.insert(workerDispatchAsi).values({ workerId, asi }).onConflictDoUpdate({
        target: workerDispatchAsi.workerId,
        set: { asi }
      }).returning();
      return result;
    }
  };
}
var validate3, workerDispatchAsiLoggingConfig;
var init_worker_asi = __esm({
  "server/storage/dispatch/worker-asi.ts"() {
    "use strict";
    init_validation();
    init_transaction_context();
    init_schema();
    validate3 = createNoopValidator();
    workerDispatchAsiLoggingConfig = {
      module: "worker-dispatch-asi",
      table: "worker_dispatch_asi",
      hostTable: "workers",
      methods: {
        upsertByWorker: {
          enabled: true,
          getEntityId: (args, result) => result?.id,
          getHostEntityId: (args, result) => result?.workerId || args[0],
          getDescription: async (args, result) => {
            const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
            const workerName = await storage2.workers.getWorkerDisplayName(result?.workerId || args[0]);
            return `Set auto sign-in to "${result?.asi ? "on" : "off"}" for ${workerName}`;
          },
          after: async (args, result) => {
            return { asi: result };
          }
        }
      }
    };
  }
});

// server/plugins/system/denorm/plugins/dispatch/asi-sign-in.ts
var dispatchAsiSignInDenormPlugin;
var init_asi_sign_in = __esm({
  "server/plugins/system/denorm/plugins/dispatch/asi-sign-in.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    init_worker_asi();
    init_worker_status();
    dispatchAsiSignInDenormPlugin = {
      metadata: {
        id: "dispatch_asi",
        name: "Auto Sign-In",
        description: "Sets a worker's dispatch status back to Available when their accepted primary dispatch ends, if the worker has Auto Sign-In enabled.",
        requiredComponent: "dispatch.asi",
        singleton: true
      },
      entityType: "worker",
      reads: ["dispatches", "workerDispatchAsi", "workerDispatchStatus"],
      writes: [{ storage: "workerDispatchStatus", soleWriter: false }],
      eventHandlers: [
        {
          event: "dispatch.saved" /* DISPATCH_SAVED */,
          getEntityId: (payload) => payload.workerId,
          getPayload: (payload) => {
            const p = payload;
            return {
              leftAccepted: p.previousStatus === "accepted" && p.status !== "accepted",
              dispatchId: p.dispatchId
            };
          }
        }
      ],
      /**
       * Sweeps / recomputes are intentionally inert: the trigger is a transition
       * only observable on the event, and re-forcing `available` later would
       * fight manual status changes.
       */
      async compute(_workerId) {
        return { leftAccepted: false };
      },
      async write(workerId, payload) {
        if (!payload.leftAccepted || !payload.dispatchId) {
          return;
        }
        const dispatch = await storage.dispatches.get(payload.dispatchId);
        if (!dispatch?.isPrimary) {
          return;
        }
        const asiStorage = createWorkerDispatchAsiStorage();
        const asi = await asiStorage.getByWorker(workerId);
        if (!asi?.asi) {
          return;
        }
        const statusStorage = createWorkerDispatchStatusStorage();
        const current = await statusStorage.getByWorker(workerId);
        if (current?.status === "available") {
          return;
        }
        await statusStorage.upsertByWorker(workerId, { status: "available" });
      }
    };
    registerDenormPlugin(dispatchAsiSignInDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/ban.ts
var BAN_CATEGORY, dispatchBanDenormPlugin;
var init_ban = __esm({
  "server/plugins/system/denorm/plugins/dispatch/ban.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_worker_bans();
    init_service();
    init_shared();
    BAN_CATEGORY = "ban";
    dispatchBanDenormPlugin = {
      metadata: {
        id: "dispatch_ban",
        name: "Worker Ban",
        description: "Excludes workers who have an active dispatch ban",
        requiredComponent: "dispatch.ban",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerBans"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "worker.ban.saved" /* WORKER_BAN_SAVED */,
          getEntityId: (payload) => payload.workerId
        },
        {
          // Date-rollover flips of the cached denorm_active flag (emitted after
          // commit by worker_ban_active) must refresh the worker's ban facts.
          event: "worker.ban.denorm-flipped" /* WORKER_BAN_DENORM_FLIPPED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const banStorage = createWorkerBanStorage();
        const bans = await banStorage.getByWorker(workerId);
        const dateActive = bans.filter((ban) => isBanCurrentlyActive(ban));
        const activeBans = [];
        for (const ban of dateActive) {
          if (await banGloballyDenies(ban, "dispatch.accept")) activeBans.push(ban);
        }
        return {
          entries: activeBans.map((ban) => ({
            workerId,
            category: BAN_CATEGORY,
            value: `dispatch:${ban.id}`
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchBanDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/banFacility.ts
var BAN_FACILITY_CATEGORY, dispatchBanFacilityDenormPlugin;
var init_banFacility = __esm({
  "server/plugins/system/denorm/plugins/dispatch/banFacility.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_worker_bans();
    init_service();
    init_shared();
    BAN_FACILITY_CATEGORY = "ban_facility";
    dispatchBanFacilityDenormPlugin = {
      metadata: {
        id: "dispatch_ban_facility",
        name: "Facility Ban",
        description: "Excludes workers banned from the job's facility",
        requiredComponent: "dispatch.ban",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerBans"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "worker.ban.saved" /* WORKER_BAN_SAVED */,
          getEntityId: (payload) => payload.workerId
        },
        {
          // Date rollovers (emitted after commit by worker_ban_active) must drop
          // or restore the per-facility facts just like the global ban facts.
          event: "worker.ban.denorm-flipped" /* WORKER_BAN_DENORM_FLIPPED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const banStorage = createWorkerBanStorage();
        const bans = await banStorage.getByWorker(workerId);
        const facilityIds = /* @__PURE__ */ new Set();
        for (const ban of bans) {
          if (!isBanCurrentlyActive(ban)) continue;
          if (!await banIncludesPlugin(ban, "facility", "dispatch.accept")) continue;
          const facilityId = ban.data?.facilityId;
          if (facilityId) facilityIds.add(facilityId);
        }
        return {
          entries: [...facilityIds].map((facilityId) => ({
            workerId,
            category: BAN_FACILITY_CATEGORY,
            value: facilityId
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchBanFacilityDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/banJobType.ts
var BAN_JOBTYPE_CATEGORY, dispatchBanJobTypeDenormPlugin;
var init_banJobType = __esm({
  "server/plugins/system/denorm/plugins/dispatch/banJobType.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_worker_bans();
    init_service();
    init_shared();
    BAN_JOBTYPE_CATEGORY = "ban_jobtype";
    dispatchBanJobTypeDenormPlugin = {
      metadata: {
        id: "dispatch_ban_jobtype",
        name: "Job Type Ban",
        description: "Excludes workers banned from the job's job type",
        requiredComponent: "dispatch.ban",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerBans"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "worker.ban.saved" /* WORKER_BAN_SAVED */,
          getEntityId: (payload) => payload.workerId
        },
        {
          // Date rollovers (emitted after commit by worker_ban_active) must drop
          // or restore the per-job-type facts just like the global ban facts.
          event: "worker.ban.denorm-flipped" /* WORKER_BAN_DENORM_FLIPPED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const banStorage = createWorkerBanStorage();
        const bans = await banStorage.getByWorker(workerId);
        const jobTypeIds = /* @__PURE__ */ new Set();
        for (const ban of bans) {
          if (!isBanCurrentlyActive(ban)) continue;
          if (!await banIncludesPlugin(ban, "dispatch-job-type", "dispatch.accept")) continue;
          const jobTypeId = ban.data?.jobTypeId;
          if (jobTypeId) jobTypeIds.add(jobTypeId);
        }
        return {
          entries: [...jobTypeIds].map((jobTypeId) => ({
            workerId,
            category: BAN_JOBTYPE_CATEGORY,
            value: jobTypeId
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchBanJobTypeDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/department.ts
var DEPT_INCLUDE_CATEGORY, DEPT_EXCLUDE_CATEGORY, dispatchDepartmentDenormPlugin;
var init_department = __esm({
  "server/plugins/system/denorm/plugins/dispatch/department.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_worker_departments();
    init_shared();
    DEPT_INCLUDE_CATEGORY = "dept_include";
    DEPT_EXCLUDE_CATEGORY = "dept_exclude";
    dispatchDepartmentDenormPlugin = {
      metadata: {
        id: "dispatch_department",
        name: "Department Preferences",
        description: "Filters workers by their department include/exclude preferences against the job's department",
        requiredComponent: "dispatch.department",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerDispatchDepartments"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "dispatch.department.saved" /* DISPATCH_DEPARTMENT_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const departmentStorage = createWorkerDispatchDepartmentStorage();
        const entries = await departmentStorage.getByWorker(workerId);
        return {
          entries: entries.map((entry) => ({
            workerId: entry.workerId,
            category: entry.preference === "include" ? DEPT_INCLUDE_CATEGORY : DEPT_EXCLUDE_CATEGORY,
            value: entry.departmentId
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchDepartmentDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/dnc.ts
var DNC_CATEGORY, dispatchDncDenormPlugin;
var init_dnc = __esm({
  "server/plugins/system/denorm/plugins/dispatch/dnc.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_worker_dnc();
    init_shared();
    DNC_CATEGORY = "dnc";
    dispatchDncDenormPlugin = {
      metadata: {
        id: "dispatch_dnc",
        name: "Do Not Call",
        description: "Excludes workers who have a Do Not Call entry for the job's employer",
        requiredComponent: "dispatch.dnc",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerDispatchDnc"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "dispatch.dnc.saved" /* DISPATCH_DNC_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const dncStorage = createWorkerDispatchDncStorage();
        const dncEntries = await dncStorage.getByWorker(workerId);
        return {
          entries: dncEntries.map((dnc) => ({
            workerId: dnc.workerId,
            category: DNC_CATEGORY,
            value: dnc.employerId
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchDncDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/sitespecific-t631-interview.ts
var INTERVIEW_CATEGORY, t631InterviewDenormPlugin;
var init_sitespecific_t631_interview = __esm({
  "server/plugins/system/denorm/plugins/dispatch/sitespecific-t631-interview.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_interviews();
    init_shared();
    INTERVIEW_CATEGORY = "t631_interview";
    t631InterviewDenormPlugin = {
      metadata: {
        id: "sitespecific_t631_interview",
        name: "T631 Interview",
        description: "Tracks which dispatch jobs a worker has passed the interview for",
        requiredComponent: "sitespecific.t631.interviews",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "t631Interviews"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "sitespecific.t631.interview.saved" /* SITESPECIFIC_T631_INTERVIEW_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const interviewsStorage = createT631InterviewsStorage();
        const interviews = await interviewsStorage.getByWorker(workerId);
        return {
          entries: interviews.filter((interview) => interview.status === "passed").map((interview) => ({
            workerId: interview.workerId,
            category: INTERVIEW_CATEGORY,
            value: interview.jobId
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(t631InterviewDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/eba.ts
var EBA_CATEGORY, dispatchEbaDenormPlugin;
var init_eba = __esm({
  "server/plugins/system/denorm/plugins/dispatch/eba.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_worker_eba();
    init_shared();
    EBA_CATEGORY = "eba";
    dispatchEbaDenormPlugin = {
      metadata: {
        id: "dispatch_eba",
        name: "Employed but Available",
        description: "Requires workers to have marked themselves available for the job's start date",
        requiredComponent: "dispatch.eba",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerDispatchEba"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "dispatch.eba.saved" /* DISPATCH_EBA_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const ebaStorage = createWorkerDispatchEbaStorage();
        const ebaEntries = await ebaStorage.getByWorker(workerId);
        return {
          entries: ebaEntries.map((entry) => ({
            workerId,
            category: EBA_CATEGORY,
            value: entry.ymd
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchEbaDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/hfe.ts
var HFE_CATEGORY, dispatchHfeDenormPlugin;
var init_hfe = __esm({
  "server/plugins/system/denorm/plugins/dispatch/hfe.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_worker_hfe();
    init_shared();
    HFE_CATEGORY = "hfe";
    dispatchHfeDenormPlugin = {
      metadata: {
        id: "dispatch_hfe",
        name: "Employer Priority",
        description: "Only includes workers who are being held for a specific employer",
        requiredComponent: "dispatch.hfe",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerDispatchHfe"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "dispatch.hfe.saved" /* DISPATCH_HFE_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const hfeStorage = createWorkerDispatchHfeStorage();
        const hfeEntries = await hfeStorage.getByWorker(workerId);
        return {
          entries: hfeEntries.map((hfe) => ({
            workerId: hfe.workerId,
            category: HFE_CATEGORY,
            value: hfe.employerId
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchHfeDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/hta-home-employer.ts
function getThreeMonthWindow(refYear, refMonth) {
  const months = [];
  for (let i = 0; i < 3; i++) {
    let m = refMonth - i;
    let y = refYear;
    while (m < 1) {
      m += 12;
      y--;
    }
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    months.push({ year: y, month: m, ym });
  }
  return months;
}
function getCurrentThreeMonthWindow() {
  const now = /* @__PURE__ */ new Date();
  return getThreeMonthWindow(now.getFullYear(), now.getMonth() + 1);
}
async function getConfiguredStatusIds() {
  const variableStorage = createVariableStorage();
  const variable = await variableStorage.getByName(VARIABLE_NAME);
  if (!variable || !variable.value) return [];
  const val = variable.value;
  if (Array.isArray(val)) return val.filter((v) => typeof v === "string" && v.length > 0);
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.filter((v) => typeof v === "string" && v.length > 0);
    } catch {
    }
  }
  return [];
}
var HTA_HOME_EMPLOYER_CATEGORY, HTA_HOME_COMPANY_CATEGORY, VARIABLE_NAME, dispatchHtaHomeEmployerDenormPlugin;
var init_hta_home_employer = __esm({
  "server/plugins/system/denorm/plugins/dispatch/hta-home-employer.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_variables();
    init_companies();
    init_worker_hours();
    init_shared();
    HTA_HOME_EMPLOYER_CATEGORY = "sitespecific:hta:home-employer";
    HTA_HOME_COMPANY_CATEGORY = "sitespecific:hta:home-company";
    VARIABLE_NAME = "sitespecific_hta_home_employment_statuses";
    dispatchHtaHomeEmployerDenormPlugin = {
      metadata: {
        id: "dispatch_hta_home_employer",
        name: "HTA Home Employer",
        description: "Prevents workers from being dispatched to their home employer",
        requiredComponent: "sitespecific.hta",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "variables", "workerHours", "employerCompanies"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "hours.saved" /* HOURS_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const statusIds = await getConfiguredStatusIds();
        if (statusIds.length === 0) {
          return { entries: [] };
        }
        const window = getCurrentThreeMonthWindow();
        const hoursStorage = createWorkerHoursStorage();
        const rows = await hoursStorage.getEmployerMonthRowsByWorkerStatusAndMonths(
          workerId,
          statusIds,
          window.map(({ year, month }) => ({ year, month }))
        );
        const uniquePairs = /* @__PURE__ */ new Map();
        for (const row of rows) {
          const key = `${row.year}-${String(row.month).padStart(2, "0")}:${row.employerId}`;
          if (!uniquePairs.has(key)) {
            uniquePairs.set(key, { year: row.year, month: row.month, employerId: row.employerId });
          }
        }
        if (uniquePairs.size === 0) {
          return { entries: [] };
        }
        const ecStorage = createEmployerCompanyStorage();
        const employerCompanyMap = await ecStorage.getAllWithCompanyName();
        const employerEntries = [];
        const companyEntries = [];
        const seenCompanyKeys = /* @__PURE__ */ new Set();
        for (const { year, month, employerId } of Array.from(uniquePairs.values())) {
          const ym = `${year}-${String(month).padStart(2, "0")}`;
          employerEntries.push({
            workerId,
            category: HTA_HOME_EMPLOYER_CATEGORY,
            value: `${ym}:${employerId}`
          });
          const ec = employerCompanyMap.get(employerId);
          if (ec) {
            const coKey = `${ym}:${ec.companyId}`;
            if (!seenCompanyKeys.has(coKey)) {
              seenCompanyKeys.add(coKey);
              companyEntries.push({
                workerId,
                category: HTA_HOME_COMPANY_CATEGORY,
                value: coKey
              });
            }
          }
        }
        return { entries: [...employerEntries, ...companyEntries] };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchHtaHomeEmployerDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/primary-unavailable.ts
var dispatchPrimaryUnavailableDenormPlugin;
var init_primary_unavailable = __esm({
  "server/plugins/system/denorm/plugins/dispatch/primary-unavailable.ts"() {
    "use strict";
    init_registry6();
    init_storage();
    init_worker_status();
    dispatchPrimaryUnavailableDenormPlugin = {
      metadata: {
        id: "dispatch_primary_unavailable",
        name: "Primary Dispatch Sign-Out",
        description: "Sets a worker's dispatch status to Not Available when they accept a primary dispatch. One-way: never sets anyone back to Available.",
        requiredComponent: "dispatch",
        singleton: true
      },
      entityType: "worker",
      reads: ["dispatches", "workers", "workerDispatchStatus"],
      writes: [{ storage: "workerDispatchStatus", soleWriter: false }],
      // No event handlers: the invariant is enforced transactionally in the
      // dispatch/worker-status storage layer. This plugin is only a periodic
      // integrity scan (backfill) + widow cleanup.
      eventHandlers: [],
      async compute(workerId) {
        const hasAcceptedPrimary = await storage.dispatches.hasAcceptedPrimary(workerId);
        return { hasAcceptedPrimary };
      },
      async write(workerId, payload) {
        if (!payload.hasAcceptedPrimary) {
          return;
        }
        const statusStorage = createWorkerDispatchStatusStorage();
        const current = await statusStorage.getByWorker(workerId);
        if (current?.status === "not_available") {
          return;
        }
        await statusStorage.upsertByWorker(workerId, { status: "not_available" });
      },
      /**
       * Integrity scan: workers whose dispatch status is `available` while they
       * hold an accepted+primary dispatch (invariant violators). The sweep
       * enqueues them stale (re-marking any existing denorm row); the recompute
       * sweep then runs `compute` + `write`, ratcheting them to `not_available`.
       */
      backfill(_configId, limit) {
        return storage.dispatches.findWorkerIdsAvailableWithAcceptedPrimary(limit);
      },
      /** Widows: denorm rows whose worker no longer exists. */
      findWidows(configId, limit) {
        return storage.workers.findDenormWidowIds(configId, limit);
      }
    };
    registerDenormPlugin(dispatchPrimaryUnavailableDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/singleshift.ts
var SINGLESHIFT_CATEGORY, dispatchSingleshiftDenormPlugin;
var init_singleshift = __esm({
  "server/plugins/system/denorm/plugins/dispatch/singleshift.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_dispatches();
    init_jobs();
    init_shared();
    SINGLESHIFT_CATEGORY = "singleshift";
    dispatchSingleshiftDenormPlugin = {
      metadata: {
        id: "dispatch_singleshift",
        name: "Single Shift Dispatch",
        description: "Prevents a worker from accepting two dispatches that start on the same date",
        requiredComponent: "dispatch.singleshift",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "dispatches", "dispatchJobs"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "dispatch.saved" /* DISPATCH_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const dispatchStorage = createDispatchStorage();
        const jobStorage = createDispatchJobStorage();
        const allDispatches = await dispatchStorage.getByWorker(workerId);
        const acceptedDispatches = allDispatches.filter((d) => d.status === "accepted");
        const entries = [];
        for (const dispatch of acceptedDispatches) {
          const job = await jobStorage.getWithRelations(dispatch.jobId);
          if (job) {
            entries.push({
              workerId,
              category: SINGLESHIFT_CATEGORY,
              value: String(job.startYmd).split(" ")[0].split("T")[0]
            });
          }
        }
        return { entries };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchSingleshiftDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/skill.ts
var SKILL_CATEGORY, dispatchSkillDenormPlugin;
var init_skill = __esm({
  "server/plugins/system/denorm/plugins/dispatch/skill.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_skills();
    init_shared();
    SKILL_CATEGORY = "skill";
    dispatchSkillDenormPlugin = {
      metadata: {
        id: "dispatch_skill",
        name: "Required Skills",
        description: "Filters workers based on required skills for the job",
        requiredComponent: "worker.skills",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerSkills"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "worker.skill.saved" /* WORKER_SKILL_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const skillStorage = createWorkerSkillStorage();
        const workerSkills = await skillStorage.getByWorker(workerId);
        return {
          entries: workerSkills.map((ws) => ({
            workerId: ws.workerId,
            category: SKILL_CATEGORY,
            value: ws.skillId
          }))
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchSkillDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/status.ts
var DISPSTATUS_CATEGORY, AVAILABLE_VALUE, dispatchStatusDenormPlugin;
var init_status = __esm({
  "server/plugins/system/denorm/plugins/dispatch/status.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_worker_status();
    init_shared();
    DISPSTATUS_CATEGORY = "dispstatus";
    AVAILABLE_VALUE = "Available";
    dispatchStatusDenormPlugin = {
      metadata: {
        id: "dispatch_status",
        name: "Dispatch Availability",
        description: "Only includes workers whose dispatch status is set to Available",
        requiredComponent: "dispatch",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers", "workerDispatchStatus"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "dispatch.status.saved" /* DISPATCH_STATUS_SAVED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const statusStorage = createWorkerDispatchStatusStorage();
        const workerStatus = await statusStorage.getByWorker(workerId);
        if (!workerStatus || workerStatus.status !== "available") {
          return { entries: [] };
        }
        return {
          entries: [{ workerId, category: DISPSTATUS_CATEGORY, value: AVAILABLE_VALUE }]
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchStatusDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/dispatch/ws.ts
var WS_CATEGORY, dispatchWsDenormPlugin;
var init_ws = __esm({
  "server/plugins/system/denorm/plugins/dispatch/ws.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    init_shared();
    WS_CATEGORY = "ws";
    dispatchWsDenormPlugin = {
      metadata: {
        id: "dispatch_ws",
        name: "Work Status",
        description: "Filters workers based on eligible work statuses configured per job type",
        requiredComponent: "dispatch",
        singleton: true
      },
      entityType: "worker",
      reads: ["workers"],
      writes: [{ storage: "workerDispatchEligDenorm", soleWriter: false }],
      eventHandlers: [
        {
          event: "worker.ws.changed" /* WORKER_WS_CHANGED */,
          getEntityId: (payload) => payload.workerId
        }
      ],
      async compute(workerId) {
        const worker = await storage.workers.getWorker(workerId);
        if (!worker || !worker.denormWsId) {
          return { entries: [] };
        }
        return {
          entries: [{ workerId, category: WS_CATEGORY, value: worker.denormWsId }]
        };
      },
      backfill: dispatchEligBackfill,
      findWidows: dispatchEligFindWidows,
      write: writeDispatchElig
    };
    registerDenormPlugin(dispatchWsDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/workerBanActive.ts
var workerBanActiveDenormPlugin;
var init_workerBanActive = __esm({
  "server/plugins/system/denorm/plugins/workerBanActive.ts"() {
    "use strict";
    init_registry6();
    init_event_bus();
    init_storage();
    init_transaction_context();
    init_denorm_active();
    workerBanActiveDenormPlugin = {
      metadata: {
        id: "worker_ban_active",
        name: "Worker Ban Active Flag",
        description: "Maintains the cached denorm_active flag on worker bans from their date window",
        singleton: true
      },
      entityType: "worker_ban",
      reads: ["workerBans"],
      writes: [{ storage: "workerBans", soleWriter: false }],
      eventHandlers: [
        {
          event: "worker.ban.saved" /* WORKER_BAN_SAVED */,
          getEntityId: (payload) => payload.banId
        }
      ],
      async compute(banId) {
        const ban = await storage.workerBans.get(banId);
        if (!ban) return { ban: null, active: false };
        return { ban, active: calculateDenormActive({ endDate: ban.endDate }) };
      },
      async write(banId, payload) {
        if (!payload.ban) return;
        if ((payload.ban.denormActive ?? true) === payload.active) return;
        const updated = await storage.workerBans.setDenormActive(banId, payload.active);
        if (!updated) return;
        onAfterCommit(() => {
          eventBus.emit("worker.ban.denorm-flipped" /* WORKER_BAN_DENORM_FLIPPED */, {
            banId: updated.id,
            workerId: updated.workerId,
            active: updated.denormActive ?? true
          });
        });
      },
      async backfill(configId, limit) {
        const [expiredButActive, notExpiredButInactive] = await Promise.all([
          storage.workerBans.findExpiredButActive(),
          storage.workerBans.findNotExpiredButInactive()
        ]);
        const ids = [
          ...expiredButActive.map((b) => b.id),
          ...notExpiredButInactive.map((b) => b.id)
        ];
        if (ids.length < limit) {
          const missing = await storage.workerBans.findIdsMissingDenorm(
            configId,
            limit - ids.length
          );
          ids.push(...missing);
        }
        return ids.slice(0, limit);
      },
      async findWidows(configId, limit) {
        return storage.workerBans.findDenormWidowIds(configId, limit);
      }
    };
    registerDenormPlugin(workerBanActiveDenormPlugin);
  }
});

// server/plugins/system/denorm/plugins/workerBadgeFromNote.ts
import { z as z9 } from "zod";
var ruleSchema, plugin;
var init_workerBadgeFromNote = __esm({
  "server/plugins/system/denorm/plugins/workerBadgeFromNote.ts"() {
    "use strict";
    init_storage();
    init_event_bus();
    init_gating();
    init_registry6();
    init_request_context();
    init_transaction_context();
    init_websocket();
    ruleSchema = z9.object({
      noteTypeId: z9.string().min(1),
      badgeTypeId: z9.string().min(1)
    }).strict();
    plugin = {
      metadata: {
        id: "workerBadgeFromNote",
        name: "Worker Badge From Note",
        description: "Grants a worker badge from a qualifying note; removal follows the note's denorm lifecycle.",
        requiredComponent: "worker.badges",
        singleton: false
      },
      entityType: "entity_note",
      replaceOnCompute: true,
      reads: ["workerBadgesDenorm"],
      writes: [{ storage: "workerBadgesDenorm", soleWriter: true }],
      configSchema: {
        type: "object",
        properties: {
          noteTypeId: {
            type: "string",
            minLength: 1,
            title: "Note type",
            description: "Select a note type that applies to Workers.",
            "x-options-resource": "note-type"
          },
          badgeTypeId: {
            type: "string",
            minLength: 1,
            title: "Badge type",
            "x-options-resource": "worker-badge-type"
          }
        },
        required: ["noteTypeId", "badgeTypeId"],
        additionalProperties: false
      },
      async validateConfig(data) {
        if (!isPluginComponentEnabledSync(plugin.metadata)) {
          return { valid: false, errors: ["Worker Badges is not enabled."] };
        }
        const parsed = ruleSchema.safeParse(data);
        if (!parsed.success) return { valid: false, errors: ["Select a note type and a badge type."] };
        const errors = await storage.workerBadgesDenorm.validateNoteRule(parsed.data);
        return errors.length ? { valid: false, errors } : { valid: true };
      },
      eventHandlers: ["entity.note.save.after" /* ENTITY_NOTE_SAVE_AFTER */, "entity.note.delete.after" /* ENTITY_NOTE_DELETE_AFTER */].map((event) => ({
        event,
        getEntityId: (payload) => payload.noteId
      })),
      async compute(noteId, config) {
        const rule = ruleSchema.parse(config?.data);
        const note = await storage.workerBadgesDenorm.getQualifyingNote(noteId, rule);
        return note ? {
          workerId: note.entityId,
          badgeTypeId: rule.badgeTypeId,
          grantedTimestamp: note.timestamp
        } : null;
      },
      async beforeApply(_noteId, grant) {
        return grant ? storage.workerBadgesDenorm.getGrantState(grant) : void 0;
      },
      async write(_noteId, grant, denormId, before) {
        if (!grant) return;
        const inserted = await storage.workerBadgesDenorm.insertGrant(denormId, grant);
        const userId = getRequestContext()?.userId;
        if (inserted && before && !before.existed && userId) {
          const badgeName = before.badgeName;
          onAfterCommit(() => {
            try {
              void Promise.resolve(broadcastBadgeGrant(userId, badgeName)).catch(() => {
              });
            } catch {
            }
          });
        }
      },
      async backfill(_configId, limit, config) {
        return storage.workerBadgesDenorm.findNoteCandidates(ruleSchema.parse(config?.data), limit);
      },
      async findWidows(configId, limit, config) {
        return storage.workerBadgesDenorm.findNoteWidows(configId, ruleSchema.parse(config?.data), limit);
      }
    };
    registerDenormPlugin(plugin);
  }
});

// server/plugins/system/denorm/index.ts
import { z as z10 } from "zod";
function registerDenormKind() {
  if (kindRegistered2) return;
  registerPluginKind({
    kind: "denorm",
    registry: denormPluginRegistry,
    label: "Denorm",
    description: "Denormalization plugins that keep a precomputed copy of an entity's data in sync in response to events.",
    // Managing denorm plugins is admin-only infrastructure, mirroring cron.
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.id.localeCompare(b.id),
    // Validate a config's editable `data` payload against the plugin's own JSON
    // schema (when it declares one) when the generic admin Edit modal saves.
    // Denorm has no subsidiary envelope, so `config` here is exactly the
    // per-plugin settings object stored in `data`.
    validateConfig: async (plugin2, config) => {
      if (!plugin2.configSchema) return { valid: true };
      const { validateAgainstSchema } = await import("./json-schema-validator-3OCVYHDP.js");
      const result = validateAgainstSchema(
        plugin2.configSchema,
        config ?? {}
      );
      if (!result.valid) return { valid: false, errors: result.errors };
      return plugin2.validateConfig ? await plugin2.validateConfig(config) : { valid: true };
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "denorm",
    configSchema: z10.object({ ...baseConfigSchemaShape }),
    searchParamsSchema: z10.object({ ...baseSearchSchemaShape }),
    toRows: (input) => ({
      base: {
        pluginKind: "denorm",
        pluginId: input.pluginId,
        enabled: input.enabled,
        name: input.name,
        ordering: input.ordering,
        data: input.data
      }
    }),
    // Denorm plugins are singletons, so the boot-time seeder needs a default
    // flat config to insert when a plugin has no row yet.
    seedDefault: (plugin2) => {
      const p = plugin2;
      return {
        pluginId: p.metadata.id,
        name: p.metadata.name,
        enabled: true,
        ordering: 0,
        data: {}
      };
    }
  });
  kindRegistered2 = true;
}
function initializeDenormPluginSystem() {
  registerDenormKind();
  logger.info("Denorm plugins registered", {
    service: "denorm-plugins",
    plugins: denormPluginRegistry.listIds()
  });
}
var kindRegistered2;
var init_denorm = __esm({
  "server/plugins/system/denorm/index.ts"() {
    "use strict";
    init_logger();
    init_core();
    init_registry6();
    init_types3();
    init_registry6();
    init_backfill();
    init_recompute();
    init_workerMs();
    init_workerWs();
    init_workerEmployment();
    init_grievanceName();
    init_grievanceTimeline();
    init_tosAbsenceReminder();
    init_jobEvent();
    init_grievanceDeadlineReminder();
    init_employerMonthly();
    init_trustWmbStart();
    init_trustWmbRestart();
    init_trustWmbTerminate();
    init_accepted();
    init_asi_sign_in();
    init_ban();
    init_banFacility();
    init_banJobType();
    init_department();
    init_dnc();
    init_sitespecific_t631_interview();
    init_eba();
    init_hfe();
    init_hta_home_employer();
    init_primary_unavailable();
    init_singleshift();
    init_skill();
    init_status();
    init_ws();
    init_workerBanActive();
    init_workerBadgeFromNote();
    kindRegistered2 = false;
  }
});

// server/plugins/system/cron/plugins/denormBackfill.ts
var init_denormBackfill = __esm({
  "server/plugins/system/cron/plugins/denormBackfill.ts"() {
    "use strict";
    init_denorm();
    init_registry4();
    registerCronPlugin({
      metadata: {
        id: "denorm_backfill",
        name: "Denorm Backfill",
        description: "Hourly sweep that enqueues missing denorm rows as stale and deletes orphaned denorm rows across all denorm plugins.",
        singleton: true
      },
      defaultSchedule: "0 * * * *",
      // Hourly, on the hour
      defaultEnabled: true,
      async execute(context) {
        const summary = await backfillAllDenorm({ mode: context.mode });
        const enqueueVerb = context.mode === "live" ? "Enqueued" : "Would enqueue";
        const deleteVerb = context.mode === "live" ? "deleted" : "would delete";
        return {
          message: `${enqueueVerb} ${summary.totalEnqueued} stale denorm rows and ${deleteVerb} ${summary.totalDeleted} widow rows across ${summary.perPlugin.length} plugins`,
          metadata: {
            totalEnqueued: summary.totalEnqueued,
            totalDeleted: summary.totalDeleted,
            perPlugin: summary.perPlugin
          }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/denormStale.ts
var init_denormStale = __esm({
  "server/plugins/system/cron/plugins/denormStale.ts"() {
    "use strict";
    init_denorm();
    init_registry4();
    registerCronPlugin({
      metadata: {
        id: "denorm_stale",
        name: "Denorm Stale Recompute",
        description: "Hourly job that recomputes stale denorm rows and marks them ok across all denorm plugins.",
        singleton: true
      },
      defaultSchedule: "30 * * * *",
      // Hourly at :30 — deliberately offset from denorm_backfill (:00) so rows enqueued by the backfill sweep are recomputed within the same hour, not raced.
      defaultEnabled: true,
      async execute(context) {
        const summary = await recomputeStaleDenorm({ mode: context.mode });
        const verb = context.mode === "live" ? "Recomputed" : "Would recompute";
        return {
          message: `${verb} ${summary.totalRecomputed} stale denorm rows (${summary.totalErrored} errored) across ${summary.perPlugin.length} plugins`,
          metadata: {
            totalRecomputed: summary.totalRecomputed,
            totalErrored: summary.totalErrored,
            perPlugin: summary.perPlugin
          }
        };
      }
    });
  }
});

// server/services/ebs-emit.ts
function purgeAfterFor(dontSendAfter) {
  return new Date(dontSendAfter.getTime() + RETENTION_MS);
}
function purgeAfterFromNow(now = /* @__PURE__ */ new Date()) {
  return new Date(now.getTime() + RETENTION_MS);
}
function emitDenormEvent(row) {
  return eventBus.emitWithFailures(
    row.eventType,
    row.payload
  );
}
var RETENTION_DAYS2, RETENTION_MS;
var init_ebs_emit = __esm({
  "server/services/ebs-emit.ts"() {
    "use strict";
    init_event_bus();
    RETENTION_DAYS2 = 90;
    RETENTION_MS = RETENTION_DAYS2 * 24 * 60 * 60 * 1e3;
  }
});

// server/plugins/system/cron/plugins/ebsPump.ts
var BATCH_LIMIT;
var init_ebsPump = __esm({
  "server/plugins/system/cron/plugins/ebsPump.ts"() {
    "use strict";
    init_logger();
    init_core();
    init_denorm();
    init_storage();
    init_ebs_emit();
    init_registry4();
    BATCH_LIMIT = 1e3;
    registerCronPlugin({
      metadata: {
        id: "ebs_pump",
        name: "Scheduled Event Bus Pump",
        description: "Fires deferred (scheduled) event-bus events whose send time has arrived, expires those whose window lapsed, and purges old delivery records.",
        singleton: true
      },
      defaultSchedule: "0 * * * *",
      // Hourly, on the hour
      defaultEnabled: true,
      async execute(context) {
        const now = /* @__PURE__ */ new Date();
        if (context.mode === "test") {
          const due2 = await storage.ebs.getDue(BATCH_LIMIT, now);
          const expired2 = await storage.ebs.getExpiredUnfired(BATCH_LIMIT, now);
          return {
            message: `Would fire ${due2.length} due event(s), expire ${expired2.length}, and purge status records past their retention cutoff (${RETENTION_DAYS2}d after window close)`,
            metadata: { due: due2.length, expired: expired2.length }
          };
        }
        let sent = 0;
        let failed = 0;
        let skipped = 0;
        let invalidated = 0;
        const due = await storage.ebs.getDue(BATCH_LIMIT, now);
        for (const row of due) {
          const plugin2 = denormPluginRegistry.get(row.pluginId);
          if (!plugin2 || !isPluginComponentEnabledSync(plugin2.metadata)) {
            skipped++;
            continue;
          }
          if (plugin2.isScheduledEventLive) {
            let live;
            try {
              live = await plugin2.isScheduledEventLive(row.uniqueId);
            } catch (error) {
              skipped++;
              logger.error(`EBS event ${row.uniqueId} validity check failed`, {
                service: "ebs-pump",
                uniqueId: row.uniqueId,
                eventType: row.eventType,
                error: error instanceof Error ? error.message : String(error)
              });
              continue;
            }
            if (!live) {
              try {
                await storage.ebs.markStatus(
                  row.uniqueId,
                  "expired",
                  purgeAfterFor(row.dontSendAfter)
                );
                invalidated++;
              } catch (error) {
                logger.error(`Failed to mark EBS event ${row.uniqueId} expired (stale subject)`, {
                  service: "ebs-pump",
                  uniqueId: row.uniqueId,
                  error: error instanceof Error ? error.message : String(error)
                });
              }
              continue;
            }
          }
          const claimed = await storage.ebs.claimForDelivery(
            row.uniqueId,
            purgeAfterFor(row.dontSendAfter)
          );
          if (!claimed) {
            skipped++;
            continue;
          }
          try {
            const failures = await emitDenormEvent(row);
            sent++;
            if (failures.length > 0) {
              failed++;
              logger.warn(
                `EBS event ${row.uniqueId} emitted with ${failures.length} handler failure(s)`,
                { service: "ebs-pump", uniqueId: row.uniqueId, eventType: row.eventType }
              );
            }
          } catch (error) {
            failed++;
            logger.error(`EBS event ${row.uniqueId} failed to emit after claim`, {
              service: "ebs-pump",
              uniqueId: row.uniqueId,
              eventType: row.eventType,
              error: error instanceof Error ? error.message : String(error)
            });
          }
        }
        let expired = 0;
        const expiredRows = await storage.ebs.getExpiredUnfired(BATCH_LIMIT, now);
        for (const row of expiredRows) {
          logger.warn(`EBS event ${row.uniqueId} expired unfired`, {
            service: "ebs-pump",
            uniqueId: row.uniqueId,
            eventType: row.eventType,
            sendOn: row.sendOn,
            dontSendAfter: row.dontSendAfter
          });
          try {
            await storage.ebs.markStatus(
              row.uniqueId,
              "expired",
              purgeAfterFor(row.dontSendAfter)
            );
            expired++;
          } catch (error) {
            logger.error(`Failed to mark EBS event ${row.uniqueId} expired`, {
              service: "ebs-pump",
              uniqueId: row.uniqueId,
              error: error instanceof Error ? error.message : String(error)
            });
          }
        }
        const purged = await storage.ebs.purgeExpired(now);
        return {
          message: `Fired ${sent} event(s) (${failed} with handler failure(s), ${skipped} skipped/already-claimed, ${invalidated} invalidated as stale), expired ${expired}, purged ${purged} old status record(s)`,
          metadata: { sent, failed, skipped, invalidated, expired, purged }
        };
      }
    });
  }
});

// server/services/files/sweep.ts
function newResult(fileSystemId) {
  return {
    fileSystemId,
    markedMissing: 0,
    refreshed: 0,
    orphansRecorded: 0,
    orphansDeleted: 0,
    errors: 0,
    notes: []
  };
}
async function sweepRows(provider, opts, result) {
  let cursor;
  do {
    const page = await storage.files.listPage(
      { fileSystemId: result.fileSystemId },
      { cursor, limit: opts.pageSize }
    );
    cursor = page.cursor;
    for (const row of page.rows) {
      if (row.status === "pending_delete") continue;
      const stat = await provider.stat(row.storagePath);
      if (stat === null) {
        if (row.status !== "missing") {
          if (!opts.dryRun) {
            await storage.files.update(row.id, { status: "missing" });
          }
          result.markedMissing++;
        }
        continue;
      }
      if (row.status !== "live") continue;
      const updates = {};
      if (typeof stat.size === "number" && stat.size !== row.size) {
        updates.size = stat.size;
      }
      if (stat.mimeType && stat.mimeType !== row.mimeType) {
        updates.mimeType = stat.mimeType;
      }
      if (Object.keys(updates).length > 0) {
        if (!opts.dryRun) {
          await storage.files.update(row.id, updates);
        }
        result.refreshed++;
      }
    }
  } while (cursor);
}
async function sweepObjects(provider, opts, result) {
  let cursor;
  do {
    const page = await provider.list({ cursor, limit: opts.pageSize });
    cursor = page.cursor;
    for (const entry of page.entries) {
      const row = await storage.files.getByStoragePath(entry.path, result.fileSystemId);
      if (row) continue;
      result.orphansRecorded++;
      if (opts.dryRun) continue;
      await storage.files.create({
        fileName: entry.path.split("/").pop() || entry.path,
        storagePath: entry.path,
        size: entry.size,
        uploadedBy: SWEEP_ACTOR,
        entityType: ORPHAN_ENTITY_TYPE,
        fileSystemId: result.fileSystemId,
        status: "pending_delete",
        metadata: { recordedBySweepAt: (/* @__PURE__ */ new Date()).toISOString() }
      });
    }
  } while (cursor);
}
async function deleteConfirmedOrphans(provider, opts, result) {
  const cutoff = new Date(Date.now() - opts.graceDays * 24 * 60 * 60 * 1e3);
  let cursor;
  for (; ; ) {
    const page = await storage.files.listPage(
      { fileSystemId: result.fileSystemId, status: "pending_delete", uploadedBefore: cutoff },
      { cursor: opts.dryRun ? cursor : void 0, limit: opts.pageSize }
    );
    for (const row of page.rows) {
      if (opts.dryRun) {
        result.orphansDeleted++;
        continue;
      }
      try {
        await storage.files.delete(row.id);
        await provider.delete(row.storagePath);
        result.orphansDeleted++;
      } catch (error) {
        result.errors++;
        logger.warn(`Failed to delete confirmed orphan "${row.storagePath}"`, {
          service: SERVICE,
          fileSystemId: result.fileSystemId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
    if (opts.dryRun) {
      cursor = page.cursor;
      if (!cursor) break;
    } else if (page.rows.length === 0 || result.errors > 0) {
      break;
    }
  }
}
async function sweepFileSystem(fileSystemId, opts) {
  const result = newResult(fileSystemId);
  const provider = getFileSystemProvider(fileSystemId);
  try {
    await sweepRows(provider, opts, result);
  } catch (error) {
    result.skipped = `inaccessible during row sweep: ${error instanceof Error ? error.message : String(error)}`;
    logger.warn(`Sweep skipped filesystem "${fileSystemId}"`, {
      service: SERVICE,
      fileSystemId,
      reason: result.skipped
    });
    return result;
  }
  try {
    await sweepObjects(provider, opts, result);
  } catch (error) {
    if (error instanceof FileSystemOperationError && /does not support listing/i.test(error.message)) {
      result.notes.push("orphan detection skipped: provider does not support listing");
    } else {
      result.errors++;
      result.notes.push(
        `orphan detection aborted: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  if (opts.deleteOrphans) {
    await deleteConfirmedOrphans(provider, opts, result);
  } else {
    result.notes.push("orphan deletion disabled (deleteOrphans off)");
  }
  return result;
}
var SERVICE, SWEEP_ACTOR, ORPHAN_ENTITY_TYPE;
var init_sweep2 = __esm({
  "server/services/files/sweep.ts"() {
    "use strict";
    init_storage();
    init_logger();
    init_base();
    init_registry();
    SERVICE = "file-consistency-sweep";
    SWEEP_ACTOR = "system:file-sweep";
    ORPHAN_ENTITY_TYPE = "orphaned_file";
  }
});

// server/plugins/system/cron/plugins/fileConsistencySweep.ts
import { z as z11 } from "zod";
var settingsSchema8, DEFAULT_SETTINGS4, configSchema6;
var init_fileConsistencySweep = __esm({
  "server/plugins/system/cron/plugins/fileConsistencySweep.ts"() {
    "use strict";
    init_storage();
    init_logger();
    init_registry4();
    init_files();
    init_sweep2();
    settingsSchema8 = z11.object({
      /** Days a pending_delete orphan row must age before its object is deleted. */
      graceDays: z11.number().int().min(1).max(365).default(7),
      /** Master switch for the deletion phase; off = record orphans only. */
      deleteOrphans: z11.boolean().default(false)
    });
    DEFAULT_SETTINGS4 = settingsSchema8.parse({});
    configSchema6 = {
      type: "object",
      properties: {
        graceDays: {
          type: "integer",
          title: "Orphan grace period (days)",
          description: "An orphaned file is only deleted after its pending-delete record has aged at least this many days.",
          minimum: 1,
          maximum: 365,
          default: 7
        },
        deleteOrphans: {
          type: "boolean",
          title: "Delete confirmed orphans",
          description: "When off (default), the sweep only records orphaned files as pending-delete. Turn on to actually delete objects whose pending-delete record has passed the grace period.",
          default: false
        }
      }
    };
    registerCronPlugin({
      metadata: {
        id: "file-consistency-sweep",
        name: "File Consistency Sweep",
        description: "Reconciles the files table with each configured filesystem: marks rows whose file is gone as missing, records orphaned files for two-phase deletion, and refreshes stale size/mime type. Skips unconfigured or inaccessible filesystems.",
        singleton: true
      },
      defaultSchedule: "30 4 * * *",
      // Daily at 4:30 AM
      defaultEnabled: false,
      settingsSchema: settingsSchema8,
      configSchema: configSchema6,
      getDefaultSettings: () => DEFAULT_SETTINGS4,
      async execute(context) {
        const settings = settingsSchema8.parse({
          ...DEFAULT_SETTINGS4,
          ...context.settings
        });
        const dryRun = context.mode === "test";
        const configured = listFileSystemConfigs();
        const configuredIds = new Set(configured.map((c) => c.id));
        const dbIds = await storage.files.listDistinctFileSystemIds();
        const unconfigured = dbIds.filter((id) => !configuredIds.has(id));
        const results = [];
        for (const config of configured) {
          const result = await sweepFileSystem(config.id, {
            dryRun,
            deleteOrphans: settings.deleteOrphans,
            graceDays: settings.graceDays
          });
          results.push(result);
          logger.info(`Sweep finished for filesystem "${config.id}"`, {
            service: "file-consistency-sweep",
            ...result
          });
        }
        const totals = results.reduce(
          (acc, r) => ({
            markedMissing: acc.markedMissing + r.markedMissing,
            refreshed: acc.refreshed + r.refreshed,
            orphansRecorded: acc.orphansRecorded + r.orphansRecorded,
            orphansDeleted: acc.orphansDeleted + r.orphansDeleted,
            errors: acc.errors + r.errors
          }),
          { markedMissing: 0, refreshed: 0, orphansRecorded: 0, orphansDeleted: 0, errors: 0 }
        );
        const skippedInaccessible = results.filter((r) => r.skipped).map((r) => r.fileSystemId);
        const prefix = dryRun ? "[TEST] " : "";
        const parts = [
          `${totals.markedMissing} marked missing`,
          `${totals.orphansRecorded} orphans recorded`,
          `${totals.orphansDeleted} orphans deleted`,
          `${totals.refreshed} metadata refreshed`,
          `${totals.errors} errors`
        ];
        const skippedParts = [];
        if (unconfigured.length > 0) skippedParts.push(`unconfigured: ${unconfigured.join(", ")}`);
        if (skippedInaccessible.length > 0) skippedParts.push(`inaccessible: ${skippedInaccessible.join(", ")}`);
        return {
          message: `${prefix}Swept ${results.length} filesystem(s): ${parts.join(", ")}` + (skippedParts.length > 0 ? ` \u2014 skipped ${skippedParts.join("; ")}` : ""),
          metadata: {
            ...totals,
            skippedUnconfigured: unconfigured,
            skippedInaccessible,
            perFileSystem: results
          }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/sessionPrune.ts
var init_sessionPrune = __esm({
  "server/plugins/system/cron/plugins/sessionPrune.ts"() {
    "use strict";
    init_storage();
    init_registry4();
    registerCronPlugin({
      metadata: {
        id: "session-prune",
        name: "Session Prune",
        description: "Deletes expired login sessions from the sessions table",
        singleton: true
      },
      defaultSchedule: "*/15 * * * *",
      // Every 15 minutes (connect-pg-simple's default cadence)
      defaultEnabled: true,
      async execute(context) {
        const expiredSids = await storage.sessions.getExpiredSessionSids();
        if (context.mode === "test") {
          return {
            message: `Test mode: ${expiredSids.length} expired sessions would be deleted`,
            metadata: { expired: expiredSids.length }
          };
        }
        let deleted = 0;
        for (const sid of expiredSids) {
          if ((await storage.sessions.deleteExpiredSession(sid)).deleted) deleted++;
        }
        return {
          message: `Deleted ${deleted} expired sessions`,
          metadata: { deleted }
        };
      }
    });
  }
});

// server/services/entity-notes/cleanup.ts
async function deleteNotesByIds(ids) {
  const result = { deleted: 0, failed: [] };
  for (const id of ids) {
    try {
      const removed = await storage.entityNotes.delete(id);
      if (removed) {
        result.deleted++;
      } else {
        result.failed.push(id);
      }
    } catch (error) {
      result.failed.push(id);
      logger.warn("Failed to delete note during cleanup", {
        service: SERVICE_NAME2,
        noteId: id,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return result;
}
async function deleteNotesForRecord(contextId, entityId) {
  const notes = await storage.entityNotes.listByEntity(contextId, entityId);
  return deleteNotesByIds(notes.map((note) => note.id));
}
var SERVICE_NAME2;
var init_cleanup = __esm({
  "server/services/entity-notes/cleanup.ts"() {
    "use strict";
    init_storage();
    init_logger();
    SERVICE_NAME2 = "entity-notes-cleanup";
  }
});

// server/plugins/system/cron/plugins/entityNotesOrphanSweep.ts
var BATCH_LIMIT2;
var init_entityNotesOrphanSweep = __esm({
  "server/plugins/system/cron/plugins/entityNotesOrphanSweep.ts"() {
    "use strict";
    init_storage();
    init_registry3();
    init_cleanup();
    init_entity_notes_context_tables();
    init_registry4();
    BATCH_LIMIT2 = 500;
    registerCronPlugin({
      metadata: {
        id: "entity_notes_orphan_sweep",
        name: "Entity Notes Orphan Sweep",
        description: "Daily sweep that deletes notes whose parent record (worker, employer, trust provider, \u2026) no longer exists.",
        singleton: true
      },
      defaultSchedule: "45 3 * * *",
      // Daily at 03:45
      defaultEnabled: true,
      async execute(context) {
        const perContext = [];
        const skipped = [];
        let totalDeleted = 0;
        let totalFound = 0;
        let totalFailed = 0;
        for (const noteContext of listEntityNoteContexts()) {
          if (!isNoteContextAvailable(noteContext.id)) {
            skipped.push(noteContext.id);
            continue;
          }
          const orphanIds = await storage.entityNotes.findOrphanIds(noteContext.id, BATCH_LIMIT2);
          totalFound += orphanIds.length;
          let deleted = 0;
          let failed = 0;
          if (context.mode === "live" && orphanIds.length > 0) {
            const result = await deleteNotesByIds(orphanIds);
            deleted = result.deleted;
            failed = result.failed.length;
            totalDeleted += deleted;
            totalFailed += failed;
          }
          perContext.push({ contextId: noteContext.id, orphans: orphanIds.length, deleted, failed });
        }
        const verb = context.mode === "live" ? "Deleted" : "Would delete";
        const count = context.mode === "live" ? totalDeleted : totalFound;
        const skipNote = skipped.length > 0 ? `; skipped ${skipped.join(", ")} (feature not enabled)` : "";
        const failNote = totalFailed > 0 ? `; ${totalFailed} could not be deleted` : "";
        return {
          message: `${verb} ${count} orphaned note${count === 1 ? "" : "s"} across ${perContext.length} record type${perContext.length === 1 ? "" : "s"}${failNote}${skipNote}`,
          metadata: { totalFound, totalDeleted, totalFailed, perContext, skipped }
        };
      }
    });
  }
});

// server/services/entity-files/cleanup.ts
async function deleteAttachments(contextId, refs) {
  const result = { deleted: 0, failed: [] };
  for (const ref of refs) {
    try {
      const removed = await storage.entityFiles.deleteWithFile(contextId, ref.entityId, ref.id);
      if (removed) {
        result.deleted++;
      } else {
        result.failed.push(ref.id);
      }
    } catch (error) {
      result.failed.push(ref.id);
      logger.warn("Failed to delete file attachment during cleanup", {
        service: SERVICE_NAME3,
        contextId,
        entityId: ref.entityId,
        attachmentId: ref.id,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  return result;
}
async function deleteFilesForRecord(contextId, entityId) {
  const attachments = await storage.entityFiles.list(contextId, entityId);
  return deleteAttachments(
    contextId,
    attachments.map((attachment) => ({ id: attachment.id, entityId: attachment.entityId }))
  );
}
var SERVICE_NAME3;
var init_cleanup2 = __esm({
  "server/services/entity-files/cleanup.ts"() {
    "use strict";
    init_storage();
    init_logger();
    SERVICE_NAME3 = "entity-files-cleanup";
  }
});

// server/plugins/system/cron/plugins/entityFilesOrphanSweep.ts
var BATCH_LIMIT3;
var init_entityFilesOrphanSweep = __esm({
  "server/plugins/system/cron/plugins/entityFilesOrphanSweep.ts"() {
    "use strict";
    init_storage();
    init_registry2();
    init_cleanup2();
    init_entity_files_context_tables();
    init_registry4();
    BATCH_LIMIT3 = 500;
    registerCronPlugin({
      metadata: {
        id: "entity_files_orphan_sweep",
        name: "Entity Files Orphan Sweep",
        description: "Daily sweep that deletes file attachments whose parent record (worker, employer, trust provider, \u2026) no longer exists, including their stored bytes.",
        singleton: true
      },
      defaultSchedule: "50 3 * * *",
      // Daily at 03:50, just after the notes sweep
      defaultEnabled: true,
      async execute(context) {
        const perContext = [];
        const skipped = [];
        let totalDeleted = 0;
        let totalFound = 0;
        let totalFailed = 0;
        for (const fileContext of listEntityFileContexts()) {
          if (!isFileContextAvailable(fileContext.id)) {
            skipped.push(fileContext.id);
            continue;
          }
          const orphans = await storage.entityFiles.findOrphans(fileContext.id, BATCH_LIMIT3);
          totalFound += orphans.length;
          let deleted = 0;
          let failed = 0;
          if (context.mode === "live" && orphans.length > 0) {
            const result = await deleteAttachments(fileContext.id, orphans);
            deleted = result.deleted;
            failed = result.failed.length;
            totalDeleted += deleted;
            totalFailed += failed;
          }
          perContext.push({ contextId: fileContext.id, orphans: orphans.length, deleted, failed });
        }
        const verb = context.mode === "live" ? "Deleted" : "Would delete";
        const count = context.mode === "live" ? totalDeleted : totalFound;
        const skipNote = skipped.length > 0 ? `; skipped ${skipped.join(", ")} (feature not enabled)` : "";
        const failNote = totalFailed > 0 ? `; ${totalFailed} could not be deleted` : "";
        return {
          message: `${verb} ${count} orphaned file attachment${count === 1 ? "" : "s"} across ${perContext.length} record type${perContext.length === 1 ? "" : "s"}${failNote}${skipNote}`,
          metadata: { totalFound, totalDeleted, totalFailed, perContext, skipped }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/entityMetadataOrphanSweep.ts
var BATCH_LIMIT4;
var init_entityMetadataOrphanSweep = __esm({
  "server/plugins/system/cron/plugins/entityMetadataOrphanSweep.ts"() {
    "use strict";
    init_entity_metadata();
    init_registry4();
    BATCH_LIMIT4 = 500;
    registerCronPlugin({
      metadata: {
        id: "entity_metadata_orphan_sweep",
        name: "Entity Metadata Orphan Sweep",
        description: "Daily sweep that removes record provenance rows (created/modified stamps) whose record no longer exists, skipping any table it cannot check safely.",
        singleton: true
      },
      defaultSchedule: "55 3 * * *",
      // Daily at 03:55, just after the files sweep
      defaultEnabled: true,
      async execute(context) {
        const perContext = [];
        const skipped = [];
        let totalFound = 0;
        let totalRemoved = 0;
        for (const contextId of await entityMetadataStorage.listContexts()) {
          const verdict = await entityMetadataStorage.checkContext(contextId);
          if (!verdict.sweepable) {
            skipped.push({ contextId, reason: verdict.reason });
            continue;
          }
          const orphans = await entityMetadataStorage.findOrphans(contextId, BATCH_LIMIT4);
          totalFound += orphans.length;
          let removed = 0;
          if (context.mode === "live" && orphans.length > 0) {
            removed = await entityMetadataStorage.removeOrphans(contextId, orphans);
            totalRemoved += removed;
          }
          perContext.push({ contextId, orphans: orphans.length, removed });
        }
        const verb = context.mode === "live" ? "Removed" : "Would remove";
        const count = context.mode === "live" ? totalRemoved : totalFound;
        const skipNote = skipped.length > 0 ? `; skipped ${skipped.map((s) => `${s.contextId} (${s.reason})`).join(", ")}` : "";
        return {
          message: `${verb} ${count} orphaned provenance row${count === 1 ? "" : "s"} across ${perContext.length} context${perContext.length === 1 ? "" : "s"}${skipNote}`,
          metadata: { totalFound, totalRemoved, perContext, skipped }
        };
      }
    });
  }
});

// server/plugins/system/cron/plugins/wcCacheSweep.ts
var init_wcCacheSweep = __esm({
  "server/plugins/system/cron/plugins/wcCacheSweep.ts"() {
    "use strict";
    init_storage();
    init_webclient();
    init_registry4();
    registerCronPlugin({
      metadata: {
        id: "wc-cache-sweep",
        name: "Web Client Cache Sweep",
        description: "Deletes cached third-party responses past the window their request type declares",
        singleton: true
      },
      defaultSchedule: "35 3 * * *",
      // Nightly, off the hour
      defaultEnabled: true,
      async execute(context) {
        const now = Date.now();
        const behaviors = listWcRequests();
        const expiries = [];
        const seen = /* @__PURE__ */ new Set();
        for (const behavior of behaviors) {
          if (seen.has(behavior.requestType)) continue;
          seen.add(behavior.requestType);
          const durations = await resolveWcCacheDurations(behavior.requestType);
          if (!durations) continue;
          expiries.push({
            requestType: behavior.requestType,
            successOlderThan: new Date(now - durations.freshFor),
            failureOlderThan: new Date(now - durations.failureRememberedFor)
          });
        }
        const known = new Set(expiries.map((e) => e.requestType));
        const present = await storage.wcCache.listRequestTypes();
        const unregistered = present.filter((p) => !known.has(p.requestType));
        if (context.mode === "test") {
          const expired = await storage.wcCache.countExpired(expiries);
          return {
            message: `Test mode: ${expired} expired web client cache entries would be deleted`,
            metadata: {
              expired,
              requestTypes: expiries.length,
              unregisteredRequestTypes: unregistered.length
            }
          };
        }
        const deleted = await storage.wcCache.purgeExpired(expiries);
        return {
          message: `Deleted ${deleted} expired web client cache entries`,
          metadata: {
            deleted,
            requestTypes: expiries.length,
            unregisteredRequestTypes: unregistered.length,
            ...unregistered.length ? { unregistered: unregistered.map((u) => `${u.service}:${u.requestType}`) } : {}
          }
        };
      }
    });
  }
});

// server/plugins/system/cron/tick.ts
function minutesSinceLocalMidnight(at) {
  return at.getHours() * 60 + at.getMinutes();
}
function tickSlotKey(at, periodMinutes) {
  const index = Math.floor(minutesSinceLocalMidnight(at) / periodMinutes);
  return `${dateToYmd(at)}:${index}`;
}
function tickSlotStart(at, periodMinutes) {
  const index = Math.floor(minutesSinceLocalMidnight(at) / periodMinutes);
  const start = new Date(at);
  start.setHours(0, 0, 0, 0);
  start.setMinutes(index * periodMinutes);
  return start;
}
function ticksDue(now, lastRunAt) {
  const due = [];
  for (const spec of TICK_PERIODS) {
    if (lastRunAt && tickSlotKey(lastRunAt, spec.minutes) === tickSlotKey(now, spec.minutes)) {
      continue;
    }
    due.push({ spec, slotStartedAt: tickSlotStart(now, spec.minutes) });
  }
  return due;
}
var TICK_PERIODS;
var init_tick = __esm({
  "server/plugins/system/cron/tick.ts"() {
    "use strict";
    init_date();
    init_event_bus();
    TICK_PERIODS = [
      { period: "10m", event: "cron.tick.10m" /* CRON_TICK_10M */, minutes: 10 },
      { period: "1h", event: "cron.tick.1h" /* CRON_TICK_1H */, minutes: 60 },
      { period: "2h", event: "cron.tick.2h" /* CRON_TICK_2H */, minutes: 120 },
      { period: "4h", event: "cron.tick.4h" /* CRON_TICK_4H */, minutes: 240 },
      { period: "8h", event: "cron.tick.8h" /* CRON_TICK_8H */, minutes: 480 },
      { period: "day", event: "cron.tick.day" /* CRON_TICK_DAY */, minutes: 1440 }
    ];
  }
});

// server/plugins/system/cron/plugins/cronTickEmitter.ts
var JOB_ID;
var init_cronTickEmitter = __esm({
  "server/plugins/system/cron/plugins/cronTickEmitter.ts"() {
    "use strict";
    init_storage();
    init_event_bus();
    init_registry4();
    init_tick();
    JOB_ID = "cron-tick-emitter";
    registerCronPlugin({
      metadata: {
        id: JOB_ID,
        name: "Cron Tick Emitter",
        description: "Emits the periodic tick events (ten minute, hourly, two hour, four hour, eight hour, daily) that other plugins subscribe to instead of running a cron job of their own. Other features depend on this job: disabling it stops all of them.",
        singleton: true
      },
      // The emitter's own cadence is the finest period it can emit. A coarser
      // schedule delays every tick; a finer one only adds runs that emit nothing,
      // since dueness is decided from the wall clock rather than from the schedule.
      defaultSchedule: "*/10 * * * *",
      defaultEnabled: true,
      async execute(context) {
        const now = /* @__PURE__ */ new Date();
        const previous = await storage.jobRuns.getLastSuccessfulLiveRun(context.configurationId);
        const lastRunAt = previous?.startedAt ?? null;
        const due = ticksDue(now, lastRunAt);
        const periods = due.map((tick) => tick.spec.period);
        if (context.mode === "test") {
          return {
            message: due.length ? `Test mode: would emit ${due.length} tick(s): ${periods.join(", ")}` : "Test mode: no tick is due",
            metadata: {
              wouldEmit: periods,
              since: lastRunAt?.toISOString() ?? null
            }
          };
        }
        const emitted = [];
        const failures = [];
        for (const tick of due) {
          const handlerFailures = await eventBus.emitWithFailures(tick.spec.event, {
            period: tick.spec.period,
            slotStartedAt: tick.slotStartedAt.toISOString()
          });
          emitted.push(tick.spec.period);
          for (const failure of handlerFailures) {
            failures.push({
              period: tick.spec.period,
              handler: failure.handlerName,
              message: failure.message
            });
          }
        }
        const summary = emitted.length ? `Emitted ${emitted.length} tick(s): ${emitted.join(", ")}` : "No tick due";
        return {
          message: failures.length ? `${summary}; ${failures.length} subscriber(s) failed` : summary,
          metadata: {
            emitted,
            since: lastRunAt?.toISOString() ?? null,
            ...failures.length ? { failures } : {}
          }
        };
      }
    });
  }
});

// server/plugins/system/cron/index.ts
import { z as z12 } from "zod";
function registerCronKind() {
  if (kindRegistered3) return;
  registerPluginKind({
    kind: "cron",
    registry: cronPluginRegistry,
    label: "Cron Jobs",
    description: "Scheduled background jobs that run on a cron expression (for example nightly cleanups and periodic syncs).",
    // Managing scheduled jobs is admin-only infrastructure, mirroring the
    // legacy /api/cron-jobs routes which were all gated on the admin policy.
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.id.localeCompare(b.id),
    // Validate a config's editable `data` payload against the plugin's own JSON
    // schema (when it declares one) when the generic admin Edit modal saves.
    // The cron envelope keeps `schedule`/`enabled` as first-class fields outside
    // `data`, so there is nothing to strip before validating — `config` here is
    // exactly the per-job settings object.
    validateConfig: async (plugin2, config) => {
      if (!plugin2.configSchema) return { valid: true };
      const { validateAgainstSchema } = await import("./json-schema-validator-3OCVYHDP.js");
      const result = validateAgainstSchema(
        plugin2.configSchema,
        config ?? {}
      );
      return { valid: result.valid, errors: result.errors };
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "cron",
    configSchema: z12.object({
      ...baseConfigSchemaShape,
      schedule: z12.string().min(1, "schedule is required")
    }),
    searchParamsSchema: z12.object({
      ...baseSearchSchemaShape,
      schedule: z12.string().optional()
    }),
    toRows: (input) => ({
      base: {
        pluginKind: "cron",
        pluginId: input.pluginId,
        enabled: input.enabled,
        name: input.name,
        ordering: input.ordering,
        data: input.data
      },
      subsidiary: {
        schedule: input.schedule
      }
    }),
    envelopeFields: [
      {
        name: "schedule",
        label: "Schedule",
        type: "string",
        required: true,
        filterable: false
      }
    ],
    // Cron plugins are singletons, so the boot-time seeder needs a default flat
    // config to insert when a plugin has no row yet. Pull the schedule and
    // enabled defaults off the plugin definition.
    seedDefault: (plugin2) => {
      const p = plugin2;
      return {
        pluginId: p.metadata.id,
        name: p.metadata.name,
        enabled: p.defaultEnabled,
        ordering: 0,
        data: {},
        schedule: p.defaultSchedule
      };
    }
  });
  kindRegistered3 = true;
}
function initializeCronPluginSystem() {
  registerCronKind();
  logger.info("Cron plugins registered", {
    service: "cron-plugins",
    plugins: cronPluginRegistry.listIds()
  });
}
var kindRegistered3;
var init_cron = __esm({
  "server/plugins/system/cron/index.ts"() {
    "use strict";
    init_logger();
    init_core();
    init_registry4();
    init_types();
    init_registry4();
    init_dataRetention();
    init_processWmbBatch();
    init_workerCertificationActiveScan();
    init_logCleanup();
    init_memberStatusScan();
    init_dispatchJobPoll();
    init_bulkDeliver();
    init_t631DispatchJobGroupFetch();
    init_t631FacilityFetch();
    init_t631TosFetch();
    init_t631WorkerFetch();
    init_gbhetPensionSlaReconcile();
    init_gbhetPensionSharesReconcile();
    init_denormBackfill();
    init_denormStale();
    init_ebsPump();
    init_fileConsistencySweep();
    init_sessionPrune();
    init_entityNotesOrphanSweep();
    init_entityFilesOrphanSweep();
    init_entityMetadataOrphanSweep();
    init_wcCacheSweep();
    init_cronTickEmitter();
    kindRegistered3 = false;
  }
});

// server/services/resource-lease.ts
import { randomUUID } from "node:crypto";
var LEASE_PROBE_MS, ResourceLease;
var init_resource_lease = __esm({
  "server/services/resource-lease.ts"() {
    "use strict";
    init_boot_identity();
    init_semaphores();
    LEASE_PROBE_MS = 5e3;
    ResourceLease = class _ResourceLease {
      constructor(identity, store, requestStarted) {
        this.identity = identity;
        this.store = store;
        this.closed = false;
        this.lost = new Promise((_, reject) => {
          this.rejectLoss = reject;
        });
        this.validUntil = requestStarted + SEMAPHORE_LEASE_MS;
        void this.lost.catch(() => {
        });
        this.schedule();
      }
      static async acquireKey(key, store = semaphoreStorage) {
        const identity = { key, owner: getBootIdentity().bootId, token: randomUUID() };
        const started = performance.now();
        if (!await store.claim(identity)) return null;
        const lock = new _ResourceLease(identity, store, started);
        lock.assertOwned();
        return lock;
      }
      assertOwned() {
        if (this.closed || performance.now() >= this.validUntil) {
          this.lose();
          throw new SemaphoreLost();
        }
      }
      async whileOwned(work) {
        this.assertOwned();
        try {
          const result = await this.store.guarded(this.identity, async (client) => {
            this.assertOwned();
            const result2 = await work(client);
            this.assertOwned();
            return result2;
          });
          this.assertOwned();
          return result;
        } catch (error) {
          this.lose();
          throw error;
        }
      }
      /** The caller owns the business transaction, maintenance policy and commit. */
      async inTransaction(work) {
        this.assertOwned();
        try {
          return await guardSemaphoreTransaction(this.identity, () => this.assertOwned(), work);
        } catch (error) {
          if (error instanceof SemaphoreLost) this.lose();
          throw error;
        }
      }
      lose() {
        if (this.closed) return;
        this.closed = true;
        if (this.timer) clearTimeout(this.timer);
        this.rejectLoss(new SemaphoreLost());
      }
      schedule() {
        this.timer = setTimeout(() => {
          void this.renew();
        }, LEASE_PROBE_MS);
        this.timer.unref();
      }
      async renew() {
        try {
          this.assertOwned();
          const started = performance.now();
          const previousDeadline = this.validUntil;
          const renewed = await this.store.renew(this.identity);
          if (this.closed) return;
          if (!renewed || performance.now() >= previousDeadline) throw new SemaphoreLost();
          this.validUntil = started + SEMAPHORE_LEASE_MS;
          this.assertOwned();
          this.schedule();
        } catch {
          this.lose();
        }
      }
      async close() {
        if (this.closed) return;
        this.closed = true;
        if (this.timer) clearTimeout(this.timer);
        await this.store.release(this.identity).catch(() => {
        });
      }
    };
  }
});

// server/cron/execution-lock.ts
var cronExecutionKey, CronExecutionLock;
var init_execution_lock = __esm({
  "server/cron/execution-lock.ts"() {
    "use strict";
    init_resource_lease();
    init_semaphores();
    init_semaphores();
    cronExecutionKey = (pluginId) => `cron:execution:${pluginId}`;
    CronExecutionLock = {
      acquire: (pluginId, store = semaphoreStorage) => ResourceLease.acquireKey(cronExecutionKey(pluginId), store),
      acquireKey: (key, store = semaphoreStorage) => ResourceLease.acquireKey(key, store)
    };
  }
});

// server/cron/ownership.ts
var CRON_RETRY_MIN_MS, CRON_RETRY_MAX_MS, CronOwnership;
var init_ownership = __esm({
  "server/cron/ownership.ts"() {
    "use strict";
    init_execution_lock();
    CRON_RETRY_MIN_MS = 5e3;
    CRON_RETRY_MAX_MS = 1e4;
    CronOwnership = class {
      constructor(options) {
        this.options = options;
        this.active = false;
        this.generation = 0;
        this.attempting = false;
      }
      get token() {
        return this.owns(this.generation) ? this.generation : void 0;
      }
      owns(token) {
        if (!this.active || !this.owner || token !== this.generation) return false;
        try {
          this.owner.assertOwned();
          return true;
        } catch {
          this.withdraw(this.owner);
          return false;
        }
      }
      start() {
        if (this.active) return;
        this.active = true;
        this.generation++;
        void this.attempt();
      }
      async stop() {
        this.active = false;
        this.generation++;
        if (this.timer) clearTimeout(this.timer);
        this.timer = void 0;
        const owner = this.owner;
        this.owner = void 0;
        this.options.lost();
        await owner?.close();
        this.state = void 0;
      }
      retry() {
        if (!this.active || this.owner || this.timer) return;
        this.timer = setTimeout(() => {
          this.timer = void 0;
          void this.attempt();
        }, CRON_RETRY_MIN_MS + Math.random() * (CRON_RETRY_MAX_MS - CRON_RETRY_MIN_MS));
        this.timer.unref();
      }
      report(event, error) {
        if (event !== this.state) this.options.report(event, error);
        this.state = event;
      }
      withdraw(owner, error) {
        if (this.owner !== owner) return;
        this.owner = void 0;
        this.generation++;
        this.options.lost();
        void owner.close();
        this.report("lost", error);
        this.retry();
      }
      async attempt() {
        if (!this.active || this.owner || this.attempting) return;
        this.attempting = true;
        const generation = this.generation;
        try {
          const owner = await (this.options.acquire?.() ?? CronExecutionLock.acquireKey("cron:scheduler"));
          if (!this.active || generation !== this.generation) {
            await owner?.close();
            return;
          }
          if (!owner) {
            this.report("standby");
            return;
          }
          owner.assertOwned();
          this.owner = owner;
          const token = ++this.generation;
          void owner.lost.catch((error) => this.withdraw(owner, error));
          this.report("acquired");
          void this.options.acquired(token).catch((error) => this.withdraw(owner, error));
        } catch (error) {
          if (this.active && generation === this.generation) this.report("error", error);
        } finally {
          this.attempting = false;
          this.retry();
        }
      }
    };
  }
});

// server/cron/scheduler.ts
import * as cron from "node-cron";
var CronScheduler, cronScheduler;
var init_scheduler = __esm({
  "server/cron/scheduler.ts"() {
    init_storage();
    init_logger();
    init_cron();
    init_components();
    init_configuration_revisions();
    init_maintenance_flag();
    init_ownership();
    init_execution_lock();
    CronScheduler = class {
      constructor() {
        this.scheduledJobs = /* @__PURE__ */ new Map();
        this.isRunning = false;
        this.ownsWork = false;
        this.snapshotGeneration = 0;
        this.scheduleWarnings = [];
        this.ownership = new CronOwnership({
          acquired: async (token) => {
            if (this.ownership.owns(token)) await this.loadAndScheduleJobs(token);
          },
          lost: () => this.clearSchedules(),
          report: (event, error) => {
            const message = {
              acquired: "Cron scheduler ownership acquired",
              standby: "Cron scheduler on standby; another process owns scheduling",
              lost: "Cron scheduler ownership lost; automatic scheduling stopped",
              error: "Cron scheduler ownership unavailable; will retry"
            }[event];
            const meta = { service: "cron-scheduler", ...error ? { error: error instanceof Error ? error.message : String(error) } : {} };
            if (event === "lost" || event === "error") logger.warn(message, meta);
            else logger.info(message, meta);
          }
        });
      }
      setOwnership(ownsWork) {
        this.ownsWork = ownsWork;
        if (!ownsWork) void this.stop();
      }
      isStarted() {
        return this.isRunning;
      }
      invalidateSnapshot() {
        this.snapshotGeneration++;
      }
      getScheduleSummary() {
        if (this.isRunning && this.ownership.token === void 0) {
          return "Cron scheduler on standby; waiting for database-backed ownership. No jobs scheduled here.";
        }
        const count = this.scheduledJobs.size;
        return `${count} job${count === 1 ? "" : "s"} scheduled.` + (this.scheduleWarnings.length ? ` Skipped jobs: ${this.scheduleWarnings.join("; ")}.` : "");
      }
      async start() {
        if (!this.ownsWork) return;
        if (this.isRunning) {
          logger.warn("Cron scheduler is already running", { service: "cron-scheduler" });
          return;
        }
        logger.info("Starting cron scheduler", { service: "cron-scheduler" });
        this.isRunning = true;
        this.ownership.start();
      }
      async stop() {
        this.isRunning = false;
        await this.ownership.stop();
      }
      clearSchedules() {
        this.invalidateSnapshot();
        for (const { task } of this.scheduledJobs.values()) task.destroy();
        this.scheduledJobs.clear();
        this.scheduleWarnings = [];
      }
      async reload() {
        if (!this.ownsWork || !this.isRunning) return;
        const token = this.ownership.token;
        if (token === void 0) return;
        logger.info("Reloading cron scheduler", { service: "cron-scheduler" });
        this.invalidateSnapshot();
        await this.loadAndScheduleJobs(token);
      }
      async loadAndScheduleJobs(token) {
        if (this.reloadFlight?.token === token) return this.reloadFlight.promise;
        const work = (async () => {
          while (this.isRunning && this.ownership.owns(token)) {
            const generation = this.snapshotGeneration;
            const envelopes = await readConfigurationSnapshot(() => storage.pluginConfigs.search("cron", { enabled: true }));
            if (!this.isRunning || !this.ownership.owns(token)) return;
            if (generation !== this.snapshotGeneration) continue;
            const next = /* @__PURE__ */ new Map();
            const warnings = [];
            for (const envelope of envelopes) {
              const job = this.toScheduledJob(envelope);
              try {
                const task = this.scheduleJob(job, warnings, token);
                if (task) next.set(job.configurationId, { job, task });
              } catch (error) {
                const message = `${job.name}: ${error instanceof Error ? error.message : String(error)}`;
                warnings.push(message);
                logger.error("Failed to schedule cron job; skipping it", {
                  service: "cron-scheduler",
                  jobName: job.name,
                  message
                });
              }
            }
            for (const { task } of this.scheduledJobs.values()) task.destroy();
            this.scheduledJobs = next;
            for (const [id, { job, task }] of next) {
              try {
                task.start();
              } catch (error) {
                task.destroy();
                next.delete(id);
                warnings.push(`${job.name}: ${error instanceof Error ? error.message : String(error)}`);
                logger.error("Failed to start scheduled cron job; skipping it", {
                  service: "cron-scheduler",
                  jobName: job.name
                });
              }
            }
            this.scheduleWarnings = warnings;
            return;
          }
        })();
        const flight = { token, promise: work };
        this.reloadFlight = flight;
        try {
          await work;
        } finally {
          if (this.reloadFlight === flight) this.reloadFlight = void 0;
        }
      }
      /** Project a plugin-config envelope into the scheduler's normalized job shape. */
      toScheduledJob(envelope) {
        const subsidiary = envelope.subsidiary;
        return {
          configurationId: envelope.config.id,
          name: envelope.config.pluginId,
          schedule: subsidiary?.schedule ?? "",
          enabled: envelope.config.enabled,
          settings: envelope.config.data ?? {}
        };
      }
      scheduleJob(job, warnings, token) {
        if (!cronPluginRegistry.has(job.name)) {
          warnings.push(`${job.name}: no registered plugin`);
          logger.warn(`No plugin registered for job: ${job.name}`, {
            service: "cron-scheduler",
            jobName: job.name
          });
          return;
        }
        if (!cron.validate(job.schedule)) {
          warnings.push(`${job.name}: invalid cron expression`);
          logger.error("Invalid cron expression; skipping job", {
            service: "cron-scheduler",
            jobName: job.name,
            schedule: job.schedule
          });
          return;
        }
        const task = cron.createTask(
          job.schedule,
          async () => {
            const authorized = () => this.isRunning && this.ownership.owns(token) && this.scheduledJobs.get(job.configurationId)?.task === task && !isMaintenanceActive();
            if (!authorized()) return;
            await this.executeJob(job, false, void 0, "live", authorized);
          }
        );
        logger.info(`Scheduled job: ${job.name}`, {
          service: "cron-scheduler",
          jobName: job.name,
          schedule: job.schedule
        });
        return task;
      }
      async executeJob(job, isManual, triggeredBy, mode = "live", authorized = () => true) {
        const startedAt = /* @__PURE__ */ new Date();
        const runDetails = {
          configurationId: job.configurationId,
          pluginKind: "cron",
          pluginId: job.name,
          operation: "execute",
          mode,
          triggeredBy: triggeredBy || null
        };
        let executionLock = null;
        let runId;
        try {
          executionLock = await CronExecutionLock.acquire(job.name);
          const run = executionLock ? await executionLock.whileOwned(async (owner) => {
            const admitted = await storage.jobRuns.create({ ...runDetails, status: "running" }, owner);
            runId = admitted.id;
            return admitted;
          }) : await storage.jobRuns.create({
            ...runDetails,
            status: "skipped",
            completedAt: /* @__PURE__ */ new Date(),
            output: JSON.stringify({ message: "Skipped: job already running." })
          });
          runId = run.id;
          if (!executionLock) {
            logger.info(`Job skipped: ${job.name} already running`, { service: "cron-scheduler", jobName: job.name, runId });
            return runId;
          }
          logger.info(`Starting job execution: ${job.name}`, {
            service: "cron-scheduler",
            jobName: job.name,
            runId,
            isManual,
            triggeredBy,
            mode
          });
          const skipLostOwnership = async () => {
            if (isManual || authorized()) return false;
            await executionLock.whileOwned((owner) => storage.jobRuns.update(run.id, {
              status: "skipped",
              completedAt: /* @__PURE__ */ new Date(),
              output: JSON.stringify({ message: "Skipped: automatic scheduling authority changed before execution." })
            }, owner));
            return true;
          };
          if (!isManual && !authorized()) {
            await skipLostOwnership();
            return runId;
          }
          const plugin2 = cronPluginRegistry.get(job.name);
          const requiredComponent = plugin2?.metadata.requiredComponent;
          if (requiredComponent) {
            const enabledComponents = await getEnabledComponentIds();
            if (!enabledComponents.includes(requiredComponent)) {
              const skipMessage = `Skipped: required component '${requiredComponent}' is disabled`;
              logger.info(`Job skipped due to disabled component: ${job.name}`, {
                service: "cron-scheduler",
                jobName: job.name,
                runId,
                requiredComponent
              });
              await executionLock.whileOwned((owner) => storage.jobRuns.update(run.id, {
                status: "skipped",
                completedAt: /* @__PURE__ */ new Date(),
                output: JSON.stringify({ message: skipMessage, requiredComponent })
              }, owner));
              return runId;
            }
          }
          const defaultSettings = plugin2?.getDefaultSettings?.() ?? {};
          const mergedSettings = { ...defaultSettings, ...job.settings };
          if (isMaintenanceActive()) throw new Error("Cron execution refused: maintenance mode is active.");
          executionLock.assertOwned();
          if (!isManual && !authorized()) {
            await skipLostOwnership();
            return runId;
          }
          const lock = executionLock;
          await lock.whileOwned((owner) => storage.jobRuns.interruptAbandonedCronRuns(job.name, run.id, owner));
          lock.assertOwned();
          if (!isManual && !authorized()) {
            await skipLostOwnership();
            return runId;
          }
          const summary = await Promise.race([executeCronPlugin(job.name, {
            configurationId: job.configurationId,
            jobId: job.name,
            jobName: job.name,
            triggeredBy,
            isManual,
            mode,
            settings: mergedSettings,
            execution: {
              assertOwned: () => lock.assertOwned(),
              inTransaction: (work) => lock.inTransaction(async () => {
                const current = await storage.jobRuns.getById(run.id);
                if (current?.status !== "running") throw new SemaphoreLost();
                return work();
              })
            }
          }, () => lock.assertOwned()), lock.lost]);
          lock.assertOwned();
          const executionTimeMs = Date.now() - startedAt.getTime();
          const outputData = {
            executionTimeMs,
            executionTimeSec: (executionTimeMs / 1e3).toFixed(2),
            summary
          };
          await lock.whileOwned((owner) => storage.jobRuns.update(run.id, {
            status: "success",
            completedAt: /* @__PURE__ */ new Date(),
            output: JSON.stringify(outputData)
          }, owner));
          lock.assertOwned();
          logger.info(`Job completed successfully: ${job.name}`, {
            service: "cron-scheduler",
            jobName: job.name,
            runId,
            duration: executionTimeMs,
            summary
          });
          return runId;
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          const failure = {
            status: error instanceof SemaphoreLost ? "interrupted" : "error",
            completedAt: /* @__PURE__ */ new Date(),
            error: errorMessage
          };
          let interrupted = error instanceof SemaphoreLost;
          if (runId) {
            const id = runId;
            if (!interrupted && executionLock) {
              try {
                await executionLock.whileOwned((owner) => storage.jobRuns.update(id, failure, owner));
              } catch {
                interrupted = true;
              }
            }
            if (interrupted) await storage.jobRuns.interruptIfRunning(id, new SemaphoreLost().message);
          } else {
            const run = await storage.jobRuns.create({ ...runDetails, ...failure });
            runId = run.id;
          }
          logger.error(`Job failed: ${job.name}`, {
            service: "cron-scheduler",
            jobName: job.name,
            runId,
            error: errorMessage,
            duration: Date.now() - startedAt.getTime()
          });
          if (isManual && interrupted) return runId;
          throw error;
        } finally {
          await executionLock?.close();
        }
      }
      async manualRun(configurationId, triggeredBy, mode = "live") {
        const envelope = await storage.pluginConfigs.getWithSubsidiary(configurationId);
        if (!envelope || envelope.config.pluginKind !== "cron") {
          logger.error("Attempted to run non-existent cron job", {
            service: "cron-scheduler",
            configurationId
          });
          throw new Error(`Cron job not found for configuration: ${configurationId}`);
        }
        const jobName = envelope.config.pluginId;
        if (!cronPluginRegistry.has(jobName)) {
          logger.error("Attempted to run cron job with no registered plugin", {
            service: "cron-scheduler",
            jobName,
            availablePlugins: cronPluginRegistry.listIds()
          });
          throw new Error(
            `No plugin registered for job "${jobName}". Available plugins: ${cronPluginRegistry.listIds().join(", ") || "none"}`
          );
        }
        return this.executeJob(this.toScheduledJob(envelope), true, triggeredBy, mode);
      }
      isJobScheduled(jobName) {
        return Array.from(this.scheduledJobs.values()).some(({ job }) => job.name === jobName);
      }
      getScheduledJobCount() {
        return this.scheduledJobs.size;
      }
    };
    cronScheduler = new CronScheduler();
  }
});

export {
  cronPluginRegistry,
  workerDispatchHfeLoggingConfig,
  createWorkerDispatchHfeStorage,
  init_worker_hfe,
  workerDispatchEbaLoggingConfig,
  createWorkerDispatchEbaStorage,
  init_worker_eba,
  initializeDataRetentionPluginSystem,
  init_data_retention,
  runBenefitsScan,
  init_benefits_scan,
  processBatchQueueJobs,
  enqueueMonthScan,
  invalidateWorkerScans,
  init_wmb_scan_queue,
  runPoll,
  init_poll,
  init_token_roots,
  resolveAddressForMedium,
  deliverToContact,
  deliverToParticipant,
  init_deliver,
  denormPluginRegistry,
  getDenormPlugin,
  recomputeDenormEntity,
  init_registry6 as init_registry,
  backfillAllDenorm,
  init_backfill,
  recomputeStaleDenorm,
  init_recompute,
  getHolidayRegionOptions,
  validateRegion,
  MAX_EXPLAIN_DAYS,
  isBusinessDay,
  addBusinessDays,
  explainRange,
  init_business_calendar,
  workerDispatchAsiLoggingConfig,
  createWorkerDispatchAsiStorage,
  init_worker_asi,
  initializeDenormPluginSystem,
  init_denorm,
  purgeAfterFromNow,
  emitDenormEvent,
  init_ebs_emit,
  deleteNotesForRecord,
  init_cleanup,
  deleteFilesForRecord,
  init_cleanup2,
  initializeCronPluginSystem,
  init_cron,
  CronScheduler,
  cronScheduler,
  init_scheduler
};
