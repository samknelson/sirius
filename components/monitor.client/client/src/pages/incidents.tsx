import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { apiRequest, getApiErrorMessage, queryClient } from "@/lib/queryClient";
import { useAccessCheck } from "@/hooks/use-access-check";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { IncidentDialog } from "../components/IncidentDialog";
import { MonitorSiteLayout, useMonitorSite } from "../components/MonitorSiteLayout";
import { IncidentPoll, PollStatusBadge, pollTime } from "../components/PollEntry";
import { SITES, type Incident } from "../api";

function Incidents() {
  const site = useMonitorSite();
  const { toast } = useToast();
  const { canAccess: canManage } = useAccessCheck("monitor.site.manage", site.id);
  const [page, setPage] = useState(1);
  /** `null` is closed; an `incident` of `null` is a new one. */
  const [editing, setEditing] = useState<{ incident: Incident | null } | null>(null);
  const { data, isLoading, error } = useQuery<{ incidents: Incident[]; hasMore: boolean }>({
    queryKey: [SITES, site.id, "incidents", page],
    queryFn: () => apiRequest("GET", `${SITES}/${site.id}/incidents?page=${page}`),
    staleTime: 0,
  });

  // Deleting the last incident of a later page goes back one.
  useEffect(() => {
    if (page > 1 && data && !data.incidents.length) setPage(page - 1);
  }, [data, page]);

  const remove = async (id: string) => {
    try {
      await apiRequest("DELETE", `${SITES}/${site.id}/incidents/${id}`);
    } catch (e) {
      toast({
        title: "Could not delete the incident",
        description: getApiErrorMessage(e, "Please try again."),
        variant: "destructive",
      });
    } finally {
      await queryClient.invalidateQueries({ queryKey: [SITES, site.id, "incidents"] });
    }
  };

  const addButton = (testId: string) => (
    <Button variant="outline" size="sm" data-testid={testId} onClick={() => setEditing({ incident: null })}>
      <Plus className="mr-2 h-4 w-4" />Add incident
    </Button>
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle>Incidents</CardTitle>
        {canManage && addButton("button-add-incident")}
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? <Skeleton className="h-24 w-full" />
          : error ? <p className="text-destructive">{getApiErrorMessage(error, "Could not load the incidents.")}</p>
          : !data?.incidents.length ? (
            <div className="space-y-3">
              <p className="text-muted-foreground">No incidents yet.</p>
              {canManage && addButton("button-add-first-incident")}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Connection</TableHead><TableHead>Start (server)</TableHead><TableHead>End (server)</TableHead>
                  <TableHead>Status</TableHead><TableHead>Message</TableHead>
                  <TableHead>Start poll</TableHead><TableHead>End poll</TableHead><TableHead>Active</TableHead>
                  {canManage && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.incidents.map((incident) => (
                  <TableRow key={incident.id} data-testid={`row-incident-${incident.id}`}>
                    <TableCell className="break-all">{incident.connection ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{pollTime(incident.startDate)}</TableCell>
                    <TableCell className="whitespace-nowrap">{incident.endDate ? pollTime(incident.endDate) : "—"}</TableCell>
                    <TableCell><PollStatusBadge status={incident.status} /></TableCell>
                    <TableCell className="break-words">{incident.message ?? "—"}</TableCell>
                    <TableCell><IncidentPoll siteId={site.id} poll={incident.startPoll} which="start" /></TableCell>
                    <TableCell><IncidentPoll siteId={site.id} poll={incident.endPoll} which="end" /></TableCell>
                    <TableCell>
                      <Badge variant={incident.active ? "default" : "secondary"}>{incident.active ? "Yes" : "No"}</Badge>
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right whitespace-nowrap">
                        <Button variant="ghost" size="icon" aria-label="Edit incident"
                          data-testid={`button-edit-incident-${incident.id}`} onClick={() => setEditing({ incident })}>
                          <Pencil size={16} />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label="Delete incident"
                              data-testid={`button-delete-incident-${incident.id}`}>
                              <Trash2 size={16} />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete this incident?</AlertDialogTitle>
                              <AlertDialogDescription>
                                The incident starting {pollTime(incident.startDate)} will be deleted. This cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction data-testid="button-confirm-delete-incident"
                                onClick={() => remove(incident.id)}>Delete</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </TableCell>
                    )}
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
        {editing && (
          <IncidentDialog siteId={site.id} incident={editing.incident} onClose={() => setEditing(null)} />
        )}
      </CardContent>
    </Card>
  );
}

export default function MonitorSiteIncidentsPage() {
  return <MonitorSiteLayout activeTab="incidents"><Incidents /></MonitorSiteLayout>;
}
