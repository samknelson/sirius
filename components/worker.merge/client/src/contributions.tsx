import { Redirect } from "wouter";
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
      "worker_merge:WorkerMergeStep": ({ wizardId }) => (
        <Redirect to={`/workers/merge?draft=${encodeURIComponent(wizardId)}`} />
      ),
    },
    wizardRecords: {
      worker_merge: {
        component: "worker.merge",
        redirect: ({ id }) => `/workers/merge?draft=${encodeURIComponent(id)}`,
      },
    },
  },
  routes: [{ path: "/workers/merge", layout: "bare", page: WorkerMergeRoute }],
};
