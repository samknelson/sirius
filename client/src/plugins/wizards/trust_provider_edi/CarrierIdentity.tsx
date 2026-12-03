import { useQuery } from "@tanstack/react-query";

interface EdiPluginEntry { id: string; name: string }

/**
 * Which carrier file this run is for, shown above every step. Reads only the
 * run's SAVED configuration (an unsaved radio choice is not the run) and
 * resolves the readable carrier name through the authorized plugin manifest.
 * Never guessed from the current step, coverage rows, a default configuration
 * or a matching display name: an unknown plugin id says so.
 */
export function CarrierIdentity({ data }: { data: any }) {
  const saved = data?.config?.configId ? data.config as { pluginId?: string; name?: string | null } : null;
  const plugins = useQuery<EdiPluginEntry[]>({
    queryKey: ["/api/plugins/trust-provider-edi/manifest"],
    enabled: !!saved,
  });
  let carrier: string;
  let note: string | null = null;
  if (!saved) {
    carrier = "No provider/carrier selected";
    note = "Choose and save a configuration on the Configuration step.";
  } else if (plugins.isLoading) {
    carrier = "Loading carrier name…";
  } else if (plugins.isError) {
    carrier = "Carrier name could not be loaded";
    note = "The saved selection is unchanged. Reload the page to try again.";
  } else {
    const plugin = saved.pluginId ? plugins.data?.find(entry => entry.id === saved.pluginId) : undefined;
    carrier = plugin?.name ?? "Unknown or unavailable carrier";
    if (!plugin) note = "This run's saved file type is no longer registered or not available to you.";
  }
  const configName = saved?.name?.trim();
  return <aside aria-label="Selected provider/carrier" data-testid="edi-carrier-identity"
    className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-md border bg-muted/30 px-4 py-2 text-sm">
    <span className="text-muted-foreground">Provider/carrier:</span>
    <span className="font-medium" role="status" data-testid="text-edi-carrier">{carrier}</span>
    {configName && configName !== carrier &&
      <span className="text-muted-foreground" data-testid="text-edi-config-name">· Configuration: {configName}</span>}
    {note && <span className="basis-full text-xs text-muted-foreground">{note}</span>}
  </aside>;
}
