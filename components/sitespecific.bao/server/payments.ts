import { alterHooks } from "@shared/alter";
import { storage } from "../../../server/storage";
import {
  paymentBeforeDeleteHook, paymentSimpleAllocationAllowedHook, paymentValidateSaveHook,
  type PaymentSaveContext,
} from "../../../server/storage/ledger/payment-extensions";

async function validateUploadSource({ details, amount, primaryEa, existingPaymentId }: PaymentSaveContext): Promise<string | null> {
  const raw = details?.baoUploadSource;
  if (!raw) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return "baoUploadSource must be an object";
  const wizardIds = (raw as Record<string, unknown>).wizardIds;
  if (!Array.isArray(wizardIds) || !wizardIds.length || wizardIds.some(id => typeof id !== "string" || !id)) {
    return "baoUploadSource.wizardIds must be a non-empty array of upload ids";
  }
  if (new Set(wizardIds).size !== wizardIds.length) return "Duplicate uploads selected as allocation source";
  if (details?.proposedAllocation) return "A payment cannot combine upload-source and participant allocations";
  if (primaryEa.entityType !== "employer") return "Upload-source allocation is only available on employer accounts";
  const { resolveBaoUploadSourceConfig } = await import("./plugins/ledger/charge/plugins/sitespecific-bao-er-report-to-ee-allocation");
  if (!await resolveBaoUploadSourceConfig(primaryEa.accountId)) {
    return 'No enabled global-scope "BAO ER report to EE Allocation" charge plugin config exists for this account';
  }
  const eligible = await storage.baoWithholdingAllocations.listEligibleUploads({
    employerId: primaryEa.entityId, accountId: primaryEa.accountId, includePaymentId: existingPaymentId,
  });
  const byId = new Map(eligible.map(upload => [upload.wizardId, upload]));
  let totalCents = 0;
  for (const id of wizardIds as string[]) {
    const upload = byId.get(id);
    if (!upload) return "A selected upload is not eligible (it may be incomplete, already consumed by another payment, for a different employer, or on a different account)";
    totalCents += Math.round(parseFloat(upload.totalAmount) * 100);
  }
  return Math.round(parseFloat(amount) * 100) === totalCents ? null
    : `Payment amount must exactly equal the selected uploads' total withholding of $${(totalCents / 100).toFixed(2)}`;
}

export function registerPayments(): void {
  alterHooks.register(paymentValidateSaveHook, {
    id: "sitespecific.bao.payment.validate-upload-source", component: "sitespecific.bao", priority: 10, metadata: {},
    description: "Validate the canonical upload allocator, eligible uploads and exact withholding total",
    alter: async (refusal, context) => refusal ?? await validateUploadSource(context),
  });
  alterHooks.register(paymentBeforeDeleteHook, {
    id: "sitespecific.bao.payment.release-uploads", component: "sitespecific.bao", priority: 10, metadata: {},
    description: "Reverse worker allocation entries and release uploads before payment deletion",
    async alter(_previous, { paymentId, details }) {
      if (!details?.baoUploadSource) return;
      const entries = await storage.ledger.entries.getByReference("payment", paymentId);
      for (const entry of entries) {
        if (entry.chargePlugin === "bao-er-report-to-ee-allocation") await storage.ledger.entries.delete(entry.id);
      }
      await storage.baoWithholdingAllocations.release(paymentId);
    },
  });
  alterHooks.registerSync(paymentSimpleAllocationAllowedHook, {
    id: "sitespecific.bao.payment.owns-upload-allocation", component: "sitespecific.bao", priority: 10, metadata: {},
    description: "Prevent ordinary allocation of an upload-source payment",
    alter: (allowed, { payment }) => allowed && !(payment.details as Record<string, unknown> | null | undefined)?.baoUploadSource,
  });
}
