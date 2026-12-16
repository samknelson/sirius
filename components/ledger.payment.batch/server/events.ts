import { registerComponentEvent } from "../../../server/services/event-bus";

export interface LedgerPaymentBatchDeleteAfterPayload {
  batchId: string;
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "ledger.payment-batch.delete.after": LedgerPaymentBatchDeleteAfterPayload;
  }
}

export const LEDGER_PAYMENT_BATCH_DELETE_AFTER = registerComponentEvent(
  "ledger.payment-batch.delete.after",
);
