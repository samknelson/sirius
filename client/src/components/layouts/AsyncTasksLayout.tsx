import type { ReactNode } from "react";
import type { AsyncTaskTerminalStatus } from "@shared/async-tasks";
import { Activity } from "lucide-react";
import { usePageTitle } from "@/contexts/PageTitleContext";
import type { ResolvedTab } from "@/hooks/useTabAccess";
import { EntityTabNavigation } from "@/components/shared/EntityTabNavigation";

export type AsyncTasksTab = "running" | AsyncTaskTerminalStatus;

const ASYNC_TASKS_TABS: ResolvedTab[] = [
  { id: "running", label: "Running", href: "/config/async-tasks", hasChildren: false },
  { id: "error", label: "Error", href: "/config/async-tasks/error", hasChildren: false },
  { id: "canceled", label: "Canceled", href: "/config/async-tasks/canceled", hasChildren: false },
  { id: "complete", label: "Complete", href: "/config/async-tasks/complete", hasChildren: false },
];

const TAB_PAGE_TITLES: Record<AsyncTasksTab, string> = {
  running: "Async Tasks",
  error: "Async Tasks — Error",
  canceled: "Async Tasks — Canceled",
  complete: "Async Tasks — Complete",
};

interface AsyncTasksLayoutProps {
  activeTab: AsyncTasksTab;
  children: ReactNode;
}

export function AsyncTasksLayout({ activeTab, children }: AsyncTasksLayoutProps) {
  usePageTitle(TAB_PAGE_TITLES[activeTab]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1
          className="text-xl md:text-2xl font-bold text-foreground flex items-center gap-2"
          data-testid="title-page"
        >
          <Activity className="h-6 w-6" aria-hidden="true" />
          Async Tasks
        </h1>
        <p className="text-sm text-muted-foreground">
          Live progress and history for long-running background tasks registered through the async task harness.
        </p>
      </div>

      <EntityTabNavigation
        tabs={ASYNC_TASKS_TABS}
        activeTab={activeTab}
        testIdPrefix="tab-async-tasks-"
        primaryTestId="tabs-async-tasks"
      />

      {children}
    </div>
  );
}
