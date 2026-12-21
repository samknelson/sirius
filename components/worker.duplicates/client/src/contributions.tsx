import { lazy } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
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
  ],
  pluginViews: {
    wizardSteps: {
      "report_workers_duplicate_calibration:RunView": lazy(() => import("../../../../client/src/components/wizards/framework/RunProgressView").then(m => ({ default: m.RunProgressView }))),
      "report_workers_duplicate_calibration:ResultsTable": lazy(() => import("../../../../client/src/components/wizards/framework/ResultsTable").then(m => ({ default: m.ResultsTable }))),
    },
  },
};
