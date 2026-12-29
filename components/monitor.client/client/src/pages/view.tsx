import { useQuery } from "@tanstack/react-query";
import { getApiErrorMessage } from "@/lib/queryClient";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MonitorSiteLayout, useMonitorSite } from "../components/MonitorSiteLayout";
import { SITES, type SiteConnection } from "../api";

const state = (on: boolean) => <Badge variant={on ? "default" : "secondary"}>{on ? "Enabled" : "Disabled"}</Badge>;

function Details() {
  const site = useMonitorSite();
  const { data: connections, error } = useQuery<SiteConnection[]>({ queryKey: [SITES, site.id, "connections"] });
  return (
    <>
      <Card>
        <CardHeader><CardTitle>Details</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div><div className="text-sm text-muted-foreground">Name</div>{site.name}</div>
          <div><div className="text-sm text-muted-foreground">Sirius ID</div>{site.siriusId ?? "—"}</div>
          <div><div className="text-sm text-muted-foreground">Status</div>{state(site.enabled)}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Connections</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {error ? <p className="text-destructive">{getApiErrorMessage(error, "Could not load the connections.")}</p>
            : !connections?.length ? <p className="text-muted-foreground">No connections.</p>
            : connections.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-4">
                <span>{c.name}{!c.connectionEnabled && " (saved connection is disabled)"}</span>
                {state(c.enabled)}
              </div>
            ))}
        </CardContent>
      </Card>
    </>
  );
}

export default function MonitorSiteViewPage() {
  return <MonitorSiteLayout activeTab="details"><Details /></MonitorSiteLayout>;
}
