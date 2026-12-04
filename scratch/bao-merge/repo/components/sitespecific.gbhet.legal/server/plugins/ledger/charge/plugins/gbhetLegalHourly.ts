import { ChargePlugin } from "../../../../../../../server/plugins/ledger/charge/base";
import { 
  TriggerType, 
  PluginContext, 
  PluginExecutionResult, 
  HoursSavedContext,
  LedgerTransaction,
  LedgerNotification,
  LedgerEntryVerification,
} from "../../../../../../../server/plugins/ledger/charge/types";
import { registerChargePlugin } from "../../../../../../../server/plugins/ledger/charge/registry";
import type { ChargePluginMetadata } from "../../../../../../../server/plugins/ledger/charge/types";
import { rateHistoryField } from "../../../../../../../server/plugins/ledger/charge/config-schema-helpers";
import { z } from "zod";
import { logger } from "../../../../../../../server/logger";
import { getCurrentEffectiveRate } from "../../../../../../../server/utils/rateHistory";
import { storage } from "../../../../../../../server/storage";
import type { Ledger, ChargePluginConfig } from "../../../../../../../shared/schema";
import { workerHours } from "../../../../../../../shared/schema";
import { and, eq, inArray, sql } from "drizzle-orm";

const rateHistoryEntrySchema = z.object({
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
  rate: z.number(),
});

const gbhetLegalHourlySettingsSchema = z.object({
  employmentStatusIds: z.array(z.string()).optional(),
  rateHistory: z.array(rateHistoryEntrySchema).min(1, "At least one rate entry is required"),
});

type GbhetLegalHourlySettings = z.infer<typeof gbhetLegalHourlySettingsSchema>;

interface ExpectedEntry {
  chargePluginKey: string;
  amount: string;
  description: string;
  transactionDate: Date;
  eaId: string;
  referenceType: string;
  referenceId: string;
  metadata: Record<string, any>;
}

class GbhetLegalHourlyPlugin extends ChargePlugin {
  readonly metadata: ChargePluginMetadata = {
    id: "gbhet-legal-hourly",
    name: "GBHET Legal Hourly",
    description: "Charges a monthly rate for GBHET Legal benefits when there are qualifying hours in a month.",
    triggers: [TriggerType.HOURS_SAVED],
    defaultScope: "global" as const,
    needsReadOnlyDb: true,
    configSchema: {
      type: "object",
      required: ["rateHistory"],
      properties: {
        employmentStatusIds: {
          type: "array",
          title: "Employment Statuses",
          description:
            "Optional. Restrict charges to workers with these employment statuses. Leave empty to apply to all.",
          items: { type: "string" },
          uniqueItems: true,
          "x-options-resource": "employment-status",
        },
        rateHistory: rateHistoryField(),
      },
    },
    requiredComponent: "sitespecific.gbhet.legal",
  };

