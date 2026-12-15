import { z } from "zod";
import type { Ledger, ChargePluginConfig } from "@shared/schema";
import { storage } from "../../../../../../../server/storage";
import { createUnifiedOptionsStorage } from "../../../../../../../server/storage/unified-options";
import { ChargePlugin } from "../../../../../../../server/plugins/ledger/charge/base";
import { registerChargePlugin } from "../../../../../../../server/plugins/ledger/charge/registry";
import { TriggerType, type CareIncentiveSavedContext, type ChargePluginMetadata, type LedgerEntryVerification, type PluginContext, type PluginExecutionResult } from "../../../../../../../server/plugins/ledger/charge/types";

const hasWholeCentRate = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;
const settingsSchema = z.object({
  rate: z.number().finite().min(0.01).refine(hasWholeCentRate, "Rate must use whole cents"),
  noteTypeId: z.string().min(1),
}).strict();

class BaoCareIncentivePlugin extends ChargePlugin {
  readonly metadata: ChargePluginMetadata = {
    id: "sitespecific-bao-care-incentive",
    name: "BAO Care Incentive",
    description: "Credits the configured per-appointment amount to workers for BAO Care Incentives imports.",
    triggers: [TriggerType.CARE_INCENTIVE_SAVED],
    defaultScope: "global",
    supportedScopes: ["global"],
    configSchema: {
      type: "object",
      required: ["rate", "noteTypeId"],
      additionalProperties: false,
      properties: {
        rate: { type: "number", minimum: 0.01, title: "Per-appointment rate" },
        noteTypeId: {
          type: "string", minLength: 1, title: "Worker note type",
          description: "Choose a note type that applies to Worker records.",
          "x-options-resource": "note-type",
        },
      },
    },
    requiredComponent: "sitespecific.bao",
  };

  validateSettings(settings: unknown): { valid: boolean; errors?: string[] } {
    const result = settingsSchema.safeParse(settings);
    return result.success
      ? { valid: true }
      : { valid: false, errors: result.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`) };
  }

  async validateConfig(settings: unknown): Promise<{ valid: boolean; errors?: string[] }> {
    const valid = this.validateSettings(settings);
    if (!valid.valid) return valid;
    const noteTypeId = (settings as z.infer<typeof settingsSchema>).noteTypeId;
    const noteType = await createUnifiedOptionsStorage().get("note-type", noteTypeId);
    if (!noteType) return { valid: false, errors: ["Choose an existing worker note type"] };
    const contexts = noteType.data?.contextIds;
    if (!Array.isArray(contexts) || !contexts.includes("worker")) {
      return { valid: false, errors: ["The selected note type must apply to Worker records"] };
    }
    return { valid: true };
  }

  async execute(context: PluginContext, config: ChargePluginConfig): Promise<PluginExecutionResult> {
    if (context.trigger !== TriggerType.CARE_INCENTIVE_SAVED) {
      return { success: false, transactions: [], error: "Unsupported charge trigger" };
    }
    const ctx = context as CareIncentiveSavedContext;
    const parsed = settingsSchema.safeParse(config.settings);
    if (!parsed.success) return { success: false, transactions: [], error: "Invalid BAO Care Incentive settings" };
    if (!config.enabled || !config.account || config.account !== ctx.accountId) {
      return { success: false, transactions: [], error: "The configured incentive account is unavailable or does not match" };
    }
    const amount = parsed.data.rate.toFixed(2);
    const serviceDateYmd = ctx.serviceDate.toISOString().slice(0, 10);
    return {
      success: true,
      transactions: [{
        chargePlugin: this.metadata.id,
        chargePluginKey: `care-incentive:${ctx.accountId}:${ctx.workerId}:${serviceDateYmd}`,
        chargePluginConfigId: config.id,
        accountId: ctx.accountId,
        entityType: "worker",
        entityId: ctx.workerId,
        amount,
        description: `${ctx.reportName} care incentive`,
        memo: `${ctx.reportName} care incentive — service date ${serviceDateYmd}`,
        transactionDate: new Date(),
        statementYmd: serviceDateYmd,
        referenceType: "bao_care_incentive",
        referenceId: ctx.wizardId,
        metadata: {
          reportName: ctx.reportName,
          serviceDate: serviceDateYmd,
          rate: amount,
          sourceWizardId: ctx.wizardId,
          sourceRow: ctx.rowIndex,
        },
      }],
      notifications: [{ type: "created", amount, description: `Care incentive credit: $${amount}` }],
    };
  }

  async verifyEntry(entry: Ledger, config: ChargePluginConfig): Promise<LedgerEntryVerification> {
    const valid = settingsSchema.safeParse(config.settings);
    const serviceDate = entry.data && typeof entry.data === "object"
      ? (entry.data as Record<string, unknown>).serviceDate
      : undefined;
    return {
      entryId: entry.id,
      chargePlugin: entry.chargePlugin,
      chargePluginKey: entry.chargePluginKey,
      isValid: valid.success && typeof serviceDate === "string" && entry.amount === valid.data?.rate.toFixed(2),
      discrepancies: !valid.success ? ["Invalid BAO Care Incentive settings"]
        : typeof serviceDate !== "string" ? ["Entry has no recorded service date"]
        : entry.amount !== valid.data.rate.toFixed(2) ? ["Entry amount differs from the configured rate"]
        : [],
      actualAmount: entry.amount,
      expectedAmount: valid.success ? valid.data.rate.toFixed(2) : null,
      actualDescription: entry.memo,
      expectedDescription: typeof serviceDate === "string" ? `service date ${serviceDate}` : null,
      referenceType: entry.referenceType,
      referenceId: entry.referenceId,
      transactionDate: entry.date,
    };
  }
}

registerChargePlugin(new BaoCareIncentivePlugin());
