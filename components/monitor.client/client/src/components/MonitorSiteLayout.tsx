import { createContext, useContext, useMemo, type ReactNode } from "react";
import { Activity } from "lucide-react";
import { useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { getApiErrorMessage } from "@/lib/queryClient";
import { useTabAccess } from "@/hooks/useTabAccess";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RecordTitleBar, RecordTitleBarLoading, RecordTitleBarNotFound } from "@/components/shared/RecordTitleBar";
import { EntityTabNavigation } from "@/components/shared/EntityTabNavigation";
import { ComponentSlot } from "@/lib/component-contributions";
import { SITES, type Site } from "../api";

const BACK = { href: "/monitor/sites", label: "Back to Monitor Sites", testId: "button-back-to-sites" };
const icon = <Activity className="text-primary-foreground" size={16} />;
const SiteContext = createContext<Site | null>(null);

export function useMonitorSite() {
  const site = useContext(SiteContext);
  if (!site) throw new Error("useMonitorSite must be used within MonitorSiteLayout");
  return site;
}

export function MonitorSiteLayout({ activeTab, children }: { activeTab: string; children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const { tabs, getActiveRoot, isLoading: tabsLoading } = useTabAccess({ entityType: "monitor_site", entityId: id });
  const { data: site, isLoading, error } = useQuery<Site>({ queryKey: [SITES, id] });
  usePageTitle(site?.name);
  const activeRoot = useMemo(() => getActiveRoot(activeTab), [activeTab, getActiveRoot]);

  if (error) {
    return (
      <div className="bg-background text-foreground min-h-screen">
        <RecordTitleBarNotFound icon={icon} label="Site unavailable" backLink={BACK} />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Card><CardContent className="py-8 text-center text-muted-foreground">
            {getApiErrorMessage(error, "This site could not be loaded.")}
          </CardContent></Card>
        </main>
      </div>
    );
  }

  if (isLoading || tabsLoading || !site) {
    return (
      <div className="bg-background text-foreground min-h-screen">
        <RecordTitleBarLoading icon={icon} backLink={BACK} />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8"><Skeleton className="h-32 w-full" /></main>
      </div>
    );
  }

  return (
    <SiteContext.Provider value={site}>
      <div className="bg-background text-foreground min-h-screen">
        <RecordTitleBar icon={icon} title={site.name} titleTestId="text-site-name" backLink={BACK} recordId={site.id}
          badges={<ComponentSlot name="record.header.badges"
            props={{ entityType: "monitor_site", entityId: site.id, entityName: site.name }} />} />
        <EntityTabNavigation tabs={tabs} activeTab={activeTab} activeRootId={activeRoot?.id}
          subTabs={activeRoot?.children} testIdPrefix="button-site-" />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">{children}</main>
      </div>
    </SiteContext.Provider>
  );
}
