import { useQuery } from "@tanstack/react-query";
import { getApiErrorMessage } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { IncidentPoll, PollStatusBadge, pollTime } from "./PollEntry";
import { SITES, type Incident } from "../api";

function IncidentTable({ siteId, incidents, empty }: { siteId: string; incidents: Incident[]; empty: string }) {
  if (!incidents.length) return <p className="text-muted-foreground">{empty}</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Connection</TableHead><TableHead>Start (server)</TableHead><TableHead>End (server)</TableHead>
          <TableHead>Status</TableHead><TableHead>Message</TableHead>
          <TableHead>Start poll</TableHead><TableHead>End poll</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {incidents.map((incident) => (
          <TableRow key={incident.id} data-testid={`row-summary-incident-${incident.id}`}>
            <TableCell className="break-all">{incident.connection ?? "—"}</TableCell>
            <TableCell className="whitespace-nowrap">{pollTime(incident.startDate)}</TableCell>
            <TableCell className="whitespace-nowrap">{incident.endDate ? pollTime(incident.endDate) : "—"}</TableCell>
            <TableCell><PollStatusBadge status={incident.status} /></TableCell>
            <TableCell className="break-words">{incident.message ?? "—"}</TableCell>
            <TableCell><IncidentPoll siteId={siteId} poll={incident.startPoll} which="start" /></TableCell>
            <TableCell><IncidentPoll siteId={siteId} poll={incident.endPoll} which="end" /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** The site's open incidents and its five newest closed ones. */
export function IncidentSummary({ siteId }: { siteId: string }) {
  // Under the "incidents" key, so saving or deleting on the Incidents tab refreshes it.
  const { data, error } = useQuery<{ open: Incident[]; closed: Incident[] }>({
    queryKey: [SITES, siteId, "incidents", "summary"], staleTime: 0,
  });
  return (
    <Card>
      <CardHeader><CardTitle>Incidents</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {error ? <p className="text-destructive">{getApiErrorMessage(error, "Could not load the incidents.")}</p>
          : !data ? <Skeleton className="h-24 w-full" />
          : (
            <>
              <h3 className="font-medium">Open</h3>
              <IncidentTable siteId={siteId} incidents={data.open} empty="No open incidents." />
              <h3 className="font-medium">Recently closed</h3>
              <IncidentTable siteId={siteId} incidents={data.closed} empty="No closed incidents." />
            </>
          )}
      </CardContent>
    </Card>
  );
}
