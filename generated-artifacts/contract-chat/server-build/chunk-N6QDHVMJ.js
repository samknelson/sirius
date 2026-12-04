import {
  fetchBuildupStatus,
  init_sitespecific_bao_buildup
} from "./chunk-2LX3TAHU.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  init_json_schema_validator,
  validateAgainstSchema
} from "./chunk-4IM5HZUL.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  PluginRegistry
} from "./chunk-ZCCRDS4B.js";
import {
  getCurrency,
  init_currency,
  init_database,
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  createUnifiedOptionsStorage,
  init_unified_options
} from "./chunk-HN6H6RFX.js";
import {
  eventBus,
  init_event_bus,
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  DEFAULT_BAO_ECHP_BREAKPOINTS,
  baoEchpChargeSettingsSchema,
  dateToYmd,
  init_date,
  init_schema7 as init_schema
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/ledger/charge/registry.ts
function pluginToBaseMetadata(p) {
  return {
    id: p.metadata.id,
    name: p.metadata.name,
    description: p.metadata.description,
    requiredComponent: p.metadata.requiredComponent,
    needsReadOnlyDb: p.metadata.needsReadOnlyDb
  };
}
function pluginToManifestEntry(p) {
  return {
    id: p.metadata.id,
    name: p.metadata.name,
    description: p.metadata.description,
    triggers: p.metadata.triggers,
    defaultScope: p.metadata.defaultScope,
    supportedScopes: p.metadata.supportedScopes ?? ["global"],
    configSchema: p.metadata.configSchema,
    requiredComponent: p.metadata.requiredComponent,
    needsReadOnlyDb: p.metadata.needsReadOnlyDb
  };
}
function registerChargePlugin(plugin2) {
  chargePluginRegistry.register(plugin2);
}
function getChargePlugin(id) {
  return chargePluginRegistry.get(id);
}
function getAllChargePlugins() {
  return chargePluginRegistry.getAll();
}
async function getAllEnabledChargePlugins() {
  return chargePluginRegistry.getAllEnabled();
}
function getChargePluginsByTrigger(trigger) {
  return chargePluginRegistry.getByTrigger(trigger);
}
async function getEnabledChargePluginsByTrigger(trigger) {
  return chargePluginRegistry.getEnabledByTrigger(trigger);
}
async function isChargePluginEnabled(id) {
  return chargePluginRegistry.isPluginEnabled(id);
}
var ChargePluginRegistry, chargePluginRegistry;
var init_registry = __esm({
  "server/plugins/ledger/charge/registry.ts"() {
    "use strict";
    init_logger();
    init_core();
    ChargePluginRegistry = class extends PluginRegistry {
      constructor() {
        super({
          kind: "charge",
          getMetadata: pluginToBaseMetadata,
          toManifestEntry: pluginToManifestEntry
        });
      }
      register(plugin2) {
        super.register(plugin2);
        logger.info(`Registered charge plugin: ${plugin2.metadata.id}`, {
          service: "charge-plugin-registry",
          triggers: plugin2.metadata.triggers,
          requiredComponent: plugin2.metadata.requiredComponent
        });
      }
      getAll() {
        return this.list().map((plugin2) => ({
          id: plugin2.metadata.id,
          plugin: plugin2,
          metadata: plugin2.metadata
        }));
      }
      async getAllEnabled() {
        const enabled = await this.listEnabledAsync();
        return enabled.map((plugin2) => ({
          id: plugin2.metadata.id,
          plugin: plugin2,
          metadata: plugin2.metadata
        }));
      }
      getAllIds() {
        return this.listIds();
      }
      getByTrigger(trigger) {
        return this.list().filter((plugin2) => plugin2.canHandle(trigger));
      }
      async getEnabledByTrigger(trigger) {
        const enabled = await this.listEnabledAsync();
        return enabled.filter((plugin2) => plugin2.canHandle(trigger));
      }
      isPluginEnabled(id) {
        return this.isEnabledAsync(id);
      }
    };
    chargePluginRegistry = new ChargePluginRegistry();
  }
});

// server/plugins/ledger/charge/types.ts
var TriggerType;
var init_types = __esm({
  "server/plugins/ledger/charge/types.ts"() {
    "use strict";
    TriggerType = /* @__PURE__ */ ((TriggerType2) => {
      TriggerType2["HOURS_SAVED"] = "hours_saved";
      TriggerType2["PAYMENT_SAVED"] = "payment_saved";
      TriggerType2["WMB_SAVED"] = "wmb_saved";
      TriggerType2["PARTICIPANT_SAVED"] = "participant_saved";
      TriggerType2["CRON"] = "cron";
      TriggerType2["DUES_IMPORT_SAVED"] = "dues_import_saved";
      return TriggerType2;
    })(TriggerType || {});
  }
});

// server/plugins/ledger/charge/base.ts
var ChargePlugin;
var init_base = __esm({
  "server/plugins/ledger/charge/base.ts"() {
    "use strict";
    init_json_schema_validator();
    ChargePlugin = class {
      canHandle(trigger) {
        return this.metadata.triggers.includes(trigger);
      }
      /**
       * Synchronous JSON-Schema validation of a settings payload against the
       * plugin's `metadata.configSchema`. Used by plugins on the hot
       * execution path (inside `execute()`), where a synchronous check is
       * convenient. Returns `{ valid: true }` when the plugin declares no
       * schema.
       */
      validateSettings(settings) {
        if (!this.metadata.configSchema) {
          return { valid: true };
        }
        return validateAgainstSchema(this.metadata.configSchema, settings);
      }
      /**
       * Validate a settings payload against the plugin's JSON Schema
       * (`metadata.configSchema`). This is the contract the generic plugin
       * admin layer calls (POST /api/plugins/charge/:id/validate-config and
       * the CRUD endpoints). Plugins with cross-field rules JSON Schema
       * can't express override this method, call `await super.validateConfig(...)`
       * first, and append their own errors. Async to match the eligibility
       * plugin contract.
       */
      async validateConfig(settings) {
        return this.validateSettings(settings);
      }
    };
  }
});

// server/plugins/ledger/charge/charge-config-resolution.ts
function toChargeConfig(env) {
  const { config } = env;
  const subsidiary = env.subsidiary;
  return {
    id: config.id,
    pluginId: config.pluginId,
    name: config.name,
    enabled: config.enabled,
    scope: subsidiary?.scope ?? "",
    employerId: subsidiary?.employerId ?? null,
    account: subsidiary?.account ?? null,
    settings: config.data
  };
}
function compareByAccountThenId(a, b) {
  if (a.account === null && b.account !== null) return 1;
  if (a.account !== null && b.account === null) return -1;
  if (a.account !== null && b.account !== null && a.account !== b.account) {
    return a.account < b.account ? -1 : 1;
  }
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}
function pickFirstByAccountOrder(configs) {
  return [...configs].sort(compareByAccountThenId)[0];
}
function mergeEnabledChargeConfigs(globalConfigs, employerConfigs) {
  if (employerConfigs.length === 0) {
    return globalConfigs;
  }
  const overriddenAccounts = new Set(employerConfigs.map((c) => c.account ?? "__null__"));
  const remainingGlobals = globalConfigs.filter(
    (g) => !overriddenAccounts.has(g.account ?? "__null__")
  );
  return [...remainingGlobals, ...employerConfigs];
}
var init_charge_config_resolution = __esm({
  "server/plugins/ledger/charge/charge-config-resolution.ts"() {
    "use strict";
  }
});

// server/plugins/ledger/charge/executor.ts
async function executeChargePlugins(context) {
  const trigger = context.trigger;
  logger.info("Executing charge plugins", {
    service: "charge-plugin-executor",
    trigger
  });
  const applicablePlugins = await getEnabledChargePluginsByTrigger(trigger);
  if (applicablePlugins.length === 0) {
    logger.debug("No plugins registered for trigger", {
      service: "charge-plugin-executor",
      trigger
    });
    return {
      executed: [],
      totalTransactions: [],
      notifications: []
    };
  }
  let employerId = null;
  if ("employerId" in context) {
    employerId = context.employerId;
  }
  const executed = [];
  const totalTransactions = [];
  const notifications = [];
  for (const plugin2 of applicablePlugins) {
    try {
      const configs = await getEnabledConfigsForPlugin(plugin2.metadata.id, employerId);
      if (configs.length === 0) {
        logger.debug("No enabled configs for plugin", {
          service: "charge-plugin-executor",
          pluginId: plugin2.metadata.id,
          trigger
        });
        continue;
      }
      for (const config of configs) {
        logger.info("Executing charge plugin", {
          service: "charge-plugin-executor",
          pluginId: plugin2.metadata.id,
          configId: config.id,
          scope: config.scope
        });
        const result = await plugin2.execute(context, config);
        executed.push({
          pluginId: plugin2.metadata.id,
          success: result.success,
          skippedDuplicate: result.skippedDuplicate,
          transactionCount: result.transactions.length,
          notificationCount: result.notifications?.length || 0,
          message: result.message,
          error: result.error
        });
        if (result.success && result.transactions.length > 0) {
          totalTransactions.push(...result.transactions);
        }
        if (result.success && result.notifications && result.notifications.length > 0) {
          notifications.push(...result.notifications);
        }
      }
    } catch (error) {
      logger.error("Failed to execute charge plugin", {
        service: "charge-plugin-executor",
        pluginId: plugin2.metadata.id,
        error: error instanceof Error ? error.message : String(error)
      });
      executed.push({
        pluginId: plugin2.metadata.id,
        success: false,
        transactionCount: 0,
        notificationCount: 0,
        error: error instanceof Error ? error.message : "Unknown error"
      });
    }
  }
  if (totalTransactions.length > 0) {
    logger.info("About to create ledger entries for transactions", {
      service: "charge-plugin-executor",
      transactionCount: totalTransactions.length,
      transactions: totalTransactions.map((t) => ({
        chargePlugin: t.chargePlugin,
        entityType: t.entityType,
        entityId: t.entityId,
        accountId: t.accountId,
        amount: t.amount
      }))
    });
    try {
      await createLedgerEntries(totalTransactions);
      logger.info("Completed ledger entry creation for charge plugin transactions", {
        service: "charge-plugin-executor",
        count: totalTransactions.length
      });
    } catch (error) {
      logger.error("Error during ledger entry creation for charge plugin transactions", {
        service: "charge-plugin-executor",
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : void 0
      });
    }
  }
  logger.info("Charge plugin execution completed", {
    service: "charge-plugin-executor",
    trigger,
    executedCount: executed.length,
    totalTransactions: totalTransactions.length,
    notificationsCount: notifications.length
  });
  return {
    executed,
    totalTransactions,
    notifications
  };
}
async function createLedgerEntries(transactions) {
  for (const transaction of transactions) {
    try {
      const ea = await storage.ledger.ea.getOrCreate(
        transaction.entityType,
        transaction.entityId,
        transaction.accountId
      );
      await storage.ledger.entries.create({
        chargePlugin: transaction.chargePlugin,
        chargePluginKey: transaction.chargePluginKey,
        chargePluginConfigId: transaction.chargePluginConfigId,
        amount: transaction.amount,
        eaId: ea.id,
        referenceType: transaction.referenceType || "charge_plugin",
        referenceId: transaction.referenceId,
        statementYmd: transaction.statementYmd || dateToYmd(transaction.transactionDate),
        memo: transaction.memo !== void 0 ? transaction.memo : transaction.description,
        data: transaction.metadata
      });
      logger.info("Created ledger entry from charge plugin", {
        service: "charge-plugin-executor",
        eaId: ea.id,
        amount: transaction.amount,
        description: transaction.description
      });
    } catch (error) {
      logger.error("Failed to create ledger entry", {
        service: "charge-plugin-executor",
        transaction,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
}
async function getEnabledConfigsForPlugin(pluginId, employerId) {
  const globalConfigs = (await storage.pluginConfigs.search("charge", {
    pluginId,
    enabled: true,
    scope: "global"
  })).map(toChargeConfig);
  if (!employerId) {
    return globalConfigs;
  }
  const employerConfigs = (await storage.pluginConfigs.search("charge", {
    pluginId,
    enabled: true,
    scope: "employer",
    employerId
  })).map(toChargeConfig);
  return mergeEnabledChargeConfigs(globalConfigs, employerConfigs);
}
var init_executor = __esm({
  "server/plugins/ledger/charge/executor.ts"() {
    "use strict";
    init_logger();
    init_registry();
    init_charge_config_resolution();
    init_storage();
    init_date();
  }
});

// server/plugins/ledger/charge/listener.ts
async function handleHoursSaved(payload) {
  try {
    const result = await executeChargePlugins({ trigger: "hours_saved" /* HOURS_SAVED */, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed HOURS_SAVED event", {
        service: "charge-plugin-listener",
        hoursId: payload.hoursId,
        transactionCount: result.totalTransactions.length
      });
    }
  } catch (error) {
    logger.error("Failed to process HOURS_SAVED event in charge plugins", {
      service: "charge-plugin-listener",
      hoursId: payload.hoursId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
async function handlePaymentSaved(payload) {
  try {
    const result = await executeChargePlugins({ trigger: "payment_saved" /* PAYMENT_SAVED */, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed PAYMENT_SAVED event", {
        service: "charge-plugin-listener",
        paymentId: payload.paymentId,
        transactionCount: result.totalTransactions.length
      });
    }
  } catch (error) {
    logger.error("Failed to process PAYMENT_SAVED event in charge plugins", {
      service: "charge-plugin-listener",
      paymentId: payload.paymentId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
async function handleWmbSaved(payload) {
  try {
    const result = await executeChargePlugins({ trigger: "wmb_saved" /* WMB_SAVED */, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed WMB_SAVED event", {
        service: "charge-plugin-listener",
        wmbId: payload.wmbId,
        transactionCount: result.totalTransactions.length
      });
    }
  } catch (error) {
    logger.error("Failed to process WMB_SAVED event in charge plugins", {
      service: "charge-plugin-listener",
      wmbId: payload.wmbId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
async function handleParticipantSaved(payload) {
  try {
    const result = await executeChargePlugins({ trigger: "participant_saved" /* PARTICIPANT_SAVED */, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed PARTICIPANT_SAVED event", {
        service: "charge-plugin-listener",
        participantId: payload.participantId,
        transactionCount: result.totalTransactions.length
      });
    }
  } catch (error) {
    logger.error("Failed to process PARTICIPANT_SAVED event in charge plugins", {
      service: "charge-plugin-listener",
      participantId: payload.participantId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
async function handleCron(payload) {
  try {
    const result = await executeChargePlugins({ trigger: "cron" /* CRON */, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed CRON event", {
        service: "charge-plugin-listener",
        jobId: payload.jobId,
        transactionCount: result.totalTransactions.length
      });
    }
  } catch (error) {
    logger.error("Failed to process CRON event in charge plugins", {
      service: "charge-plugin-listener",
      jobId: payload.jobId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
function registerChargePluginListeners() {
  logger.info("Registering charge plugin event listeners", {
    service: "charge-plugin-listener"
  });
  eventBus.on({
    name: "ledger-charge:hours-saved",
    description: "Runs all charge plugins registered for the HOURS_SAVED trigger.",
    event: "hours.saved" /* HOURS_SAVED */,
    handler: handleHoursSaved
  });
  eventBus.on({
    name: "ledger-charge:payment-saved",
    description: "Runs all charge plugins registered for the PAYMENT_SAVED trigger.",
    event: "payment.saved" /* PAYMENT_SAVED */,
    handler: handlePaymentSaved
  });
  eventBus.on({
    name: "ledger-charge:wmb-saved",
    description: "Runs all charge plugins registered for the WMB_SAVED trigger.",
    event: "wmb.saved" /* WMB_SAVED */,
    handler: handleWmbSaved
  });
  eventBus.on({
    name: "ledger-charge:participant-saved",
    description: "Runs all charge plugins registered for the PARTICIPANT_SAVED trigger.",
    event: "participant.saved" /* PARTICIPANT_SAVED */,
    handler: handleParticipantSaved
  });
  eventBus.on({
    name: "ledger-charge:cron",
    description: "Runs all charge plugins registered for the CRON trigger.",
    event: "cron" /* CRON */,
    handler: handleCron
  });
  logger.info("Charge plugin event listeners registered", {
    service: "charge-plugin-listener",
    handlerCount: eventBus.getHandlerCount()
  });
}
function registerWmbChargePluginListener() {
  eventBus.on({
    name: "ledger-charge:wmb-saved",
    description: "Runs all charge plugins registered for the WMB_SAVED trigger.",
    event: "wmb.saved" /* WMB_SAVED */,
    handler: handleWmbSaved
  });
  logger.info("WMB charge plugin event listener registered", {
    service: "charge-plugin-listener",
    handlerCount: eventBus.getHandlerCount("wmb.saved" /* WMB_SAVED */)
  });
}
var init_listener = __esm({
  "server/plugins/ledger/charge/listener.ts"() {
    "use strict";
    init_event_bus();
    init_executor();
    init_types();
    init_logger();
  }
});

// server/plugins/ledger/charge/config-schema-helpers.ts
function rateHistoryField(opts) {
  const rate = {
    type: "number",
    title: "Rate"
  };
  if (opts?.ratePositive) {
    rate.exclusiveMinimum = 0;
  }
  return {
    type: "array",
    title: opts?.title ?? "Rate History",
    description: opts?.description ?? "Effective-dated rates. The most recent entry on or before a given date applies.",
    minItems: 1,
    default: [{ effectiveDate: "", rate: 0 }],
    "x-widget": "array-table",
    "x-sort-desc": "effectiveDate",
    items: {
      type: "object",
      required: ["effectiveDate", "rate"],
      properties: {
        effectiveDate: {
          type: "string",
          title: "Effective Date",
          format: "date",
          pattern: "^\\d{4}-\\d{2}-\\d{2}$"
        },
        rate
      }
    }
  };
}
var init_config_schema_helpers = __esm({
  "server/plugins/ledger/charge/config-schema-helpers.ts"() {
    "use strict";
  }
});

// server/utils/rateHistory.ts
function sortRatesDescending(rates) {
  return [...rates].sort((a, b) => {
    const dateA = new Date(a.effectiveDate).getTime();
    const dateB = new Date(b.effectiveDate).getTime();
    if (isNaN(dateA) && isNaN(dateB)) return 0;
    if (isNaN(dateA)) return 1;
    if (isNaN(dateB)) return -1;
    return dateB - dateA;
  });
}
function getCurrentEffectiveRate(entries, referenceDate) {
  if (!entries || entries.length === 0) return null;
  const normalizedRef = new Date(referenceDate);
  normalizedRef.setHours(0, 0, 0, 0);
  const sortedRates = sortRatesDescending(entries);
  const currentRate = sortedRates.find((entry) => {
    const entryDate = new Date(entry.effectiveDate);
    if (isNaN(entryDate.getTime())) return false;
    entryDate.setHours(0, 0, 0, 0);
    return entryDate <= normalizedRef;
  });
  return currentRate ?? null;
}
var init_rateHistory = __esm({
  "server/utils/rateHistory.ts"() {
    "use strict";
  }
});

// server/plugins/ledger/charge/plugins/gbhetLegalBenefit.ts
import { z } from "zod";
var rateHistoryEntrySchema, gbhetLegalBenefitSettingsSchema, GbhetLegalBenefitPlugin;
var init_gbhetLegalBenefit = __esm({
  "server/plugins/ledger/charge/plugins/gbhetLegalBenefit.ts"() {
    "use strict";
    init_base();
    init_types();
    init_registry();
    init_config_schema_helpers();
    init_logger();
    init_rateHistory();
    init_database();
    rateHistoryEntrySchema = z.object({
      effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
      rate: z.number()
    });
    gbhetLegalBenefitSettingsSchema = z.object({
      benefitId: z.string().uuid("Benefit ID must be a valid UUID"),
      rateHistory: z.array(rateHistoryEntrySchema).min(1, "At least one rate entry is required"),
      billingOffsetMonths: z.number().int().default(-3)
    });
    GbhetLegalBenefitPlugin = class extends ChargePlugin {
      constructor() {
        super(...arguments);
        this.metadata = {
          id: "gbhet-legal-benefit",
          name: "GBHET Legal Benefit",
          description: "Charges a monthly rate for GBHET Legal benefits when a worker has the configured benefit in a given month.",
          triggers: ["wmb_saved" /* WMB_SAVED */],
          defaultScope: "global",
          configSchema: {
            type: "object",
            required: ["benefitId", "rateHistory"],
            properties: {
              benefitId: {
                type: "string",
                title: "Trust Benefit",
                format: "uuid",
                "x-options-resource": "trust-benefit"
              },
              billingOffsetMonths: {
                type: "integer",
                title: "Billing Offset Months",
                description: "Number of months to offset the billing date from the benefit month (e.g. -3 bills three months earlier).",
                default: -3
              },
              rateHistory: rateHistoryField()
            }
          },
          requiredComponent: "sitespecific.gbhet.legal"
        };
      }
      async computeExpectedEntry(wmbContext, config, settings) {
        if (!config.account) {
          return null;
        }
        if (wmbContext.benefitId !== settings.benefitId) {
          return null;
        }
        if (wmbContext.isDeleted) {
          return null;
        }
        const billingOffset = settings.billingOffsetMonths ?? -3;
        const billingDate = new Date(wmbContext.year, wmbContext.month - 1 + billingOffset, 1);
        const billingYear = billingDate.getFullYear();
        const billingMonth = billingDate.getMonth() + 1;
        const lastDayOfBillingMonth = new Date(billingYear, billingMonth, 0);
        const applicableRate = getCurrentEffectiveRate(settings.rateHistory, billingDate);
        if (!applicableRate) {
          return null;
        }
        if (applicableRate.rate === 0) {
          return null;
        }
        const ea = await storage.ledger.ea.getOrCreate(
          "employer",
          wmbContext.employerId,
          config.account
        );
        const chargePluginKey = `${config.id}:${ea.id}:${wmbContext.workerId}:${wmbContext.year}:${wmbContext.month}`;
        const benefitYearMonth = `${wmbContext.year}-${String(wmbContext.month).padStart(2, "0")}`;
        const wmbShortId = wmbContext.wmbId.slice(0, 8).toUpperCase();
        let workerName = "";
        const worker = await storage.workers.getWorker(wmbContext.workerId);
        if (worker) {
          const contact = await storage.contacts.getContact(worker.contactId);
          if (contact?.displayName) {
            workerName = contact.displayName;
          }
        }
        const description = workerName ? `GBHET Legal - ${benefitYearMonth} | ${workerName} | WMB-${wmbShortId}` : `GBHET Legal - ${benefitYearMonth} | WMB-${wmbShortId}`;
        return {
          chargePluginKey,
          amount: applicableRate.rate.toFixed(2),
          description,
          transactionDate: lastDayOfBillingMonth,
          eaId: ea.id,
          referenceType: "wmb",
          referenceId: wmbContext.wmbId,
          metadata: {
            pluginId: this.metadata.id,
            pluginConfigId: config.id,
            workerId: wmbContext.workerId,
            employerId: wmbContext.employerId,
            benefitId: wmbContext.benefitId,
            benefitYear: wmbContext.year,
            benefitMonth: wmbContext.month,
            billingYear,
            billingMonth,
            billingOffset,
            rate: applicableRate.rate,
            effectiveDate: applicableRate.effectiveDate
          }
        };
      }
      async execute(context, config) {
        if (context.trigger !== "wmb_saved" /* WMB_SAVED */) {
          return {
            success: false,
            transactions: [],
            error: `GBHET Legal Benefit plugin only handles WMB_SAVED trigger, got ${context.trigger}`
          };
        }
        const wmbContext = context;
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            logger.error("Invalid settings for GBHET Legal Benefit plugin", {
              service: "charge-plugin-gbhet-legal-benefit",
              errors: validationResult.errors,
              configId: config.id
            });
            return {
              success: false,
              transactions: [],
              error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`
            };
          }
          const settings = config.settings;
          if (!config.account) {
            return {
              success: true,
              transactions: [],
              message: "No ledger account configured for this charge plugin"
            };
          }
          if (wmbContext.benefitId !== settings.benefitId) {
            logger.debug("WMB benefit does not match configured benefit, skipping", {
              service: "charge-plugin-gbhet-legal-benefit",
              wmbId: wmbContext.wmbId,
              wmbBenefitId: wmbContext.benefitId,
              configuredBenefitId: settings.benefitId
            });
            return {
              success: true,
              transactions: [],
              message: "WMB benefit does not match configured benefit"
            };
          }
          const ea = await storage.ledger.ea.getOrCreate(
            "employer",
            wmbContext.employerId,
            config.account
          );
          const chargePluginKey = `${config.id}:${ea.id}:${wmbContext.workerId}:${wmbContext.year}:${wmbContext.month}`;
          const expectedEntry = await this.computeExpectedEntry(wmbContext, config, settings);
          const existingEntry = await storage.ledger.entries.getByChargePluginKey(
            this.metadata.id,
            chargePluginKey
          );
          if (!expectedEntry && !existingEntry) {
            logger.debug("No entry expected and none exists, nothing to do", {
              service: "charge-plugin-gbhet-legal-benefit",
              wmbId: wmbContext.wmbId
            });
            return {
              success: true,
              transactions: [],
              message: "No charge applicable"
            };
          }
          if (!expectedEntry && existingEntry) {
            await storage.ledger.entries.deleteByChargePluginKey(
              this.metadata.id,
              chargePluginKey
            );
            logger.info("Deleted ledger entry - benefit no longer applies", {
              service: "charge-plugin-gbhet-legal-benefit",
              wmbId: wmbContext.wmbId,
              deletedEntryId: existingEntry.id,
              previousAmount: existingEntry.amount,
              workerId: wmbContext.workerId,
              year: wmbContext.year,
              month: wmbContext.month
            });
            const notification = {
              type: "deleted",
              amount: existingEntry.amount,
              description: `Ledger entry deleted: -$${existingEntry.amount}`
            };
            return {
              success: true,
              transactions: [],
              notifications: [notification],
              message: "Deleted ledger entry - benefit no longer applies"
            };
          }
          if (expectedEntry && !existingEntry) {
            const transaction = {
              chargePlugin: this.metadata.id,
              chargePluginKey: expectedEntry.chargePluginKey,
              chargePluginConfigId: config.id,
              accountId: config.account,
              entityType: "employer",
              entityId: wmbContext.employerId,
              amount: expectedEntry.amount,
              description: expectedEntry.description,
              transactionDate: expectedEntry.transactionDate,
              referenceType: expectedEntry.referenceType,
              referenceId: expectedEntry.referenceId,
              metadata: expectedEntry.metadata
            };
            logger.info("Creating new monthly ledger entry for benefit", {
              service: "charge-plugin-gbhet-legal-benefit",
              wmbId: wmbContext.wmbId,
              amount: expectedEntry.amount,
              workerId: wmbContext.workerId,
              benefitId: wmbContext.benefitId,
              year: wmbContext.year,
              month: wmbContext.month
            });
            const notification = {
              type: "created",
              amount: expectedEntry.amount,
              description: `Ledger entry created: $${expectedEntry.amount}`
            };
            return {
              success: true,
              transactions: [transaction],
              notifications: [notification],
              message: `Created monthly entry for $${expectedEntry.amount} - ${expectedEntry.description}`
            };
          }
          if (expectedEntry && existingEntry) {
            const amountChanged = existingEntry.amount !== expectedEntry.amount;
            const memoChanged = existingEntry.memo !== expectedEntry.description;
            const referenceTypeChanged = existingEntry.referenceType !== expectedEntry.referenceType;
            const referenceIdChanged = existingEntry.referenceId !== expectedEntry.referenceId;
            if (!amountChanged && !memoChanged && !referenceTypeChanged && !referenceIdChanged) {
              logger.debug("Ledger entry matches expected state, no update needed", {
                service: "charge-plugin-gbhet-legal-benefit",
                wmbId: wmbContext.wmbId,
                entryId: existingEntry.id
              });
              return {
                success: true,
                transactions: [],
                message: "Ledger entry already matches expected state"
              };
            }
            await storage.ledger.entries.update(existingEntry.id, {
              amount: expectedEntry.amount,
              memo: expectedEntry.description,
              referenceType: expectedEntry.referenceType,
              referenceId: expectedEntry.referenceId,
              data: expectedEntry.metadata
            });
            const changes = [
              amountChanged && "amount",
              memoChanged && "memo",
              referenceTypeChanged && "referenceType",
              referenceIdChanged && "referenceId"
            ].filter(Boolean).join(", ");
            logger.info("Updated monthly ledger entry for benefit", {
              service: "charge-plugin-gbhet-legal-benefit",
              wmbId: wmbContext.wmbId,
              entryId: existingEntry.id,
              previousAmount: existingEntry.amount,
              newAmount: expectedEntry.amount,
              amountChanged,
              memoChanged,
              referenceTypeChanged,
              referenceIdChanged
            });
            const notification = {
              type: "updated",
              amount: expectedEntry.amount,
              previousAmount: existingEntry.amount,
              description: amountChanged ? `Ledger entry updated: $${existingEntry.amount} \u2192 $${expectedEntry.amount}` : `Ledger entry updated: $${expectedEntry.amount}`
            };
            return {
              success: true,
              transactions: [],
              notifications: [notification],
              message: `Updated entry: ${changes} changed`
            };
          }
          return {
            success: true,
            transactions: [],
            message: "No action taken"
          };
        } catch (error) {
          logger.error("GBHET Legal Benefit plugin execution failed", {
            service: "charge-plugin-gbhet-legal-benefit",
            wmbId: wmbContext.wmbId,
            error: error instanceof Error ? error.message : String(error)
          });
          return {
            success: false,
            transactions: [],
            error: error instanceof Error ? error.message : "Unknown error occurred"
          };
        }
      }
      async verifyEntry(entry, config) {
        const baseResult = {
          entryId: entry.id,
          chargePlugin: entry.chargePlugin,
          chargePluginKey: entry.chargePluginKey,
          isValid: true,
          discrepancies: [],
          actualAmount: entry.amount,
          expectedAmount: null,
          actualDescription: entry.memo,
          expectedDescription: null,
          referenceType: entry.referenceType,
          referenceId: entry.referenceId,
          transactionDate: entry.date
        };
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Invalid plugin configuration: ${validationResult.errors?.join(", ")}`]
            };
          }
          const settings = config.settings;
          if (!entry.referenceId) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry has no referenceId - cannot verify"]
            };
          }
          const data = entry.data;
          const benefitYear = data?.benefitYear ?? data?.year;
          const benefitMonth = data?.benefitMonth ?? data?.month;
          if (!data?.workerId || !data?.employerId || !data?.benefitId || !benefitYear || !benefitMonth) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry missing required metadata (workerId, employerId, benefitId, benefitYear/year, benefitMonth/month)"]
            };
          }
          const wmbContext = {
            trigger: "wmb_saved" /* WMB_SAVED */,
            wmbId: entry.referenceId,
            workerId: data.workerId,
            employerId: data.employerId,
            benefitId: data.benefitId,
            year: benefitYear,
            month: benefitMonth
          };
          const expectedEntry = await this.computeExpectedEntry(wmbContext, config, settings);
          if (!expectedEntry) {
            return {
              ...baseResult,
              isValid: false,
              expectedAmount: "0.00",
              expectedDescription: null,
              discrepancies: ["Entry exists but benefit no longer qualifies - entry should be deleted"]
            };
          }
          const discrepancies = [];
          if (entry.amount !== expectedEntry.amount) {
            discrepancies.push(`Amount mismatch: expected ${expectedEntry.amount}, found ${entry.amount}`);
          }
          if (entry.memo !== expectedEntry.description) {
            discrepancies.push(`Description mismatch: expected "${expectedEntry.description}", found "${entry.memo}"`);
          }
          return {
            ...baseResult,
            isValid: discrepancies.length === 0,
            expectedAmount: expectedEntry.amount,
            expectedDescription: expectedEntry.description,
            discrepancies
          };
        } catch (error) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [`Verification error: ${error instanceof Error ? error.message : String(error)}`]
          };
        }
      }
    };
    registerChargePlugin(new GbhetLegalBenefitPlugin());
  }
});

// server/plugins/ledger/charge/plugins/gbheHourlyCharge.ts
import { z as z2 } from "zod";
var rateHistoryEntrySchema2, gbheHourlyChargeSettingsSchema, GbheHourlyChargePlugin;
var init_gbheHourlyCharge = __esm({
  "server/plugins/ledger/charge/plugins/gbheHourlyCharge.ts"() {
    "use strict";
    init_base();
    init_types();
    init_registry();
    init_config_schema_helpers();
    init_logger();
    init_rateHistory();
    init_database();
    rateHistoryEntrySchema2 = z2.object({
      effectiveDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
      rate: z2.number()
    });
    gbheHourlyChargeSettingsSchema = z2.object({
      chargeTo: z2.enum(["worker", "employer"]).default("employer"),
      employmentStatusIds: z2.array(z2.string()).optional(),
      specialDesignationMemberStatusIds: z2.array(z2.string()).optional(),
      specialDesignationMonthlyHours: z2.number().default(135),
      rateHistory: z2.array(rateHistoryEntrySchema2).min(1, "At least one rate entry is required")
    });
    GbheHourlyChargePlugin = class extends ChargePlugin {
      constructor() {
        super(...arguments);
        this.metadata = {
          id: "gbhe-hourly-charge",
          name: "GBHE Hourly Charge",
          description: "GBHE hourly charge plugin. Charges based on hours worked with per-hour rates and special designation workers with fixed monthly hours.",
          triggers: ["hours_saved" /* HOURS_SAVED */],
          defaultScope: "global",
          supportedScopes: ["global", "employer"],
          configSchema: {
            type: "object",
            required: ["chargeTo", "rateHistory"],
            properties: {
              chargeTo: {
                type: "string",
                title: "Charge To",
                enum: ["worker", "employer"],
                enumNames: ["Worker", "Employer"],
                default: "employer"
              },
              employmentStatusIds: {
                type: "array",
                title: "Employment Statuses",
                description: "Optional. Restrict charges to workers with these employment statuses. Leave empty to apply to all.",
                items: { type: "string" },
                uniqueItems: true,
                "x-options-resource": "employment-status"
              },
              specialDesignationMemberStatusIds: {
                type: "array",
                title: "Special Designation Member Statuses",
                description: "Workers with these member statuses are charged using the fixed monthly hours below instead of their actual hours.",
                items: { type: "string" },
                uniqueItems: true,
                "x-options-resource": "worker-ms"
              },
              specialDesignationMonthlyHours: {
                type: "number",
                title: "Special Designation Monthly Hours",
                minimum: 0,
                default: 135
              },
              rateHistory: rateHistoryField()
            }
          },
          requiredComponent: "sitespecific.gbhet"
        };
      }
      async isSpecialDesignation(workerId, settings) {
        if (!settings.specialDesignationMemberStatusIds || settings.specialDesignationMemberStatusIds.length === 0) {
          return false;
        }
        const worker = await storage.workers.getWorker(workerId);
        if (!worker || !worker.denormMsIds || worker.denormMsIds.length === 0) {
          return false;
        }
        return worker.denormMsIds.some((msId) => settings.specialDesignationMemberStatusIds.includes(msId));
      }
      async computeExpectedEntry(hoursContext, config, settings) {
        if (!config.account) {
          return null;
        }
        if (settings.employmentStatusIds && settings.employmentStatusIds.length > 0) {
          if (!settings.employmentStatusIds.includes(hoursContext.employmentStatusId)) {
            return null;
          }
        }
        const hoursDate = new Date(hoursContext.year, hoursContext.month - 1, hoursContext.day);
        const applicableRate = getCurrentEffectiveRate(settings.rateHistory, hoursDate);
        if (!applicableRate) {
          return null;
        }
        if (applicableRate.rate === 0) {
          return null;
        }
        const isSpecial = await this.isSpecialDesignation(hoursContext.workerId, settings);
        const chargeTo = settings.chargeTo || "employer";
        const entityType = chargeTo === "worker" ? "worker" : "employer";
        const entityId = chargeTo === "worker" ? hoursContext.workerId : hoursContext.employerId;
        const ea = await storage.ledger.ea.getOrCreate(
          entityType,
          entityId,
          config.account
        );
        if (isSpecial) {
          const chargePluginKey2 = `${config.id}:${ea.id}:${hoursContext.workerId}:${hoursContext.year}:${hoursContext.month}`;
          const monthlyHours = settings.specialDesignationMonthlyHours ?? 135;
          const amount = (monthlyHours * applicableRate.rate).toFixed(2);
          const monthName2 = hoursDate.toLocaleString("default", { month: "long" });
          const description2 = `GBHE Hourly: ${monthName2} ${hoursContext.year} (Special Designation: ${monthlyHours} hrs @ $${applicableRate.rate}/hr)`;
          return {
            chargePluginKey: chargePluginKey2,
            amount,
            description: description2,
            transactionDate: new Date(hoursContext.year, hoursContext.month - 1, 1),
            eaId: ea.id,
            referenceType: "hour",
            referenceId: hoursContext.hoursId,
            metadata: {
              pluginId: this.metadata.id,
              pluginConfigId: config.id,
              workerId: hoursContext.workerId,
              employerId: hoursContext.employerId,
              year: hoursContext.year,
              month: hoursContext.month,
              hours: monthlyHours,
              rate: applicableRate.rate,
              effectiveDate: applicableRate.effectiveDate,
              isSpecialDesignation: true
            }
          };
        }
        const charge = hoursContext.hours * applicableRate.rate;
        if (charge === 0) {
          return null;
        }
        const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.hoursId}`;
        const description = `GBHE Hourly: ${hoursContext.hours} hrs @ $${applicableRate.rate}/hr`;
        return {
          chargePluginKey,
          amount: charge.toFixed(2),
          description,
          transactionDate: hoursDate,
          eaId: ea.id,
          referenceType: "hour",
          referenceId: hoursContext.hoursId,
          metadata: {
            pluginId: this.metadata.id,
            pluginConfigId: config.id,
            workerId: hoursContext.workerId,
            employerId: hoursContext.employerId,
            year: hoursContext.year,
            month: hoursContext.month,
            day: hoursContext.day,
            hours: hoursContext.hours,
            rate: applicableRate.rate,
            effectiveDate: applicableRate.effectiveDate,
            isSpecialDesignation: false
          }
        };
      }
      async execute(context, config) {
        if (context.trigger !== "hours_saved" /* HOURS_SAVED */) {
          return {
            success: false,
            transactions: [],
            error: `GBHE Hourly Charge plugin only handles HOURS_SAVED trigger, got ${context.trigger}`
          };
        }
        const hoursContext = context;
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            logger.error("Invalid settings for GBHE Hourly Charge plugin", {
              service: "charge-plugin-gbhe-hourly",
              errors: validationResult.errors,
              configId: config.id
            });
            return {
              success: false,
              transactions: [],
              error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`
            };
          }
          const settings = config.settings;
          if (!config.account) {
            return {
              success: true,
              transactions: [],
              message: "No ledger account configured for this charge plugin"
            };
          }
          const isSpecial = await this.isSpecialDesignation(hoursContext.workerId, settings);
          const chargeTo = settings.chargeTo || "employer";
          const entityType = chargeTo === "worker" ? "worker" : "employer";
          const entityId = chargeTo === "worker" ? hoursContext.workerId : hoursContext.employerId;
          const ea = await storage.ledger.ea.getOrCreate(
            entityType,
            entityId,
            config.account
          );
          if (isSpecial) {
            return this.executeSpecialDesignation(hoursContext, config, settings, ea);
          }
          return this.executeStandard(hoursContext, config, settings, ea);
        } catch (error) {
          logger.error("GBHE Hourly Charge plugin execution failed", {
            service: "charge-plugin-gbhe-hourly",
            hoursId: hoursContext.hoursId,
            error: error instanceof Error ? error.message : String(error)
          });
          return {
            success: false,
            transactions: [],
            error: error instanceof Error ? error.message : "Unknown error occurred"
          };
        }
      }
      async executeSpecialDesignation(hoursContext, config, settings, ea) {
        const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.workerId}:${hoursContext.year}:${hoursContext.month}`;
        const expectedEntry = await this.computeExpectedEntry(hoursContext, config, settings);
        const existingEntriesForHours = await storage.ledger.entries.getByReferenceAndConfig(
          hoursContext.hoursId,
          config.id
        );
        for (const staleEntry of existingEntriesForHours) {
          const entryData = staleEntry.data;
          if (entryData?.year !== hoursContext.year || entryData?.month !== hoursContext.month) {
            await storage.ledger.entries.delete(staleEntry.id);
            logger.info("Deleted stale GBHE Hourly entry - hours moved to different month", {
              service: "charge-plugin-gbhe-hourly",
              hoursId: hoursContext.hoursId,
              deletedEntryId: staleEntry.id
            });
          }
        }
        const existingEntry = await storage.ledger.entries.getByChargePluginKey(
          this.metadata.id,
          chargePluginKey
        );
        if (!expectedEntry && !existingEntry) {
          return {
            success: true,
            transactions: [],
            message: "No charge applicable (special designation)"
          };
        }
        if (!expectedEntry && existingEntry) {
          await storage.ledger.entries.deleteByChargePluginKey(
            this.metadata.id,
            chargePluginKey
          );
          return {
            success: true,
            transactions: [],
            notifications: [{
              type: "deleted",
              amount: existingEntry.amount,
              description: `GBHE Hourly entry deleted: -$${existingEntry.amount}`
            }],
            message: "Deleted GBHE Hourly entry - no longer qualifying"
          };
        }
        if (expectedEntry && !existingEntry) {
          const transaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey: expectedEntry.chargePluginKey,
            chargePluginConfigId: config.id,
            accountId: config.account,
            entityType: settings.chargeTo === "worker" ? "worker" : "employer",
            entityId: settings.chargeTo === "worker" ? hoursContext.workerId : hoursContext.employerId,
            amount: expectedEntry.amount,
            description: expectedEntry.description,
            transactionDate: expectedEntry.transactionDate,
            referenceType: expectedEntry.referenceType,
            referenceId: expectedEntry.referenceId,
            metadata: expectedEntry.metadata
          };
          logger.info("Creating GBHE Hourly entry (special designation)", {
            service: "charge-plugin-gbhe-hourly",
            amount: expectedEntry.amount,
            workerId: hoursContext.workerId,
            year: hoursContext.year,
            month: hoursContext.month
          });
          return {
            success: true,
            transactions: [transaction],
            notifications: [{
              type: "created",
              amount: expectedEntry.amount,
              description: `GBHE Hourly entry created: $${expectedEntry.amount}`
            }],
            message: `Created special designation monthly entry for $${expectedEntry.amount}`
          };
        }
        if (expectedEntry && existingEntry) {
          const amountChanged = existingEntry.amount !== expectedEntry.amount;
          if (!amountChanged) {
            return {
              success: true,
              transactions: [],
              message: "GBHE Hourly entry already matches expected state (special designation)"
            };
          }
          const existingAmount = parseFloat(existingEntry.amount);
          const newAmount = parseFloat(expectedEntry.amount);
          const adjustmentAmount = (newAmount - existingAmount).toFixed(2);
          const adjustmentKey = `${expectedEntry.chargePluginKey}:adj:${Date.now()}`;
          const prevHours = existingEntry.data?.hours ?? "?";
          const newHours = expectedEntry.metadata?.hours ?? "?";
          const description = `GBHE Hourly Adjustment (Special): ${prevHours} \u2192 ${newHours} hrs @ $${expectedEntry.metadata.rate}/hr (${adjustmentAmount.startsWith("-") ? adjustmentAmount : "+" + adjustmentAmount})`;
          const transaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey: adjustmentKey,
            chargePluginConfigId: config.id,
            accountId: config.account,
            entityType: settings.chargeTo === "worker" ? "worker" : "employer",
            entityId: settings.chargeTo === "worker" ? hoursContext.workerId : hoursContext.employerId,
            amount: adjustmentAmount,
            description,
            transactionDate: expectedEntry.transactionDate,
            referenceType: "hour_adjustment",
            referenceId: hoursContext.hoursId,
            metadata: {
              ...expectedEntry.metadata,
              adjustmentType: "hours_change",
              originalEntryId: existingEntry.id,
              originalAmount: existingEntry.amount,
              newAmount: expectedEntry.amount,
              originalHours: prevHours,
              newHours
            }
          };
          logger.info("Creating GBHE Hourly adjustment entry (special designation)", {
            service: "charge-plugin-gbhe-hourly",
            hoursId: hoursContext.hoursId,
            originalAmount: existingEntry.amount,
            newAmount: expectedEntry.amount,
            adjustmentAmount,
            workerId: hoursContext.workerId,
            year: hoursContext.year,
            month: hoursContext.month
          });
          return {
            success: true,
            transactions: [transaction],
            notifications: [{
              type: "created",
              amount: adjustmentAmount,
              description: `GBHE Hourly adjustment (special): $${existingEntry.amount} \u2192 $${expectedEntry.amount} (adjustment: $${adjustmentAmount})`
            }],
            message: `Created special designation adjustment entry for $${adjustmentAmount}`
          };
        }
        return { success: true, transactions: [], message: "No action taken" };
      }
      async executeStandard(hoursContext, config, settings, ea) {
        const expectedEntry = await this.computeExpectedEntry(hoursContext, config, settings);
        const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.hoursId}`;
        const existingEntry = await storage.ledger.entries.getByChargePluginKey(
          this.metadata.id,
          chargePluginKey
        );
        if (!expectedEntry && !existingEntry) {
          return {
            success: true,
            transactions: [],
            message: "No charge applicable (employment status filtered or zero rate)"
          };
        }
        if (!expectedEntry && existingEntry) {
          await storage.ledger.entries.deleteByChargePluginKey(
            this.metadata.id,
            chargePluginKey
          );
          return {
            success: true,
            transactions: [],
            notifications: [{
              type: "deleted",
              amount: existingEntry.amount,
              description: `GBHE Hourly entry deleted: -$${existingEntry.amount}`
            }],
            message: "Deleted GBHE Hourly entry - no longer qualifying"
          };
        }
        if (expectedEntry && !existingEntry) {
          const transaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey: expectedEntry.chargePluginKey,
            chargePluginConfigId: config.id,
            accountId: config.account,
            entityType: settings.chargeTo === "worker" ? "worker" : "employer",
            entityId: settings.chargeTo === "worker" ? hoursContext.workerId : hoursContext.employerId,
            amount: expectedEntry.amount,
            description: expectedEntry.description,
            transactionDate: expectedEntry.transactionDate,
            referenceType: expectedEntry.referenceType,
            referenceId: expectedEntry.referenceId,
            metadata: expectedEntry.metadata
          };
          logger.info("Creating GBHE Hourly hourly entry", {
            service: "charge-plugin-gbhe-hourly",
            hoursId: hoursContext.hoursId,
            amount: expectedEntry.amount,
            hours: hoursContext.hours,
            rate: expectedEntry.metadata.rate
          });
          return {
            success: true,
            transactions: [transaction],
            notifications: [{
              type: "created",
              amount: expectedEntry.amount,
              description: `GBHE Hourly entry created: $${expectedEntry.amount}`
            }],
            message: `Created hourly entry for $${expectedEntry.amount}`
          };
        }
        if (expectedEntry && existingEntry) {
          const amountChanged = existingEntry.amount !== expectedEntry.amount;
          if (!amountChanged) {
            return {
              success: true,
              transactions: [],
              message: "GBHE Hourly entry already matches expected state"
            };
          }
          const existingAmount = parseFloat(existingEntry.amount);
          const newAmount = parseFloat(expectedEntry.amount);
          const adjustmentAmount = (newAmount - existingAmount).toFixed(2);
          const adjustmentKey = `${expectedEntry.chargePluginKey}:adj:${Date.now()}`;
          const prevHours = existingEntry.data?.hours ?? "?";
          const description = `GBHE Hourly Adjustment: ${prevHours} \u2192 ${hoursContext.hours} hrs @ $${expectedEntry.metadata.rate}/hr (${adjustmentAmount.startsWith("-") ? adjustmentAmount : "+" + adjustmentAmount})`;
          const transaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey: adjustmentKey,
            chargePluginConfigId: config.id,
            accountId: config.account,
            entityType: settings.chargeTo === "worker" ? "worker" : "employer",
            entityId: settings.chargeTo === "worker" ? hoursContext.workerId : hoursContext.employerId,
            amount: adjustmentAmount,
            description,
            transactionDate: expectedEntry.transactionDate,
            referenceType: "hour_adjustment",
            referenceId: hoursContext.hoursId,
            metadata: {
              ...expectedEntry.metadata,
              adjustmentType: "hours_change",
              originalEntryId: existingEntry.id,
              originalAmount: existingEntry.amount,
              newAmount: expectedEntry.amount,
              originalHours: prevHours,
              newHours: hoursContext.hours
            }
          };
          logger.info("Creating GBHE Hourly adjustment entry", {
            service: "charge-plugin-gbhe-hourly",
            hoursId: hoursContext.hoursId,
            originalAmount: existingEntry.amount,
            newAmount: expectedEntry.amount,
            adjustmentAmount,
            originalHours: prevHours,
            newHours: hoursContext.hours
          });
          return {
            success: true,
            transactions: [transaction],
            notifications: [{
              type: "created",
              amount: adjustmentAmount,
              description: `GBHE Hourly adjustment: $${existingEntry.amount} \u2192 $${expectedEntry.amount} (adjustment: $${adjustmentAmount})`
            }],
            message: `Created adjustment entry for $${adjustmentAmount}`
          };
        }
        return { success: true, transactions: [], message: "No action taken" };
      }
      async verifyEntry(entry, config) {
        const baseResult = {
          entryId: entry.id,
          chargePlugin: entry.chargePlugin,
          chargePluginKey: entry.chargePluginKey,
          isValid: true,
          discrepancies: [],
          actualAmount: entry.amount,
          expectedAmount: null,
          actualDescription: entry.memo,
          expectedDescription: null,
          referenceType: entry.referenceType,
          referenceId: entry.referenceId,
          transactionDate: entry.date
        };
        try {
          if (entry.referenceType === "hour_adjustment") {
            const data2 = entry.data;
            if (!data2?.originalAmount || !data2?.newAmount) {
              return {
                ...baseResult,
                isValid: false,
                discrepancies: ["Adjustment entry missing required metadata (originalAmount, newAmount)"]
              };
            }
            const expectedAdjustment = (parseFloat(data2.newAmount) - parseFloat(data2.originalAmount)).toFixed(2);
            const discrepancies2 = [];
            if (entry.amount !== expectedAdjustment) {
              discrepancies2.push(`Adjustment amount mismatch: expected ${expectedAdjustment}, found ${entry.amount}`);
            }
            return {
              ...baseResult,
              isValid: discrepancies2.length === 0,
              expectedAmount: expectedAdjustment,
              discrepancies: discrepancies2
            };
          }
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Invalid plugin configuration: ${validationResult.errors?.join(", ")}`]
            };
          }
          const settings = config.settings;
          if (!entry.referenceId) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry has no referenceId - cannot verify"]
            };
          }
          const data = entry.data;
          if (!data?.workerId || !data?.employerId || !data?.year || !data?.month) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry missing required metadata (workerId, employerId, year, month)"]
            };
          }
          const hoursContext = {
            trigger: "hours_saved" /* HOURS_SAVED */,
            hoursId: entry.referenceId,
            workerId: data.workerId,
            employerId: data.employerId,
            year: data.year,
            month: data.month,
            day: data.day ?? 1,
            hours: data.hours ?? 0,
            employmentStatusId: "",
            home: false
          };
          const expectedEntry = await this.computeExpectedEntry(hoursContext, config, settings);
          if (!expectedEntry) {
            return {
              ...baseResult,
              isValid: false,
              expectedAmount: "0.00",
              expectedDescription: null,
              discrepancies: ["Entry exists but no charge expected - entry should be deleted"]
            };
          }
          const discrepancies = [];
          const allEntriesForHours = await storage.ledger.entries.getByReferenceAndConfig(
            entry.referenceId,
            config.id
          );
          const adjustmentEntries = allEntriesForHours.filter((e) => e.referenceType === "hour_adjustment");
          const hasAdjustments = adjustmentEntries.length > 0;
          if (hasAdjustments) {
            const totalAmount = allEntriesForHours.reduce((sum, e) => sum + parseFloat(e.amount), 0);
            const expectedAmount = parseFloat(expectedEntry.amount);
            if (Math.abs(totalAmount - expectedAmount) > 0.01) {
              discrepancies.push(`Total amount mismatch (base + ${adjustmentEntries.length} adjustment(s)): expected ${expectedEntry.amount}, total is ${totalAmount.toFixed(2)}`);
            }
          } else {
            if (entry.amount !== expectedEntry.amount) {
              discrepancies.push(`Amount mismatch: expected ${expectedEntry.amount}, found ${entry.amount}`);
            }
          }
          return {
            ...baseResult,
            isValid: discrepancies.length === 0,
            expectedAmount: expectedEntry.amount,
            discrepancies
          };
        } catch (error) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [`Verification error: ${error instanceof Error ? error.message : String(error)}`]
          };
        }
      }
    };
    registerChargePlugin(new GbheHourlyChargePlugin());
  }
});

// server/services/sitespecific/gbhet/pension-sla.ts
function clearAccountCache() {
  cachedAccountId = null;
  cacheTimestamp = 0;
}
async function resolveAccountId(override) {
  if (override) {
    const overrideAccount = await storage.ledger.accounts.get(override);
    if (overrideAccount) return overrideAccount.id;
  }
  if (cachedAccountId && Date.now() - cacheTimestamp < CACHE_TTL_MS) return cachedAccountId;
  const activeConfig = pickFirstByAccountOrder(
    (await storage.pluginConfigs.search("charge", {
      pluginId: PLUGIN_ID,
      enabled: true
    })).map(toChargeConfig)
  );
  if (activeConfig?.account) {
    const configAccount = await storage.ledger.accounts.get(activeConfig.account);
    if (configAccount) {
      cachedAccountId = configAccount.id;
      cacheTimestamp = Date.now();
      return configAccount.id;
    }
  }
  const variable = await storage.variables.getByName(SLA_ACCOUNT_VARIABLE);
  const accountIdValue = variable?.value;
  if (!accountIdValue) {
    throw new SlaConfigError(
      `SLA ledger account not configured. Set the account in Pension SLA Settings.`
    );
  }
  const account = await storage.ledger.accounts.get(accountIdValue);
  if (!account) {
    throw new SlaConfigError(
      `Configured SLA ledger account not found. Check the Pension SLA Settings.`
    );
  }
  cachedAccountId = account.id;
  cacheTimestamp = Date.now();
  return account.id;
}
function findMatchingTier(tiers, totalHours) {
  const sorted = [...tiers].sort(
    (a, b) => parseFloat(b.minHours) - parseFloat(a.minHours)
  );
  for (const tier of sorted) {
    if (totalHours >= parseFloat(tier.minHours)) {
      return tier;
    }
  }
  return null;
}
async function computeSlaForWorkerYear(workerId, year, planYear, configId, accountIdOverride) {
  const totalHours = await storage.workerHours.getWorkerYearlyHoursTotal(workerId, year);
  const qualThreshold = parseFloat(planYear.qualificationThresholdHours) || 500;
  const qualified = totalHours >= qualThreshold;
  const tiers = await storage.gbhetPension.accrualTiers.getEffectiveTiersForYear(year);
  if (tiers.length === 0) {
    return {
      workerId,
      year,
      totalHours,
      accrualPct: 0,
      benefitRate: 0,
      plan: "N/A",
      amount: "0.00",
      description: "",
      tierId: null,
      qualified,
      qualificationThresholdHours: qualThreshold,
      created: false,
      updated: false,
      skipped: true,
      skipReason: "No accrual tiers configured for this year"
    };
  }
  const matchingTier = findMatchingTier(tiers, totalHours);
  if (!matchingTier) {
    return {
      workerId,
      year,
      totalHours,
      accrualPct: 0,
      benefitRate: 0,
      plan: "N/A",
      amount: "0.00",
      description: "",
      tierId: null,
      qualified,
      qualificationThresholdHours: qualThreshold,
      created: false,
      updated: false,
      skipped: true,
      skipReason: `Hours (${totalHours}) below minimum tier threshold`
    };
  }
  const accrualPct = parseFloat(matchingTier.accrualPct);
  const worker = await storage.workers.getWorker(workerId);
  if (!worker) {
    return {
      workerId,
      year,
      totalHours,
      accrualPct,
      benefitRate: 0,
      plan: "N/A",
      amount: "0.00",
      description: "",
      tierId: matchingTier.id,
      qualified,
      qualificationThresholdHours: qualThreshold,
      created: false,
      updated: false,
      skipped: true,
      skipReason: "Worker not found"
    };
  }
  const homeEmployerId = worker.denormHomeEmployerId;
  if (!homeEmployerId) {
    return {
      workerId,
      year,
      totalHours,
      accrualPct,
      benefitRate: 0,
      plan: "N/A",
      amount: "0.00",
      description: "",
      tierId: matchingTier.id,
      qualified,
      qualificationThresholdHours: qualThreshold,
      created: false,
      updated: false,
      skipped: true,
      skipReason: "Worker has no home employer assigned"
    };
  }
  const employerPlan = await storage.gbhetPension.employerPlans.getByEmployerId(homeEmployerId);
  const plan = employerPlan?.plan || "A";
  const benefitSchedule = await storage.gbhetPension.benefitSchedules.getByYearAndPlan(year, plan);
  if (!benefitSchedule) {
    return {
      workerId,
      year,
      totalHours,
      accrualPct,
      benefitRate: 0,
      plan,
      amount: "0.00",
      description: "",
      tierId: matchingTier.id,
      qualified,
      qualificationThresholdHours: qualThreshold,
      created: false,
      updated: false,
      skipped: true,
      skipReason: `No benefit schedule found for year ${year}, Plan ${plan}`
    };
  }
  const benefitRate = parseFloat(benefitSchedule.monthlyBenefitRate);
  const amount = (benefitRate * (accrualPct / 100)).toFixed(2);
  const description = `SLA ${year}: ${totalHours.toLocaleString()} hrs \u2192 ${accrualPct}% accrual \xD7 $${benefitRate.toFixed(2)} = $${amount} (Plan ${plan})`;
  const chargePluginKey = `sla:${workerId}:${year}`;
  const accountId = await resolveAccountId(accountIdOverride);
  const ea = await storage.ledger.ea.getOrCreate("worker", workerId, accountId);
  const existingEntry = await storage.ledger.entries.getByChargePluginKey(
    PLUGIN_ID,
    chargePluginKey
  );
  if (existingEntry) {
    const amountChanged = existingEntry.amount !== amount;
    const memoChanged = existingEntry.memo !== description;
    if (!amountChanged && !memoChanged) {
      return {
        workerId,
        year,
        totalHours,
        accrualPct,
        benefitRate,
        plan,
        amount,
        description,
        tierId: matchingTier.id,
        qualified,
        qualificationThresholdHours: qualThreshold,
        created: false,
        updated: false,
        skipped: true,
        skipReason: "Entry already matches expected values"
      };
    }
    await storage.ledger.entries.update(existingEntry.id, {
      amount,
      memo: description,
      data: {
        pluginId: PLUGIN_ID,
        workerId,
        year,
        totalHours,
        accrualPct,
        benefitRate,
        plan,
        tierId: matchingTier.id,
        qualified
      }
    });
    return {
      workerId,
      year,
      totalHours,
      accrualPct,
      benefitRate,
      plan,
      amount,
      description,
      tierId: matchingTier.id,
      qualified,
      qualificationThresholdHours: qualThreshold,
      created: false,
      updated: true,
      skipped: false
    };
  }
  await storage.ledger.entries.create({
    chargePlugin: PLUGIN_ID,
    chargePluginKey,
    chargePluginConfigId: configId,
    amount,
    eaId: ea.id,
    referenceType: REFERENCE_TYPE,
    referenceId: workerId,
    date: new Date(year, 11, 31),
    memo: description,
    data: {
      pluginId: PLUGIN_ID,
      workerId,
      year,
      totalHours,
      accrualPct,
      benefitRate,
      plan,
      tierId: matchingTier.id,
      qualified
    }
  });
  return {
    workerId,
    year,
    totalHours,
    accrualPct,
    benefitRate,
    plan,
    amount,
    description,
    tierId: matchingTier.id,
    qualified,
    qualificationThresholdHours: qualThreshold,
    created: true,
    updated: false,
    skipped: false
  };
}
async function computeSlaForWorker(workerId, configId) {
  const result = {
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    results: [],
    errorDetails: []
  };
  const allPlanYears = await storage.gbhetPension.planYears.getAll();
  const tieredYears = allPlanYears.filter((py) => py.accrualMethod === "tiered");
  for (const planYear of tieredYears) {
    try {
      result.processed++;
      const calcResult = await computeSlaForWorkerYear(
        workerId,
        planYear.year,
        planYear,
        configId
      );
      result.results.push(calcResult);
      if (calcResult.created) result.created++;
      else if (calcResult.updated) result.updated++;
      else if (calcResult.skipped) result.skipped++;
    } catch (error) {
      result.errors++;
      const msg = `Error computing SLA for worker ${workerId}, year ${planYear.year}: ${error instanceof Error ? error.message : String(error)}`;
      result.errorDetails.push(msg);
      logger.error(msg, { service: "gbhet-pension-sla" });
    }
  }
  try {
    const contribResult = await reconcileContributionForWorker(workerId, configId);
    result.contributionResult = contribResult;
    result.processed += contribResult.processed;
    result.created += contribResult.created;
    result.updated += contribResult.updated;
    result.skipped += contribResult.skipped;
    result.errors += contribResult.errors;
    result.errorDetails.push(...contribResult.errorDetails);
  } catch (error) {
    const msg = `Error during contribution reconciliation for worker ${workerId}: ${error instanceof Error ? error.message : String(error)}`;
    result.errorDetails.push(msg);
    logger.error(msg, { service: "gbhet-pension-sla" });
  }
  try {
    const varContribResult = await reconcileVariableContributionForWorker(workerId);
    result.varContribResult = varContribResult;
  } catch (error) {
    const msg = `Error during variable contribution reconciliation for worker ${workerId}: ${error instanceof Error ? error.message : String(error)}`;
    result.errorDetails.push(msg);
    logger.error(msg, { service: "gbhet-pension-sla" });
  }
  return result;
}
async function resolveWorkerIdFromEntryData(entry) {
  const data = entry.data;
  if (data?.workerId) return data.workerId;
  if ((entry.referenceType === "hour" || entry.referenceType === "hour_adjustment") && entry.referenceId) {
    try {
      const hours = await storage.workerHours.getWorkerHoursById(entry.referenceId);
      return hours?.workerId || null;
    } catch {
      return null;
    }
  }
  return null;
}
async function isSpecialDesignationWorker(workerId, specialDesignationMemberStatusIds) {
  if (specialDesignationMemberStatusIds.length === 0) return false;
  const worker = await storage.workers.getWorker(workerId);
  if (!worker || !worker.denormMsIds || worker.denormMsIds.length === 0) return false;
  return worker.denormMsIds.some((msId) => specialDesignationMemberStatusIds.includes(msId));
}
function cleanVariableValue(value) {
  if (typeof value !== "string") return null;
  return value.replace(/^"|"$/g, "").trim() || null;
}
async function resolveContributionContext() {
  const triggerVar = await storage.variables.getByName(SLA_TRIGGER_ACCOUNT_VARIABLE);
  const outputVar = await storage.variables.getByName(SLA_ACCOUNT_VARIABLE);
  const triggerAccountId = cleanVariableValue(triggerVar?.value);
  const outputAccountId = cleanVariableValue(outputVar?.value);
  if (!triggerAccountId || !outputAccountId) {
    logger.info("Contribution reconciliation skipped: trigger or output account not configured", {
      service: "gbhet-pension-sla"
    });
    return null;
  }
  const allPlanYears = await storage.gbhetPension.planYears.getAll();
  const contribYears = allPlanYears.filter((py) => py.accrualMethod === "contribution_pct");
  if (contribYears.length === 0) {
    return null;
  }
  const contribYearsByYear = new Map(contribYears.map((py) => [py.year, py]));
  const globalConfig = pickFirstByAccountOrder(
    (await storage.pluginConfigs.search("charge", {
      pluginId: CONTRIBUTION_PLUGIN_ID,
      scope: "global",
      employerId: null
    })).map(toChargeConfig)
  );
  const batchConfig = globalConfig ? void 0 : pickFirstByAccountOrder(
    (await storage.pluginConfigs.search("charge", {
      pluginId: CONTRIBUTION_PLUGIN_ID,
      scope: "batch",
      employerId: null
    })).map(toChargeConfig)
  );
  const effectiveConfig = globalConfig || batchConfig;
  const effectiveConfigId = effectiveConfig?.id || "batch";
  const settings = effectiveConfig?.settings || {};
  const specialDesignationIds = settings.specialDesignationMemberStatusIds || [];
  return { contribYearsByYear, effectiveConfigId, specialDesignationIds, outputAccountId };
}
function filterTriggerEntries(entries, contribYearsByYear, filterWorkerId) {
  return entries.filter((entry) => {
    if (entry.chargePlugin === CONTRIBUTION_PLUGIN_ID) return false;
    const entryDate = entry.date ? new Date(entry.date) : null;
    if (!entryDate) return false;
    const year = entryDate.getFullYear();
    if (!contribYearsByYear.has(year)) return false;
    if (filterWorkerId) {
      const data = entry.data;
      if (data?.workerId !== filterWorkerId) return false;
    }
    return true;
  });
}
async function processContributionEntry(entry, ctx, result) {
  result.processed++;
  try {
    const entryDate = new Date(entry.date);
    const year = entryDate.getFullYear();
    const planYear = ctx.contribYearsByYear.get(year);
    const workerId = await resolveWorkerIdFromEntryData(entry);
    let contributionPct;
    let isSpecial = false;
    if (workerId && ctx.specialDesignationIds.length > 0) {
      isSpecial = await isSpecialDesignationWorker(workerId, ctx.specialDesignationIds);
    }
    if (isSpecial) {
      contributionPct = planYear.specialDesignationContributionPct ? parseFloat(planYear.specialDesignationContributionPct) : planYear.contributionPct ? parseFloat(planYear.contributionPct) : 0;
    } else {
      contributionPct = planYear.contributionPct ? parseFloat(planYear.contributionPct) : 0;
    }
    if (contributionPct === 0) {
      result.skipped++;
      result.results.push({
        triggerEntryId: entry.id,
        year,
        sourceAmount: entry.amount,
        contributionPct: 0,
        slaAmount: "0.00",
        isSpecialDesignation: isSpecial,
        entityType: entry.entityType,
        entityId: entry.entityId,
        workerId,
        created: false,
        updated: false,
        skipped: true,
        skipReason: "Contribution rate is 0%"
      });
      return;
    }
    const triggerAmount = parseFloat(entry.amount);
    const slaAmount = (triggerAmount * (contributionPct / 100)).toFixed(2);
    const chargePluginKey = `${ctx.effectiveConfigId}:sla-contrib:${entry.id}`;
    (result.producedKeys ||= []).push(chargePluginKey);
    const pctLabel = isSpecial ? "special" : "regular";
    const description = `VDB SLA Contribution ${year}: $${entry.amount} \xD7 ${contributionPct}% (${pctLabel}) = $${slaAmount}`;
    const existingEntry = await storage.ledger.entries.getByChargePluginKey(
      CONTRIBUTION_PLUGIN_ID,
      chargePluginKey
    );
    if (existingEntry) {
      const amountChanged = existingEntry.amount !== slaAmount;
      const memoChanged = existingEntry.memo !== description;
      if (!amountChanged && !memoChanged) {
        result.skipped++;
        result.results.push({
          triggerEntryId: entry.id,
          year,
          sourceAmount: entry.amount,
          contributionPct,
          slaAmount,
          isSpecialDesignation: isSpecial,
          entityType: entry.entityType,
          entityId: entry.entityId,
          workerId,
          created: false,
          updated: false,
          skipped: true,
          skipReason: "SLA contribution entry already matches"
        });
        return;
      }
      await storage.ledger.entries.update(existingEntry.id, {
        amount: slaAmount,
        memo: description,
        data: {
          pluginId: CONTRIBUTION_PLUGIN_ID,
          sourceEntryId: entry.id,
          sourceAmount: entry.amount,
          contributionPct,
          year,
          isSpecialDesignation: isSpecial,
          sourceEntityType: entry.entityType,
          sourceEntityId: entry.entityId,
          workerId
        }
      });
      result.updated++;
      result.results.push({
        triggerEntryId: entry.id,
        year,
        sourceAmount: entry.amount,
        contributionPct,
        slaAmount,
        isSpecialDesignation: isSpecial,
        entityType: entry.entityType,
        entityId: entry.entityId,
        workerId,
        created: false,
        updated: true,
        skipped: false
      });
    } else {
      if (!workerId) {
        result.skipped++;
        result.results.push({
          triggerEntryId: entry.id,
          year,
          sourceAmount: entry.amount,
          contributionPct,
          slaAmount,
          isSpecialDesignation: isSpecial,
          entityType: entry.entityType,
          entityId: entry.entityId,
          workerId,
          created: false,
          updated: false,
          skipped: true,
          skipReason: "Could not resolve worker ID"
        });
        return;
      }
      const ea = await storage.ledger.ea.getOrCreate(
        "worker",
        workerId,
        ctx.outputAccountId
      );
      await storage.ledger.entries.create({
        chargePlugin: CONTRIBUTION_PLUGIN_ID,
        chargePluginKey,
        chargePluginConfigId: ctx.effectiveConfigId,
        amount: slaAmount,
        eaId: ea.id,
        referenceType: CONTRIBUTION_REFERENCE_TYPE,
        referenceId: entry.id,
        date: entryDate,
        memo: description,
        data: {
          pluginId: CONTRIBUTION_PLUGIN_ID,
          sourceEntryId: entry.id,
          sourceAmount: entry.amount,
          contributionPct,
          year,
          isSpecialDesignation: isSpecial,
          sourceEntityType: entry.entityType,
          sourceEntityId: entry.entityId,
          workerId
        }
      });
      result.created++;
      result.results.push({
        triggerEntryId: entry.id,
        year,
        sourceAmount: entry.amount,
        contributionPct,
        slaAmount,
        isSpecialDesignation: isSpecial,
        entityType: entry.entityType,
        entityId: entry.entityId,
        workerId,
        created: true,
        updated: false,
        skipped: false
      });
    }
  } catch (error) {
    result.errors++;
    const msg = `Error reconciling contribution for trigger entry ${entry.id}: ${error instanceof Error ? error.message : String(error)}`;
    result.errorDetails.push(msg);
    logger.error(msg, { service: "gbhet-pension-sla" });
  }
}
async function reconcileContributionForWorker(workerId, configId) {
  const result = {
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    results: [],
    errorDetails: []
  };
  const ctx = await resolveContributionContext();
  if (!ctx) return result;
  const triggerVar = await storage.variables.getByName(SLA_TRIGGER_ACCOUNT_VARIABLE);
  const triggerAccountId = cleanVariableValue(triggerVar?.value);
  if (!triggerAccountId) return result;
  const triggerEntries = await storage.ledger.entries.getRawByAccountId(triggerAccountId);
  const filteredEntries = filterTriggerEntries(triggerEntries, ctx.contribYearsByYear, workerId);
  for (const entry of filteredEntries) {
    await processContributionEntry(entry, ctx, result);
  }
  logger.info("Worker contribution reconciliation completed", {
    service: "gbhet-pension-sla",
    workerId,
    processed: result.processed,
    created: result.created,
    updated: result.updated,
    skipped: result.skipped,
    errors: result.errors
  });
  return result;
}
async function reconcileContributionPctYears(configId) {
  const result = {
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    results: [],
    errorDetails: []
  };
  const ctx = await resolveContributionContext();
  if (!ctx) return result;
  const triggerVar = await storage.variables.getByName(SLA_TRIGGER_ACCOUNT_VARIABLE);
  const triggerAccountId = cleanVariableValue(triggerVar?.value);
  if (!triggerAccountId) return result;
  const triggerEntries = await storage.ledger.entries.getRawByAccountId(triggerAccountId);
  const filteredEntries = filterTriggerEntries(triggerEntries, ctx.contribYearsByYear);
  for (const entry of filteredEntries) {
    await processContributionEntry(entry, ctx, result);
  }
  if (result.errors > 0) {
    logger.warn("Skipping SLA contribution orphan sweep due to processing errors", {
      service: "gbhet-pension-sla",
      errors: result.errors
    });
  } else {
    try {
      const knownKeys = new Set(result.producedKeys || []);
      const orphansDeleted = await storage.ledger.entries.deleteOrphansByChargePluginAndKnownKeys(
        CONTRIBUTION_PLUGIN_ID,
        ctx.outputAccountId,
        knownKeys
      );
      result.orphansDeleted = orphansDeleted;
      if (orphansDeleted > 0) {
        logger.info("SLA contribution orphan sweep removed entries", {
          service: "gbhet-pension-sla",
          orphansDeleted,
          knownKeyCount: knownKeys.size
        });
      }
    } catch (error) {
      const msg = `Error during SLA contribution orphan sweep: ${error instanceof Error ? error.message : String(error)}`;
      result.errorDetails.push(msg);
      logger.error(msg, { service: "gbhet-pension-sla" });
    }
  }
  logger.info("Contribution % reconciliation completed", {
    service: "gbhet-pension-sla",
    processed: result.processed,
    created: result.created,
    updated: result.updated,
    skipped: result.skipped,
    errors: result.errors
  });
  return result;
}
async function computeSlaForAllWorkers(configId) {
  const result = {
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    results: [],
    errorDetails: []
  };
  const allPlanYears = await storage.gbhetPension.planYears.getAll();
  const tieredYears = allPlanYears.filter((py) => py.accrualMethod === "tiered");
  if (tieredYears.length > 0) {
    const allWorkers = await storage.workers.getAllWorkers();
    for (const worker of allWorkers) {
      const workerId = worker.id;
      for (const planYear of tieredYears) {
        try {
          result.processed++;
          const calcResult = await computeSlaForWorkerYear(
            workerId,
            planYear.year,
            planYear,
            configId
          );
          result.results.push(calcResult);
          if (calcResult.created) result.created++;
          else if (calcResult.updated) result.updated++;
          else if (calcResult.skipped) result.skipped++;
        } catch (error) {
          result.errors++;
          const msg = `Error computing SLA for worker ${workerId}, year ${planYear.year}: ${error instanceof Error ? error.message : String(error)}`;
          result.errorDetails.push(msg);
          logger.error(msg, { service: "gbhet-pension-sla" });
        }
      }
    }
  }
  try {
    const contribResult = await reconcileContributionPctYears(configId);
    result.contributionResult = contribResult;
    result.processed += contribResult.processed;
    result.created += contribResult.created;
    result.updated += contribResult.updated;
    result.skipped += contribResult.skipped;
    result.errors += contribResult.errors;
    result.errorDetails.push(...contribResult.errorDetails);
  } catch (error) {
    const msg = `Error during contribution % reconciliation: ${error instanceof Error ? error.message : String(error)}`;
    result.errorDetails.push(msg);
    logger.error(msg, { service: "gbhet-pension-sla" });
  }
  try {
    const varContribResult = await reconcileVariableContributionForAllWorkers();
    result.varContribResult = varContribResult;
  } catch (error) {
    const msg = `Error during variable contribution reconciliation: ${error instanceof Error ? error.message : String(error)}`;
    result.errorDetails.push(msg);
    logger.error(msg, { service: "gbhet-pension-sla" });
  }
  return result;
}
async function resolveVarContribAccounts() {
  const [sourceVar, targetVar] = await Promise.all([
    storage.variables.getByName(VAR_CONTRIB_SOURCE_ACCOUNT_VARIABLE),
    storage.variables.getByName(VAR_CONTRIB_TARGET_ACCOUNT_VARIABLE)
  ]);
  const sourceId = cleanVariableValue(sourceVar?.value);
  const targetId = cleanVariableValue(targetVar?.value);
  if (!sourceId || !targetId) return null;
  return { sourceAccountId: sourceId, targetAccountId: targetId };
}
async function resolveVarContribConfigId() {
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
  return batchConfig?.id || "batch";
}
async function reconcileVariableContributionForWorker(workerId) {
  const result = {
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    errorDetails: []
  };
  const accounts = await resolveVarContribAccounts();
  if (!accounts) {
    logger.info("Variable contribution reconciliation skipped: accounts not configured", {
      service: "gbhet-pension-sla"
    });
    return result;
  }
  const configId = await resolveVarContribConfigId();
  const allPlanYears = await storage.gbhetPension.planYears.getAll();
  const planYearsByYear = new Map(allPlanYears.map((py) => [py.year, py]));
  const workerEa = await storage.ledger.ea.getByEntityAndAccount("worker", workerId, accounts.sourceAccountId);
  if (!workerEa) return result;
  const allEntries = await storage.ledger.entries.getByEaId(workerEa.id);
  const slaEntries = allEntries.filter(
    (e) => e.chargePlugin === CONTRIBUTION_PLUGIN_ID || e.chargePlugin === PLUGIN_ID
  );
  for (const slaEntry of slaEntries) {
    result.processed++;
    try {
      const entryDate = slaEntry.date ? new Date(slaEntry.date) : null;
      if (!entryDate) {
        result.skipped++;
        continue;
      }
      const year = entryDate.getFullYear();
      const planYear = planYearsByYear.get(year);
      if (!planYear || !planYear.shareValue) {
        result.skipped++;
        continue;
      }
      const shareValue = parseFloat(planYear.shareValue);
      if (shareValue <= 0) {
        result.skipped++;
        continue;
      }
      const slaAmount = parseFloat(slaEntry.amount);
      const shares = slaAmount / shareValue;
      const sharesStr = shares.toFixed(6);
      const chargePluginKey = `${configId}:var-contrib:${slaEntry.id}`;
      (result.producedKeys ||= []).push(chargePluginKey);
      const description = `VDB Shares ${year}: $${slaEntry.amount} \xF7 $${shareValue.toFixed(2)}/share = ${sharesStr} shares`;
      const existingEntry = await storage.ledger.entries.getByChargePluginKey(
        VAR_CONTRIB_PLUGIN_ID,
        chargePluginKey
      );
      if (existingEntry) {
        const amountChanged = existingEntry.amount !== sharesStr;
        const memoChanged = existingEntry.memo !== description;
        if (!amountChanged && !memoChanged) {
          result.skipped++;
          continue;
        }
        await storage.ledger.entries.update(existingEntry.id, {
          amount: sharesStr,
          memo: description,
          data: {
            pluginId: VAR_CONTRIB_PLUGIN_ID,
            sourceEntryId: slaEntry.id,
            sourceAmount: slaEntry.amount,
            shareValue: planYear.shareValue,
            shares: sharesStr,
            year,
            workerId
          }
        });
        result.updated++;
      } else {
        const targetEa = await storage.ledger.ea.getOrCreate(
          "worker",
          workerId,
          accounts.targetAccountId
        );
        await storage.ledger.entries.create({
          chargePlugin: VAR_CONTRIB_PLUGIN_ID,
          chargePluginKey,
          chargePluginConfigId: configId,
          amount: sharesStr,
          eaId: targetEa.id,
          referenceType: VAR_CONTRIB_REFERENCE_TYPE,
          referenceId: slaEntry.id,
          date: entryDate,
          memo: description,
          data: {
            pluginId: VAR_CONTRIB_PLUGIN_ID,
            sourceEntryId: slaEntry.id,
            sourceAmount: slaEntry.amount,
            shareValue: planYear.shareValue,
            shares: sharesStr,
            year,
            workerId
          }
        });
        result.created++;
      }
    } catch (error) {
      result.errors++;
      const msg = `Error reconciling variable contribution for SLA entry ${slaEntry.id}: ${error instanceof Error ? error.message : String(error)}`;
      result.errorDetails.push(msg);
      logger.error(msg, { service: "gbhet-pension-sla" });
    }
  }
  if (result.created > 0 || result.updated > 0) {
    logger.info("Worker variable contribution reconciliation completed", {
      service: "gbhet-pension-sla",
      workerId,
      processed: result.processed,
      created: result.created,
      updated: result.updated,
      skipped: result.skipped,
      errors: result.errors
    });
  }
  return result;
}
async function reconcileVariableContributionForAllWorkers() {
  const result = {
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    errorDetails: []
  };
  const accounts = await resolveVarContribAccounts();
  if (!accounts) {
    logger.info("Batch variable contribution reconciliation skipped: accounts not configured", {
      service: "gbhet-pension-sla"
    });
    return result;
  }
  const allWorkers = await storage.workers.getAllWorkers();
  const aggregatedKeys = [];
  for (const worker of allWorkers) {
    try {
      const workerResult = await reconcileVariableContributionForWorker(worker.id);
      result.processed += workerResult.processed;
      result.created += workerResult.created;
      result.updated += workerResult.updated;
      result.skipped += workerResult.skipped;
      result.errors += workerResult.errors;
      result.errorDetails.push(...workerResult.errorDetails);
      if (workerResult.producedKeys) aggregatedKeys.push(...workerResult.producedKeys);
    } catch (error) {
      result.errors++;
      const msg = `Error reconciling variable contribution for worker ${worker.id}: ${error instanceof Error ? error.message : String(error)}`;
      result.errorDetails.push(msg);
      logger.error(msg, { service: "gbhet-pension-sla" });
    }
  }
  result.producedKeys = aggregatedKeys;
  if (result.errors > 0) {
    logger.warn("Skipping variable contribution orphan sweep due to per-worker errors", {
      service: "gbhet-pension-sla",
      errors: result.errors
    });
  } else {
    try {
      const knownKeys = new Set(aggregatedKeys);
      const orphansDeleted = await storage.ledger.entries.deleteOrphansByChargePluginAndKnownKeys(
        VAR_CONTRIB_PLUGIN_ID,
        accounts.targetAccountId,
        knownKeys
      );
      result.orphansDeleted = orphansDeleted;
      if (orphansDeleted > 0) {
        logger.info("Variable contribution orphan sweep removed entries", {
          service: "gbhet-pension-sla",
          orphansDeleted,
          knownKeyCount: knownKeys.size
        });
      }
    } catch (error) {
      const msg = `Error during variable contribution orphan sweep: ${error instanceof Error ? error.message : String(error)}`;
      result.errorDetails.push(msg);
      logger.error(msg, { service: "gbhet-pension-sla" });
    }
  }
  logger.info("Batch variable contribution reconciliation completed", {
    service: "gbhet-pension-sla",
    processed: result.processed,
    created: result.created,
    updated: result.updated,
    skipped: result.skipped,
    errors: result.errors
  });
  return result;
}
var SlaConfigError, PLUGIN_ID, REFERENCE_TYPE, SLA_ACCOUNT_VARIABLE, SLA_TRIGGER_ACCOUNT_VARIABLE, cachedAccountId, cacheTimestamp, CACHE_TTL_MS, CONTRIBUTION_PLUGIN_ID, CONTRIBUTION_REFERENCE_TYPE, VAR_CONTRIB_PLUGIN_ID, VAR_CONTRIB_REFERENCE_TYPE, VAR_CONTRIB_SOURCE_ACCOUNT_VARIABLE, VAR_CONTRIB_TARGET_ACCOUNT_VARIABLE;
var init_pension_sla = __esm({
  "server/services/sitespecific/gbhet/pension-sla.ts"() {
    "use strict";
    init_storage();
    init_charge_config_resolution();
    init_logger();
    SlaConfigError = class extends Error {
      constructor(message) {
        super(message);
        this.name = "SlaConfigError";
      }
    };
    PLUGIN_ID = "gbhet-pension-sla-hourly";
    REFERENCE_TYPE = "pension_sla";
    SLA_ACCOUNT_VARIABLE = "gbhet_pension_sla_account_id";
    SLA_TRIGGER_ACCOUNT_VARIABLE = "gbhet_pension_sla_trigger_account_id";
    cachedAccountId = null;
    cacheTimestamp = 0;
    CACHE_TTL_MS = 6e4;
    CONTRIBUTION_PLUGIN_ID = "gbhet-pension-sla-contribution";
    CONTRIBUTION_REFERENCE_TYPE = "pension_sla_contribution";
    VAR_CONTRIB_PLUGIN_ID = "gbhet-pension-variable-contribution";
    VAR_CONTRIB_REFERENCE_TYPE = "pension_variable_contribution";
    VAR_CONTRIB_SOURCE_ACCOUNT_VARIABLE = "gbhet_pension_var_contrib_source_account_id";
    VAR_CONTRIB_TARGET_ACCOUNT_VARIABLE = "gbhet_pension_var_contrib_target_account_id";
  }
});

// server/plugins/ledger/charge/plugins/gbhetPensionSlaHourly.ts
import { z as z3 } from "zod";
var PLUGIN_ID2, settingsSchema, GbhetPensionSlaHourlyPlugin, plugin;
var init_gbhetPensionSlaHourly = __esm({
  "server/plugins/ledger/charge/plugins/gbhetPensionSlaHourly.ts"() {
    "use strict";
    init_base();
    init_types();
    init_registry();
    init_logger();
    init_database();
    init_pension_sla();
    PLUGIN_ID2 = "gbhet-pension-sla-hourly";
    settingsSchema = z3.object({
      enabled: z3.boolean().optional()
    });
    GbhetPensionSlaHourlyPlugin = class extends ChargePlugin {
      constructor() {
        super(...arguments);
        this.metadata = {
          id: PLUGIN_ID2,
          name: "GBHE Pension SLA (Hourly Trigger)",
          description: "On worker hours changes for a tiered plan year, recomputes the worker's annual SLA tier value and writes/updates a Dec-31 ledger entry (idempotent on workerId+year).",
          triggers: ["hours_saved" /* HOURS_SAVED */],
          defaultScope: "global",
          configSchema: {
            type: "object",
            properties: {}
          },
          requiredComponent: "sitespecific.gbhet.pension"
        };
      }
      async execute(context, config) {
        if (context.trigger !== "hours_saved" /* HOURS_SAVED */) {
          return { success: false, transactions: [], error: `Wrong trigger type: ${context.trigger}` };
        }
        const ctx = context;
        try {
          const planYears = await storage.gbhetPension.planYears.getAll();
          const planYear = planYears.find((py) => py.year === ctx.year);
          if (!planYear) {
            return { success: true, transactions: [], message: `No plan year configured for ${ctx.year}` };
          }
          if (planYear.accrualMethod !== "tiered") {
            return { success: true, transactions: [], message: `Plan year ${ctx.year} is not tiered` };
          }
          const result = await computeSlaForWorkerYear(
            ctx.workerId,
            ctx.year,
            planYear,
            config.id,
            config.account
          );
          const transactions = [];
          if (result.created || result.updated) {
            logger.debug("SLA hourly plugin updated entry", {
              service: PLUGIN_ID2,
              workerId: ctx.workerId,
              year: ctx.year,
              amount: result.amount,
              changeType: result.created ? "create" : "update"
            });
          }
          return {
            success: true,
            transactions,
            message: result.skipped ? `Worker ${ctx.workerId} year ${ctx.year} SLA unchanged` : `Worker ${ctx.workerId} year ${ctx.year} SLA ${result.created ? "created" : "updated"}: $${result.amount}`
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          logger.error("Failed to compute SLA hourly", {
            service: PLUGIN_ID2,
            workerId: ctx.workerId,
            year: ctx.year,
            error: message
          });
          return { success: false, transactions: [], error: message };
        }
      }
      async verifyEntry(entry, config) {
        const baseResult = {
          entryId: entry.id,
          chargePlugin: entry.chargePlugin,
          chargePluginKey: entry.chargePluginKey,
          isValid: true,
          discrepancies: [],
          actualAmount: entry.amount,
          expectedAmount: null,
          actualDescription: entry.memo,
          expectedDescription: null,
          referenceType: entry.referenceType,
          referenceId: entry.referenceId,
          transactionDate: entry.date
        };
        const validationResult = this.validateSettings(config.settings);
        if (!validationResult.valid) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [`Invalid plugin configuration: ${validationResult.errors?.join(", ")}`]
          };
        }
        return baseResult;
      }
    };
    plugin = new GbhetPensionSlaHourlyPlugin();
    registerChargePlugin(plugin);
  }
});

// server/plugins/ledger/charge/plugins/paymentSimpleAllocation.ts
import { z as z4 } from "zod";
var unifiedOptionsStorage, paymentSimpleAllocationSettingsSchema, PaymentSimpleAllocationPlugin;
var init_paymentSimpleAllocation = __esm({
  "server/plugins/ledger/charge/plugins/paymentSimpleAllocation.ts"() {
    "use strict";
    init_base();
    init_types();
    init_registry();
    init_logger();
    init_storage();
    init_unified_options();
    init_currency();
    init_date();
    unifiedOptionsStorage = createUnifiedOptionsStorage();
    paymentSimpleAllocationSettingsSchema = z4.object({});
    PaymentSimpleAllocationPlugin = class extends ChargePlugin {
      constructor() {
        super(...arguments);
        this.metadata = {
          id: "payment-simple-allocation",
          name: "Payment Simple Allocation",
          description: "Automatically creates ledger entries when payments are saved. Only applies to payments on configured accounts.",
          triggers: ["payment_saved" /* PAYMENT_SAVED */],
          defaultScope: "global",
          configSchema: {
            type: "object",
            properties: {}
          }
        };
      }
      computeExpectedEntry(paymentContext, configId, currencyLabel, paymentTypeName, statementYmd) {
        if (paymentContext.status !== "cleared") {
          return null;
        }
        const paymentAmount = parseFloat(paymentContext.amount);
        const allocatedAmount = -paymentAmount;
        const transactionDate = paymentContext.dateReceived || paymentContext.dateCleared || /* @__PURE__ */ new Date();
        const description = `${currencyLabel} Payment: ${paymentTypeName}`;
        const ymdSuffix = statementYmd ? `:${statementYmd}` : "";
        const keySuffix = paymentContext.allocationId ? `${paymentContext.paymentId}:${paymentContext.ledgerEaId}${ymdSuffix}` : `${paymentContext.paymentId}${ymdSuffix}`;
        return {
          chargePluginKey: `${configId}:${keySuffix}`,
          amount: allocatedAmount.toFixed(2),
          description,
          memo: paymentContext.memo || null,
          transactionDate,
          statementYmd: statementYmd || dateToYmd(transactionDate),
          eaId: paymentContext.ledgerEaId,
          referenceType: "payment",
          referenceId: paymentContext.paymentId,
          metadata: {
            pluginId: this.metadata.id,
            pluginConfigId: configId,
            paymentId: paymentContext.paymentId,
            originalAmount: paymentContext.amount,
            ledgerEaId: paymentContext.ledgerEaId,
            allocationId: paymentContext.allocationId || null
          }
        };
      }
      async execute(context, config) {
        if (context.trigger !== "payment_saved" /* PAYMENT_SAVED */) {
          return {
            success: false,
            transactions: [],
            error: `Payment Simple Allocation plugin only handles PAYMENT_SAVED trigger, got ${context.trigger}`
          };
        }
        const paymentContext = context;
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            logger.error("Invalid settings for Payment Simple Allocation plugin", {
              service: "charge-plugin-payment-simple-allocation",
              errors: validationResult.errors,
              configId: config.id
            });
            return {
              success: false,
              transactions: [],
              error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`
            };
          }
          if (!config.account) {
            return {
              success: true,
              transactions: [],
              message: "No ledger account configured for this charge plugin"
            };
          }
          if (config.account !== paymentContext.accountId) {
            logger.debug("Payment account does not match configured account, skipping", {
              service: "charge-plugin-payment-simple-allocation",
              paymentId: paymentContext.paymentId,
              accountId: paymentContext.accountId,
              configuredAccount: config.account
            });
            return {
              success: true,
              transactions: [],
              message: "Payment account does not match configured account"
            };
          }
          const paymentType = await unifiedOptionsStorage.get("ledger-payment-type", paymentContext.paymentTypeId);
          const paymentTypeName = paymentType?.name || "Unknown";
          const currencyCode = paymentType?.currencyCode || "USD";
          const currency = getCurrency(currencyCode);
          const currencyLabel = currency?.label || currencyCode;
          const resolvedStatementYmd = paymentContext.allocationStatementYmd || void 0;
          const expectedEntry = this.computeExpectedEntry(paymentContext, config.id, currencyLabel, paymentTypeName, resolvedStatementYmd);
          const notifications = [];
          if (paymentContext.allocationId) {
            const matchingKey = expectedEntry?.chargePluginKey;
            let existingEntry;
            if (matchingKey) {
              const allEntries = await storage.ledger.entries.getByReferenceAndConfig(
                paymentContext.paymentId,
                config.id
              );
              existingEntry = allEntries.find(
                (e) => e.chargePlugin === this.metadata.id && e.chargePluginKey === matchingKey
              );
            }
            if (existingEntry) {
              await storage.ledger.entries.delete(existingEntry.id);
              logger.info("Deleted existing allocation entry for replacement", {
                service: "charge-plugin-payment-simple-allocation",
                paymentId: paymentContext.paymentId,
                deletedEntryId: existingEntry.id,
                chargePluginKey: matchingKey
              });
            }
            if (!expectedEntry) {
              if (existingEntry) {
                notifications.push({
                  type: "deleted",
                  amount: existingEntry.amount,
                  description: `Deleted allocation ledger entry: -$${Math.abs(parseFloat(existingEntry.amount)).toFixed(2)}`
                });
              }
              return {
                success: true,
                transactions: [],
                notifications,
                message: `Payment status is ${paymentContext.status}, no entry needed for this allocation`
              };
            }
            const transaction2 = {
              chargePlugin: this.metadata.id,
              chargePluginKey: expectedEntry.chargePluginKey,
              chargePluginConfigId: config.id,
              accountId: paymentContext.accountId,
              entityType: paymentContext.entityType,
              entityId: paymentContext.entityId,
              amount: expectedEntry.amount,
              description: expectedEntry.description,
              memo: expectedEntry.memo,
              transactionDate: expectedEntry.transactionDate,
              statementYmd: expectedEntry.statementYmd,
              referenceType: expectedEntry.referenceType,
              referenceId: expectedEntry.referenceId,
              metadata: expectedEntry.metadata
            };
            const actionType2 = existingEntry ? "updated" : "created";
            notifications.push({
              type: actionType2,
              amount: expectedEntry.amount,
              description: `Ledger entry ${actionType2}: -$${Math.abs(parseFloat(expectedEntry.amount)).toFixed(2)}`
            });
            return {
              success: true,
              transactions: [transaction2],
              notifications,
              message: `${actionType2 === "updated" ? "Replaced" : "Created"} entry for allocation $${Math.abs(parseFloat(expectedEntry.amount)).toFixed(2)}`
            };
          }
          const existingEntries = await storage.ledger.entries.getByReferenceAndConfig(
            paymentContext.paymentId,
            config.id
          );
          const ourEntries = existingEntries.filter((e) => e.chargePlugin === this.metadata.id);
          for (const staleEntry of ourEntries) {
            await storage.ledger.entries.delete(staleEntry.id);
            logger.info("Deleted stale ledger entry", {
              service: "charge-plugin-payment-simple-allocation",
              paymentId: paymentContext.paymentId,
              deletedEntryId: staleEntry.id,
              previousAmount: staleEntry.amount,
              previousKey: staleEntry.chargePluginKey
            });
          }
          if (!expectedEntry) {
            if (ourEntries.length > 0) {
              const totalDeleted = ourEntries.reduce((sum, e) => sum + Math.abs(parseFloat(e.amount)), 0);
              notifications.push({
                type: "deleted",
                amount: (-totalDeleted).toFixed(2),
                description: `Deleted ${ourEntries.length} ledger entry(s): -$${totalDeleted.toFixed(2)}`
              });
            }
            return {
              success: true,
              transactions: [],
              notifications,
              message: ourEntries.length > 0 ? `Deleted ${ourEntries.length} stale entry(s) - payment status is ${paymentContext.status}` : `Payment status is ${paymentContext.status}, no entry needed`
            };
          }
          const transaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey: expectedEntry.chargePluginKey,
            chargePluginConfigId: config.id,
            accountId: paymentContext.accountId,
            entityType: paymentContext.entityType,
            entityId: paymentContext.entityId,
            amount: expectedEntry.amount,
            description: expectedEntry.description,
            memo: expectedEntry.memo,
            transactionDate: expectedEntry.transactionDate,
            statementYmd: expectedEntry.statementYmd,
            referenceType: expectedEntry.referenceType,
            referenceId: expectedEntry.referenceId,
            metadata: expectedEntry.metadata
          };
          const actionType = ourEntries.length > 0 ? "recreated" : "created";
          logger.info(`${actionType} ledger entry for cleared payment`, {
            service: "charge-plugin-payment-simple-allocation",
            paymentId: paymentContext.paymentId,
            amount: expectedEntry.amount,
            deletedStaleCount: ourEntries.length
          });
          notifications.push({
            type: ourEntries.length > 0 ? "updated" : "created",
            amount: expectedEntry.amount,
            description: ourEntries.length > 0 ? `Ledger entry updated: -$${Math.abs(parseFloat(expectedEntry.amount)).toFixed(2)}` : `Ledger entry created: -$${Math.abs(parseFloat(expectedEntry.amount)).toFixed(2)}`
          });
          return {
            success: true,
            transactions: [transaction],
            notifications,
            message: ourEntries.length > 0 ? `Replaced ${ourEntries.length} stale entry(s) with correct entry` : `Created entry for $${Math.abs(parseFloat(expectedEntry.amount)).toFixed(2)} allocation`
          };
        } catch (error) {
          logger.error("Payment Simple Allocation plugin execution failed", {
            service: "charge-plugin-payment-simple-allocation",
            paymentId: paymentContext.paymentId,
            error: error instanceof Error ? error.message : String(error)
          });
          return {
            success: false,
            transactions: [],
            error: error instanceof Error ? error.message : "Unknown error occurred"
          };
        }
      }
      async verifyEntry(entry, config) {
        const baseResult = {
          entryId: entry.id,
          chargePlugin: entry.chargePlugin,
          chargePluginKey: entry.chargePluginKey,
          isValid: true,
          discrepancies: [],
          actualAmount: entry.amount,
          expectedAmount: null,
          actualDescription: entry.memo,
          expectedDescription: null,
          referenceType: entry.referenceType,
          referenceId: entry.referenceId,
          transactionDate: entry.date
        };
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Invalid plugin configuration: ${validationResult.errors?.join(", ")}`]
            };
          }
          if (!config.account) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["No ledger account configured for this charge plugin"]
            };
          }
          if (!entry.referenceId) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry has no referenceId - cannot verify"]
            };
          }
          const payment = await storage.ledger.payments.get(entry.referenceId);
          if (!payment) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Referenced payment ${entry.referenceId} no longer exists - orphaned entry`]
            };
          }
          const ea = await storage.ledger.ea.get(payment.ledgerEaId);
          if (!ea) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Payment's EA ${payment.ledgerEaId} no longer exists`]
            };
          }
          if (config.account !== ea.accountId) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Payment account ${ea.accountId} does not match the configured account - entry should not exist`]
            };
          }
          const paymentContext = {
            trigger: "payment_saved" /* PAYMENT_SAVED */,
            paymentId: payment.id,
            amount: payment.amount,
            status: payment.status,
            ledgerEaId: payment.ledgerEaId,
            accountId: ea.accountId,
            entityType: ea.entityType,
            entityId: ea.entityId,
            dateReceived: payment.dateReceived,
            dateCleared: payment.dateCleared,
            memo: payment.memo,
            paymentTypeId: payment.paymentType
          };
          const verifyPaymentType = await unifiedOptionsStorage.get("ledger-payment-type", payment.paymentType);
          const verifyPaymentTypeName = verifyPaymentType?.name || "Unknown";
          const verifyCurrencyCode = verifyPaymentType?.currencyCode || "USD";
          const verifyCurrency = getCurrency(verifyCurrencyCode);
          const verifyCurrencyLabel = verifyCurrency?.label || verifyCurrencyCode;
          const expectedEntry = this.computeExpectedEntry(paymentContext, config.id, verifyCurrencyLabel, verifyPaymentTypeName);
          if (!expectedEntry) {
            return {
              ...baseResult,
              isValid: false,
              expectedAmount: "0.00",
              expectedDescription: null,
              discrepancies: [`Entry exists but payment status is "${payment.status}" (not "cleared") - entry should be deleted`]
            };
          }
          const discrepancies = [];
          if (entry.amount !== expectedEntry.amount) {
            discrepancies.push(`Amount mismatch: expected ${expectedEntry.amount}, found ${entry.amount}`);
          }
          if (entry.memo !== expectedEntry.description) {
            discrepancies.push(`Description mismatch: expected "${expectedEntry.description}", found "${entry.memo}"`);
          }
          return {
            ...baseResult,
            isValid: discrepancies.length === 0,
            expectedAmount: expectedEntry.amount,
            expectedDescription: expectedEntry.description,
            discrepancies
          };
        } catch (error) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [`Verification error: ${error instanceof Error ? error.message : String(error)}`]
          };
        }
      }
    };
    registerChargePlugin(new PaymentSimpleAllocationPlugin());
  }
});

// server/plugins/ledger/charge/plugins/btuStewardAttendance.ts
import { z as z5 } from "zod";
var btuStewardAttendanceSettingsSchema, BtuStewardAttendancePlugin;
var init_btuStewardAttendance = __esm({
  "server/plugins/ledger/charge/plugins/btuStewardAttendance.ts"() {
    "use strict";
    init_base();
    init_types();
    init_registry();
    init_logger();
    init_database();
    btuStewardAttendanceSettingsSchema = z5.object({
      amount: z5.number().positive("Amount must be positive"),
      eventTypeIds: z5.array(z5.string().uuid()).min(1, "At least one event type must be selected"),
      attendedStatuses: z5.array(z5.string()).min(1, "At least one attended status must be selected")
    });
    BtuStewardAttendancePlugin = class extends ChargePlugin {
      constructor() {
        super(...arguments);
        this.metadata = {
          id: "btu-steward-attendance",
          name: "BTU Steward Attendance",
          description: "Awards points to stewards who attend configured event types with an 'attended' status.",
          triggers: ["participant_saved" /* PARTICIPANT_SAVED */],
          defaultScope: "global",
          configSchema: {
            type: "object",
            required: ["amount", "eventTypeIds", "attendedStatuses"],
            properties: {
              amount: {
                type: "number",
                title: "Amount",
                description: "Points/amount awarded per qualifying attendance.",
                exclusiveMinimum: 0
              },
              eventTypeIds: {
                type: "array",
                title: "Event Types",
                description: "Attendance at these event types is rewarded.",
                minItems: 1,
                items: { type: "string" },
                uniqueItems: true,
                "x-options-resource": "event-type"
              },
              attendedStatuses: {
                type: "array",
                title: "Attended Statuses",
                description: 'Which participation statuses count as "attended".',
                minItems: 1,
                default: ["attended"],
                items: {
                  type: "string",
                  enum: ["attended", "registered", "confirmed"],
                  enumNames: ["Attended", "Registered", "Confirmed"]
                },
                uniqueItems: true
              }
            }
          },
          requiredComponent: "sitespecific.btu"
        };
      }
      async computeExpectedEntry(context, config, settings) {
        if (!config.account) {
          return null;
        }
        if (!settings.eventTypeIds.includes(context.eventTypeId)) {
          return null;
        }
        if (!context.workerId) {
          return null;
        }
        if (!context.isSteward) {
          return null;
        }
        if (!context.status || !settings.attendedStatuses.includes(context.status)) {
          return null;
        }
        const ea = await storage.ledger.ea.getOrCreate(
          "worker",
          context.workerId,
          config.account
        );
        const chargePluginKey = `${config.id}:${context.participantId}`;
        const event = await storage.events.get(context.eventId);
        const eventTitle = event?.title || "Event";
        const description = `Steward Attendance - ${eventTitle}`;
        const participant = await storage.eventParticipants.get(context.participantId);
        const transactionDate = participant?.registeredAt ? new Date(participant.registeredAt) : /* @__PURE__ */ new Date();
        return {
          chargePluginKey,
          amount: (-settings.amount).toFixed(2),
          description,
          transactionDate,
          eaId: ea.id,
          referenceType: "participant",
          referenceId: context.participantId,
          metadata: {
            pluginId: this.metadata.id,
            pluginConfigId: config.id,
            participantId: context.participantId,
            eventId: context.eventId,
            eventTypeId: context.eventTypeId,
            workerId: context.workerId,
            contactId: context.contactId,
            status: context.status
          }
        };
      }
      async execute(context, config) {
        if (context.trigger !== "participant_saved" /* PARTICIPANT_SAVED */) {
          return {
            success: false,
            transactions: [],
            error: `BTU Steward Attendance plugin only handles PARTICIPANT_SAVED trigger, got ${context.trigger}`
          };
        }
        const participantContext = context;
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            logger.error("Invalid settings for BTU Steward Attendance plugin", {
              service: "charge-plugin-btu-steward-attendance",
              errors: validationResult.errors,
              configId: config.id
            });
            return {
              success: false,
              transactions: [],
              error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`
            };
          }
          const settings = config.settings;
          if (!config.account) {
            return {
              success: true,
              transactions: [],
              message: "No ledger account configured for this charge plugin"
            };
          }
          if (!settings.eventTypeIds.includes(participantContext.eventTypeId)) {
            logger.debug("Event type does not match configured types, skipping", {
              service: "charge-plugin-btu-steward-attendance",
              participantId: participantContext.participantId,
              eventTypeId: participantContext.eventTypeId,
              configuredEventTypes: settings.eventTypeIds
            });
            return {
              success: true,
              transactions: [],
              message: "Event type does not match configured types"
            };
          }
          const chargePluginKey = `${config.id}:${participantContext.participantId}`;
          const expectedEntry = await this.computeExpectedEntry(participantContext, config, settings);
          const existingEntry = await storage.ledger.entries.getByChargePluginKey(
            this.metadata.id,
            chargePluginKey
          );
          if (!expectedEntry && !existingEntry) {
            logger.debug("No entry expected and none exists, nothing to do", {
              service: "charge-plugin-btu-steward-attendance",
              participantId: participantContext.participantId
            });
            return {
              success: true,
              transactions: [],
              message: "No charge applicable (not a steward or not attended)"
            };
          }
          if (!expectedEntry && existingEntry) {
            await storage.ledger.entries.deleteByChargePluginKey(
              this.metadata.id,
              chargePluginKey
            );
            logger.info("Deleted ledger entry - participant no longer qualifies", {
              service: "charge-plugin-btu-steward-attendance",
              participantId: participantContext.participantId,
              deletedEntryId: existingEntry.id,
              previousAmount: existingEntry.amount
            });
            const notification = {
              type: "deleted",
              amount: existingEntry.amount,
              description: `Steward attendance points removed: -${existingEntry.amount}`
            };
            return {
              success: true,
              transactions: [],
              notifications: [notification],
              message: "Deleted ledger entry - participant no longer qualifies"
            };
          }
          if (expectedEntry && !existingEntry) {
            const transaction = {
              chargePlugin: this.metadata.id,
              chargePluginKey: expectedEntry.chargePluginKey,
              chargePluginConfigId: config.id,
              accountId: config.account,
              entityType: "worker",
              entityId: participantContext.workerId,
              amount: expectedEntry.amount,
              description: expectedEntry.description,
              transactionDate: expectedEntry.transactionDate,
              referenceType: expectedEntry.referenceType,
              referenceId: expectedEntry.referenceId,
              metadata: expectedEntry.metadata
            };
            logger.info("Creating steward attendance points entry", {
              service: "charge-plugin-btu-steward-attendance",
              participantId: participantContext.participantId,
              amount: expectedEntry.amount,
              workerId: participantContext.workerId,
              eventId: participantContext.eventId
            });
            const notification = {
              type: "created",
              amount: expectedEntry.amount,
              description: `Steward attendance points: +${expectedEntry.amount}`
            };
            return {
              success: true,
              transactions: [transaction],
              notifications: [notification],
              message: `Created attendance entry for ${expectedEntry.amount} points - ${expectedEntry.description}`
            };
          }
          if (expectedEntry && existingEntry) {
            const amountChanged = existingEntry.amount !== expectedEntry.amount;
            const memoChanged = existingEntry.memo !== expectedEntry.description;
            if (!amountChanged && !memoChanged) {
              logger.debug("Ledger entry matches expected state, no update needed", {
                service: "charge-plugin-btu-steward-attendance",
                participantId: participantContext.participantId,
                entryId: existingEntry.id
              });
              return {
                success: true,
                transactions: [],
                message: "Ledger entry already matches expected state"
              };
            }
            await storage.ledger.entries.update(existingEntry.id, {
              amount: expectedEntry.amount,
              memo: expectedEntry.description,
              data: expectedEntry.metadata
            });
            logger.info("Updated steward attendance points entry", {
              service: "charge-plugin-btu-steward-attendance",
              participantId: participantContext.participantId,
              entryId: existingEntry.id,
              previousAmount: existingEntry.amount,
              newAmount: expectedEntry.amount
            });
            const notification = {
              type: "updated",
              amount: expectedEntry.amount,
              previousAmount: existingEntry.amount,
              description: amountChanged ? `Steward attendance points updated: ${existingEntry.amount} \u2192 ${expectedEntry.amount}` : `Steward attendance entry updated`
            };
            return {
              success: true,
              transactions: [],
              notifications: [notification],
              message: `Updated entry: amount ${existingEntry.amount} \u2192 ${expectedEntry.amount}`
            };
          }
          return {
            success: true,
            transactions: [],
            message: "No action taken"
          };
        } catch (error) {
          logger.error("BTU Steward Attendance plugin execution failed", {
            service: "charge-plugin-btu-steward-attendance",
            participantId: participantContext.participantId,
            error: error instanceof Error ? error.message : String(error)
          });
          return {
            success: false,
            transactions: [],
            error: error instanceof Error ? error.message : "Unknown error occurred"
          };
        }
      }
      async verifyEntry(entry, config) {
        const baseResult = {
          entryId: entry.id,
          chargePlugin: entry.chargePlugin,
          chargePluginKey: entry.chargePluginKey,
          isValid: true,
          discrepancies: [],
          actualAmount: entry.amount,
          expectedAmount: null,
          actualDescription: entry.memo,
          expectedDescription: null,
          referenceType: entry.referenceType,
          referenceId: entry.referenceId,
          transactionDate: entry.date
        };
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Invalid plugin configuration: ${validationResult.errors?.join(", ")}`]
            };
          }
          const settings = config.settings;
          if (!entry.referenceId) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry has no referenceId - cannot verify"]
            };
          }
          const data = entry.data;
          if (!data?.participantId || !data?.eventId || !data?.eventTypeId || !data?.workerId || !data?.contactId) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry missing required metadata"]
            };
          }
          const isSteward = await storage.workerStewardAssignments.isWorkerSteward(data.workerId);
          const participantContext = {
            trigger: "participant_saved" /* PARTICIPANT_SAVED */,
            participantId: data.participantId,
            eventId: data.eventId,
            eventTypeId: data.eventTypeId,
            contactId: data.contactId,
            role: "member",
            status: data.status || null,
            workerId: data.workerId,
            isSteward
          };
          const expectedEntry = await this.computeExpectedEntry(participantContext, config, settings);
          if (!expectedEntry) {
            return {
              ...baseResult,
              isValid: false,
              expectedAmount: "0.00",
              expectedDescription: null,
              discrepancies: ["Entry exists but participant no longer qualifies - entry should be deleted"]
            };
          }
          const discrepancies = [];
          if (entry.amount !== expectedEntry.amount) {
            discrepancies.push(`Amount mismatch: expected ${expectedEntry.amount}, found ${entry.amount}`);
          }
          if (entry.memo !== expectedEntry.description) {
            discrepancies.push(`Description mismatch: expected "${expectedEntry.description}", found "${entry.memo}"`);
          }
          return {
            ...baseResult,
            isValid: discrepancies.length === 0,
            expectedAmount: expectedEntry.amount,
            expectedDescription: expectedEntry.description,
            discrepancies
          };
        } catch (error) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [`Verification error: ${error instanceof Error ? error.message : String(error)}`]
          };
        }
      }
    };
    registerChargePlugin(new BtuStewardAttendancePlugin());
  }
});

// server/plugins/ledger/charge/plugins/btuDuesAllocation.ts
import { z as z6 } from "zod";
var btuDuesAllocationSettingsSchema, BtuDuesAllocationPlugin;
var init_btuDuesAllocation = __esm({
  "server/plugins/ledger/charge/plugins/btuDuesAllocation.ts"() {
    "use strict";
    init_base();
    init_types();
    init_registry();
    init_logger();
    init_storage();
    btuDuesAllocationSettingsSchema = z6.object({});
    BtuDuesAllocationPlugin = class extends ChargePlugin {
      constructor() {
        super(...arguments);
        this.metadata = {
          id: "btu-dues-allocation",
          name: "BTU Dues Allocation",
          description: "Creates ledger entries when dues are imported via the BTU Dues Allocation wizard. Only applies to configured accounts.",
          triggers: ["dues_import_saved" /* DUES_IMPORT_SAVED */],
          defaultScope: "global",
          configSchema: {
            type: "object",
            properties: {}
          },
          requiredComponent: "sitespecific.btu"
        };
      }
      async execute(context, config) {
        if (context.trigger !== "dues_import_saved" /* DUES_IMPORT_SAVED */) {
          return {
            success: false,
            transactions: [],
            error: `BTU Dues Allocation plugin only handles DUES_IMPORT_SAVED trigger, got ${context.trigger}`
          };
        }
        const duesContext = context;
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            logger.error("Invalid settings for BTU Dues Allocation plugin", {
              service: "charge-plugin-btu-dues-allocation",
              errors: validationResult.errors,
              configId: config.id
            });
            return {
              success: false,
              transactions: [],
              error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`
            };
          }
          if (!config.account) {
            return {
              success: true,
              transactions: [],
              message: "No ledger account configured for this charge plugin"
            };
          }
          if (config.account !== duesContext.accountId) {
            logger.debug("Dues account does not match configured account, skipping", {
              service: "charge-plugin-btu-dues-allocation",
              wizardId: duesContext.wizardId,
              accountId: duesContext.accountId,
              configuredAccount: config.account
            });
            return {
              success: true,
              transactions: [],
              message: "Dues account does not match configured account"
            };
          }
          const chargePluginKey = `${config.id}:${duesContext.wizardId}:${duesContext.rowIndex}`;
          const amount = parseFloat(duesContext.amount);
          const allocatedAmount = -amount;
          const description = `Dues Deduction: ${duesContext.workerName}`;
          const existingEntry = await storage.ledger.entries.getByChargePluginKey(this.metadata.id, chargePluginKey);
          const duplicateEntry = await storage.ledger.entries.findByAccountEntityDatePlugin(
            duesContext.accountId,
            duesContext.workerId,
            duesContext.transactionDate,
            this.metadata.id,
            config.id,
            allocatedAmount.toFixed(2)
          );
          const isDuplicateFromDifferentSource = duplicateEntry && (!existingEntry || duplicateEntry.id !== existingEntry?.id);
          if (isDuplicateFromDifferentSource) {
            logger.info("Skipping duplicate dues entry - transaction already exists for this account, worker, config, and day", {
              service: "charge-plugin-btu-dues-allocation",
              wizardId: duesContext.wizardId,
              workerId: duesContext.workerId,
              accountId: duesContext.accountId,
              configId: config.id,
              transactionDate: duesContext.transactionDate,
              existingEntryId: duplicateEntry.id,
              existingAmount: duplicateEntry.amount
            });
            return {
              success: true,
              skippedDuplicate: true,
              transactions: [],
              notifications: [{
                type: "skipped",
                amount: allocatedAmount.toFixed(2),
                description: `Skipped: entry already exists for ${duesContext.workerName} on this date ($${duplicateEntry.amount})`
              }],
              message: `Skipped duplicate: transaction already exists for ${duesContext.workerName} on ${duesContext.transactionDate.toISOString().split("T")[0]}`
            };
          }
          const notifications = [];
          if (existingEntry) {
            await storage.ledger.entries.delete(existingEntry.id);
            logger.info("Deleted stale dues ledger entry", {
              service: "charge-plugin-btu-dues-allocation",
              wizardId: duesContext.wizardId,
              deletedEntryId: existingEntry.id,
              previousAmount: existingEntry.amount
            });
          }
          const transaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey,
            chargePluginConfigId: config.id,
            accountId: duesContext.accountId,
            entityType: "worker",
            entityId: duesContext.workerId,
            amount: allocatedAmount.toFixed(2),
            description,
            transactionDate: duesContext.transactionDate,
            referenceType: "dues_import",
            referenceId: duesContext.wizardId,
            metadata: {
              pluginId: this.metadata.id,
              pluginConfigId: config.id,
              wizardId: duesContext.wizardId,
              rowIndex: duesContext.rowIndex,
              bpsEmployeeId: duesContext.bpsEmployeeId,
              deductionCode: duesContext.deductionCode,
              originalAmount: duesContext.amount
            }
          };
          const actionType = existingEntry ? "recreated" : "created";
          logger.info(`${actionType} ledger entry for dues import`, {
            service: "charge-plugin-btu-dues-allocation",
            wizardId: duesContext.wizardId,
            workerId: duesContext.workerId,
            amount: allocatedAmount.toFixed(2)
          });
          notifications.push({
            type: existingEntry ? "updated" : "created",
            amount: allocatedAmount.toFixed(2),
            description: existingEntry ? `Dues entry updated: -$${Math.abs(allocatedAmount).toFixed(2)}` : `Dues entry created: -$${Math.abs(allocatedAmount).toFixed(2)}`
          });
          return {
            success: true,
            transactions: [transaction],
            notifications,
            message: `Created dues entry for ${duesContext.workerName}`
          };
        } catch (error) {
          logger.error("BTU Dues Allocation plugin execution failed", {
            service: "charge-plugin-btu-dues-allocation",
            wizardId: duesContext.wizardId,
            workerId: duesContext.workerId,
            error: error instanceof Error ? error.message : String(error)
          });
          return {
            success: false,
            transactions: [],
            error: error instanceof Error ? error.message : "Unknown error occurred"
          };
        }
      }
      async verifyEntry(entry, config) {
        const baseResult = {
          entryId: entry.id,
          chargePlugin: entry.chargePlugin,
          chargePluginKey: entry.chargePluginKey,
          isValid: true,
          discrepancies: [],
          actualAmount: entry.amount,
          expectedAmount: null,
          actualDescription: entry.memo,
          expectedDescription: null,
          referenceType: entry.referenceType,
          referenceId: entry.referenceId,
          transactionDate: entry.date
        };
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Invalid plugin configuration: ${validationResult.errors?.join(", ")}`]
            };
          }
          if (!entry.referenceId) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry has no referenceId (wizardId) - cannot verify"]
            };
          }
          const wizard = await storage.wizards.getById(entry.referenceId);
          if (!wizard) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [`Referenced wizard ${entry.referenceId} no longer exists`]
            };
          }
          return baseResult;
        } catch (error) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [`Verification error: ${error instanceof Error ? error.message : String(error)}`]
          };
        }
      }
    };
    registerChargePlugin(new BtuDuesAllocationPlugin());
  }
});

// server/plugins/ledger/charge/plugins/sitespecific-bao-echp.ts
function computeEchpHoursPrice(hoursWorked, breakpoints) {
  const sorted = [...breakpoints].sort(
    (a, b) => a.maxHoursWorked - b.maxHoursWorked
  );
  for (const tier of sorted) {
    if (hoursWorked < tier.maxHoursWorked) {
      return tier.price;
    }
  }
  return 0;
}
function isEchpEnabledForPolicy(settings, policyId) {
  return !!settings && settings.policyIds.includes(policyId);
}
function resolveEchpQuote(settings, policyId, hoursWorked) {
  if (!isEchpEnabledForPolicy(settings, policyId)) {
    return { enabled: false, price: 0 };
  }
  return {
    enabled: true,
    price: computeEchpHoursPrice(hoursWorked, settings.breakpoints)
  };
}
async function loadEchpSettings() {
  const configs = (await storage.pluginConfigs.search("charge", {
    pluginId: "sitespecific-bao-echp"
  })).map(toChargeConfig);
  for (const config of configs) {
    if (!config.enabled) continue;
    const parsed = baoEchpChargeSettingsSchema.safeParse(config.settings);
    if (parsed.success) {
      return {
        policyIds: parsed.data.policyIds,
        breakpoints: parsed.data.breakpoints
      };
    }
  }
  return null;
}
function lastDayOfMonthYmd(year, month) {
  const d = new Date(year, month, 0);
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${dy}`;
}
function monthName(year, month) {
  return new Date(year, month - 1, 1).toLocaleString("default", { month: "long" });
}
var ECHP_CODE, optionsStorage, BaoEchpChargePlugin;
var init_sitespecific_bao_echp = __esm({
  "server/plugins/ledger/charge/plugins/sitespecific-bao-echp.ts"() {
    "use strict";
    init_base();
    init_types();
    init_registry();
    init_logger();
    init_database();
    init_charge_config_resolution();
    init_unified_options();
    init_sitespecific_bao_buildup();
    init_schema();
    ECHP_CODE = "ECHP";
    optionsStorage = createUnifiedOptionsStorage();
    BaoEchpChargePlugin = class extends ChargePlugin {
      constructor() {
        super(...arguments);
        this.metadata = {
          id: "sitespecific-bao-echp",
          name: "BAO - Event Center Hours Purchase Charge",
          description: "Bills a worker for an Event Center Hours Purchase (ECHP). When an ECHP-type hours entry is saved, charges the worker the price they were quoted, derived from their member-status buildup threshold and the hours worked, using this plugin's policy list and price ladder. Charges the worker (participant) to the configured account.",
          triggers: ["hours_saved" /* HOURS_SAVED */],
          defaultScope: "global",
          configSchema: {
            type: "object",
            required: ["breakpoints"],
            properties: {
              policyIds: {
                type: "array",
                title: "Policies",
                description: "Policies that may purchase ECHP hours. An empty list means no policy can purchase hours.",
                items: { type: "string" },
                uniqueItems: true,
                default: [],
                "x-options-resource": "policy"
              },
              breakpoints: {
                type: "array",
                title: "Price Ladder",
                description: "The first breakpoint (ascending by max hours) whose max-hours is strictly greater than the worker's hours worked supplies the price.",
                minItems: 1,
                default: DEFAULT_BAO_ECHP_BREAKPOINTS,
                "x-widget": "array-table",
                "x-sort-asc": "maxHoursWorked",
                "x-reset-to-default": true,
                items: {
                  type: "object",
                  required: ["maxHoursWorked", "price"],
                  properties: {
                    maxHoursWorked: {
                      type: "number",
                      title: "Max Hours Worked",
                      exclusiveMinimum: 0
                    },
                    price: {
                      type: "number",
                      title: "Price",
                      minimum: 0
                    }
                  }
                }
              }
            }
          },
          requiredComponent: "sitespecific.bao"
        };
      }
      /** Resolve the id of the ECHP employment-status option, if it exists. */
      async resolveEchpStatusId() {
        const statuses = await optionsStorage.list("employment-status");
        const echp = statuses.find((s) => s.code === ECHP_CODE);
        return echp?.id ?? null;
      }
      /**
       * Compute the ledger entry that SHOULD exist for this hours row, or null when
       * no charge applies. Mirrors the eligibility/pricing logic in
       * `evaluateEchpEligibility` so the worker is billed exactly what they were
       * quoted.
       */
      async computeExpectedEntry(hoursContext, config, ea) {
        const echpStatusId = await this.resolveEchpStatusId();
        if (!echpStatusId || hoursContext.employmentStatusId !== echpStatusId) {
          return null;
        }
        if (!(hoursContext.hours > 0)) {
          return null;
        }
        const asOfYmd = lastDayOfMonthYmd(hoursContext.year, hoursContext.month);
        const election = await storage.workerTrustElections.getActiveByWorkerAsOf(
          hoursContext.workerId,
          asOfYmd
        );
        if (!election || !election.policyId || !election.employerId) {
          return null;
        }
        const settings = await loadEchpSettings();
        const buildup = await fetchBuildupStatus(
          hoursContext.workerId,
          { year: hoursContext.year, month: hoursContext.month },
          { employerId: election.employerId }
        );
        const threshold = buildup.threshold;
        const hoursWorked = Math.max(0, threshold - hoursContext.hours);
        const quote = resolveEchpQuote(settings, election.policyId, hoursWorked);
        if (!quote.enabled) {
          return null;
        }
        const price = quote.price;
        if (price <= 0) {
          return null;
        }
        const amount = price.toFixed(2);
        const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.hoursId}`;
        const label = `${monthName(hoursContext.year, hoursContext.month)} ${hoursContext.year}`;
        const description = `ECHP Hours Purchase: ${hoursContext.hours} hrs for ${label} ($${amount})`;
        return {
          chargePluginKey,
          amount,
          description,
          transactionDate: new Date(hoursContext.year, hoursContext.month - 1, 1),
          eaId: ea.id,
          referenceType: "hour",
          referenceId: hoursContext.hoursId,
          metadata: {
            pluginId: this.metadata.id,
            pluginConfigId: config.id,
            workerId: hoursContext.workerId,
            employerId: election.employerId,
            policyId: election.policyId,
            year: hoursContext.year,
            month: hoursContext.month,
            hoursPurchased: hoursContext.hours,
            hoursWorked,
            threshold,
            price
          }
        };
      }
      async execute(context, config) {
        if (context.trigger !== "hours_saved" /* HOURS_SAVED */) {
          return {
            success: false,
            transactions: [],
            error: `BAO ECHP Charge plugin only handles HOURS_SAVED trigger, got ${context.trigger}`
          };
        }
        const hoursContext = context;
        try {
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            logger.error("Invalid settings for BAO ECHP Charge plugin", {
              service: "charge-plugin-bao-echp",
              errors: validationResult.errors,
              configId: config.id
            });
            return {
              success: false,
              transactions: [],
              error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`
            };
          }
          const settings = config.settings;
          if (!config.account) {
            return {
              success: true,
              transactions: [],
              message: "No ledger account configured for this charge plugin"
            };
          }
          const ea = await storage.ledger.ea.getOrCreate(
            "worker",
            hoursContext.workerId,
            config.account
          );
          const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.hoursId}`;
          const expectedEntry = await this.computeExpectedEntry(
            hoursContext,
            config,
            ea
          );
          const allEntries = await storage.ledger.entries.getByReferenceAndConfig(
            hoursContext.hoursId,
            config.id
          );
          const netTotal = allEntries.reduce(
            (sum, e) => sum + parseFloat(e.amount),
            0
          );
          const hasEntries = allEntries.length > 0;
          if (!expectedEntry) {
            if (!hasEntries) {
              return {
                success: true,
                transactions: [],
                message: "No ECHP charge applicable"
              };
            }
            for (const entry of allEntries) {
              await storage.ledger.entries.delete(entry.id);
            }
            const removed = netTotal.toFixed(2);
            logger.info("Removing ECHP charge entries - no longer qualifying", {
              service: "charge-plugin-bao-echp",
              hoursId: hoursContext.hoursId,
              workerId: hoursContext.workerId,
              removedEntries: allEntries.length,
              removedTotal: removed
            });
            return {
              success: true,
              transactions: [],
              notifications: [
                {
                  type: "deleted",
                  amount: removed,
                  description: `ECHP charge removed: -$${removed}`
                }
              ],
              message: "Deleted ECHP charge - no longer qualifying"
            };
          }
          if (!hasEntries) {
            const transaction2 = {
              chargePlugin: this.metadata.id,
              chargePluginKey: expectedEntry.chargePluginKey,
              chargePluginConfigId: config.id,
              accountId: config.account,
              entityType: "worker",
              entityId: hoursContext.workerId,
              amount: expectedEntry.amount,
              description: expectedEntry.description,
              transactionDate: expectedEntry.transactionDate,
              referenceType: expectedEntry.referenceType,
              referenceId: expectedEntry.referenceId,
              metadata: expectedEntry.metadata
            };
            logger.info("Creating ECHP charge entry", {
              service: "charge-plugin-bao-echp",
              hoursId: hoursContext.hoursId,
              workerId: hoursContext.workerId,
              amount: expectedEntry.amount,
              year: hoursContext.year,
              month: hoursContext.month
            });
            return {
              success: true,
              transactions: [transaction2],
              notifications: [
                {
                  type: "created",
                  amount: expectedEntry.amount,
                  description: `ECHP charge created: $${expectedEntry.amount}`
                }
              ],
              message: `Created ECHP charge for $${expectedEntry.amount}`
            };
          }
          const expectedAmount = parseFloat(expectedEntry.amount);
          const delta = Number((expectedAmount - netTotal).toFixed(2));
          if (Math.abs(delta) < 5e-3) {
            return {
              success: true,
              transactions: [],
              message: "ECHP charge already matches expected state"
            };
          }
          const netTotalStr = netTotal.toFixed(2);
          const adjustmentAmount = delta.toFixed(2);
          const adjustmentKey = `${expectedEntry.chargePluginKey}:adj:${Date.now()}`;
          const signed = adjustmentAmount.startsWith("-") ? adjustmentAmount : `+${adjustmentAmount}`;
          const label = `${monthName(hoursContext.year, hoursContext.month)} ${hoursContext.year}`;
          const description = `ECHP Hours Purchase Adjustment: ${label} ($${netTotalStr} \u2192 $${expectedEntry.amount}, ${signed})`;
          const transaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey: adjustmentKey,
            chargePluginConfigId: config.id,
            accountId: config.account,
            entityType: "worker",
            entityId: hoursContext.workerId,
            amount: adjustmentAmount,
            description,
            transactionDate: expectedEntry.transactionDate,
            referenceType: "hour_adjustment",
            referenceId: hoursContext.hoursId,
            metadata: {
              ...expectedEntry.metadata,
              adjustmentType: "amount_change",
              originalAmount: netTotalStr,
              newAmount: expectedEntry.amount
            }
          };
          logger.info("Creating ECHP charge adjustment entry", {
            service: "charge-plugin-bao-echp",
            hoursId: hoursContext.hoursId,
            workerId: hoursContext.workerId,
            originalAmount: netTotalStr,
            newAmount: expectedEntry.amount,
            adjustmentAmount
          });
          return {
            success: true,
            transactions: [transaction],
            notifications: [
              {
                type: "created",
                amount: adjustmentAmount,
                description: `ECHP charge adjustment: $${netTotalStr} \u2192 $${expectedEntry.amount} (adjustment: $${adjustmentAmount})`
              }
            ],
            message: `Created ECHP charge adjustment for $${adjustmentAmount}`
          };
        } catch (error) {
          logger.error("BAO ECHP Charge plugin execution failed", {
            service: "charge-plugin-bao-echp",
            hoursId: hoursContext.hoursId,
            error: error instanceof Error ? error.message : String(error)
          });
          return {
            success: false,
            transactions: [],
            error: error instanceof Error ? error.message : "Unknown error occurred"
          };
        }
      }
      async verifyEntry(entry, config) {
        const baseResult = {
          entryId: entry.id,
          chargePlugin: entry.chargePlugin,
          chargePluginKey: entry.chargePluginKey,
          isValid: true,
          discrepancies: [],
          actualAmount: entry.amount,
          expectedAmount: null,
          actualDescription: entry.memo,
          expectedDescription: null,
          referenceType: entry.referenceType,
          referenceId: entry.referenceId,
          transactionDate: entry.date
        };
        try {
          if (entry.referenceType === "hour_adjustment") {
            const data2 = entry.data;
            if (!data2?.originalAmount || !data2?.newAmount) {
              return {
                ...baseResult,
                isValid: false,
                discrepancies: [
                  "Adjustment entry missing required metadata (originalAmount, newAmount)"
                ]
              };
            }
            const expectedAdjustment = (parseFloat(data2.newAmount) - parseFloat(data2.originalAmount)).toFixed(2);
            const discrepancies2 = [];
            if (entry.amount !== expectedAdjustment) {
              discrepancies2.push(
                `Adjustment amount mismatch: expected ${expectedAdjustment}, found ${entry.amount}`
              );
            }
            return {
              ...baseResult,
              isValid: discrepancies2.length === 0,
              expectedAmount: expectedAdjustment,
              discrepancies: discrepancies2
            };
          }
          const validationResult = this.validateSettings(config.settings);
          if (!validationResult.valid) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [
                `Invalid plugin configuration: ${validationResult.errors?.join(", ")}`
              ]
            };
          }
          const settings = config.settings;
          if (!entry.referenceId) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: ["Entry has no referenceId - cannot verify"]
            };
          }
          const data = entry.data;
          if (!data?.workerId || !data?.year || !data?.month) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [
                "Entry missing required metadata (workerId, year, month)"
              ]
            };
          }
          if (!config.account) {
            return {
              ...baseResult,
              isValid: false,
              discrepancies: [
                "No ledger account configured for this charge plugin"
              ]
            };
          }
          const echpStatusId = await this.resolveEchpStatusId();
          const hoursContext = {
            trigger: "hours_saved" /* HOURS_SAVED */,
            hoursId: entry.referenceId,
            workerId: data.workerId,
            employerId: "",
            year: data.year,
            month: data.month,
            day: 1,
            hours: data.hoursPurchased ?? 0,
            employmentStatusId: echpStatusId ?? "",
            home: false
          };
          const ea = await storage.ledger.ea.getOrCreate(
            "worker",
            data.workerId,
            config.account
          );
          const expectedEntry = await this.computeExpectedEntry(
            hoursContext,
            config,
            ea
          );
          if (!expectedEntry) {
            return {
              ...baseResult,
              isValid: false,
              expectedAmount: "0.00",
              expectedDescription: null,
              discrepancies: [
                "Entry exists but no charge expected - entry should be deleted"
              ]
            };
          }
          const discrepancies = [];
          const allEntriesForHours = await storage.ledger.entries.getByReferenceAndConfig(
            entry.referenceId,
            config.id
          );
          const adjustmentEntries = allEntriesForHours.filter(
            (e) => e.referenceType === "hour_adjustment"
          );
          if (adjustmentEntries.length > 0) {
            const totalAmount = allEntriesForHours.reduce(
              (sum, e) => sum + parseFloat(e.amount),
              0
            );
            const expectedAmount = parseFloat(expectedEntry.amount);
            if (Math.abs(totalAmount - expectedAmount) > 0.01) {
              discrepancies.push(
                `Total amount mismatch (base + ${adjustmentEntries.length} adjustment(s)): expected ${expectedEntry.amount}, total is ${totalAmount.toFixed(2)}`
              );
            }
          } else if (entry.amount !== expectedEntry.amount) {
            discrepancies.push(
              `Amount mismatch: expected ${expectedEntry.amount}, found ${entry.amount}`
            );
          }
          return {
            ...baseResult,
            isValid: discrepancies.length === 0,
            expectedAmount: expectedEntry.amount,
            discrepancies
          };
        } catch (error) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [
              `Verification error: ${error instanceof Error ? error.message : String(error)}`
            ]
          };
        }
      }
    };
    registerChargePlugin(new BaoEchpChargePlugin());
  }
});

// server/plugins/ledger/charge/index.ts
import { z as z7 } from "zod";
function registerChargePluginKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "charge",
    registry: chargePluginRegistry,
    label: "Charge Plugins",
    description: "Automated charges posted to the ledger when trigger events occur (for example when hours or payments are saved).",
    // Mirror legacy auth on /api/charge-plugins:
    // requireComponent("ledger") + requireAccess("admin").
    requiredComponent: "ledger",
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.id.localeCompare(b.id),
    // Backs POST /api/plugins/charge/:id/validate-config. Delegates to
    // the plugin's JSON-Schema-backed `validateConfig` helper.
    validateConfig: (plugin2, config) => plugin2.validateConfig(config)
  });
  registerPluginConfigAdapter({
    pluginKind: "charge",
    configSchema: z7.object({
      ...baseConfigSchemaShape,
      scope: z7.enum(["global", "employer"]),
      employerId: z7.string().nullable().optional(),
      // A ledger account is REQUIRED for every charge config (enforced at the
      // DB level by the NOT NULL FK on plugin_configs_charge.account).
      account: z7.string().min(1, "account is required")
    }).superRefine((data, ctx) => {
      if (data.scope === "employer" && !data.employerId) {
        ctx.addIssue({
          code: z7.ZodIssueCode.custom,
          path: ["employerId"],
          message: "employerId is required when scope is 'employer'"
        });
      }
      if (data.scope === "global" && data.employerId != null) {
        ctx.addIssue({
          code: z7.ZodIssueCode.custom,
          path: ["employerId"],
          message: "employerId must not be set when scope is 'global'"
        });
      }
    }),
    searchParamsSchema: z7.object({
      ...baseSearchSchemaShape,
      scope: z7.string().optional(),
      employerId: z7.string().nullable().optional(),
      account: z7.string().nullable().optional()
    }),
    toRows: (input) => ({
      base: {
        pluginKind: "charge",
        pluginId: input.pluginId,
        enabled: input.enabled,
        name: input.name,
        ordering: input.ordering,
        data: input.data
      },
      subsidiary: {
        scope: input.scope,
        employerId: input.employerId ?? null,
        account: input.account ?? null
      }
    }),
    envelopeFields: [
      {
        name: "scope",
        label: "Scope",
        type: "string",
        required: true,
        filterable: true,
        // Render as a dropdown of the fixed scope enum (global / employer).
        options: {
          choices: [
            { value: "global", label: "Global" },
            { value: "employer", label: "Employer" }
          ]
        }
      },
      {
        name: "employerId",
        label: "Employer",
        type: "string",
        filterable: true,
        // Render as a dropdown populated from the active-employer lookup.
        options: {
          endpoint: "/api/employers/lookup",
          valueKey: "id",
          labelKey: "name"
        }
      },
      {
        name: "account",
        label: "Account",
        type: "string",
        required: true,
        filterable: true,
        // Render as a dropdown populated from the ledger accounts endpoint.
        options: {
          endpoint: "/api/ledger/accounts",
          valueKey: "id",
          labelKey: "name"
        }
      }
    ]
    // Duplicate charge configs (same plugin / scope / employer / account) are
    // an accepted state, so no uniqueKey is declared — the generic route skips
    // its duplicate-collision rejection for this kind.
  });
  kindRegistered = true;
}
var kindRegistered;
var init_charge = __esm({
  "server/plugins/ledger/charge/index.ts"() {
    init_core();
    init_registry();
    init_types();
    init_base();
    init_registry();
    init_executor();
    init_listener();
    init_gbhetLegalBenefit();
    init_gbheHourlyCharge();
    init_gbhetPensionSlaHourly();
    init_paymentSimpleAllocation();
    init_btuStewardAttendance();
    init_btuDuesAllocation();
    init_sitespecific_bao_echp();
    kindRegistered = false;
  }
});

export {
  toChargeConfig,
  pickFirstByAccountOrder,
  init_charge_config_resolution,
  chargePluginRegistry,
  registerChargePlugin,
  getChargePlugin,
  getAllChargePlugins,
  getAllEnabledChargePlugins,
  getChargePluginsByTrigger,
  getEnabledChargePluginsByTrigger,
  isChargePluginEnabled,
  init_registry,
  TriggerType,
  ChargePlugin,
  executeChargePlugins,
  registerChargePluginListeners,
  registerWmbChargePluginListener,
  SlaConfigError,
  SLA_ACCOUNT_VARIABLE,
  SLA_TRIGGER_ACCOUNT_VARIABLE,
  clearAccountCache,
  computeSlaForWorker,
  reconcileContributionPctYears,
  computeSlaForAllWorkers,
  VAR_CONTRIB_SOURCE_ACCOUNT_VARIABLE,
  VAR_CONTRIB_TARGET_ACCOUNT_VARIABLE,
  reconcileVariableContributionForAllWorkers,
  init_pension_sla,
  isEchpEnabledForPolicy,
  resolveEchpQuote,
  loadEchpSettings,
  init_sitespecific_bao_echp,
  registerChargePluginKind,
  init_charge
};
