import { Link } from "wouter";
import { AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardPluginProps } from "@/plugins/dashboard/registry";
import { useDashboardContent } from "@/plugins/dashboard/useDashboardContent";
import { PollStatusBadge, pollTime } from "../../../components/PollEntry";
import type { Incident } from "../../../api";

type OpenIncident = Pick<Incident, "id" | "status" | "startDate" | "message" | "connection"> & {
  siteId: string;
  siteName: string;
};

export function OpenIncidents(_props: DashboardPluginProps) {
  const { data, isLoading, isError } = useDashboardContent<{ incidents: OpenIncident[] }>("monitor-open-incidents");

  // No data and no failure means the server refused, so show nothing.
  if (!data && !isLoading && !isError) return null;

  return (
    <Card className="min-w-0" data-testid="widget-open-incidents">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          Open Incidents
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!data ? (
          isError
            ? <p className="text-sm text-destructive" data-testid="error-open-incidents">Could not load the open incidents.</p>
            : <Skeleton className="h-24 w-full" data-testid="loading-open-incidents" />
        ) : !data.incidents.length ? (
          <p className="text-sm text-muted-foreground" data-testid="empty-open-incidents">There are no open incidents.</p>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {data.incidents.map((incident) => (
              <li key={incident.id}>
                <Link
                  href={`/monitor/site/${incident.siteId}/incidents`}
                  className="block space-y-1 rounded px-2 py-2 text-sm hover:bg-muted"
                  data-testid={`link-open-incident-${incident.id}`}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <PollStatusBadge status={incident.status} />
                    <span className="font-medium break-all">{incident.siteName}</span>
                    {incident.connection && <span className="text-muted-foreground break-all">{incident.connection}</span>}
                    <span className="ml-auto whitespace-nowrap text-muted-foreground">
                      {pollTime(incident.startDate)} (server)
                    </span>
                  </div>
                  <p className="break-words">{incident.message ?? "—"}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
