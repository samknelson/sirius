import { logger } from "../../../logger";
import { 
  TriggerType, 
  PluginContext, 
  LedgerTransaction,
  LedgerNotification,
} from "./types";
import { getEnabledChargePluginsByTrigger, getChargePlugin, isChargePluginEnabled, getAllEnabledChargePlugins } from "./registry";
import { areChargePluginsSuppressed, requestContext } from "../../../middleware/request-context";
import { getOrCreateEaCached } from "./ea-cache";
import { mergeEnabledChargeConfigs, toChargeConfig } from "./charge-config-resolution";
import { storage } from "../../../storage";
import { dateToYmd } from "@shared/utils/date";

async function isComponentEnabled(id: string): Promise<boolean> {
  // Keep the route/storage/registry cycle out of module initialization.
  const { isComponentEnabled: check } = await import("../../../modules/components");
  return check(id);
}

export interface PluginExecutionSummary {
  pluginId: string;
  success: boolean;
  skippedDuplicate?: boolean;
  transactionCount: number;
  notificationCount: number;
  message?: string;
  error?: string;
}

export interface ChargePluginExecutionResult {
  executed: PluginExecutionSummary[];
  totalTransactions: LedgerTransaction[];
  notifications: LedgerNotification[];
  /** Set when the ledger-entry write for the produced transactions failed (soft-fail). */
  entryCreationError?: string;
}

/**
 * Throttle for the migration-mode suppression WARN: bulk loaders trigger the
 * suppression path once per row, so an unthrottled WARN floods the logs.
 * One WARN per trigger per interval, carrying the count suppressed since the
 * previous WARN.
 */
const SUPPRESSION_WARN_INTERVAL_MS = 5 * 60 * 1000;
const suppressionLogState = new Map<
  string,
  { lastWarnAt: number; suppressedSinceWarn: number }
>();

export interface ExecuteChargePluginsOptions {
  /** Restrict execution to these plugin ids (others are not run or reported). */
  onlyPluginIds?: string[];
  /** Throw on any plugin or ledger-write failure instead of soft-failing. */
  throwOnFailure?: boolean;
}

/**
 * Execute all enabled charge plugins for a given trigger and context
 */
