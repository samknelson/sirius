import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { apiRequest, queryClient, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { MonitorSiteLayout, useMonitorSite } from "../components/MonitorSiteLayout";
import { SiteFields, type SiteForm } from "../components/SiteFields";
import { SITES, type SiteConnection } from "../api";

function EditBody() {
  const site = useMonitorSite();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [form, setForm] = useState<SiteForm>({ name: site.name, siriusId: site.siriusId ?? "", enabled: site.enabled });
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `${SITES}/${site.id}`;
  const { data: links } = useQuery<SiteConnection[]>({ queryKey: [SITES, site.id, "connections"] });
  const { data: available } = useQuery<{ id: string; name: string }[]>({ queryKey: [SITES, site.id, "available-connections"] });
  const addable = (available ?? []).filter((a) => !links?.some((l) => l.configId === a.id));

  const run = async (failure: string, action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: [SITES] });
    } catch (e) {
      toast({ title: failure, description: getApiErrorMessage(e, "Please try again."), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader><CardTitle>Site</CardTitle></CardHeader>
        <CardContent className="space-y-4 max-w-lg">
          <SiteFields value={form} onChange={setForm} />
          <Button disabled={busy || !form.name.trim()} data-testid="button-save-site"
            onClick={() => run("Could not save the site", async () => {
              await apiRequest("PATCH", url, form);
              toast({ title: "Site saved" });
            })}>Save</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Connections</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {links?.map((link) => (
            <div key={link.id} className="flex items-center justify-between gap-4">
              <span>{link.name}</span>
              <div className="flex items-center gap-3">
                <Switch checked={link.enabled} disabled={busy} aria-label={`Enable ${link.name}`}
                  onCheckedChange={(enabled) => run("Could not change the connection",
                    () => apiRequest("PATCH", `${url}/connections/${link.id}`, { enabled }))} />
                <Button variant="ghost" size="icon" disabled={busy} aria-label={`Remove ${link.name}`}
                  onClick={() => run("Could not remove the connection",
                    () => apiRequest("DELETE", `${url}/connections/${link.id}`))}>
                  <Trash2 size={16} />
                </Button>
              </div>
            </div>
          ))}
          {addable.length ? (
            <div className="flex gap-2 max-w-lg">
              <Select value={choice} onValueChange={setChoice}>
                <SelectTrigger data-testid="select-connection"><SelectValue placeholder="Choose a saved connection" /></SelectTrigger>
                <SelectContent>{addable.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
              </Select>
              <Button disabled={busy || !choice} data-testid="button-add-connection"
                onClick={() => run("Could not add the connection", async () => {
                  await apiRequest("POST", `${url}/connections`, { configId: choice });
                  setChoice("");
                })}>Add</Button>
            </div>
          ) : <p className="text-muted-foreground text-sm">No other saved monitoring connections to add.</p>}
        </CardContent>
      </Card>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" disabled={busy} data-testid="button-delete-site">Delete site</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {site.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the site and its connections from it. Saved connections are kept.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => run("Could not delete the site", async () => {
              await apiRequest("DELETE", url);
              queryClient.removeQueries({ queryKey: [SITES, site.id] });
              navigate("/monitor/sites");
            })}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function MonitorSiteEditPage() {
  return <MonitorSiteLayout activeTab="edit"><EditBody /></MonitorSiteLayout>;
}
