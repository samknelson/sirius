import { lazy } from "react";
import { Users } from "lucide-react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import { componentConfigRoute } from "../../../../client/src/lib/component-routes";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";

const WorkerPossibleDuplicatesPage = lazy(() => import("./pages/worker-possible-duplicates"));

function PossibleDuplicatesRoute() {
  return (
    <ProtectedRoute permission="staff" component="worker.duplicates">
      <AuthenticatedLayout>
        <WorkerPossibleDuplicatesPage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

export const contributions: ComponentBrowserContributions = {
  routes: [
    { path: "/workers/possible-duplicates", layout: "bare", page: PossibleDuplicatesRoute },
    {
      path: "/config/duplicate-worker-uploads",
      layout: "bare",
      page: componentConfigRoute(lazy(() => import("./pages/config/duplicate-worker-uploads")), "worker.duplicates"),
    },
  ],
  navigation: [
    {
      section: "workers",
      item: {
        path: "/config/duplicate-worker-uploads",
        label: "Duplicate Workers",
        icon: Users,
        testId: "nav-config-duplicate-worker-uploads",
        permission: "admin",
        requiresComponent: "worker.duplicates",
      },
    },
  ],
  pluginViews: {
    wizardSteps: {
      "report_workers_duplicate_calibration:RunView": lazy(() => import("../../../../client/src/components/wizards/framework/RunProgressView").then(m => ({ default: m.RunProgressView }))),
      "report_workers_duplicate_calibration:ResultsTable": lazy(() => import("../../../../client/src/components/wizards/framework/ResultsTable").then(m => ({ default: m.ResultsTable }))),
    },
  },
};
