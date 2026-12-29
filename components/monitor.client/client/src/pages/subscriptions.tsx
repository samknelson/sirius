import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { apiRequest, getApiErrorMessage, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MonitorSiteLayout, useMonitorSite } from "../components/MonitorSiteLayout";
import { SubscriptionDialog } from "../components/SubscriptionDialog";
import { MEDIA, SITES, type Subscription } from "../api";

/** The route admits only site managers, so every action is offered. */
function Subscriptions() {
  const site = useMonitorSite();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  /** `null` is closed; a `subscription` of `null` is a new one. */
  const [editing, setEditing] = useState<{ subscription: Subscription | null } | null>(null);
  const { data, isLoading, error } = useQuery<Subscription[]>({
    queryKey: [SITES, site.id, "subscriptions"],
    staleTime: 0,
  });

  const change = async (id: string, method: "PATCH" | "DELETE", body: unknown, failure: string) => {
    setBusy(id);
    try {
      await apiRequest(method, `${SITES}/${site.id}/subscriptions/${id}`, body);
    } catch (e) {
      toast({ title: failure, description: getApiErrorMessage(e, "Please try again."), variant: "destructive" });
    } finally {
      await queryClient.invalidateQueries({ queryKey: [SITES, site.id, "subscriptions"] });
      setBusy(null);
    }
  };

  const addButton = (testId: string) => (
    <Button variant="outline" size="sm" data-testid={testId} disabled={!data}
      onClick={() => setEditing({ subscription: null })}>
      <Plus className="mr-2 h-4 w-4" />Add subscription
    </Button>
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
        <CardTitle>Subscriptions</CardTitle>
        {addButton("button-add-subscription")}
      </CardHeader>
      <CardContent>
        {isLoading ? <Skeleton className="h-24 w-full" />
          : error ? <p className="text-destructive">{getApiErrorMessage(error, "Could not load the subscriptions.")}</p>
          : !data?.length ? (
            <div className="space-y-3">
              <p className="text-muted-foreground">No subscriptions yet.</p>
              {addButton("button-add-first-subscription")}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contact</TableHead><TableHead>Media</TableHead><TableHead>Threshold</TableHead>
                  <TableHead>Heartbeat</TableHead><TableHead>Enabled</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((subscription) => (
                  <TableRow key={subscription.id} data-testid={`row-subscription-${subscription.id}`}>
                    <TableCell className="break-words">
                      <div>{subscription.contactName}</div>
                      {subscription.contactEmail && <div className="text-muted-foreground">{subscription.contactEmail}</div>}
                    </TableCell>
                    <TableCell>{subscription.media.map((m) => MEDIA[m]).join(", ")}</TableCell>
                    <TableCell className="capitalize">{subscription.threshold}</TableCell>
                    <TableCell className="capitalize">{subscription.heartbeatFrequency}</TableCell>
                    <TableCell>
                      <Switch checked={subscription.enabled} disabled={busy === subscription.id}
                        aria-label={`Enable subscription for ${subscription.contactName}`}
                        data-testid={`switch-subscription-${subscription.id}`}
                        onCheckedChange={(enabled) =>
                          change(subscription.id, "PATCH", { enabled }, "Could not change the subscription")} />
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="icon" aria-label="Edit subscription"
                        data-testid={`button-edit-subscription-${subscription.id}`}
                        onClick={() => setEditing({ subscription })}>
                        <Pencil size={16} />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label="Delete subscription"
                            data-testid={`button-delete-subscription-${subscription.id}`}>
                            <Trash2 size={16} />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete this subscription?</AlertDialogTitle>
                            <AlertDialogDescription>
                              {subscription.contactName} will no longer be subscribed to this site.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction data-testid="button-confirm-delete-subscription"
                              onClick={() => change(subscription.id, "DELETE", undefined, "Could not delete the subscription")}>
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        {editing && (
          <SubscriptionDialog siteId={site.id} subscription={editing.subscription}
            taken={new Set(data?.map((s) => s.contactId))} onClose={() => setEditing(null)} />
        )}
      </CardContent>
    </Card>
  );
}

export default function MonitorSiteSubscriptionsPage() {
  return <MonitorSiteLayout activeTab="subscriptions"><Subscriptions /></MonitorSiteLayout>;
}
