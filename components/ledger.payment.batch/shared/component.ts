import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "ledger.payment.batch",
  name: "Payment Batches",
  description: "Batch creation and management of payments",
  enabledByDefault: false,
  dependsOnComponents: ["ledger"],
  category: "ledger",
  managesSchema: true,
  schemaManifest: {
    version: 1,
    schemaPath: "./components/ledger.payment.batch/shared/schema/ledger/payment-batch/schema.ts",
    tables: ["ledger_payment_batches", "ledger_payment_batch_assignments"],
  },
};
