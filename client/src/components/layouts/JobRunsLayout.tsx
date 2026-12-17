import type { ReactNode } from "react";
import type { JobRunTerminalStatus } from "@shared/job-runs";
import { Activity } from "lucide-react";
import { usePageTitle } from "@/contexts/PageTitleContext";
import type { ResolvedTab } from "@/hooks/useTabAccess";
import { EntityTabNavigation } from "@/components/shared/EntityTabNavigation";

export type JobRunsTab = "running" | JobRunTerminalStatus;

const JOB_RUNS_TABS: ResolvedTab[] = [
  { id: "running", label: "Running", href: "/config/job-runs", hasChildren: false },
  { id: "error", label: "Error", href: "/config/job-runs/error", hasChildren: false },
  { id: "interrupted", label: "Interrupted", href: "/config/job-runs/interrupted", hasChildren: false },
  { id: "cancelled", label: "Cancelled", href: "/config/job-runs/cancelled", hasChildren: false },
  { id: "skipped", label: "Skipped", href: "/config/job-runs/skipped", hasChildren: false },
  { id: "success", label: "Success", href: "/config/job-runs/success", hasChildren: false },
];

const TAB_PAGE_TITLES: Record<JobRunsTab, string> = {
  running: "Job Runs",
  error: "Job Runs — Error",
  interrupted: "Job Runs — Interrupted",
  cancelled: "Job Runs — Cancelled",
  skipped: "Job Runs — Skipped",
  success: "Job Runs — Success",
};

interface JobRunsLayoutProps {
  activeTab: JobRunsTab;
  children: ReactNode;
}

export function JobRunsLayout({ activeTab, children }: JobRunsLayoutProps) {
  usePageTitle(TAB_PAGE_TITLES[activeTab]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1
          className="text-xl md:text-2xl font-bold text-foreground flex items-center gap-2"
          data-testid="title-page"
        >
          <Activity className="h-6 w-6" aria-hidden="true" />
          Job Runs
        </h1>
        <p className="text-sm text-muted-foreground">
          Live progress and recent history for all long-running jobs: cron jobs, one-off jobs, wizards, dispatch backfills, and imports.
        </p>
      </div>

      <EntityTabNavigation
        tabs={JOB_RUNS_TABS}
        activeTab={activeTab}
        testIdPrefix="tab-job-runs-"
        primaryTestId="tabs-job-runs"
      />

      {children}
    </div>
  );
}
