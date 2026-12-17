import type { JobRunTerminalStatus } from "@shared/job-runs";
import { JobRunsHistoryView, JobRunsRunningView } from "@/components/job-runs/JobRunsViews";
import { JobRunsLayout } from "@/components/layouts/JobRunsLayout";

export default function JobRunsPage() {
  return (
    <JobRunsLayout activeTab="running">
      <JobRunsRunningView />
    </JobRunsLayout>
  );
}

export function JobRunsHistoryPage({ status }: { status: JobRunTerminalStatus }) {
  return (
    <JobRunsLayout activeTab={status}>
      <JobRunsHistoryView status={status} />
    </JobRunsLayout>
  );
}
