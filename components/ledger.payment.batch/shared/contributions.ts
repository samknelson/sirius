import type { ComponentContributions } from "../../../shared/component-contributions";
import type { HierarchicalTab } from "../../../shared/tabRegistry";

declare module "../../../shared/tabRegistry" {
  interface TabEntityTypes {
    ledger_payment_batch: true;
  }
}

const ledgerPaymentBatchTabs: HierarchicalTab[] = [
  { id: "details", label: "Details", hrefTemplate: "/ledger/payment-batch/{id}", policyId: "staff", component: "ledger.payment.batch" },
  { id: "edit", label: "Edit", hrefTemplate: "/ledger/payment-batch/{id}/edit", policyId: "staff", component: "ledger.payment.batch" },
  { id: "payments", label: "Payments", hrefTemplate: "/ledger/payment-batch/{id}/payments", policyId: "staff", component: "ledger.payment.batch" },
  { id: "logs", label: "Logs", hrefTemplate: "/ledger/payment-batch/{id}/logs", policyId: "staff", component: "ledger.payment.batch" },
];

export const contributions: ComponentContributions = {
  tabs: [
    ...ledgerPaymentBatchTabs.map((tab) => ({ entity: "ledger_payment_batch" as const, tab })),
    {
      entity: "ledger_account",
      before: "transactions",
      tab: {
        id: "batches",
        label: "Batches",
        hrefTemplate: "/ledger/accounts/{id}/batches",
        policyId: "staff",
        component: "ledger.payment.batch",
      },
    },
  ],
};
