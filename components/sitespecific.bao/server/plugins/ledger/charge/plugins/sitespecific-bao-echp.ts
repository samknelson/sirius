import { ChargePlugin } from "../../../../../../../server/plugins/ledger/charge/base";
import {
  TriggerType,
  PluginContext,
  PluginExecutionResult,
  HoursSavedContext,
  LedgerTransaction,
  LedgerEntryVerification,
} from "../../../../../../../server/plugins/ledger/charge/types";
import { registerChargePlugin } from "../../../../../../../server/plugins/ledger/charge/registry";
import type { ChargePluginMetadata } from "../../../../../../../server/plugins/ledger/charge/types";
import { logger } from "../../../../../../../server/logger";
import { storage } from "../../../../../../../server/storage/database";
import { toChargeConfig } from "../../../../../../../server/plugins/ledger/charge/charge-config-resolution";
import { createUnifiedOptionsStorage } from "../../../../../../../server/storage/unified-options";
import { fetchBuildupStatus } from "../../../trust/eligibility/plugins/sitespecific-bao-buildup";
import { resolveEmployerPolicyAsOf } from "../../../../../../../server/services/policy-resolution";
import {
  baoEchpChargeSettingsSchema,
  DEFAULT_BAO_ECHP_BREAKPOINTS,
  type BaoEchpChargeSettings,
  type BaoEchpBreakpoint,
} from "@shared/schema";
import type { Ledger, ChargePluginConfig } from "@shared/schema";

/**
 * Event Center Hours Purchase (ECHP) charge plugin.
 *
 * When a worker buys "event center" hours, the purchase is recorded as a single
 * ECHP-type hours entry for the targeted month (see
 * `server/modules/sitespecific/bao/echp.ts`). Saving that hours row fires the
 * HOURS_SAVED trigger, which runs this plugin to bill the worker the price they
 * were quoted at purchase time.
 *
 * It only acts when ALL of the following hold:
 *   - the hours entry's employment status is the `ECHP` option, and
 *   - the saved hours are positive, and
 *   - the worker has an active election (policy + employer) as of the targeted
 *     month, and
 *   - ECHP is enabled and priced on that policy, and
 *   - the reproduced price is greater than zero.
 *
 * Pricing reproduces the purchase-time quote without re-summing the month's
 * hours (which would double-count the now-saved ECHP row): the price ladder is
 * keyed off hours WORKED, and
 *     hoursWorked = threshold - purchasedHours
 * where `threshold` is the worker's member-status buildup threshold (stable,
 * independent of hours) and `purchasedHours` is the saved ECHP entry's hours.
 *
 * The charge is always billed to the worker (participant). All DB access goes
 * through the storage layer; this file builds no queries.
 */

const ECHP_CODE = "ECHP";

const optionsStorage = createUnifiedOptionsStorage();

/**
 * Maps the number of hours worked in the targeted month to a dollar price using
 * the supplied breakpoint ladder. Breakpoints are sorted ascending by
 * `maxHoursWorked`; the first breakpoint whose `maxHoursWorked` is strictly
 * greater than `hoursWorked` supplies the price. When several breakpoints share
 * the same `maxHoursWorked`, the first one found (after the stable ascending
 * sort) wins. Returns 0 when no breakpoint matches (enough hours were worked
 * that nothing is owed).
 */
export function computeEchpHoursPrice(
  hoursWorked: number,
  breakpoints: ReadonlyArray<BaoEchpBreakpoint>,
): number {
  const sorted = [...breakpoints].sort(
    (a, b) => a.maxHoursWorked - b.maxHoursWorked,
  );
  for (const tier of sorted) {
    if (hoursWorked < tier.maxHoursWorked) {
      return tier.price;
    }
  }
  return 0;
}

/** The pricing inputs a worker quote needs: the enabled policies and the ladder. */
export interface EchpSettings {
  policyIds: string[];
  breakpoints: BaoEchpBreakpoint[];
}

/** A resolved ECHP quote for a single policy at a given hours-worked figure. */
export interface EchpPolicyQuote {
  /** True when the policy appears in the enabled policy list. */
  enabled: boolean;
  /** The ladder-resolved price the worker is quoted and billed. */
  price: number;
}

