import { useParams } from "wouter";
import { CronJobLayout } from "@/components/layouts/CronJobLayout";
import { JobRunsTabbedView } from "@/components/job-runs/JobRunsViews";

export default function CronJobHistory() {
  const { name } = useParams<{ name: string }>();
  return (
    <CronJobLayout activeTab="history">
      <JobRunsTabbedView
        key={name}
        filters={name ? { pluginKind: "cron", pluginId: name } : { pluginKind: "cron" }}
      />
    </CronJobLayout>
  );
}
