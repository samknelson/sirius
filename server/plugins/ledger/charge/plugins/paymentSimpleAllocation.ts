import { ChargePlugin } from "../base";
import { 
  TriggerType, 
  PluginContext, 
  PluginExecutionResult, 
  PaymentSavedContext,
  LedgerTransaction,
  LedgerNotification,
  LedgerEntryVerification,
} from "../types";
import { registerChargePlugin } from "../registry";
import type { ChargePluginMetadata } from "../types";
import { z } from "zod";
import { logger } from "../../../../logger";
import { storage } from "../../../../storage";
import { createUnifiedOptionsStorage } from "../../../../storage/unified-options";
import type { Ledger, ChargePluginConfig } from "@shared/schema";
import { getCurrency } from "@shared/currency";
import { dateToYmd } from "@shared/utils/date";
import { alterHooks } from "@shared/alter";
import { paymentSimpleAllocationAllowedHook } from "../../../../storage/ledger/payment-extensions";

const unifiedOptionsStorage = createUnifiedOptionsStorage();

// The ledger account this plugin watches is now a first-class column on
// charge_plugin_configs (config.account), not a setting. This plugin keeps no
// account-related settings of its own.
const paymentSimpleAllocationSettingsSchema = z.object({});

type PaymentSimpleAllocationSettings = z.infer<typeof paymentSimpleAllocationSettingsSchema>;

interface ExpectedEntry {
  chargePluginKey: string;
  amount: string;
  description: string;
  memo: string | null;
  transactionDate: Date;
  statementYmd?: string;
  eaId: string;
  referenceType: string;
  referenceId: string;
  metadata: Record<string, any>;
}

class PaymentSimpleAllocationPlugin extends ChargePlugin {
  readonly metadata: ChargePluginMetadata = {
    id: "payment-simple-allocation",
    name: "Payment Simple Allocation",
    description: "Automatically creates ledger entries when payments are saved. Only applies to payments on configured accounts.",
    triggers: [TriggerType.PAYMENT_SAVED],
    defaultScope: "global" as const,
    configSchema: {
      type: "object",
      properties: {},
    },
  };

  private computeExpectedEntry(
    paymentContext: PaymentSavedContext,
    configId: string,
    currencyLabel: string,
    paymentTypeName: string,
    direction: "charge" | "credit",
    statementYmd?: string
  ): ExpectedEntry | null {
    if (paymentContext.status !== "cleared") {
      return null;
    }
    // A contributed allocator may own this payment. Returning null still
    // reconciles away stale ordinary allocation entries.
    if (!alterHooks.runSync(paymentSimpleAllocationAllowedHook, true, { payment: paymentContext })) {
      return null;
    }

    const paymentAmount = parseFloat(paymentContext.amount);
    const allocatedAmount = direction === "charge" ? paymentAmount : -paymentAmount;
    const postingDate = new Date();
    const fallbackStatementDate =
      paymentContext.dateReceived || paymentContext.dateCleared || postingDate;
    
    const description = `${currencyLabel} ${direction === "charge" ? "Charge" : "Payment"}: ${paymentTypeName}`;

    const ymdSuffix = statementYmd ? `:${statementYmd}` : "";
    const keySuffix = paymentContext.allocationId
      ? `${paymentContext.paymentId}:${paymentContext.ledgerEaId}${ymdSuffix}`
      : `${paymentContext.paymentId}${ymdSuffix}`;

    return {
      chargePluginKey: `${configId}:${keySuffix}`,
      amount: allocatedAmount.toFixed(2),
      description,
      memo: paymentContext.memo || null,
      transactionDate: postingDate,
      statementYmd: statementYmd || dateToYmd(fallbackStatementDate),
      eaId: paymentContext.ledgerEaId,
      referenceType: "payment",
      referenceId: paymentContext.paymentId,
      metadata: {
        pluginId: this.metadata.id,
        pluginConfigId: configId,
        paymentId: paymentContext.paymentId,
        originalAmount: paymentContext.amount,
        ledgerEaId: paymentContext.ledgerEaId,
        allocationId: paymentContext.allocationId || null,
      },
    };
  }