/** True when `policyId` is in the enabled policy list. */
export function isEchpEnabledForPolicy(
  settings: EchpSettings | null,
  policyId: string,
): boolean {
  return !!settings && settings.policyIds.includes(policyId);
}

/**
 * Resolve the ECHP quote for a policy from pre-loaded settings. Pure: callers
 * pass in the settings so both the eligibility evaluator and the charge plugin
 * share identical pricing. A policy not in the list is denied (enabled=false).
 */
export function resolveEchpQuote(
  settings: EchpSettings | null,
  policyId: string,
  hoursWorked: number,
): EchpPolicyQuote {
  if (!isEchpEnabledForPolicy(settings, policyId)) {
    return { enabled: false, price: 0 };
  }
  return {
    enabled: true,
    price: computeEchpHoursPrice(hoursWorked, settings!.breakpoints),
  };
}

/**
 * Load the ECHP pricing settings from the (single) enabled config of this charge
 * plugin. Returns the first enabled config whose settings parse, or null when
 * none is configured. Invalid settings are skipped.
 */
export async function loadEchpSettings(): Promise<EchpSettings | null> {
  const configs = (await storage.pluginConfigs.search("charge", {
    pluginId: "sitespecific-bao-echp",
  })).map(toChargeConfig);
  for (const config of configs) {
    if (!config.enabled) continue;
    const parsed = baoEchpChargeSettingsSchema.safeParse(config.settings);
    if (parsed.success) {
      return {
        policyIds: parsed.data.policyIds,
        breakpoints: parsed.data.breakpoints,
      };
    }
  }
  return null;
}

/**
 * Async convenience: load the plugin's settings and resolve the quote for a
 * policy. This is the method the BAO ECHP module calls — pricing ownership lives
 * here in the charge plugin, and the module depends on the plugin (not vice
 * versa).
 */
export async function quoteEchpForPolicy(
  policyId: string,
  hoursWorked: number,
): Promise<EchpPolicyQuote> {
  const settings = await loadEchpSettings();
  return resolveEchpQuote(settings, policyId, hoursWorked);
}

interface ExpectedEntry {
  chargePluginKey: string;
  amount: string;
  description: string;
  transactionDate: Date;
  statementYmd: string;
  eaId: string;
  referenceType: string;
  referenceId: string;
  metadata: Record<string, any>;
}

