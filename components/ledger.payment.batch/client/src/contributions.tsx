import { lazy, type ComponentType } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

const route = (name: string) =>
  lazy(() =>
    import("./routes").then((m) => ({
      default: (m as Record<string, ComponentType>)[name],
    })),
  );

export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/ledger/payment-batch/:id/edit", layout: "bare", page: route("PaymentBatchEditRoute") },
    { path: "/ledger/payment-batch/:id/payments", layout: "bare", page: route("PaymentBatchPaymentsRoute") },
    { path: "/ledger/payment-batch/:id/logs", layout: "bare", page: route("PaymentBatchLogsRoute") },
    { path: "/ledger/payment-batch/:id", layout: "bare", page: route("PaymentBatchDetailsRoute") },
    { path: "/ledger/accounts/:id/batches", layout: "bare", page: route("AccountBatchesRoute") },
  ],
};
