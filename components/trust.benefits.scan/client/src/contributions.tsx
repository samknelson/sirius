import { lazy } from "react";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { componentTabRoute } from "../../../../client/src/lib/component-routes";
const ProtectedRoute = lazy(() => import("@/components/auth/ProtectedRoute"));
const AuthenticatedLayout = lazy(() => import("@/components/layouts/AuthenticatedLayout"));
const Queue = lazy(() => import("./pages/admin/wmb-scan-queue"));
const Detail = lazy(() => import("./pages/admin/wmb-scan-detail"));
const WorkerScan = lazy(() => import("./pages/worker-benefits-scan"));
function QueuePage() {
  return <ProtectedRoute permission="admin" component="trust.benefits.scan"><AuthenticatedLayout><Queue /></AuthenticatedLayout></ProtectedRoute>;
}
function DetailPage() {
  return <ProtectedRoute permission="admin" component="trust.benefits.scan"><AuthenticatedLayout><Detail /></AuthenticatedLayout></ProtectedRoute>;
}
export const contributions: ComponentBrowserContributions = {
  slots: [{ slot: "trust.benefits.current.scan-state", component: "trust.benefits.scan",
    section: lazy(() => import("./components/CurrentScanState")) }],
  routes: [
    { path: "/workers/:id/benefits/scan", layout: "bare", page: componentTabRoute(WorkerScan, "benefits-scan", "worker") },
    { path: "/admin/wmb-scan-queue", layout: "bare", page: QueuePage },
    { path: "/admin/wmb-scan/:id", layout: "bare", page: DetailPage },
  ],
  pluginViews: { dashboard: {
    "wmb-scan-status:WmbScanStatus": lazy(() => import("./plugins/dashboard/wmb-scan-status/WmbScanStatus").then(m => ({ default: m.WmbScanStatus }))),
  } },
};
