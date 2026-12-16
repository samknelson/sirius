import type { MetadataRecordContext } from "../../../server/storage/entity-metadata-record-tables";
import { ledgerPaymentBatches } from "../shared/schema/ledger/payment-batch/schema";

export const metadataContexts: Record<string, MetadataRecordContext> = {
  ledger_payment_batches: {
    component: "ledger.payment.batch",
    table: ledgerPaymentBatches,
    label: "Ledger Payment Batches",
    hrefTemplate: "/ledger/payment-batch/{id}",
  },
};
