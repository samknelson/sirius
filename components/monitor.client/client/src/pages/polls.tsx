import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiErrorMessage } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MonitorSiteLayout, useMonitorSite } from "../components/MonitorSiteLayout";
import { PollDetails, PollStatusBadge, pollTime } from "../components/PollEntry";
import { SITES, type Poll } from "../api";

function Polls() {
  const site = useMonitorSite();
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery<{ polls: Poll[]; hasMore: boolean }>({
    queryKey: [SITES, site.id, "polls", page],
    queryFn: async () => {
      const response = await fetch(`${SITES}/${site.id}/polls?page=${page}`);
      if (!response.ok) throw new Error("Could not load the polls.");
      return response.json();
    },
    staleTime: 0,
  });

  return (
    <Card>
      <CardHeader><CardTitle>Polls</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? <Skeleton className="h-24 w-full" />
          : error ? <p className="text-destructive">{getApiErrorMessage(error, "Could not load the polls.")}</p>
          : !data?.polls.length ? <p className="text-muted-foreground">No polls yet.</p>
          : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time (server)</TableHead><TableHead>Connection</TableHead><TableHead>Status</TableHead>
                  <TableHead>Message</TableHead><TableHead>Duration</TableHead><TableHead>Metric</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.polls.map((poll) => (
                  <TableRow key={poll.id} data-testid={`row-poll-${poll.id}`}>
                    <TableCell className="whitespace-nowrap">{pollTime(poll.timestamp)}</TableCell>
                    <TableCell className="break-all">{poll.connection}</TableCell>
                    <TableCell><PollStatusBadge status={poll.status} /></TableCell>
                    <TableCell>{poll.message}</TableCell>
                    <TableCell className="whitespace-nowrap">{poll.duration === null ? "—" : `${poll.duration} ms`}</TableCell>
                    <TableCell>{poll.metric ?? "—"}</TableCell>
                    <TableCell className="text-right"><PollDetails siteId={site.id} pollId={poll.id} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        {(page > 1 || data?.hasMore) && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</Button>
            <Button variant="outline" size="sm" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>Older</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function MonitorSitePollsPage() {
  return <MonitorSiteLayout activeTab="polls"><Polls /></MonitorSiteLayout>;
}
