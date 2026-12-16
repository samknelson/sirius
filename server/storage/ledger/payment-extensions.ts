import { alterHooks } from "@shared/alter";
import { getClient } from "../../storage/transaction-context";
import type { PaymentSavedContext } from "../../plugins/ledger/charge/types";

export interface PaymentSaveContext {
  details: Record<string, unknown> | null | undefined;
  amount: string;
  primaryEa: { id: string; accountId: string; entityType: string; entityId: string };
  existingPaymentId?: string;
  client: ReturnType<typeof getClient>;
}
export const paymentValidateSaveHook = alterHooks.declare<string | null, PaymentSaveContext>({
  id: "ledger-payment.validate-save",
  description: "Validate contributed payment details before create or edit commits",
  semantics: "Adds a refusal using the effective account, amount and current transaction. Existing validation and authorization remain authoritative.",
});
export const paymentBeforeDeleteHook = alterHooks.declare<void, {
  paymentId: string; details: Record<string, unknown> | null | undefined; client: ReturnType<typeof getClient>;
}>({
  id: "ledger-payment.before-delete",
  description: "Clean up contributed payment artifacts inside the deletion transaction",
  semantics: "Awaited before deleting the payment. Errors abort and roll back the caller's transaction; no after-commit cleanup.",
});
export const paymentSimpleAllocationAllowedHook = alterHooks.declareSync<boolean, { payment: PaymentSavedContext }>({
  id: "ledger-payment.simple-allocation-allowed",
  description: "Veto ordinary allocation when another enabled allocator owns a payment",
  semantics: "A false decision must remain false. Returning false still reconciles away stale ordinary allocation entries.",
});
export const paymentAuditBatchIdsHook = alterHooks.declare<string[], {
  paymentId: string; client: ReturnType<typeof getClient>;
}>({
  id: "ledger-payment.audit-batch-ids",
  description: "Collect payment-batch IDs that should receive activity logs when a payment is updated",
  semantics: "Appends batch IDs owning this payment inside the update transaction. Empty when no batch component is enabled.",
});

export async function validatePaymentSave(
  details: PaymentSaveContext["details"], amount: string, primaryEa: PaymentSaveContext["primaryEa"], existingPaymentId?: string,
): Promise<{ valid: boolean; error?: string }> {
  const error = await alterHooks.run(paymentValidateSaveHook, null, { details, amount, primaryEa, existingPaymentId, client: getClient() });
  return error ? { valid: false, error } : { valid: true };
}

export function preparePaymentDeletion(paymentId: string, details: PaymentSaveContext["details"]): Promise<void> {
  return alterHooks.run(paymentBeforeDeleteHook, undefined, { paymentId, details, client: getClient() });
}

export function collectPaymentAuditBatchIds(paymentId: string): Promise<string[]> {
  return alterHooks.run(paymentAuditBatchIdsHook, [], { paymentId, client: getClient() });
}
