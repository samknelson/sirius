import type { Draft } from "../../shared/draft";
import { lazy } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import type { ComponentBrowserContributions } from "../../../../client/src/lib/component-contributions";
import { WORKER_MERGE_PERMISSION } from "../../shared/worker-merge";

const WorkerMergePage = lazy(() => import("./pages/worker-merge"));

function WorkerMergeRoute() {
  return (
    <ProtectedRoute permission={WORKER_MERGE_PERMISSION} component="worker.merge">
      <AuthenticatedLayout>
        <WorkerMergePage />
      </AuthenticatedLayout>
    </ProtectedRoute>
  );
}

export const contributions: ComponentBrowserContributions = {
  pluginViews: {
    wizardSteps: {
      "worker_merge:MergePickStep": lazy(() =>
        import("./pages/merge-pick").then((m) => ({ default: m.MergePickStep })),
      ),
      "worker_merge:MergeDecisionStep": lazy(() =>
        import("./pages/merge-steps").then((m) => ({ default: m.MergeDecisionStep })),
      ),
      "worker_merge:MergeReviewStep": lazy(() =>
        import("./pages/merge-steps").then((m) => ({ default: m.MergeReviewStep })),
      ),
      "worker_merge:MergeConfirmStep": lazy(() =>
        import("./pages/merge-steps").then((m) => ({ default: m.MergeConfirmStep })),
      ),
      "worker_merge:MergeResultsStep": lazy(() =>
        import("./pages/merge-results").then((m) => ({ default: m.MergeResultsStep })),
      ),
    },
    wizardHeaders: {
      "worker_merge:Header": lazy(() =>
        import("./pages/merge-steps").then((m) => ({ default: m.MergeHeader })),
      ),
    },
    wizardRecords: {
      worker_merge: {
        component: "worker.merge",
        wrapStepper: true,
        deleteRefusal: ({ data }) =>
          (data as Draft)?.receipt ? "Completed merge receipts cannot be deleted." : null,
      },
    },
  },
  routes: [{ path: "/workers/merge", layout: "bare", page: WorkerMergeRoute }],
};
