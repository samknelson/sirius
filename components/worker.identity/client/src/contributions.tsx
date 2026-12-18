import { lazy } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

const WorkerIdentityReviewPage = lazy(() => import("./pages/worker-identity-review"));
const WorkerIdentityReviewItemPage = lazy(() => import("./pages/worker-identity-review-item"));
const WorkerSsnChangesPage = lazy(() => import("./pages/worker-ssn-changes"));

function IdentityReviewRoute() {
  return (
    <ProtectedRoute permission="staff" component="worker.identity">
      <AuthenticatedLayout>
        <WorkerIdentityReviewPage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

function IdentityReviewItemRoute() {
  return (
    <ProtectedRoute permission="staff" component="worker.identity">
      <AuthenticatedLayout>
        <WorkerIdentityReviewItemPage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

function SsnChangesRoute() {
  return (
    <ProtectedRoute permission="staff" component="worker.identity">
      <AuthenticatedLayout>
        <WorkerSsnChangesPage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/workers/identity-review", layout: "bare", page: IdentityReviewRoute },
    { path: "/workers/identity-review/:id", layout: "bare", page: IdentityReviewItemRoute },
    { path: "/workers/ssn-changes", layout: "bare", page: SsnChangesRoute },
  ],
  slots: [
    {
      slot: "worker.view.names",
      component: "worker.identity",
      section: lazy(() => import("./components/worker/WorkerNames").then((m) => ({ default: m.WorkerNames }))),
    },
    {
      slot: "worker.view.names",
      component: "worker.identity",
      section: lazy(() =>
        import("./components/worker/WorkerIdentityReviewLink").then((m) => ({ default: m.WorkerIdentityReviewLink })),
      ),
    },
    {
      slot: "worker.view.ssn-actions",
      component: "worker.identity",
      section: lazy(() => import("./components/worker/ReportSsnChange").then((m) => ({ default: m.WorkerViewReportSsnChange }))),
    },
    {
      slot: "employer.workers.row-actions",
      component: "worker.identity",
      section: lazy(() => import("./components/worker/ReportSsnChange").then((m) => ({ default: m.EmployerWorkerRowReportSsnChange }))),
    },
  ],
};
