import { lazy, type ComponentType } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { componentTabRoute } from "../../../../client/src/lib/component-routes";

const ProtectedRoute = lazy(() => import("@/components/auth/ProtectedRoute"));
const AuthenticatedLayout = lazy(() => import("@/components/layouts/AuthenticatedLayout"));
function staffRoute(Page: ComponentType) {
  return function ElectionStaffRoute() {
    return <ProtectedRoute permission="staff" component="trust.elections">
      <AuthenticatedLayout><Page /></AuthenticatedLayout>
    </ProtectedRoute>;
  };
}

export const contributions: ComponentBrowserContributions = {
  slots: [
    { slot: "workers.membership", component: "trust.elections",
      section: lazy(() => import("./components/trust/membership-evidence").then(module => ({ default: module.ElectionMembershipEvidenceProvider }))) },
    { slot: "workers.membership-evidence", component: "trust.elections",
      section: lazy(() => import("./components/trust/membership-evidence").then(module => ({ default: module.ElectionMembershipEvidence }))) },
  ],
  routes: [
    { path: "/workers/:id/elections/current", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/workers/elections-current")), "elections-current", "worker") },
    { path: "/workers/:id/elections/list", layout: "bare", page: componentTabRoute(lazy(() => import("./pages/workers/elections-list")), "elections-list", "worker") },
    { path: "/trust/enrollment-queue", layout: "bare", page: staffRoute(lazy(() => import("./pages/trust/enrollment-queue"))) },
    { path: "/trust/election/:id/edit", layout: "bare", page: staffRoute(lazy(() => import("./pages/trust/election-edit"))) },
    { path: "/trust/election/:id", layout: "bare", page: staffRoute(lazy(() => import("./pages/trust/election-detail"))) },
  ],
};