/** First day of the work month, as a YYYY-MM-DD string. */
function workMonthStatementYmd(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/** Last day of the given month, as a YYYY-MM-DD string. */
function lastDayOfMonthYmd(year: number, month: number): string {
  const d = new Date(year, month, 0);
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${dy}`;
}

function monthName(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleString("default", { month: "long" });
}

function isImportedHistoricalEntry(entry: Ledger): boolean {
  const data = entry.data as Record<string, unknown> | null | undefined;
  return data?.source === "s1-migration";
}

function toCents(amount: string): number {
  return Math.round(parseFloat(amount) * 100);
}

class BaoEchpChargePlugin extends ChargePlugin {
  readonly metadata: ChargePluginMetadata = {
    id: "sitespecific-bao-echp",
    name: "BAO - Event Center Hours Purchase Charge",
    description:
      "Bills a worker for an Event Center Hours Purchase (ECHP). When an ECHP-type hours entry is saved, charges the worker the price they were quoted, derived from their member-status buildup threshold and the hours worked, using this plugin's policy list and price ladder. Charges the worker (participant) to the configured account.",
    triggers: [TriggerType.HOURS_SAVED],
    defaultScope: "global" as const,
    configSchema: {
      type: "object",
      required: ["breakpoints"],
      properties: {
        policyIds: {
          type: "array",
          title: "Policies",
          description:
            "Policies that may purchase ECHP hours. An empty list means no policy can purchase hours.",
          items: { type: "string" },
          uniqueItems: true,
          default: [],
          "x-options-resource": "policy",
        },
        breakpoints: {
          type: "array",
          title: "Price Ladder",
          description:
            "The first breakpoint (ascending by max hours) whose max-hours is strictly greater than the worker's hours worked supplies the price.",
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
                exclusiveMinimum: 0,
              },
              price: {
                type: "number",
                title: "Price",
                minimum: 0,
              },
            },
          },
        },
      },
    },
    requiredComponent: "sitespecific.bao",
  };

  /** Resolve the id of the ECHP employment-status option, if it exists. */
  private async resolveEchpStatusId(): Promise<string | null> {
    const statuses = await optionsStorage.list("employment-status");
    const echp = statuses.find((s: any) => s.code === ECHP_CODE);
    return echp?.id ?? null;
  }

  /**
   * Scoped group read for one ECHP billing unit: this plugin, this config,
   * this worker EA, and hour/adjustment reference types only, deduplicated by
   * entry identity. Attributed imported S1 ECHP bases and native S2 entries
   * participate together in net-total reconciliation and verification.
   */
  private async getScopedGroupEntries(
    hoursId: string,
    configId: string,
    eaId: string,
  ): Promise<Ledger[]> {
    const raw = await storage.ledger.entries.getByReferenceAndConfig(
      hoursId,
      configId,
    );
    const seen = new Set<string>();
    const scoped: Ledger[] = [];
    for (const e of raw) {
      if (e.chargePlugin !== this.metadata.id) continue;
      if (e.chargePluginConfigId !== configId) continue;
      if (e.eaId !== eaId) continue;
      if (e.referenceType !== "hour" && e.referenceType !== "hour_adjustment") {
        continue;
      }
      const dedupeKey = e.id || `${e.chargePlugin}:${e.chargePluginKey}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      scoped.push(e);
    }
    return scoped;
  }

  /**
   * Compute the ledger entry that SHOULD exist for this hours row, or null when
   * no charge applies. Mirrors the eligibility/pricing logic in
   * `evaluateEchpEligibility` so the worker is billed exactly what they were
   * quoted.
   */
  private async computeExpectedEntry(
    hoursContext: HoursSavedContext,
    config: ChargePluginConfig,
    ea: { id: string },
  ): Promise<ExpectedEntry | null> {
    // Only ECHP-type hours entries are billable.
    const echpStatusId = await this.resolveEchpStatusId();
    if (!echpStatusId || hoursContext.employmentStatusId !== echpStatusId) {
      return null;
    }

    // A deletion / cleared entry arrives with hours = 0 and must not be billed.
    if (!(hoursContext.hours > 0)) {
      return null;
    }

    // The worker must have an active election (with an employer) as of the
    // targeted month. The policy is DERIVED from the election's employer's
    // policy history as of that month — never read from the election row —
    // so plan changes take effect without touching existing elections.
    const asOfYmd = lastDayOfMonthYmd(hoursContext.year, hoursContext.month);
    const election = await storage.workerTrustElections.getActiveByWorkerAsOf(
      hoursContext.workerId,
      asOfYmd,
    );
    if (!election || !election.employerId) {
      return null;
    }
    const { policy } = await resolveEmployerPolicyAsOf(
      storage,
      election.employerId,
      asOfYmd,
    );
    if (!policy) {
      return null;
    }

    // ECHP must be enabled and priced for the worker's policy. Pricing is owned
    // by the plugin's settings (the SAME source the eligibility quote reads), so
    // the billed amount always equals the quote. A policy is enabled only when it
    // appears in the policy list, and the price comes from the single ladder.
    const settings = await loadEchpSettings();

    // Reproduce the purchase-time price. The threshold is resolved from the
    // worker's member status (stable, independent of hours), so re-deriving
    // hoursWorked from it avoids double-counting the now-saved ECHP row.
    const buildup = await fetchBuildupStatus(
      hoursContext.workerId,
      { year: hoursContext.year, month: hoursContext.month },
      { employerId: election.employerId },
    );
    const threshold = buildup.threshold;
    const hoursWorked = Math.max(0, threshold - hoursContext.hours);
    const quote = resolveEchpQuote(settings, policy.id, hoursWorked);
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
      transactionDate: new Date(),
      statementYmd: workMonthStatementYmd(hoursContext.year, hoursContext.month),
      eaId: ea.id,
      referenceType: "hour",
      referenceId: hoursContext.hoursId,
      metadata: {
        pluginId: this.metadata.id,
        pluginConfigId: config.id,
        workerId: hoursContext.workerId,
        employerId: election.employerId,
        policyId: policy.id,
        year: hoursContext.year,
        month: hoursContext.month,
        hoursPurchased: hoursContext.hours,
        hoursWorked,
        threshold,
        price,
      },
    };
  }

  async execute(
    context: PluginContext,
    config: ChargePluginConfig,
  ): Promise<PluginExecutionResult> {
    if (context.trigger !== TriggerType.HOURS_SAVED) {
      return {
        success: false,
        transactions: [],
        error: `BAO ECHP Charge plugin only handles HOURS_SAVED trigger, got ${context.trigger}`,
      };
    }

    const hoursContext = context as HoursSavedContext;

    try {
      const validationResult = this.validateSettings(config.settings);
      if (!validationResult.valid) {
        logger.error("Invalid settings for BAO ECHP Charge plugin", {
          service: "charge-plugin-bao-echp",
          errors: validationResult.errors,
          configId: config.id,
        });
        return {
          success: false,
          transactions: [],
          error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`,
        };
      }

      const settings = config.settings as BaoEchpChargeSettings;

      // No account configured => plugin is inert (produces no new entries).
      if (!config.account) {
        return {
          success: true,
          transactions: [],
          message: "No ledger account configured for this charge plugin",
        };
      }

      // The worker (participant) is always the billed entity.
      const ea = await storage.ledger.ea.getOrCreate(
        "worker",
        hoursContext.workerId,
        config.account,
      );
      const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.hoursId}`;

      const expectedEntry = await this.computeExpectedEntry(
        hoursContext,
        config,
        ea,
      );
      // All entries this plugin+config has posted against the hours row on
      // this worker's EA (attributed imported S1 bases, native base, and any
      // prior adjustments). Reconciling against the signed net total keeps
      // repeated edits idempotent and prevents double-billing imported bases.
      const allEntries = await this.getScopedGroupEntries(
        hoursContext.hoursId,
        config.id,
        ea.id,
      );
      const netTotalCents = allEntries.reduce(
        (sum, e) => sum + toCents(e.amount),
        0,
      );
      const netTotal = netTotalCents / 100;
      const hasEntries = allEntries.length > 0;
      const importedBases = allEntries.filter(isImportedHistoricalEntry);
      const hasImportedBase = importedBases.length > 0;

      // No charge applies.
      if (!expectedEntry) {
        // Nothing exists — nothing to do.
        if (!hasEntries) {
          return {
            success: true,
            transactions: [],
            message: "No ECHP charge applicable",
          };
        }

        // Imported historical S1 bases are preserved facts and must NEVER be
        // hard-deleted. Instead, append a single reversing adjustment to bring
        // the net group balance to $0.00 (idempotent once already at $0.00).
        if (hasImportedBase) {
          if (netTotalCents === 0) {
            return {
              success: true,
              transactions: [],
              message: "ECHP charge already reversed to $0.00",
            };
          }

          const netTotalStr = netTotal.toFixed(2);
          const adjustmentAmount = (-netTotalCents / 100).toFixed(2);
          const adjustmentKey = `${chargePluginKey}:adj:${Date.now()}`;
          const signed = adjustmentAmount.startsWith("-")
            ? adjustmentAmount
            : `+${adjustmentAmount}`;
          const label = `${monthName(hoursContext.year, hoursContext.month)} ${hoursContext.year}`;
          const description = `ECHP Hours Purchase Reversal: ${label} ($${netTotalStr} → $0.00, ${signed})`;

          const transaction: LedgerTransaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey: adjustmentKey,
            chargePluginConfigId: config.id,
            accountId: config.account,
            entityType: "worker",
            entityId: hoursContext.workerId,
            amount: adjustmentAmount,
            description,
            transactionDate: new Date(),
            statementYmd: workMonthStatementYmd(
              hoursContext.year,
              hoursContext.month,
            ),
            referenceType: "hour_adjustment",
            referenceId: hoursContext.hoursId,
            metadata: {
              pluginId: this.metadata.id,
              pluginConfigId: config.id,
              workerId: hoursContext.workerId,
              employerId: hoursContext.employerId,
              year: hoursContext.year,
              month: hoursContext.month,
              adjustmentType: "no_longer_qualifying",
              baseSource: "s1-import",
              importedBaseIds: importedBases.map((e) => e.id),
              originalAmount: netTotalStr,
              newAmount: "0.00",
            },
          };

          logger.info(
            "Creating ECHP reversing adjustment - imported history no longer qualifies",
            {
              service: "charge-plugin-bao-echp",
              hoursId: hoursContext.hoursId,
              workerId: hoursContext.workerId,
              originalAmount: netTotalStr,
              adjustmentAmount,
            },
          );

          return {
            success: true,
            transactions: [transaction],
            notifications: [
              {
                type: "created" as const,
                amount: adjustmentAmount,
                description: `ECHP charge reversed: $${netTotalStr} → $0.00 (adjustment: $${adjustmentAmount})`,
              },
            ],
            message: `Created ECHP reversing adjustment for $${adjustmentAmount}`,
          };
        }

        // Pure native entries: remove every entry posted for the hours row so
        // the net balance returns to zero.
        for (const entry of allEntries) {
          await storage.ledger.entries.delete(entry.id);
        }
        const removed = netTotal.toFixed(2);

        logger.info("Removing ECHP charge entries - no longer qualifying", {
          service: "charge-plugin-bao-echp",
          hoursId: hoursContext.hoursId,
          workerId: hoursContext.workerId,
          removedEntries: allEntries.length,
          removedTotal: removed,
        });

        return {
          success: true,
          transactions: [],
          notifications: [
            {
              type: "deleted" as const,
              amount: removed,
              description: `ECHP charge removed: -$${removed}`,
            },
          ],
          message: "Deleted ECHP charge - no longer qualifying",
        };
      }

      // From here a charge applies (expectedEntry is non-null).
      // A brand-new qualifying purchase — create the base charge.
      if (!hasEntries) {
        const transaction: LedgerTransaction = {
          chargePlugin: this.metadata.id,
          chargePluginKey: expectedEntry.chargePluginKey,
          chargePluginConfigId: config.id,
          accountId: config.account,
          entityType: "worker",
          entityId: hoursContext.workerId,
          amount: expectedEntry.amount,
          description: expectedEntry.description,
          transactionDate: expectedEntry.transactionDate,
          statementYmd: expectedEntry.statementYmd,
          referenceType: expectedEntry.referenceType,
          referenceId: expectedEntry.referenceId,
          metadata: expectedEntry.metadata,
        };

        logger.info("Creating ECHP charge entry", {
          service: "charge-plugin-bao-echp",
          hoursId: hoursContext.hoursId,
          workerId: hoursContext.workerId,
          amount: expectedEntry.amount,
          year: hoursContext.year,
          month: hoursContext.month,
        });

        return {
          success: true,
          transactions: [transaction],
          notifications: [
            {
              type: "created" as const,
              amount: expectedEntry.amount,
              description: `ECHP charge created: $${expectedEntry.amount}`,
            },
          ],
          message: `Created ECHP charge for $${expectedEntry.amount}`,
        };
      }

      // Entries already exist. Reconcile the net posted total to the expected
      // amount with a single correcting delta. Idempotent: if the running
      // total already equals the expected amount, do nothing.
      const expectedCents = toCents(expectedEntry.amount);
      const deltaCents = expectedCents - netTotalCents;
      if (deltaCents === 0) {
        return {
          success: true,
          transactions: [],
          message: "ECHP charge already matches expected state",
        };
      }

      const netTotalStr = netTotal.toFixed(2);
      const adjustmentAmount = (deltaCents / 100).toFixed(2);
      const adjustmentKey = `${expectedEntry.chargePluginKey}:adj:${Date.now()}`;
      const signed = adjustmentAmount.startsWith("-")
        ? adjustmentAmount
        : `+${adjustmentAmount}`;
      const label = `${monthName(hoursContext.year, hoursContext.month)} ${hoursContext.year}`;
      const description = `ECHP Hours Purchase Adjustment: ${label} ($${netTotalStr} → $${expectedEntry.amount}, ${signed})`;

      const transaction: LedgerTransaction = {
        chargePlugin: this.metadata.id,
        chargePluginKey: adjustmentKey,
        chargePluginConfigId: config.id,
        accountId: config.account,
        entityType: "worker",
        entityId: hoursContext.workerId,
        amount: adjustmentAmount,
        description,
        transactionDate: expectedEntry.transactionDate,
        statementYmd: expectedEntry.statementYmd,
        referenceType: "hour_adjustment",
        referenceId: hoursContext.hoursId,
        metadata: {
          ...expectedEntry.metadata,
          adjustmentType: "amount_change",
          originalAmount: netTotalStr,
          newAmount: expectedEntry.amount,
          ...(hasImportedBase
            ? {
                baseSource: "s1-import",
                importedBaseIds: importedBases.map((e) => e.id),
              }
            : {}),
        },
      };

      logger.info("Creating ECHP charge adjustment entry", {
        service: "charge-plugin-bao-echp",
        hoursId: hoursContext.hoursId,
        workerId: hoursContext.workerId,
        originalAmount: netTotalStr,
        newAmount: expectedEntry.amount,
        adjustmentAmount,
      });

      return {
        success: true,
        transactions: [transaction],
        notifications: [
          {
            type: "created" as const,
            amount: adjustmentAmount,
            description: `ECHP charge adjustment: $${netTotalStr} → $${expectedEntry.amount} (adjustment: $${adjustmentAmount})`,
          },
        ],
        message: `Created ECHP charge adjustment for $${adjustmentAmount}`,
      };
    } catch (error) {
      logger.error("BAO ECHP Charge plugin execution failed", {
        service: "charge-plugin-bao-echp",
        hoursId: hoursContext.hoursId,
        error: error instanceof Error ? error.message : String(error),
      });

      return {
        success: false,
        transactions: [],
        error: error instanceof Error ? error.message : "Unknown error occurred",
      };
    }
  }

  async verifyEntry(
    entry: Ledger,
    config: ChargePluginConfig,
  ): Promise<LedgerEntryVerification> {
    const baseResult: LedgerEntryVerification = {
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
      transactionDate: entry.date,
    };

    try {
      // Adjustment entries are self-describing: verify the delta matches the
      // recorded original/new amounts rather than recomputing pricing.
      if (entry.referenceType === "hour_adjustment") {
        const data = entry.data as {
          originalAmount?: string;
          newAmount?: string;
        } | null;

        if (!data?.originalAmount || !data?.newAmount) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [
              "Adjustment entry missing required metadata (originalAmount, newAmount)",
            ],
          };
        }

        const expectedAdjustment = (
          parseFloat(data.newAmount) - parseFloat(data.originalAmount)
        ).toFixed(2);
        const discrepancies: string[] = [];
        if (entry.amount !== expectedAdjustment) {
          discrepancies.push(
            `Adjustment amount mismatch: expected ${expectedAdjustment}, found ${entry.amount}`,
          );
        }

        return {
          ...baseResult,
          isValid: discrepancies.length === 0,
          expectedAmount: expectedAdjustment,
          discrepancies,
        };
      }

      const validationResult = this.validateSettings(config.settings);
      if (!validationResult.valid) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: [
            `Invalid plugin configuration: ${validationResult.errors?.join(", ")}`,
          ],
        };
      }

      const settings = config.settings as BaoEchpChargeSettings;

      if (!entry.referenceId) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: ["Entry has no referenceId - cannot verify"],
        };
      }

      const data = entry.data as {
        workerId?: string;
        year?: number;
        month?: number;
        hoursPurchased?: number;
        employmentStatusId?: string;
      } | null;

      if (!config.account) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: [
            "No ledger account configured for this charge plugin",
          ],
        };
      }

      const imported = isImportedHistoricalEntry(entry);
      let hoursContext: HoursSavedContext;
      let ea: { id: string };

      if (!imported && data?.workerId && data?.year && data?.month) {
        const echpStatusId = await this.resolveEchpStatusId();
        hoursContext = {
          trigger: TriggerType.HOURS_SAVED,
          hoursId: entry.referenceId,
          workerId: data.workerId,
          employerId: "",
          year: data.year,
          month: data.month,
          day: 1,
          hours: data.hoursPurchased ?? 0,
          employmentStatusId: echpStatusId ?? "",
          home: false,
        };
        ea = await storage.ledger.ea.getOrCreate(
          "worker",
          data.workerId,
          config.account,
        );
      } else {
        const hoursRow = await storage.workerHours.getWorkerHoursById(
          entry.referenceId,
        );
        if (!hoursRow) {
          if (imported) {
            const scopedEntries = await this.getScopedGroupEntries(
              entry.referenceId,
              config.id,
              entry.eaId,
            );
            const totalCents = scopedEntries.reduce(
              (sum, e) => sum + toCents(e.amount),
              0,
            );
            if (totalCents === 0) {
              return {
                ...baseResult,
                isValid: true,
                expectedAmount: "0.00",
                expectedDescription: null,
                discrepancies: [],
              };
            }
            return {
              ...baseResult,
              isValid: false,
              expectedAmount: "0.00",
              expectedDescription: null,
              discrepancies: [
                `Referenced hours record no longer exists (net total should be 0.00, found ${(totalCents / 100).toFixed(2)})`,
              ],
            };
          }
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [
              "Entry missing required metadata (workerId, year, month)",
            ],
          };
        }

        hoursContext = {
          trigger: TriggerType.HOURS_SAVED,
          hoursId: entry.referenceId,
          workerId: hoursRow.workerId,
          employerId: hoursRow.employerId ?? "",
          year: hoursRow.year,
          month: hoursRow.month,
          day: hoursRow.day ?? 1,
          hours: Number(hoursRow.hours ?? 0),
          employmentStatusId: hoursRow.employmentStatusId ?? "",
          home: Boolean(hoursRow.home),
        };
        ea = await storage.ledger.ea.getOrCreate(
          "worker",
          hoursRow.workerId,
          config.account,
        );
      }

      const allEntriesForHours = await this.getScopedGroupEntries(
        entry.referenceId,
        config.id,
        ea.id,
      );
      const totalCents = allEntriesForHours.reduce(
        (sum, e) => sum + toCents(e.amount),
        0,
      );
      const totalAmount = totalCents / 100;
      const groupHasImported =
        imported || allEntriesForHours.some(isImportedHistoricalEntry);

      const expectedEntry = await this.computeExpectedEntry(
        hoursContext,
        config,
        ea,
      );

      if (!expectedEntry) {
        if (groupHasImported) {
          if (totalCents === 0) {
            return {
              ...baseResult,
              isValid: true,
              expectedAmount: "0.00",
              expectedDescription: null,
              discrepancies: [],
            };
          }
          return {
            ...baseResult,
            isValid: false,
            expectedAmount: "0.00",
            expectedDescription: null,
            discrepancies: [
              `No ECHP charge expected (net total should be 0.00, found ${totalAmount.toFixed(2)})`,
            ],
          };
        }
        return {
          ...baseResult,
          isValid: false,
          expectedAmount: "0.00",
          expectedDescription: null,
          discrepancies: [
            "Entry exists but no charge expected - entry should be deleted",
          ],
        };
      }

      const discrepancies: string[] = [];
      const expectedCents = toCents(expectedEntry.amount);
      const adjustmentEntries = allEntriesForHours.filter(
        (e) => e.referenceType === "hour_adjustment",
      );

      if (totalCents !== expectedCents) {
        if (adjustmentEntries.length > 0) {
          discrepancies.push(
            `Total amount mismatch (base + ${adjustmentEntries.length} adjustment(s)): expected ${expectedEntry.amount}, total is ${totalAmount.toFixed(2)}`,
          );
        } else if (allEntriesForHours.length > 1) {
          discrepancies.push(
            `Total amount mismatch (${allEntriesForHours.length} entries): expected ${expectedEntry.amount}, total is ${totalAmount.toFixed(2)}`,
          );
        } else {
          discrepancies.push(
            `Amount mismatch: expected ${expectedEntry.amount}, found ${entry.amount}`,
          );
        }
      }

      return {
        ...baseResult,
        isValid: discrepancies.length === 0,
        expectedAmount: expectedEntry.amount,
        discrepancies,
      };
    } catch (error) {
      return {
        ...baseResult,
        isValid: false,
        discrepancies: [
          `Verification error: ${error instanceof Error ? error.message : String(error)}`,
        ],
      };
    }
  }
}

registerChargePlugin(new BaoEchpChargePlugin());

export { BaoEchpChargePlugin };
