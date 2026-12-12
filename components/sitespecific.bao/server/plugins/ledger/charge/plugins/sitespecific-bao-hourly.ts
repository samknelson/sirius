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
import { z } from "zod";
import { logger } from "../../../../../../../server/logger";
import { storage } from "../../../../../../../server/storage/database";
import type { Ledger, ChargePluginConfig } from "@shared/schema";
import { getOrCreateEaCached } from "../../../../../../../server/plugins/ledger/charge/ea-cache";

/**
 * BAO Hourly charge plugin.
 *
 * Bills the EMPLOYER per reported hour. Unlike the GBHE hourly plugin, the
 * per-hour rate is NOT stored in plugin settings: it is looked up from the
 * `sitespecific_bao_employer_rates` table (per employer, per fund account,
 * effective-dated) via `storage.baoEmployerRates.getEffectiveRate`, using the
 * hours entry's work date. This means one enabled config per fund account can
 * bill every employer at that employer's own negotiated rate.
 *
 * Employment-status gating: settings expose a billed list and a non-billed
 * (exclusion) list. The exclusion list always wins (e.g. "No Charge" hours);
 * when the billed list is non-empty, only those statuses are billed; when it
 * is empty, all statuses not excluded are billed.
 *
 * The charge's statement date is anchored to the work month (first of the
 * month), so re-uploading a month reconciles against the same statement.
 * Idempotency follows the existing hourly-charge pattern: one base entry per
 * hours row keyed by `${configId}:${eaId}:${hoursId}`, with adjustment entries
 * when the amount changes and deletion when the row no longer qualifies.
 */

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidYmd(value: string): boolean {
  if (!YMD_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const baoHourlySettingsSchema = z.object({
  billedEmploymentStatusIds: z.array(z.string()).optional(),
  nonBilledEmploymentStatusIds: z.array(z.string()).optional(),
  reconcileFromYmd: z
    .union([
      z.literal(""),
      z.string().refine(isValidYmd, "Must be a valid YYYY-MM-DD date"),
    ])
    .nullable()
    .optional(),
  withholdingAccount: z.boolean().optional(),
});

export type BaoHourlySettings = z.infer<typeof baoHourlySettingsSchema>;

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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** First day of the work month, as a YYYY-MM-DD string. */
function workMonthStatementYmd(year: number, month: number): string {
  return `${year}-${pad2(month)}-01`;
}

function workDateYmd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function monthName(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleString("default", {
    month: "long",
  });
}

function isImportedHistoricalEntry(entry: Ledger): boolean {
  const data = entry.data as Record<string, unknown> | null | undefined;
  return data?.source === "s1-migration";
}

function toCents(amount: string): number {
  return Math.round(parseFloat(amount) * 100);
}

/** True when this hours row's employment status should be billed. */
export function isStatusBilled(
  settings: BaoHourlySettings,
  employmentStatusId: string,
): boolean {
  if (settings.nonBilledEmploymentStatusIds?.includes(employmentStatusId)) {
    return false;
  }
  if (
    settings.billedEmploymentStatusIds &&
    settings.billedEmploymentStatusIds.length > 0
  ) {
    return settings.billedEmploymentStatusIds.includes(employmentStatusId);
  }
  return true;
}

/**
 * True when `reconcileFromYmd` is configured and the hours row's work month
 * (anchored at `YYYY-MM-01`) falls before that cutoff date. Empty/unset
 * `reconcileFromYmd` leaves all months unfrozen.
 */
export function isFrozenWorkMonth(
  settings: BaoHourlySettings,
  year: number,
  month: number,
): boolean {
  const raw = settings.reconcileFromYmd;
  if (typeof raw !== "string") return false;
  const cutoff = raw.trim();
  if (!cutoff) return false;
  return workMonthStatementYmd(year, month) < cutoff;
}

class BaoHourlyChargePlugin extends ChargePlugin {
  readonly metadata: ChargePluginMetadata = {
    id: "bao-hourly",
    name: "BAO - Hourly Charge",
    description:
      "Bills employers per reported hour. The per-hour rate comes from the BAO Employer Rates table (per employer, per fund account, effective-dated) as of the work date. Settings control which employment statuses are billed; excluded statuses (e.g. No Charge) create no charge. Statement date is anchored to the work month.",
    triggers: [TriggerType.HOURS_SAVED],
    defaultScope: "global" as const,
    supportedScopes: ["global", "employer"] as const,
    configSchema: {
      type: "object",
      properties: {
        billedEmploymentStatusIds: {
          type: "array",
          title: "Billed Employment Statuses",
          description:
            "Optional. When set, ONLY hours with these employment statuses are billed. Leave empty to bill all statuses except the non-billed list below.",
          items: { type: "string" },
          uniqueItems: true,
          "x-options-resource": "employment-status",
        },
        nonBilledEmploymentStatusIds: {
          type: "array",
          title: "Non-Billed Employment Statuses",
          description:
            "Hours with these employment statuses are never billed (e.g. No Charge). This list wins over the billed list.",
          items: { type: "string" },
          uniqueItems: true,
          "x-options-resource": "employment-status",
        },
        reconcileFromYmd: {
          type: "string",
          format: "date",
          title: "Reconcile From Date",
          description:
            "Optional. When set (YYYY-MM-DD), work months before this date are frozen and make no ledger changes on save. Leave empty to allow back-billing all months.",
        },
        withholdingAccount: {
          type: "boolean",
          title: "Holds contribution withholding",
          description:
            "When enabled, monthly-hours uploads and S1 withholding allocations use this config's ledger account for contribution withholding.",
          default: false,
        },
      },
    },
    requiredComponent: "sitespecific.bao",
  };

  override validateSettings(settings: unknown): { valid: boolean; errors?: string[] } {
    if (settings && typeof settings === "object" && !Array.isArray(settings)) {
      const s = settings as Record<string, unknown>;
      if (s.reconcileFromYmd === "" || s.reconcileFromYmd === null) {
        const { reconcileFromYmd: _empty, ...rest } = s;
        return super.validateSettings(rest);
      }
    }
    return super.validateSettings(settings);
  }

  /**
   * Compute the ledger entry that SHOULD exist for this hours row, or null
   * when no charge applies (non-billed status, no effective rate, zero rate,
   * or zero hours).
   */
  private async computeExpectedEntry(
    hoursContext: HoursSavedContext,
    config: ChargePluginConfig,
    settings: BaoHourlySettings,
    ea: { id: string },
  ): Promise<ExpectedEntry | null> {
    if (!config.account) {
      return null;
    }

    // Fund-attributed Disability Credit hours are NEVER employer financial
    // liability: the DC pseudo-employer can hold no rate row, but the guard
    // is explicit so no future rate/config mistake can create a charge (and
    // therefore no delinquency or damages) from DC grant hours.
    const { isDcFundEmployer } = await import(
      "../../../../services/sitespecific/bao/dc-grant"
    );
    if (await isDcFundEmployer(hoursContext.employerId)) {
      return null;
    }

    if (!isStatusBilled(settings, hoursContext.employmentStatusId)) {
      return null;
    }

    const asOfYmd = workDateYmd(
      hoursContext.year,
      hoursContext.month,
      hoursContext.day,
    );
    const rateRow = await storage.baoEmployerRates.getEffectiveRate(
      hoursContext.employerId,
      config.account,
      asOfYmd,
    );
    if (!rateRow) {
      logger.info("BAO Hourly: no effective rate for employer/account - skipping", {
        service: "charge-plugin-bao-hourly",
        employerId: hoursContext.employerId,
        accountId: config.account,
        asOfYmd,
        hoursId: hoursContext.hoursId,
      });
      return null;
    }

    const rate = parseFloat(rateRow.rate);
    if (!Number.isFinite(rate) || rate === 0) {
      logger.info("BAO Hourly: effective rate is zero or invalid - skipping", {
        service: "charge-plugin-bao-hourly",
        employerId: hoursContext.employerId,
        accountId: config.account,
        rateId: rateRow.id,
        rate: rateRow.rate,
        hoursId: hoursContext.hoursId,
      });
      return null;
    }

    const charge = hoursContext.hours * rate;
    if (charge === 0) {
      logger.info("BAO Hourly: zero hours - skipping", {
        service: "charge-plugin-bao-hourly",
        employerId: hoursContext.employerId,
        accountId: config.account,
        hours: hoursContext.hours,
        hoursId: hoursContext.hoursId,
      });
      return null;
    }

    const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.hoursId}`;
    const label = `${monthName(hoursContext.year, hoursContext.month)} ${hoursContext.year}`;

    // Worker identification for the memo (display-only; never part of the
    // idempotency key). Soft-fail: a missing worker/contact never blocks the
    // charge.
    let workerName = "";
    let ssnLast4 = "";
    try {
      const worker = await storage.workers.getWorker(hoursContext.workerId);
      if (worker) {
        if (worker.ssn && worker.ssn.length >= 4) {
          ssnLast4 = worker.ssn.slice(-4);
        }
        const contact = await storage.contacts.getContact(worker.contactId);
        if (contact?.displayName) {
          workerName = contact.displayName;
        }
      }
    } catch (error) {
      logger.warn("BAO Hourly: failed to resolve worker name for memo", {
        service: "charge-plugin-bao-hourly",
        workerId: hoursContext.workerId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    const workerLabel = workerName
      ? ssnLast4
        ? `${workerName} (***${ssnLast4})`
        : workerName
      : "";

    const description = workerLabel
      ? `BAO Hourly: ${workerLabel} — ${hoursContext.hours} hrs @ $${rate}/hr (${label})`
      : `BAO Hourly: ${hoursContext.hours} hrs @ $${rate}/hr (${label})`;

    return {
      chargePluginKey,
      amount: charge.toFixed(2),
      description,
      transactionDate: new Date(
        hoursContext.year,
        hoursContext.month - 1,
        1,
      ),
      statementYmd: workMonthStatementYmd(hoursContext.year, hoursContext.month),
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
        rate,
        rateId: rateRow.id,
        rateEffectiveYmd: rateRow.effectiveYmd,
        ...(workerName ? { workerName } : {}),
        ...(ssnLast4 ? { ssnLast4 } : {}),
      },
    };
  }

  /**
   * Scoped group read for one BAO hourly billing unit: this plugin, this
   * config, this employer EA, and hour/adjustment reference types only,
   * deduplicated by entry identity. Attributed imported S1 hourly bases and
   * native S2 entries participate together in net-total reconciliation.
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

  async execute(
    context: PluginContext,
    config: ChargePluginConfig,
  ): Promise<PluginExecutionResult> {
    if (context.trigger !== TriggerType.HOURS_SAVED) {
      return {
        success: false,
        transactions: [],
        error: `BAO Hourly Charge plugin only handles HOURS_SAVED trigger, got ${context.trigger}`,
      };
    }

    const hoursContext = context as HoursSavedContext;

    try {
      const validationResult = this.validateSettings(config.settings);
      if (!validationResult.valid) {
        logger.error("Invalid settings for BAO Hourly Charge plugin", {
          service: "charge-plugin-bao-hourly",
          errors: validationResult.errors,
          configId: config.id,
        });
        return {
          success: false,
          transactions: [],
          error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`,
        };
      }

      const settings = (config.settings ?? {}) as BaoHourlySettings;

      // No account configured => plugin is inert (produces no new entries).
      if (!config.account) {
        return {
          success: true,
          transactions: [],
          message: "No ledger account configured for this charge plugin",
        };
      }

      if (isFrozenWorkMonth(settings, hoursContext.year, hoursContext.month)) {
        const workMonth = `${hoursContext.year}-${pad2(hoursContext.month)}`;
        logger.info("skipped_frozen_month", {
          service: "charge-plugin-bao-hourly",
          reason: "skipped_frozen_month",
          hoursId: hoursContext.hoursId,
          employerId: hoursContext.employerId,
          accountId: config.account,
          configId: config.id,
          workMonth,
          reconcileFromYmd: settings.reconcileFromYmd,
        });
        return {
          success: true,
          transactions: [],
          message: `skipped_frozen_month: work month ${workMonth} is before reconcileFromYmd ${settings.reconcileFromYmd}`,
        };
      }

      // The employer is always the billed entity. Use the run-scoped EA cache
      // so repeated rows for the same employer+config do not re-query the DB.
      const ea = await getOrCreateEaCached(
        "employer",
        hoursContext.employerId,
        config.account,
      );
      const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.hoursId}`;

      const expectedEntry = await this.computeExpectedEntry(
        hoursContext,
        config,
        settings,
        ea,
      );

      const existingEntry = await storage.ledger.entries.getByChargePluginKey(
        this.metadata.id,
        chargePluginKey,
      );

      // Scoped entries for this plugin+config+EA (attributed imported S1
      // hourly bases, native base, and any prior adjustments).
      const scopedEntries = await this.getScopedGroupEntries(
        hoursContext.hoursId,
        config.id,
        ea.id,
      );
      const scopedNetCents = scopedEntries.reduce(
        (sum, e) => sum + toCents(e.amount),
        0,
      );
      const attributedImportedBases = scopedEntries.filter(
        isImportedHistoricalEntry,
      );

      // Unattributed migrated S1 history (Task 414): rows that remained on
      // `s1-import` (e.g. mixed S1 units or pre-attribution rows) on the same
      // hours row + billed employer EA. Attributed rows carry
      // `chargePlugin === "bao-hourly"` and are therefore excluded here so
      // they are counted exactly once via `scopedEntries`.
      const importedEntries = (
        await storage.ledger.entries.getByReference("hour", hoursContext.hoursId)
      ).filter((e) => e.chargePlugin === "s1-import" && e.eaId === ea.id);
      const importedS1ImportCents = importedEntries.reduce(
        (sum, e) => sum + toCents(e.amount),
        0,
      );

      const allImportedBases = [...attributedImportedBases, ...importedEntries];
      const allImportedCents =
        attributedImportedBases.reduce((sum, e) => sum + toCents(e.amount), 0) +
        importedS1ImportCents;
      const hasAttributedImportedBase = attributedImportedBases.length > 0;
      const hasAnyImportedBase = allImportedBases.length > 0;

      if (!expectedEntry) {
        // No charge applies. Imported historical S1 bases (whether attributed
        // to `bao-hourly` or remaining on `s1-import`) are preserved facts and
        // must NEVER be hard-deleted.
        if (hasAttributedImportedBase) {
          const residualCents = scopedNetCents + importedS1ImportCents;
          if (residualCents === 0) {
            return {
              success: true,
              transactions: [],
              message: "BAO Hourly charge already reversed to $0.00",
            };
          }

          const residualStr = (residualCents / 100).toFixed(2);
          const offsetAmount = (-residualCents / 100).toFixed(2);
          const offsetKey = `${config.id}:${ea.id}:${hoursContext.hoursId}:adj:${Date.now()}`;
          const transaction: LedgerTransaction = {
            chargePlugin: this.metadata.id,
            chargePluginKey: offsetKey,
            chargePluginConfigId: config.id,
            accountId: config.account,
            entityType: "employer",
            entityId: hoursContext.employerId,
            amount: offsetAmount,
            description: `BAO Hourly Adjustment: migrated charge no longer applies — $${residualStr} → $0.00 (${offsetAmount})`,
            transactionDate: new Date(
              hoursContext.year,
              hoursContext.month - 1,
              1,
            ),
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
              day: hoursContext.day,
              hours: hoursContext.hours,
              adjustmentType: "no_longer_qualifying",
              baseSource: "s1-import",
              importedBaseIds: allImportedBases.map((e) => e.id),
              importedTotal: (allImportedCents / 100).toFixed(2),
              previousTotal: residualStr,
              newAmount: "0.00",
            },
          };

          logger.info(
            "Creating BAO Hourly offset adjustment - attributed imported history no longer qualifies",
            {
              service: "charge-plugin-bao-hourly",
              hoursId: hoursContext.hoursId,
              previousTotal: residualStr,
              adjustmentAmount: offsetAmount,
            },
          );

          return {
            success: true,
            transactions: [transaction],
            notifications: [
              {
                type: "created" as const,
                amount: offsetAmount,
                description: `BAO Hourly adjustment: $${residualStr} → $0.00 (adjustment: $${offsetAmount})`,
              },
            ],
            message: `Created offset adjustment for $${offsetAmount} (imported charge no longer applies)`,
          };
        }

        // Pure native entries (no attributed imported base in this config's
        // group): delete native entries outright, then offset any surviving
        // unattributed `s1-import` history to $0.00.
        let removedCents = 0;
        let removedCount = 0;
        if (existingEntry) {
          for (const entry of scopedEntries) {
            if (isImportedHistoricalEntry(entry)) continue;
            removedCents += toCents(entry.amount);
            await storage.ledger.entries.delete(entry.id);
            removedCount++;
          }
          logger.info("Deleted BAO Hourly entries - no longer qualifying", {
            service: "charge-plugin-bao-hourly",
            hoursId: hoursContext.hoursId,
            removedEntries: removedCount,
            removedTotal: (removedCents / 100).toFixed(2),
          });
        }

        const survivorsCents = existingEntry ? 0 : scopedNetCents;
        const residualCents = survivorsCents + importedS1ImportCents;
        const residualStr = (residualCents / 100).toFixed(2);

        const notifications = existingEntry
          ? [
              {
                type: "deleted" as const,
                amount: (removedCents / 100).toFixed(2),
                description: `BAO Hourly entry deleted: -$${(removedCents / 100).toFixed(2)}`,
              },
            ]
          : [];

        if (importedEntries.length === 0 || residualCents === 0) {
          return {
            success: true,
            transactions: [],
            notifications,
            message: existingEntry
              ? "Deleted BAO Hourly entry - no longer qualifying"
              : "No charge applicable (non-billed status, no effective rate, or zero amount)",
          };
        }

        const offsetAmount = (-residualCents / 100).toFixed(2);
        const offsetKey = `${config.id}:${ea.id}:${hoursContext.hoursId}:adj:${Date.now()}`;
        const transaction: LedgerTransaction = {
          chargePlugin: this.metadata.id,
          chargePluginKey: offsetKey,
          chargePluginConfigId: config.id,
          accountId: config.account,
          entityType: "employer",
          entityId: hoursContext.employerId,
          amount: offsetAmount,
          description: `BAO Hourly Adjustment: migrated charge no longer applies — $${residualStr} → $0.00 (${offsetAmount})`,
          transactionDate: new Date(
            hoursContext.year,
            hoursContext.month - 1,
            1,
          ),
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
            day: hoursContext.day,
            hours: hoursContext.hours,
            adjustmentType: "no_longer_qualifying",
            baseSource: "s1-import",
            importedBaseIds: allImportedBases.map((e) => e.id),
            importedTotal: (allImportedCents / 100).toFixed(2),
            previousTotal: residualStr,
            newAmount: "0.00",
          },
        };

        logger.info(
          "Creating BAO Hourly offset adjustment - imported history no longer qualifies",
          {
            service: "charge-plugin-bao-hourly",
            hoursId: hoursContext.hoursId,
            previousTotal: residualStr,
            adjustmentAmount: offsetAmount,
          },
        );

        return {
          success: true,
          transactions: [transaction],
          notifications: [
            ...notifications,
            {
              type: "created" as const,
              amount: offsetAmount,
              description: `BAO Hourly adjustment: $${residualStr} → $0.00 (adjustment: $${offsetAmount})`,
            },
          ],
          message: `Created offset adjustment for $${offsetAmount} (imported charge no longer applies)`,
        };
      }

      // From here a charge applies (expectedEntry is non-null). Create a
      // full base only when NEITHER scoped plugin entries (native or
      // attributed imported bases) NOR unattributed `s1-import` history
      // exists; otherwise reconcile against the combined net total.
      if (
        expectedEntry &&
        scopedEntries.length === 0 &&
        importedEntries.length === 0
      ) {
        const transaction: LedgerTransaction = {
          chargePlugin: this.metadata.id,
          chargePluginKey: expectedEntry.chargePluginKey,
          chargePluginConfigId: config.id,
          accountId: config.account,
          entityType: "employer",
          entityId: hoursContext.employerId,
          amount: expectedEntry.amount,
          description: expectedEntry.description,
          transactionDate: expectedEntry.transactionDate,
          statementYmd: expectedEntry.statementYmd,
          referenceType: expectedEntry.referenceType,
          referenceId: expectedEntry.referenceId,
          metadata: expectedEntry.metadata,
        };

        logger.info("Creating BAO Hourly entry", {
          service: "charge-plugin-bao-hourly",
          hoursId: hoursContext.hoursId,
          employerId: hoursContext.employerId,
          amount: expectedEntry.amount,
          hours: hoursContext.hours,
          rate: (expectedEntry.metadata as any).rate,
        });

        return {
          success: true,
          transactions: [transaction],
          notifications: [
            {
              type: "created" as const,
              amount: expectedEntry.amount,
              description: `BAO Hourly entry created: $${expectedEntry.amount}`,
            },
          ],
          message: `Created hourly entry for $${expectedEntry.amount}`,
        };
      }

      // Entries already exist (native, attributed imported, unattributed
      // s1-import, or any combination): reconcile the signed net total to the
      // expected amount with a single correcting delta.
      const netTotalCents = scopedNetCents + importedS1ImportCents;
      const expectedCents = toCents(expectedEntry!.amount);
      const deltaCents = expectedCents - netTotalCents;
      if (deltaCents === 0) {
        return {
          success: true,
          transactions: [],
          message: "BAO Hourly entry already matches expected state",
        };
      }

      const netTotalStr = (netTotalCents / 100).toFixed(2);
      const adjustmentAmount = (deltaCents / 100).toFixed(2);
      const adjustmentKey = `${expectedEntry!.chargePluginKey}:adj:${Date.now()}`;
      const signed = adjustmentAmount.startsWith("-")
        ? adjustmentAmount
        : `+${adjustmentAmount}`;
      const adjMeta = expectedEntry!.metadata as any;
      const adjWorkerLabel = adjMeta.workerName
        ? adjMeta.ssnLast4
          ? `${adjMeta.workerName} (***${adjMeta.ssnLast4}) — `
          : `${adjMeta.workerName} — `
        : "";
      const description = `BAO Hourly Adjustment: ${adjWorkerLabel}$${netTotalStr} → $${expectedEntry!.amount} @ $${adjMeta.rate}/hr (${signed})`;

      const originalEntry =
        existingEntry ?? allImportedBases[0] ?? scopedEntries[0];
      const transaction: LedgerTransaction = {
        chargePlugin: this.metadata.id,
        chargePluginKey: adjustmentKey,
        chargePluginConfigId: config.id,
        accountId: config.account,
        entityType: "employer",
        entityId: hoursContext.employerId,
        amount: adjustmentAmount,
        description,
        transactionDate: expectedEntry!.transactionDate,
        statementYmd: expectedEntry!.statementYmd,
        referenceType: "hour_adjustment",
        referenceId: hoursContext.hoursId,
        metadata: {
          ...expectedEntry!.metadata,
          adjustmentType: "amount_change",
          originalEntryId: originalEntry?.id,
          baseSource: existingEntry
            ? "native"
            : hasAnyImportedBase
              ? "s1-import"
              : "native",
          ...(hasAnyImportedBase
            ? {
                importedBaseIds: allImportedBases.map((e) => e.id),
                importedTotal: (allImportedCents / 100).toFixed(2),
              }
            : {}),
          previousTotal: netTotalStr,
          newAmount: expectedEntry!.amount,
        },
      };

      logger.info("Creating BAO Hourly adjustment entry", {
        service: "charge-plugin-bao-hourly",
        hoursId: hoursContext.hoursId,
        previousTotal: netTotalStr,
        newAmount: expectedEntry!.amount,
        adjustmentAmount,
      });

      return {
        success: true,
        transactions: [transaction],
        notifications: [
          {
            type: "created" as const,
            amount: adjustmentAmount,
            description: `BAO Hourly adjustment: $${netTotalStr} → $${expectedEntry!.amount} (adjustment: $${adjustmentAmount})`,
          },
        ],
        message: `Created adjustment entry for $${adjustmentAmount}`,
      };
    } catch (error) {
      logger.error("BAO Hourly Charge plugin execution failed", {
        service: "charge-plugin-bao-hourly",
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
      if (entry.referenceType === "hour_adjustment") {
        // Adjustments are verified through the base entry's net-total check.
        return baseResult;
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

      const settings = (config.settings ?? {}) as BaoHourlySettings;

      if (!entry.referenceId) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: ["Entry has no referenceId - cannot verify"],
        };
      }

      const data = entry.data as {
        workerId?: string;
        employerId?: string;
        year?: number;
        month?: number;
        day?: number;
        hours?: number;
      } | null;

      const imported = isImportedHistoricalEntry(entry);
      let hoursContext: HoursSavedContext;
      let ea: { id: string };

      if (
        !imported &&
        data?.workerId &&
        data?.employerId &&
        data?.year &&
        data?.month
      ) {
        hoursContext = {
          trigger: TriggerType.HOURS_SAVED,
          hoursId: entry.referenceId,
          workerId: data.workerId,
          employerId: data.employerId,
          year: data.year,
          month: data.month,
          day: data.day ?? 1,
          hours: data.hours ?? 0,
          employmentStatusId: "",
          home: false,
        };
        ea = await storage.ledger.ea.getOrCreate(
          "employer",
          data.employerId,
          config.account!,
        );
      } else {
        const hoursRow = await storage.workerHours.getWorkerHoursById(
          entry.referenceId,
        );
        if (!hoursRow) {
          if (imported) {
            const scoped = await this.getScopedGroupEntries(
              entry.referenceId,
              config.id,
              entry.eaId,
            );
            const s1Import = (
              await storage.ledger.entries.getByReference(
                "hour",
                entry.referenceId,
              )
            ).filter(
              (e) => e.chargePlugin === "s1-import" && e.eaId === entry.eaId,
            );
            const totalCents =
              scoped.reduce((sum, e) => sum + toCents(e.amount), 0) +
              s1Import.reduce((sum, e) => sum + toCents(e.amount), 0);
            if (totalCents === 0) {
              return {
                ...baseResult,
                isValid: true,
                expectedAmount: "0.00",
                discrepancies: [],
              };
            }
            return {
              ...baseResult,
              isValid: false,
              expectedAmount: "0.00",
              discrepancies: [
                `Referenced hours record no longer exists (net total should be 0.00, found ${(totalCents / 100).toFixed(2)})`,
              ],
            };
          }
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [
              "Entry missing required metadata (workerId, employerId, year, month)",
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
          "employer",
          hoursRow.employerId ?? "",
          config.account!,
        );
      }

      const allEntriesForHours = await this.getScopedGroupEntries(
        entry.referenceId,
        config.id,
        ea.id,
      );
      // Unattributed `s1-import` history on the same hours row + billed
      // employer EA is part of the posted total (Task 414); attributed rows
      // carry `chargePlugin === "bao-hourly"` and are already in
      // `allEntriesForHours` once.
      const importedForHours = (
        await storage.ledger.entries.getByReference("hour", entry.referenceId)
      ).filter((e) => e.chargePlugin === "s1-import" && e.eaId === ea.id);
      const totalCents =
        allEntriesForHours.reduce((sum, e) => sum + toCents(e.amount), 0) +
        importedForHours.reduce((sum, e) => sum + toCents(e.amount), 0);
      const groupHasImported =
        imported ||
        allEntriesForHours.some(isImportedHistoricalEntry) ||
        importedForHours.length > 0;

      // For imported historical bases loaded from `worker_hours`, status is
      // available so apply normal status gating; for native bases without
      // stored status, keep existing bypass behavior.
      const expectedEntry = imported
        ? await this.computeExpectedEntry(hoursContext, config, settings, ea)
        : await this.computeExpectedEntry(
            { ...hoursContext, employmentStatusId: "__verify__" },
            config,
            {
              ...settings,
              billedEmploymentStatusIds: [],
              nonBilledEmploymentStatusIds: [],
            },
            ea,
          );

      if (!expectedEntry) {
        if (groupHasImported) {
          if (totalCents === 0) {
            return {
              ...baseResult,
              isValid: true,
              expectedAmount: "0.00",
              discrepancies: [],
            };
          }
          return {
            ...baseResult,
            isValid: false,
            expectedAmount: "0.00",
            discrepancies: [
              `No BAO Hourly charge expected (net total should be 0.00, found ${(totalCents / 100).toFixed(2)})`,
            ],
          };
        }
        return {
          ...baseResult,
          isValid: false,
          expectedAmount: "0.00",
          discrepancies: [
            "Entry exists but no charge expected - entry should be deleted",
          ],
        };
      }

      const discrepancies: string[] = [];
      const expectedCents = toCents(expectedEntry.amount);
      if (totalCents !== expectedCents) {
        discrepancies.push(
          `Total amount mismatch (base + adjustments): expected ${expectedEntry.amount}, total is ${(totalCents / 100).toFixed(2)}`,
        );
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

export const baoHourlyChargePlugin = new BaoHourlyChargePlugin();
registerChargePlugin(baoHourlyChargePlugin);