  async execute(
    context: PluginContext,
    config: any
  ): Promise<PluginExecutionResult> {
    if (context.trigger !== TriggerType.PAYMENT_SAVED) {
      return {
        success: false,
        transactions: [],
        error: `Payment Simple Allocation plugin only handles PAYMENT_SAVED trigger, got ${context.trigger}`,
      };
    }

    const paymentContext = context as PaymentSavedContext;

    try {
      const validationResult = this.validateSettings(config.settings);
      if (!validationResult.valid) {
        logger.error("Invalid settings for Payment Simple Allocation plugin", {
          service: "charge-plugin-payment-simple-allocation",
          errors: validationResult.errors,
          configId: config.id,
        });
        return {
          success: false,
          transactions: [],
          error: `Invalid plugin settings: ${validationResult.errors?.join(", ")}`,
        };
      }

      // No account configured => plugin is inert (produces no new entries).
      if (!config.account) {
        return {
          success: true,
          transactions: [],
          message: "No ledger account configured for this charge plugin",
        };
      }

      if (config.account !== paymentContext.accountId) {
        logger.debug("Payment account does not match configured account, skipping", {
          service: "charge-plugin-payment-simple-allocation",
          paymentId: paymentContext.paymentId,
          accountId: paymentContext.accountId,
          configuredAccount: config.account,
        });
        return {
          success: true,
          transactions: [],
          message: "Payment account does not match configured account",
        };
      }

      // Look up payment type and currency for description
      const paymentType = await unifiedOptionsStorage.get("ledger-payment-type", paymentContext.paymentTypeId);
      if (!paymentType || !["charge", "credit"].includes(paymentType.direction)) {
        throw new Error("Payment type has no valid ledger effect");
      }
      const paymentTypeName = paymentType?.name || "Unknown";
      const currencyCode = paymentType?.currencyCode || "USD";
      const currency = getCurrency(currencyCode);
      const currencyLabel = currency?.label || currencyCode;

      const resolvedStatementYmd = paymentContext.allocationStatementYmd || undefined;

      const expectedEntry = this.computeExpectedEntry(paymentContext, config.id, currencyLabel, paymentTypeName, paymentType.direction, resolvedStatementYmd);

      const notifications: LedgerNotification[] = [];

      if (paymentContext.allocationId) {
        // Identity survives non-cleared states so a prior credit is removed
        // when staff move the same receipt back to draft/review/canceled.
        const matchingKey = `${config.id}:${paymentContext.paymentId}:${paymentContext.ledgerEaId}${resolvedStatementYmd ? `:${resolvedStatementYmd}` : ""}`;
        let existingEntry: Ledger | undefined;

        const allEntries = await storage.ledger.entries.getByReferenceAndConfig(
          paymentContext.paymentId,
          config.id
        );
        existingEntry = allEntries.find(
          e => e.chargePlugin === this.metadata.id && e.chargePluginKey === matchingKey
        );

        if (existingEntry) {
          if (!expectedEntry) {
            await storage.ledger.entries.delete(existingEntry.id);
          }
        }

        if (!expectedEntry) {
          if (existingEntry) {
            notifications.push({
              type: "deleted",
              amount: existingEntry.amount,
              description: `Deleted allocation ledger entry: -$${Math.abs(parseFloat(existingEntry.amount)).toFixed(2)}`,
            });
          }
          return {
            success: true,
            transactions: [],
            notifications,
            message: `Payment status is ${paymentContext.status}, no entry needed for this allocation`,
          };
        }

        const transaction: LedgerTransaction = {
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
          metadata: expectedEntry.metadata,
        };

        const actionType = existingEntry ? "updated" : "created";
        notifications.push({
          type: actionType,
          amount: expectedEntry.amount,
           description: `Ledger entry ${actionType}: ${expectedEntry.amount}`,
        });

        return {
          success: true,
          transactions: [transaction],
          notifications,
          message: `${actionType === "updated" ? "Replaced" : "Created"} entry for allocation $${Math.abs(parseFloat(expectedEntry.amount)).toFixed(2)}`,
        };
      }

      const existingEntries = await storage.ledger.entries.getByReferenceAndConfig(
        paymentContext.paymentId,
        config.id
      );
      const ourEntries = existingEntries.filter(e => e.chargePlugin === this.metadata.id);

      if (!expectedEntry) {
        for (const staleEntry of ourEntries) {
          await storage.ledger.entries.delete(staleEntry.id);
        }
        if (ourEntries.length > 0) {
          const totalDeleted = ourEntries.reduce((sum, e) => sum + Math.abs(parseFloat(e.amount)), 0);
          notifications.push({
            type: "deleted",
            amount: (-totalDeleted).toFixed(2),
            description: `Deleted ${ourEntries.length} ledger entry(s): -$${totalDeleted.toFixed(2)}`,
          });
        }

        return {
          success: true,
          transactions: [],
          notifications,
          message: ourEntries.length > 0
            ? `Deleted ${ourEntries.length} stale entry(s) - payment status is ${paymentContext.status}`
            : `Payment status is ${paymentContext.status}, no entry needed`,
        };
      }

      const transaction: LedgerTransaction = {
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
        metadata: expectedEntry.metadata,
      };

      const actionType = ourEntries.length > 0 ? "updated" : "created";
      logger.info(`${actionType} ledger entry for cleared payment`, {
        service: "charge-plugin-payment-simple-allocation",
        paymentId: paymentContext.paymentId,
        amount: expectedEntry.amount,
        deletedStaleCount: ourEntries.length,
      });

      notifications.push({
        type: ourEntries.length > 0 ? "updated" : "created",
        amount: expectedEntry.amount,
        description: ourEntries.length > 0
          ? `Ledger entry updated: ${expectedEntry.amount}`
          : `Ledger entry created: ${expectedEntry.amount}`,
      });

      return {
        success: true,
        transactions: [transaction],
        notifications,
        message: ourEntries.length > 0
          ? `Replaced ${ourEntries.length} stale entry(s) with correct entry`
          : `Created entry for $${Math.abs(parseFloat(expectedEntry.amount)).toFixed(2)} allocation`,
      };

    } catch (error) {
      logger.error("Payment Simple Allocation plugin execution failed", {
        service: "charge-plugin-payment-simple-allocation",
        paymentId: paymentContext.paymentId,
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

      if (!config.account) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: ["No ledger account configured for this charge plugin"],
        };
      }

      if (!entry.referenceId) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: ["Entry has no referenceId - cannot verify"],
        };
      }

