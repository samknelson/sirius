import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ApiError, apiRequest, queryClient, getApiErrorMessage } from "@/lib/queryClient";
import {
  GenericConfigDialog, usePluginConfigFormData, type ManifestEntry, type PluginConfigRow,
} from "@/pages/admin/plugin-configs";
import { pluginConfigsUrl } from "@/plugins/_core";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MonitorSiteLayout, useMonitorSite } from "../components/MonitorSiteLayout";
import { SiteFields, type SiteForm } from "../components/SiteFields";
import { SITES, type SiteConnection } from "../api";

const CONFIGS = pluginConfigsUrl("wc-vendors");

const reason = (e: unknown) =>
  e instanceof ApiError && e.status === 403 ? "Access denied" : getApiErrorMessage(e, "Please try again.");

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
  const vendorForm = usePluginConfigFormData("wc-vendors");
  const { data: types } = useQuery<string[]>({ queryKey: [SITES, site.id, "connection-types"] });
  const vendors = vendorForm.plugins.filter((p) => types?.includes(p.id));
  const [dialog, setDialog] = useState<{ plugin: ManifestEntry; config: PluginConfigRow | null } | null>(null);

  const run = async (failure: string, action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast({ title: failure, description: reason(e), variant: "destructive" });
    } finally {
      await queryClient.invalidateQueries({ queryKey: [SITES] });
      setBusy(false);
    }
  };

  /** Only admins can load the vendor form; anyone else is told why it did not open. */
  const formUnavailable = () => vendorForm.error ?? new Error("The connection form is not available.");


  const openEdit = (link: SiteConnection) => run("Could not edit the connection", async () => {
    const config: PluginConfigRow = await apiRequest("GET", `${CONFIGS}/${link.configId}`);
    const plugin = vendors.find((v) => v.id === config.pluginId);
    if (!vendorForm.isReady || !plugin) throw formUnavailable();
    setDialog({ plugin, config });
  });

  /** A new connection joins this site; if that fails it stays available to add. */
  const saved = (config: PluginConfigRow) => {
    return run(
      dialog?.config
        ? "Could not refresh the connections"
        : 'The connection was created but not added to this site. Use "Add an existing connection".',
      async () => {
        if (!dialog?.config) await apiRequest("POST", `${url}/connections`, { configId: config.id });
      },
    );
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
        <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
          <CardTitle>Connections</CardTitle>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" disabled={busy || vendorForm.isLoading || !types}
                data-testid="button-create-connection">
                <Plus className="mr-2 h-4 w-4" />Create
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {vendorForm.isReady && vendors.length ? vendors.map((plugin) => (
                <DropdownMenuItem key={plugin.id} data-testid={`menu-create-${plugin.id}`}
                  onSelect={() => setDialog({ plugin, config: null })}>
                  {plugin.name}
                </DropdownMenuItem>
              )) : <DropdownMenuItem disabled>{reason(formUnavailable())}</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </CardHeader>
        <CardContent className="space-y-4">
          {links && !links.length && <p className="text-muted-foreground text-sm">No connections.</p>}
          {!!links?.length && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Connection</TableHead><TableHead>Minutes between polls</TableHead><TableHead>Enabled</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
          {links.map((link) => (
            <TableRow key={link.id} data-testid={`row-connection-${link.id}`}>
                <TableCell className="break-all">{link.name}{!link.connectionEnabled && " (saved connection is disabled)"}</TableCell>
                <TableCell data-testid={`text-poll-minutes-${link.id}`}>{link.minutesBetweenPolls ?? "Every run"}</TableCell>
                <TableCell>
                  <Switch checked={link.enabled} disabled={busy} aria-label={`Enable ${link.name}`}
                    onCheckedChange={(enabled) => run("Could not change the connection",
                      () => apiRequest("PATCH", `${url}/connections/${link.id}`, { enabled }))} />
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="icon" disabled={busy || vendorForm.isLoading}
                    aria-label={`Edit ${link.name}`} data-testid={`button-edit-connection-${link.id}`}
                    onClick={() => openEdit(link)}>
                    <Pencil size={16} />
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="icon" disabled={busy} aria-label={`Delete ${link.name}`}
                        data-testid={`button-delete-connection-${link.id}`}>
                        <Trash2 size={16} />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete {link.name}?</AlertDialogTitle>
                        <AlertDialogDescription>This deletes the saved connection itself. This cannot be undone.</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction data-testid="button-confirm-delete-connection"
                          onClick={() => run("Could not delete the connection",
                            () => apiRequest("DELETE", `${CONFIGS}/${link.configId}`))}>Delete</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </TableCell>
            </TableRow>
          ))}
              </TableBody>
            </Table>
          )}
          <div className="text-sm font-medium">Add an existing connection</div>
          {available?.length ? (
            <div className="flex gap-2 max-w-lg">
              <Select value={choice} onValueChange={setChoice}>
                <SelectTrigger data-testid="select-connection"><SelectValue placeholder="Choose a saved connection" /></SelectTrigger>
                <SelectContent>{available.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
              </Select>
              <Button disabled={busy || !choice} data-testid="button-add-connection"
                onClick={() => run("Could not add the connection", async () => {
                  await apiRequest("POST", `${url}/connections`, { configId: choice });
                  setChoice("");
                })}>Add</Button>
            </div>
          ) : <p className="text-muted-foreground text-sm">No unused monitoring connections to add.</p>}
        </CardContent>
      </Card>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" disabled={busy} data-testid="button-delete-site">Delete site</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {site.name}?</AlertDialogTitle>
            <AlertDialogDescription>This also deletes the site's saved connections. This cannot be undone.</AlertDialogDescription>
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

      {dialog && (
        <GenericConfigDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          kind="wc-vendors"
          plugin={dialog.plugin}
          config={dialog.config}
          {...vendorForm.dialogFields(dialog.plugin.id)}
          refreshManifest={vendorForm.refetchPlugins}
          showDestinationPolicy
          defaultEnabled
          onSaved={saved}
        />
      )}
    </>
  );
}

export default function MonitorSiteEditPage() {
  return <MonitorSiteLayout activeTab="edit"><EditBody /></MonitorSiteLayout>;
}
