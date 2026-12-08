import { lazy, type ComponentType } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

const ProtectedRoute = lazy(() => import("@/components/auth/ProtectedRoute"));
const AuthenticatedLayout = lazy(() => import("@/components/layouts/AuthenticatedLayout"));

function staffComplianceRoute(Page: ComponentType) {
  return function WorkerCommsComplianceRoute() {
    return (
      <ProtectedRoute permission="staff" component="worker.comms_compliance">
        <AuthenticatedLayout>
          <Page />
        </AuthenticatedLayout>
      </ProtectedRoute>
    );
  };
}

export const contributions: ComponentBrowserContributions = {
  routes: [
    {
      path: "/workers/comms-compliance",
      layout: "bare",
      page: staffComplianceRoute(lazy(() => import("./pages/worker-comms-compliance"))),
    },
  ],
  pluginViews: {
    dashboard: {
      "worker-comms-compliance:WorkerCommsCompliance": lazy(() =>
        import("./plugins/dashboard/worker-comms-compliance/WorkerCommsCompliance").then(m => ({
          default: m.WorkerCommsCompliance,
        })),
      ),
    },
  },
};