      const payment = await storage.ledger.payments.get(entry.referenceId);
      
      if (!payment) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: [`Referenced payment ${entry.referenceId} no longer exists - orphaned entry`],
        };
      }

      const ea = await storage.ledger.ea.get(payment.ledgerEaId);
      if (!ea) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: [`Payment's EA ${payment.ledgerEaId} no longer exists`],
        };
      }

      if (config.account !== ea.accountId) {
        return {
          ...baseResult,
          isValid: false,
          discrepancies: [`Payment account ${ea.accountId} does not match the configured account - entry should not exist`],
        };
      }

      const paymentContext: PaymentSavedContext = {
        trigger: TriggerType.PAYMENT_SAVED,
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
        paymentTypeId: payment.paymentType,
        details: payment.details as Record<string, unknown> | null,
      };

      // Look up payment type and currency for description
      const verifyPaymentType = await unifiedOptionsStorage.get("ledger-payment-type", payment.paymentType);
       if (!verifyPaymentType || !["charge", "credit"].includes(verifyPaymentType.direction)) {
         throw new Error("Payment type has no valid ledger effect");
       }
      const verifyPaymentTypeName = verifyPaymentType?.name || "Unknown";
      const verifyCurrencyCode = verifyPaymentType?.currencyCode || "USD";
      const verifyCurrency = getCurrency(verifyCurrencyCode);
      const verifyCurrencyLabel = verifyCurrency?.label || verifyCurrencyCode;

       const expectedEntry = this.computeExpectedEntry(paymentContext, config.id, verifyCurrencyLabel, verifyPaymentTypeName, verifyPaymentType.direction);

      if (!expectedEntry) {
        return {
          ...baseResult,
          isValid: false,
          expectedAmount: "0.00",
          expectedDescription: null,
          discrepancies: [`Entry exists but payment status is "${payment.status}" (not "cleared") - entry should be deleted`],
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

registerChargePlugin(new PaymentSimpleAllocationPlugin());
