import type { ReactNode } from "react";
import { useTabAccess } from "@/hooks/useTabAccess";
import { EntityTabNavigation } from "@/components/shared/EntityTabNavigation";

export function SystemLogsLayout({ activeTab, children }: { activeTab: string; children: ReactNode }) {
  const { tabs } = useTabAccess({ entityType: "system_logs", entityId: "admin" });
  return <div className="space-y-6">
    <EntityTabNavigation tabs={tabs} activeTab={activeTab} testIdPrefix="tab-system-logs-" />
    {children}
  </div>;
}
