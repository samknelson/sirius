import { lazy } from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import AuthenticatedLayout from "@/components/layouts/AuthenticatedLayout";
import { RECORD_ACTIONS_SLOT } from "@/lib/record-actions";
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
  routes: [
    { path: "/workers/merge", layout: "bare", page: WorkerMergeRoute },
  ],
  slots: [
    {
      slot: RECORD_ACTIONS_SLOT,
      component: "worker.merge",
      section: lazy(() => import("./WorkerMergeAction").then((m) => ({ default: m.WorkerMergeAction }))),
    },
  ],
};
