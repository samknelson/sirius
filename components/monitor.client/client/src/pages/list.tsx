import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Eye, Plus } from "lucide-react";
import { apiRequest, queryClient, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "@/lib/date-format";
import { useAuth } from "@/contexts/AuthContext";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PollDetails, PollStatusBadge } from "../components/PollEntry";
import { SiteFields, type SiteForm } from "../components/SiteFields";
import { SITES, type Site, type SiteListItem } from "../api";

const EMPTY: SiteForm = { name: "", siriusId: "", enabled: true };

export default function MonitorSitesPage() {
  usePageTitle("Monitor Sites");
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("admin") || hasPermission("monitor.site.manage");
  // Listing sites does not allow reading their polls.
  const canView = hasPermission("admin") || hasPermission("monitor.site.view");
  const [form, setForm] = useState<SiteForm | null>(null);
  const [saving, setSaving] = useState(false);
  // Refetched on every visit, so incidents saved or deleted on a site's pages show.
  const { data: sites, isLoading, error } = useQuery<SiteListItem[]>({ queryKey: [SITES], staleTime: 0 });

  const create = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const created: Site = await apiRequest("POST", SITES, form);
      await queryClient.invalidateQueries({ queryKey: [SITES] });
      setForm(null);
      navigate(`/monitor/site/${created.id}`);
    } catch (e) {
      toast({ title: "Could not create the site", description: getApiErrorMessage(e, "Please try again."), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="text-2xl font-semibold text-foreground">Monitor Sites</h1>
        {canManage && (
          <Button onClick={() => setForm(EMPTY)} data-testid="button-new-site">
            <Plus size={16} className="mr-2" /> Create
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="pt-6">
          {isLoading ? <Skeleton className="h-24 w-full" />
            : error ? <p className="text-destructive">{getApiErrorMessage(error, "Could not load the sites.")}</p>
            : !sites?.length ? <p className="text-muted-foreground">No sites yet.</p>
            : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Name</TableHead><TableHead>Sirius ID</TableHead><TableHead>Status</TableHead><TableHead>Incidents</TableHead><TableHead>Tools</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {sites.map((site) => (
                    <TableRow key={site.id} data-testid={`row-site-${site.id}`}>
                      <TableCell>{site.name}</TableCell>
                      <TableCell>{site.siriusId ?? "—"}</TableCell>
                      <TableCell>
                        <Badge variant={site.enabled ? "default" : "secondary"}>{site.enabled ? "Enabled" : "Disabled"}</Badge>
                      </TableCell>
                      <TableCell data-testid={`cell-incidents-${site.id}`}>
                        {!site.openIncidents.length ? "—" : (
                          <ul className="space-y-1">
                            {site.openIncidents.map((incident, index) => (
                              <li key={index} className="flex items-center gap-2 whitespace-nowrap">
                                <PollStatusBadge status={incident.status} />
                                <span className="text-muted-foreground">
                                  {formatDistanceToNow(incident.startedAt, { addSuffix: true })}
                                </span>
                                {canView && incident.startPoll && (
                                  <PollDetails siteId={site.id} pollId={incident.startPoll.id} label="View start poll details" />
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </TableCell>
                      <TableCell>
                        <Link href={`/monitor/site/${site.id}`}>
                          <Button size="icon" variant="ghost" title="View" aria-label="View" data-testid={`button-view-${site.id}`}>
                            <Eye className="h-4 w-4" />
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </CardContent>
      </Card>

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>New Site</DialogTitle></DialogHeader>
          {form && <SiteFields value={form} onChange={setForm} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button onClick={create} disabled={!form?.name.trim() || saving} data-testid="button-confirm-create-site">Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
