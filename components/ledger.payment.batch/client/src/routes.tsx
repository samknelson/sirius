import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import PaymentBatchDetailsPage from "./pages/ledger/payment-batch-details";
import PaymentBatchEditPage from "./pages/ledger/payment-batch-edit";
import PaymentBatchPaymentsPage from "./pages/ledger/payment-batch-payments";
import PaymentBatchLogsPage from "./pages/ledger/payment-batch-logs";
import AccountBatches from "./pages/config/ledger/account-batches";

export function PaymentBatchEditRoute() {
  return (
    <ProtectedRoute tabId="edit" entityType="ledger_payment_batch">
      <AuthenticatedLayout>
        <PaymentBatchEditPage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

export function PaymentBatchPaymentsRoute() {
  return (
    <ProtectedRoute tabId="payments" entityType="ledger_payment_batch">
      <AuthenticatedLayout>
        <PaymentBatchPaymentsPage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

export function PaymentBatchLogsRoute() {
  return (
    <ProtectedRoute tabId="logs" entityType="ledger_payment_batch">
      <AuthenticatedLayout>
        <PaymentBatchLogsPage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

export function PaymentBatchDetailsRoute() {
  return (
    <ProtectedRoute tabId="details" entityType="ledger_payment_batch">
      <AuthenticatedLayout>
        <PaymentBatchDetailsPage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

export function AccountBatchesRoute() {
  return (
    <ProtectedRoute tabId="batches" entityType="ledger_account">
      <AuthenticatedLayout>
        <AccountBatches />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}