export async function executeChargePlugins(
  context: PluginContext,
  options?: ExecuteChargePluginsOptions,
): Promise<ChargePluginExecutionResult> {
  const trigger = context.trigger;

  // Retained configs are inert while their integration is unavailable. Check
  // before reading configs/tables, including when called outside an HTTP route.
  if (!await isComponentEnabled("ledger") ||
      (trigger === TriggerType.PARTICIPANT_SAVED && !await isComponentEnabled("event"))) {
    return { executed: [], totalTransactions: [], notifications: [] };
  }

  // Migration mode: bulk loaders wrap their storage writes in
  // withChargePluginsSuppressed so historical data loads cannot generate new
  // ledger charges (double-billing). Loud but throttled skip.
  if (areChargePluginsSuppressed()) {
    const now = Date.now();
    const state = suppressionLogState.get(trigger);
    if (!state || now - state.lastWarnAt >= SUPPRESSION_WARN_INTERVAL_MS) {
      logger.warn("Charge plugin execution suppressed (migration mode) — no charges generated", {
        service: "charge-plugin-executor",
        trigger,
        suppressedSinceLastWarn: (state?.suppressedSinceWarn ?? 0) + 1,
      });
      suppressionLogState.set(trigger, { lastWarnAt: now, suppressedSinceWarn: 0 });
    } else {
      state.suppressedSinceWarn += 1;
    }
    return { executed: [], totalTransactions: [], notifications: [] };
  }

  logger.info("Executing charge plugins", {
    service: "charge-plugin-executor",
    trigger,
    onlyPluginIds: options?.onlyPluginIds,
  });

  const allowed = options?.onlyPluginIds?.length ? new Set(options.onlyPluginIds) : null;
  const employerId = "employerId" in context ? context.employerId : null;
  const configsByPlugin = await getEnabledConfigs(employerId);
  const executed: PluginExecutionSummary[] = [];
  for (const pluginId of configsByPlugin.keys()) {
    if (allowed && !allowed.has(pluginId)) continue;
    const plugin = getChargePlugin(pluginId);
    if (plugin && !plugin.canHandle(trigger)) continue;
    if (plugin && await isChargePluginEnabled(pluginId)) continue;
    const error = `Configured charge plugin "${pluginId}" is unavailable`;
    logger.error(error, { service: "charge-plugin-executor", pluginId, trigger });
    executed.push({ pluginId, success: false, transactionCount: 0, notificationCount: 0, error });
    if (options?.throwOnFailure) throw new Error(error);
  }
  // Unavailable configurations remain failed results, not successful omissions.
  let applicablePlugins = await getEnabledChargePluginsByTrigger(trigger);
  if (allowed) applicablePlugins = applicablePlugins.filter((p) => allowed.has(p.metadata.id));
  
  if (applicablePlugins.length === 0) {
    logger.debug("No plugins registered for trigger", {
      service: "charge-plugin-executor",
      trigger,
    });
    return {
      executed,
      totalTransactions: [],
      notifications: [],
    };
  }

  const totalTransactions: LedgerTransaction[] = [];
  const notifications: LedgerNotification[] = [];

  // Execute each plugin
  for (const plugin of applicablePlugins) {
    try {
      // Get configs for this plugin (both global and employer-specific if applicable)
      const configs = configsByPlugin.get(plugin.metadata.id) ?? [];
      
      if (configs.length === 0) {
        logger.debug("No enabled configs for plugin", {
          service: "charge-plugin-executor",
          pluginId: plugin.metadata.id,
          trigger,
        });
        continue;
      }

      // Execute plugin for each config (usually just one, but could be multiple)
      for (const config of configs) {
        logger.info("Executing charge plugin", {
          service: "charge-plugin-executor",
          pluginId: plugin.metadata.id,
          configId: config.id,
          scope: config.scope,
        });

        const result = await plugin.execute(context, config);
        
        executed.push({
          pluginId: plugin.metadata.id,
          success: result.success,
          skippedDuplicate: result.skippedDuplicate,
          transactionCount: result.transactions.length,
          notificationCount: result.notifications?.length || 0,
          message: result.message,
          error: result.error,
        });

        if (result.success && result.transactions.length > 0) {
          totalTransactions.push(...result.transactions);
        }

        if (result.success && result.notifications && result.notifications.length > 0) {
          notifications.push(...result.notifications);
        }
        if (!result.success && options?.throwOnFailure) {
          throw new Error(result.error || `Charge plugin ${plugin.metadata.id} failed`);
        }
      }
    } catch (error) {
      logger.error("Failed to execute charge plugin", {
        service: "charge-plugin-executor",
        pluginId: plugin.metadata.id,
        error: error instanceof Error ? error.message : String(error),
      });
      
      executed.push({
        pluginId: plugin.metadata.id,
        success: false,
        transactionCount: 0,
        notificationCount: 0,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      if (options?.throwOnFailure) throw error;
    }
  }

  // Create ledger entries for all transactions (soft-fail - don't throw on error)
  let entryCreationError: string | undefined;
  if (totalTransactions.length > 0) {
    logger.info("About to create ledger entries for transactions", {
      service: "charge-plugin-executor",
      transactionCount: totalTransactions.length,
      transactions: totalTransactions.map(t => ({
        chargePlugin: t.chargePlugin,
        entityType: t.entityType,
        entityId: t.entityId,
        accountId: t.accountId,
        amount: t.amount,
      })),
    });
    try {
      const failedWrites = await createLedgerEntries(totalTransactions, options?.throwOnFailure === true);
      if (failedWrites) entryCreationError = `${failedWrites} ledger entries could not be created`;
      logger.info("Completed ledger entry creation for charge plugin transactions", {
        service: "charge-plugin-executor",
        count: totalTransactions.length,
      });
    } catch (error) {
      // Log error but don't throw - plugin failures should not block core functionality
      entryCreationError = error instanceof Error ? error.message : String(error);
      logger.error("Error during ledger entry creation for charge plugin transactions", {
        service: "charge-plugin-executor",
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      if (options?.throwOnFailure) throw error;
    }
  }

  logger.info("Charge plugin execution completed", {
    service: "charge-plugin-executor",
    trigger,
    executedCount: executed.length,
    totalTransactions: totalTransactions.length,
    notificationsCount: notifications.length,
  });

  return {
    executed,
    totalTransactions,
    notifications,
    entryCreationError,
  };
}

/**
 * Create ledger entries for transactions. Returns the number of failed writes.
 *
 * When the current request context has a `chargeTransactionSink` (set by
 * `withChargeBatchCollector`), transactions are pushed to the collector for
 * deferred bulk insertion; the wrapper flushes at the end. Otherwise each
 * transaction is written immediately as a stable-key upsert (`bulkCreate`),
 * because plugins such as payment allocation re-emit existing keys.
 */
export async function createLedgerEntries(
  transactions: LedgerTransaction[],
  throwOnFailure = false,
): Promise<number> {
  const sink = requestContext.getStore()?.chargeTransactionSink;
  if (sink) {
    for (const t of transactions) sink.push(t);
    return 0;
  }

  let failures = 0;
  for (const transaction of transactions) {
    try {
      const ea = await getOrCreateEaCached(
        transaction.entityType,
        transaction.entityId,
        transaction.accountId,
      );

      await storage.ledger.entries.bulkCreate([{
        chargePlugin: transaction.chargePlugin,
        chargePluginKey: transaction.chargePluginKey,
        chargePluginConfigId: transaction.chargePluginConfigId,
        amount: transaction.amount,
        eaId: ea.id,
        referenceType: transaction.referenceType || "charge_plugin",
        referenceId: transaction.referenceId,
        date: transaction.transactionDate,
        statementYmd: transaction.statementYmd || dateToYmd(transaction.transactionDate),
        memo: transaction.memo !== undefined ? transaction.memo : transaction.description,
        data: transaction.metadata,
      }]);

      logger.info("Created ledger entry from charge plugin", {
        service: "charge-plugin-executor",
        eaId: ea.id,
        amount: transaction.amount,
        description: transaction.description,
      });

    } catch (error) {
      failures++;
      // Log error but don't throw - we want to continue processing other transactions
      logger.error("Failed to create ledger entry", {
        service: "charge-plugin-executor",
        transaction,
        error: error instanceof Error ? error.message : String(error),
      });
      if (throwOnFailure) throw error;
    }
  }
  return failures;
}

/**
 * Whether any charge plugin is actually runnable right now: registered, its
 * required component enabled, AND at least one enabled config exists for it
 * (any scope). Used by migration loaders as a preflight.
 */
export async function hasRunnableChargePlugins(): Promise<{
  runnable: boolean;
  pluginIds: string[];
}> {
  if (!await isComponentEnabled("ledger")) return { runnable: false, pluginIds: [] };
  const enabledPlugins = await getAllEnabledChargePlugins();
  if (enabledPlugins.length === 0) return { runnable: false, pluginIds: [] };
  const enabledConfigs = await storage.pluginConfigs.search("charge", { enabled: true });
  const configuredPluginIds = new Set(enabledConfigs.map(({ config }) => config.pluginId));
  const pluginIds = enabledPlugins
    .map((p) => p.metadata.id)
    .filter((id) => configuredPluginIds.has(id));
  return { runnable: pluginIds.length > 0, pluginIds };
}

type ChargeConfigsByPlugin = Map<string, ReturnType<typeof toChargeConfig>[]>;

/**
 * Load scoped configs once, preserving per-plugin employer/account overrides.
 *
 * Inside a `withChargeConfigCache` scope the result is memoised per employer
 * for the lifetime of that scope (configs are invariant within one run).
 */
async function getEnabledConfigs(employerId: string | null): Promise<ChargeConfigsByPlugin> {
  const cache = requestContext.getStore()?.chargeConfigCache;
  const cacheKey = `*|${employerId ?? ""}`;
  const cached = cache?.get(cacheKey) as [string, ReturnType<typeof toChargeConfig>[]][] | undefined;
  if (cached) return new Map(cached);
  const result = await loadEnabledConfigs(employerId);
  cache?.set(cacheKey, [...result.entries()]);
  return result;
}

async function loadEnabledConfigs(employerId: string | null): Promise<ChargeConfigsByPlugin> {
  // All enabled global configs (one per account).
  const globalConfigs = (
    await storage.pluginConfigs.search("charge", {
      enabled: true,
      scope: "global",
    })
  ).map(toChargeConfig);

  // Employer-specific configs override globals targeting the same account.
  const employerConfigs = employerId ? (
    await storage.pluginConfigs.search("charge", {
      enabled: true,
      scope: "employer",
      employerId,
    })
  ).map(toChargeConfig) : [];

  return new Map([...new Set([...globalConfigs, ...employerConfigs].map(config => config.pluginId))]
    .map(pluginId => [pluginId, mergeEnabledChargeConfigs(
      globalConfigs.filter(config => config.pluginId === pluginId),
      employerConfigs.filter(config => config.pluginId === pluginId),
    )]));
}
