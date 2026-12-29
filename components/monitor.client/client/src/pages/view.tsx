import { useQuery } from "@tanstack/react-query";
import { getApiErrorMessage } from "@/lib/queryClient";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConnectionTest } from "../components/ConnectionTest";
import { IncidentSummary } from "../components/IncidentSummary";
import { MonitorSiteLayout, useMonitorSite } from "../components/MonitorSiteLayout";
import { PollDetails, PollStatusBadge, pollTime } from "../components/PollEntry";
import { PollNow } from "../components/PollNow";
import { SITES, type Poll, type SiteConnection } from "../api";

const state = (on: boolean) => <Badge variant={on ? "default" : "secondary"}>{on ? "Enabled" : "Disabled"}</Badge>;

function Connections({ siteId }: { siteId: string }) {
  const connections = useQuery<SiteConnection[]>({ queryKey: [SITES, siteId, "connections"] });
  const latest = useQuery<Poll[]>({ queryKey: [SITES, siteId, "polls", "latest"], staleTime: 0 });
  const error = connections.error ?? latest.error;

  if (error) return <p className="text-destructive">{getApiErrorMessage(error, "Could not load the connections.")}</p>;
  if (!connections.data || !latest.data) return <p className="text-muted-foreground">Loading…</p>;
  if (!connections.data.length) return <p className="text-muted-foreground">No connections.</p>;

  const polls = new Map(latest.data.map((poll) => [poll.configId, poll]));
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Connection</TableHead><TableHead>Enabled</TableHead><TableHead>Last poll (server)</TableHead>
          <TableHead>Status</TableHead><TableHead>Message</TableHead><TableHead>Duration</TableHead>
          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {connections.data.map((c) => {
          const poll = polls.get(c.configId);
          return (
            <TableRow key={c.id} data-testid={`row-connection-${c.id}`}>
              <TableCell className="break-all">{c.name}{!c.connectionEnabled && " (saved connection is disabled)"}</TableCell>
              <TableCell>{state(c.enabled)}</TableCell>
              <TableCell className="whitespace-nowrap">{poll ? pollTime(poll.timestamp) : "Never"}</TableCell>
              <TableCell>{poll ? <PollStatusBadge status={poll.status} /> : "—"}</TableCell>
              <TableCell>{poll?.message ?? "—"}</TableCell>
              <TableCell className="whitespace-nowrap">{poll?.duration == null ? "—" : `${poll.duration} ms`}</TableCell>
              <TableCell className="space-y-2">
                <ConnectionTest configId={c.configId} name={c.name} />
                <PollNow siteId={siteId} linkId={c.id} name={c.name} />
                {poll && <PollDetails siteId={siteId} pollId={poll.id} />}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function Details() {
  const site = useMonitorSite();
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
      <IncidentSummary siteId={site.id} />
      <Card>
        <CardHeader><CardTitle>Connections</CardTitle></CardHeader>
        <CardContent><Connections siteId={site.id} /></CardContent>
      </Card>
    </>
  );
}

export default function MonitorSiteViewPage() {
  return <MonitorSiteLayout activeTab="details"><Details /></MonitorSiteLayout>;
}
