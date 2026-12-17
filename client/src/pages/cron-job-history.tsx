import { useParams } from "wouter";
import type { JobRunTerminalStatus } from "@shared/job-runs";
import { CronJobLayout } from "@/components/layouts/CronJobLayout";
import { JobRunsHistoryView, JobRunsRunningView } from "@/components/job-runs/JobRunsViews";

export default function CronJobHistory() {
  const { name } = useParams<{ name: string }>();
  return (
    <CronJobLayout activeTab="history-running">
      <JobRunsRunningView
        key={name}
        filters={name ? { pluginKind: "cron", pluginId: name } : { pluginKind: "cron" }}
      />
    </CronJobLayout>
  );
}

export function CronJobHistoryStatus({ status }: { status: JobRunTerminalStatus }) {
  const { name } = useParams<{ name: string }>();
  return (
    <CronJobLayout activeTab={`history-${status}`}>
      <JobRunsHistoryView
        key={`${name}-${status}`}
        status={status}
        filters={name ? { pluginKind: "cron", pluginId: name } : { pluginKind: "cron" }}
      />
    </CronJobLayout>
  );
}