  private async computeExpectedEntry(
    hoursContext: HoursSavedContext,
    config: any,
    settings: GbhetLegalHourlySettings
  ): Promise<ExpectedEntry | null> {
    if (!config.account) {
      return null;
    }

    const employmentStatusIds =
      settings.employmentStatusIds && settings.employmentStatusIds.length > 0
        ? settings.employmentStatusIds
        : undefined;
    const totalHours = await storage.readOnly.query(async (client) => {
      const [result] = await client
        .select({ totalHours: sql<number>`COALESCE(SUM(${workerHours.hours}), 0)` })
        .from(workerHours)
        .where(
          and(
            eq(workerHours.workerId, hoursContext.workerId),
            eq(workerHours.employerId, hoursContext.employerId),
            eq(workerHours.year, hoursContext.year),
            eq(workerHours.month, hoursContext.month),
            ...(employmentStatusIds
              ? [inArray(workerHours.employmentStatusId, employmentStatusIds)]
              : []),
          ),
        );
      return Number(result?.totalHours || 0);
    });

    if (totalHours <= 0) {
      return null;
    }

    const monthDate = new Date(hoursContext.year, hoursContext.month - 1, 1);
    const applicableRate = getCurrentEffectiveRate(settings.rateHistory, monthDate);

    if (!applicableRate) {
      return null;
    }

    if (applicableRate.rate === 0) {
      return null;
    }

    const ea = await storage.ledger.ea.getOrCreate(
      "employer",
      hoursContext.employerId,
      config.account
    );

    const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.employerId}:${hoursContext.workerId}:${hoursContext.year}:${hoursContext.month}`;
    const monthName = monthDate.toLocaleString('default', { month: 'long' });
    const description = `GBHET Legal: ${monthName} ${hoursContext.year} (${totalHours} qualifying hours)`;

    return {
      chargePluginKey,
      amount: applicableRate.rate.toFixed(2),
      description,
      transactionDate: monthDate,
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
        totalHours,
        rate: applicableRate.rate,
        effectiveDate: applicableRate.effectiveDate,
      },
    };
  }

  async execute(
    context: PluginContext,
    config: any
  ): Promise<PluginExecutionResult> {
    if (context.trigger !== TriggerType.HOURS_SAVED) {
      return {
        success: false,
        transactions: [],
        error: `GBHET Legal Hourly plugin only handles HOURS_SAVED trigger, got ${context.trigger}`,
      };
    }

    const hoursContext = context as HoursSavedContext;

    try {
      const validationResult = this.validateSettings(config.settings);
      if (!validationResult.valid) {
        logger.error("Invalid settings for GBHET Legal Hourly plugin", {
          service: "charge-plugin-gbhet-legal-hourly",
          errors: validationResult.errors,
          configId: config.id,
        });
        return {
          success: false,
          transactions: [],
          error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`,
        };
      }

      const settings = config.settings as GbhetLegalHourlySettings;

      // No account configured => plugin is inert (produces no new entries).
      if (!config.account) {
        return {
          success: true,
          transactions: [],
          message: "No ledger account configured for this charge plugin",
        };
      }

      const ea = await storage.ledger.ea.getOrCreate(
        "employer",
        hoursContext.employerId,
        config.account
      );

      const chargePluginKey = `${config.id}:${ea.id}:${hoursContext.employerId}:${hoursContext.workerId}:${hoursContext.year}:${hoursContext.month}`;

      const expectedEntry = await this.computeExpectedEntry(hoursContext, config, settings);

      // Clean up stale entries: find any entries for this hoursId + configId that are for a DIFFERENT month
      // This handles the case where an hours entry's date was changed
      const existingEntriesForHours = await storage.ledger.entries.getByReferenceAndConfig(
        hoursContext.hoursId,
        config.id
      );
      
      for (const staleEntry of existingEntriesForHours) {
        // Check if this entry is for a different month than the current hours entry
        const entryData = staleEntry.data as { year?: number; month?: number } | null;
        const entryYear = entryData?.year;
        const entryMonth = entryData?.month;
        
        if (entryYear !== hoursContext.year || entryMonth !== hoursContext.month) {
          // This entry is for a different month - delete it
          await storage.ledger.entries.delete(staleEntry.id);
          
          logger.info("Deleted stale ledger entry - hours moved to different month", {
            service: "charge-plugin-gbhet-legal-hourly",
            hoursId: hoursContext.hoursId,
            deletedEntryId: staleEntry.id,
            previousAmount: staleEntry.amount,
            oldYear: entryYear,
            oldMonth: entryMonth,
            newYear: hoursContext.year,
            newMonth: hoursContext.month,
          });
        }
      }

      const existingEntry = await storage.ledger.entries.getByChargePluginKey(
        this.metadata.id,
        chargePluginKey
      );

      if (!expectedEntry && !existingEntry) {
        logger.debug("No entry expected and none exists, nothing to do", {
          service: "charge-plugin-gbhet-legal-hourly",
          hoursId: hoursContext.hoursId,
          reason: "No qualifying hours in month",
        });
        return {
          success: true,
          transactions: [],
          message: "No qualifying hours in month",
        };
      }

      if (!expectedEntry && existingEntry) {
        await storage.ledger.entries.deleteByChargePluginKey(
          this.metadata.id,
          chargePluginKey
        );
        
        logger.info("Deleted ledger entry - no longer qualifying hours in month", {
          service: "charge-plugin-gbhet-legal-hourly",
          hoursId: hoursContext.hoursId,
          deletedEntryId: existingEntry.id,
          previousAmount: existingEntry.amount,
          workerId: hoursContext.workerId,
          year: hoursContext.year,
          month: hoursContext.month,
        });

        const notification: LedgerNotification = {
          type: "deleted",
          amount: existingEntry.amount,
          description: `Ledger entry deleted: -$${existingEntry.amount}`,
        };

        return {
          success: true,
          transactions: [],
          notifications: [notification],
          message: "Deleted ledger entry - no longer qualifying hours in month",
        };
      }

      if (expectedEntry && !existingEntry) {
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
          referenceType: expectedEntry.referenceType,
          referenceId: expectedEntry.referenceId,
          metadata: expectedEntry.metadata,
        };

        logger.info("Creating new monthly ledger entry", {
          service: "charge-plugin-gbhet-legal-hourly",
          hoursId: hoursContext.hoursId,
          amount: expectedEntry.amount,
          workerId: hoursContext.workerId,
          year: hoursContext.year,
          month: hoursContext.month,
          totalHours: (expectedEntry.metadata as any).totalHours,
        });

        const notification: LedgerNotification = {
          type: "created",
          amount: expectedEntry.amount,
          description: `Ledger entry created: $${expectedEntry.amount}`,
        };

        return {
          success: true,
          transactions: [transaction],
          notifications: [notification],
          message: `Created monthly entry for $${expectedEntry.amount} - ${expectedEntry.description}`,
        };
      }

      if (expectedEntry && existingEntry) {
        const amountChanged = existingEntry.amount !== expectedEntry.amount;
        const memoChanged = existingEntry.memo !== expectedEntry.description;
        const referenceTypeChanged = existingEntry.referenceType !== expectedEntry.referenceType;
        const referenceIdChanged = existingEntry.referenceId !== expectedEntry.referenceId;

        if (!amountChanged && !memoChanged && !referenceTypeChanged && !referenceIdChanged) {
          logger.debug("Ledger entry matches expected state, no update needed", {
            service: "charge-plugin-gbhet-legal-hourly",
            hoursId: hoursContext.hoursId,
            entryId: existingEntry.id,
          });
          return {
            success: true,
            transactions: [],
            message: "Ledger entry already matches expected state",
          };
        }

        await storage.ledger.entries.update(existingEntry.id, {
          amount: expectedEntry.amount,
          memo: expectedEntry.description,
          referenceType: expectedEntry.referenceType,
          referenceId: expectedEntry.referenceId,
          data: expectedEntry.metadata,
        });

        const changes = [
          amountChanged && 'amount',
          memoChanged && 'memo',
          referenceTypeChanged && 'referenceType',
          referenceIdChanged && 'referenceId',
        ].filter(Boolean).join(', ');

        logger.info("Updated monthly ledger entry", {
          service: "charge-plugin-gbhet-legal-hourly",
          hoursId: hoursContext.hoursId,
          entryId: existingEntry.id,
          previousAmount: existingEntry.amount,
          newAmount: expectedEntry.amount,
          amountChanged,
          memoChanged,
          referenceTypeChanged,
          referenceIdChanged,
        });

        const notification: LedgerNotification = {
          type: "updated",
          amount: expectedEntry.amount,
          previousAmount: existingEntry.amount,
          description: amountChanged 
            ? `Ledger entry updated: $${existingEntry.amount} → $${expectedEntry.amount}`
            : `Ledger entry updated: $${expectedEntry.amount}`,
        };

        return {
          success: true,
          transactions: [],
          notifications: [notification],
          message: `Updated entry: ${changes} changed`,
        };
      }

      return {
        success: true,
        transactions: [],
        message: "No action taken",
      };

    } catch (error) {
      logger.error("GBHET Legal Hourly plugin execution failed", {
        service: "charge-plugin-gbhet-legal-hourly",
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
    config: ChargePluginConfig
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
      const validationResult = this.validateSettings(config.settings);
      if (!validationResult.valid) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: [`Invalid plugin configuration: ${validationResult.errors?.join(", ")}`],
        };
      }

      const settings = config.settings as GbhetLegalHourlySettings;

      if (!entry.referenceId) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: ["Entry has no referenceId - cannot verify"],
        };
      }

      // Support both new format (hoursId) and legacy format (workerId:employerId:year:month)
      let workerId: string;
      let employerId: string;
      let year: number;
      let month: number;
      let hoursId: string = "";

      const parts = entry.referenceId.split(":");
      if (parts.length === 4) {
        // Legacy format: workerId:employerId:year:month
        [workerId, employerId] = parts;
        const yearStr = parts[2];
        const monthStr = parts[3];
        year = parseInt(yearStr, 10);
        month = parseInt(monthStr, 10);

        if (isNaN(year) || isNaN(month)) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: [`Invalid year/month in referenceId: ${yearStr}/${monthStr}`],
          };
        }
      } else {
        // New format: referenceId is the hoursId, get context from metadata
        const data = entry.data as { workerId?: string; employerId?: string; year?: number; month?: number } | null;
        if (!data?.workerId || !data?.employerId || !data?.year || !data?.month) {
          return {
            ...baseResult,
            isValid: false,
            discrepancies: ["Entry has hoursId referenceId but missing required metadata (workerId, employerId, year, month)"],
          };
        }
        hoursId = entry.referenceId;
        workerId = data.workerId;
        employerId = data.employerId;
        year = data.year;
        month = data.month;
      }

      const hoursContext: HoursSavedContext = {
        trigger: TriggerType.HOURS_SAVED,
        hoursId,
        workerId,
        employerId,
        year,
        month,
        day: 1,
        hours: 0,
        employmentStatusId: "",
        home: false,
      };

      const expectedEntry = await this.computeExpectedEntry(hoursContext, config, settings);

      if (!expectedEntry) {
        return {
          ...baseResult,
          isValid: false,
          expectedAmount: "0.00",
          expectedDescription: null,
          discrepancies: ["Entry exists but no qualifying hours found in the month - entry should be deleted"],
        };
      }

      const discrepancies: string[] = [];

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
        discrepancies,
      };

    } catch (error) {
      return {
        ...baseResult,
        isValid: false,
        discrepancies: [`Verification error: ${error instanceof Error ? error.message : String(error)}`],
      };
    }
  }
}

// Register the plugin - component check is done at runtime by the registry/executor
registerChargePlugin(new GbhetLegalHourlyPlugin());
