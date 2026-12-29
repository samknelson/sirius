import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams, useSearch } from "wouter";
import { useQuery, useQueries, useMutation, keepPreviousData } from "@tanstack/react-query";
import { usePageTitle } from "@/contexts/PageTitleContext";
import {
  pluginManifestQueryKey,
  pluginConfigsQueryKey,
  pluginConfigsUrl,
  pluginConfigsMetaQueryKey,
  pluginSearch,
  type ArrayManifestPluginKind,
  type PluginConfigEnvelopeField,
  type PluginConfigEnvelopeFieldChoice,
} from "@/plugins/_core";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Loader2,
  Plus,
  Settings,
  Trash2,
  ChevronDown,
  X,
  Info,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ArrowLeft,
  Database,
  Eye,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useModalSeed } from "@/hooks/use-modal-seed";
import { useToast } from "@/hooks/use-toast";
import {
  apiRequest,
  queryClient,
  getApiErrorMessage,
  getApiErrorDetails,
} from "@/lib/queryClient";
import type { JsonSchema } from "@shared/json-schema-form";
import type { IChangeEvent } from "@rjsf/core";
import type { UiSchema } from "@rjsf/utils";
import { SchemaForm, sortArrayTableSettings } from "@/components/json-schema-form";
import { usePluginKindsCatalog } from "@/hooks/usePluginKindsCatalog";
import { WcVendorDestinationPolicy } from "@/components/wc-vendor-destination-policy";
import type { WcVendorDestinationPolicyView } from "@shared/webclient-destination-policy";

/**
 * Generic, kind-aware plugin-config admin page (Task #353 — additive
 * foundation). It is driven entirely by the unified manifest +
 * plugin_configs endpoints (`/api/plugins/:kind/manifest` and
 * `/api/plugins/:kind/configs`) and the per-kind config adapter on the
 * server. No kind-specific code lives here.
 *
 * This page is intentionally NOT wired into any sidebar / navigation
 * registry — it is reachable only via a hidden route and is not used by
 * any real workflow yet. It exists to prove the generic CRUD surface and
 * to serve as the foundation a future cutover task will adopt. The
 * existing per-kind admin pages (e.g. Charge Plugins) remain the source
 * of truth until then.
 */

// Stable empty reference so dialogs whose plugin declares no extra fields don't
// get a fresh array each render (keeps the seeding effect's deps stable).
const NO_PLUGIN_FIELDS: PluginConfigEnvelopeField[] = [];

export interface ManifestEntry {
  id: string;
  name: string;
  description?: string;
  configSchema?: JsonSchema;
  uiSchema?: UiSchema;
  /**
   * Envelope field names the server DERIVES from the plugin's settings on
   * every save (e.g. cron `schedule` for derive-schedule plugins). Rendered
   * read-only with a hint instead of an editable/required input, and omitted
   * from the save payload.
   */
  derivedEnvelopeFields?: string[];
  operations?: Array<{
    id: string;
    description: string;
    needsWritableDatabase: boolean;
  }>;
  effectiveDestinationPolicy?: WcVendorDestinationPolicyView;
}

export interface PluginConfigRow {
  id: string;
  pluginKind: string;
  pluginId: string;
  name: string | null;
  enabled: boolean;
  ordering: number;
  data: unknown;
  [key: string]: unknown;
}

type SortDirection = "asc" | "desc";

// Reserved (non-field) sortable column ids. Dynamic filterable columns use
// `field:<envelopeFieldName>` so they never collide with these.
const SORT_PLUGIN = "plugin";
const SORT_NAME = "name";
const SORT_ENABLED = "enabled";

// Name of the synthetic client-side Enabled/Disabled filter. Kept in the same
// `filters` state as the server-driven filters so Clear behaves uniformly, but
// never forwarded to the search endpoint.
const ENABLED_FILTER_NAME = "enabled";
const SORT_ORDER = "order";
const SORT_SIRIUS_ID = "siriusId";

/** Derive a human-readable name from a kind id (e.g. "trust-eligibility" → "Trust Eligibility"). Mirrors the server fallback. */
function prettifyKind(kind: string): string {
  return kind
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * What the add/edit dialog needs to know about a kind: its plugins' manifest
 * and field metadata. Shared with pages that embed {@link GenericConfigDialog}.
 */
export function usePluginConfigFormData(kind: ArrayManifestPluginKind, enabled = true) {
  const manifest = useQuery<ManifestEntry[]>({
    queryKey: pluginManifestQueryKey(kind),
    enabled,
    // The manifest carries each plugin's settings JSON Schema, including any
    // dynamically-built enums (e.g. the reports widget's report list). The
    // app-wide default of staleTime: Infinity would let a session-old cached
    // manifest miss newly-registered options — and RJSF silently PRUNES saved
    // array values that aren't in the enum, so an innocent re-save would wipe
    // them. Always refetch on mount so the schema is current.
    staleTime: 0,
    refetchOnMount: "always",
  });

  const meta = useQuery<{
    envelopeFields: PluginConfigEnvelopeField[];
    pluginFields?: Record<string, PluginConfigEnvelopeField[]>;
    pluginEnvelopeFields?: Record<string, PluginConfigEnvelopeField[]>;
  }>({
    queryKey: pluginConfigsMetaQueryKey(kind),
    enabled,
    // Same freshness rule as the manifest: per-plugin field metadata must not
    // go stale across a long-lived session.
    staleTime: 0,
    refetchOnMount: "always",
  });
  const envelopeFields = meta.data?.envelopeFields ?? NO_PLUGIN_FIELDS;

  return {
    plugins: manifest.data ?? [],
    isLoadingPlugins: manifest.isLoading,
    refetchPlugins: manifest.refetch,
    isReady: !!manifest.data && !!meta.data,
    isLoading: manifest.isLoading || meta.isLoading,
    error: manifest.error ?? meta.error,
    envelopeFields,
    /** The fields the dialog shows for one plugin. */
    dialogFields: (pluginId: string) => ({
      // Per-plugin narrowing of the SAME envelope fields (e.g. an event
      // notifier's Media limited to the media it can actually send). The edit
      // dialog prefers these; the filter bar and table stay on the kind-level
      // list, which spans every plugin.
      envelopeFields: meta.data?.pluginEnvelopeFields?.[pluginId] ?? envelopeFields,
      pluginFields: meta.data?.pluginFields?.[pluginId] ?? NO_PLUGIN_FIELDS,
    }),
  };
}

export interface GenericPluginConfigsPageProps {
  /** Explicit plugin kind; falls back to the `:kind` URL param. */
  kind?: string;
  /**
   * Filter values that are always applied to the search and hidden from the
   * filter bar (e.g. an embedding entity page locking `jobType` to itself).
   * These also flow into the create dialog, where the matching envelope field
   * is pre-set and not editable.
   */
  lockedFilters?: Record<string, string>;
  /** Suppress the standalone page chrome (back link, title, page title). */
  embedded?: boolean;
}

const NO_LOCKED_FILTERS: Record<string, string> = {};

export default function GenericPluginConfigsPage({
  kind: kindProp,
  lockedFilters = NO_LOCKED_FILTERS,
  embedded = false,
}: GenericPluginConfigsPageProps = {}) {
  const params = useParams<{ kind: string }>();
  const kind = (kindProp ?? params.kind) as ArrayManifestPluginKind;

  // The Plugin Kinds catalog is the source of truth for which kinds support
  // stored configuration. Validate the URL against its configurable entries.
  const {
    configurableKinds: kinds,
    isLoading: isLoadingKinds,
    isError: isKindsError,
  } =
    usePluginKindsCatalog();
  const kindSummary = kinds.find((k) => k.kind === kind);
  const isValidKind = kindSummary !== undefined;
  // Fall back to a prettified id when the catalog has no match yet
  // (loading) or omits this kind, so the page never shows the raw id.
  const kindName = kindSummary?.label ?? prettifyKind(kind);
  const kindDescription = kindSummary?.description;

  usePageTitle(embedded ? undefined : `Plugin Configs - ${kindName}`);
  const { toast } = useToast();

  const [dialogPlugin, setDialogPlugin] = useState<ManifestEntry | null>(null);
  const [dialogConfig, setDialogConfig] = useState<PluginConfigRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const requestedConfigId = new URLSearchParams(useSearch()).get("configId");
  const openedConfigLink = useRef<string | null>(null);

  // Active filter values keyed by field name (plus the universal "pluginId").
  // Empty string means "no filter on this field".
  const [filters, setFilters] = useState<Record<string, string>>({});

  // Active column sort. `null` keeps the default ordering (plugin name, then
  // order). Column ids are the reserved keys below or `field:<envelopeFieldName>`
  // for the dynamic filterable columns.
  const [sort, setSort] = useState<{ column: string; direction: SortDirection } | null>(null);

  const {
    plugins,
    isLoadingPlugins,
    refetchPlugins,
    envelopeFields,
    dialogFields,
  } = usePluginConfigFormData(kind, isValidKind);
  // Locked filters are never user-editable, so hide them from the filter bar.
  const filterableFields = envelopeFields.filter(
    (f) => f.filterable && !(f.name in lockedFilters),
  );

  // Drop empty selections so an unset filter contributes no search condition.
  // The synthetic "enabled" filter is applied client-side (the `enabled`
  // column is universal to every kind but is not part of any kind's search
  // schema), so it is excluded from the server search params.
  // Locked filters are always applied and cannot be cleared by the user.
  const searchParams: Record<string, string> = { ...lockedFilters };
  for (const [name, value] of Object.entries(filters)) {
    if (value && name !== ENABLED_FILTER_NAME && !(name in lockedFilters)) {
      searchParams[name] = value;
    }
  }
  const hasActiveFilters = Object.keys(searchParams).length > 0;
  const enabledFilter = filters[ENABLED_FILTER_NAME] ?? "";
  // "User-clearable filters active" drives the empty-state copy: with only
  // locked filters applied, an empty list still reads as "no configs yet".
  const hasUserFilters =
    Object.entries(filters).some(
      ([name, value]) => value && !(name in lockedFilters),
    ) || !!enabledFilter;

  const { data: configs = [], isLoading: isLoadingConfigs, isFetching: isFetchingConfigs } = useQuery<PluginConfigRow[]>({
    // With no filters we hit the plain list endpoint so the unfiltered view
    // matches the legacy behavior exactly — including any base rows without a
    // subsidiary, which the relational search join would otherwise omit. Only
    // when a filter is set do we switch to the unified POST search.
    queryKey: hasActiveFilters
      ? [...pluginConfigsQueryKey(kind), "search", searchParams]
      : pluginConfigsQueryKey(kind),
    // Always supply an explicit fetcher. We must NOT fall back to
    // `queryFn: undefined` for the unfiltered case: passing it explicitly
    // overwrites the app-wide default fetcher during option merging, leaving the
    // query with no fetcher so it never requests the list and the page wrongly
    // shows "No configurations yet" until a filter is selected.
    queryFn: hasActiveFilters
      ? () => pluginSearch<PluginConfigRow>(kind, searchParams)
      : () => apiRequest("GET", pluginConfigsUrl(kind)) as Promise<PluginConfigRow[]>,
    enabled: isValidKind,
    // Keep the previous results visible while a filter change refetches so the
    // page doesn't flash the full-page loading spinner on every selection.
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const key = `${kind}:${requestedConfigId}`;
    if (!requestedConfigId || openedConfigLink.current === key ||
        isLoadingConfigs || isFetchingConfigs || !plugins.length) return;
    openedConfigLink.current = key;
    const config = configs.find(row => row.id === requestedConfigId);
    const plugin = config && plugins.find(p => p.id === config.pluginId);
    if (!config || !plugin) {
      toast({ title: "Configuration unavailable", description: "This configuration is missing or not available here.", variant: "destructive" });
      return;
    }
    setDialogPlugin(plugin);
    setDialogConfig(config);
    setDialogOpen(true);
  }, [kind, requestedConfigId, configs, plugins, isLoadingConfigs, isFetchingConfigs, toast]);

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => apiRequest("DELETE", `${pluginConfigsUrl(kind)}/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pluginConfigsQueryKey(kind) });
      // Plugin configs can drive tab visibility (e.g. dispatch-eligibility
      // gates the job Interviews tab) — drop cached tab-access results.
      queryClient.invalidateQueries({ queryKey: ["/api/access/tabs"] });
      toast({ title: "Success", description: "Configuration deleted." });
    },
    onError: (error: unknown) => {
      toast({
        title: "Error",
        description: getApiErrorMessage(error, "Failed to delete configuration."),
        variant: "destructive",
      });
    },
  });

  const labelMaps = useEnvelopeLabelMaps(envelopeFields);

  // Wait for the catalog before judging validity, so a valid kind
  // never flashes the "unknown" message while the list is still loading.
  if (isLoadingKinds) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin" data-testid="loading-spinner" />
      </div>
    );
  }

  if (isKindsError) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="pt-6">
            <p className="text-center text-muted-foreground" data-testid="text-kinds-error">
              Couldn’t load plugin kinds. Please try again.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!isValidKind) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="pt-6">
            <p className="text-center text-muted-foreground" data-testid="text-invalid-kind">
              Unknown plugin kind: <strong>{kind}</strong>
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoadingPlugins || isLoadingConfigs) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin" data-testid="loading-spinner" />
      </div>
    );
  }

  const openNew = (plugin: ManifestEntry) => {
    setDialogPlugin(plugin);
    setDialogConfig(null);
    setDialogOpen(true);
  };

  const openEdit = (plugin: ManifestEntry, config: PluginConfigRow) => {
    setDialogPlugin(plugin);
    setDialogConfig(config);
    setDialogOpen(true);
  };

  const sortedPlugins = [...plugins].sort((a, b) => a.name.localeCompare(b.name));
  const pluginById = new Map(sortedPlugins.map((p) => [p.id, p]));
  // Stable default ordering used as the base view and as the tiebreaker for
  // every column sort: plugin name, then order.
  const defaultCompare = (a: PluginConfigRow, b: PluginConfigRow) => {
    const byPlugin = pluginById
      .get(a.pluginId)!
      .name.localeCompare(pluginById.get(b.pluginId)!.name);
    if (byPlugin !== 0) return byPlugin;
    return (a.ordering ?? 0) - (b.ordering ?? 0);
  };

  // Flatten configs into table rows (one per config). Configs whose plugin is
  // missing from the manifest are dropped.
  const rows = configs
    .filter((c) => pluginById.has(c.pluginId))
    .filter((c) =>
      enabledFilter === "" ? true : c.enabled === (enabledFilter === "true"),
    )
    .sort(defaultCompare);

  // The comparable value for a config in a given column, using the value the
  // user actually sees (resolved labels for relational columns).
  const getSortValue = (
    config: PluginConfigRow,
    column: string,
  ): string | number | boolean => {
    if (column === SORT_PLUGIN) return pluginById.get(config.pluginId)?.name ?? "";
    if (column === SORT_NAME) return config.name ?? "";
    if (column === SORT_ENABLED) return config.enabled;
    if (column === SORT_ORDER) return config.ordering ?? 0;
    if (column === SORT_SIRIUS_ID) {
      const sid = config.siriusId;
      return sid === null || sid === undefined ? "" : String(sid);
    }
    const fieldName = column.startsWith("field:") ? column.slice("field:".length) : column;
    const value = config[fieldName];
    if (value === null || value === undefined || value === "") return "";
    const fieldMeta = labelMaps.get(fieldName);
    return fieldMeta ? fieldMeta.resolve(value) : String(value);
  };

  // Sort the (already filtered, default-ordered) rows by the active column.
  // Empty values are always grouped at the end; equal values fall back to the
  // default ordering so rows never shuffle arbitrarily.
  const sortedRows = sort
    ? [...rows].sort((a, b) => {
        const av = getSortValue(a, sort.column);
        const bv = getSortValue(b, sort.column);
        const aEmpty = av === "";
        const bEmpty = bv === "";
        if (aEmpty && bEmpty) return defaultCompare(a, b);
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        let cmp: number;
        if (typeof av === "number" && typeof bv === "number") {
          cmp = av - bv;
        } else if (typeof av === "boolean" && typeof bv === "boolean") {
          cmp = av === bv ? 0 : av ? 1 : -1;
        } else {
          cmp = String(av).localeCompare(String(bv));
        }
        if (sort.direction === "desc") cmp = -cmp;
        return cmp !== 0 ? cmp : defaultCompare(a, b);
      })
    : rows;

  const toggleSort = (column: string) =>
    setSort((prev) =>
      prev?.column === column
        ? { column, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { column, direction: "asc" },
    );

  const updateFilter = (name: string, value: string) =>
    setFilters((prev) => ({ ...prev, [name]: value }));
  const clearFilters = () => setFilters({});

  return (
    <div className="space-y-6">
      {!embedded && (
        <Link href="/admin/plugin-configs">
          <Button variant="ghost" size="sm" className="-ml-2" data-testid="button-back-to-plugin-configs">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Plugin Configs
          </Button>
        </Link>
      )}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        {!embedded ? (
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-foreground" data-testid="text-page-title">
              {`Plugin Configs - ${kindName}`}
            </h1>
            {kindDescription && (
              <p className="text-muted-foreground mt-2" data-testid="text-page-description">
                {kindDescription}
              </p>
            )}
          </div>
        ) : (
          <div />
        )}
        {sortedPlugins.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button data-testid="button-new-config">
                <Plus className="mr-2 h-4 w-4" />
                New Configuration
                <ChevronDown className="ml-2 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {sortedPlugins.map((plugin) => (
                <DropdownMenuItem
                  key={plugin.id}
                  onSelect={() => openNew(plugin)}
                  data-testid={`menu-new-${plugin.id}`}
                >
                  {plugin.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {sortedPlugins.length > 0 && (
        <FilterBar
          filterableFields={filterableFields}
          plugins={sortedPlugins}
          filters={filters}
          onChange={updateFilter}
          onClear={clearFilters}
        />
      )}

      {sortedPlugins.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-center text-muted-foreground" data-testid="text-empty-manifest">
              No plugins available for this kind.
            </p>
          </CardContent>
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            {hasUserFilters ? (
              <p className="text-center text-muted-foreground" data-testid="text-empty-filtered">
                No configurations match the current filters.
              </p>
            ) : (
              <p className="text-center text-muted-foreground" data-testid="text-empty-configs">
                No configurations yet. Use “New Configuration” above to add one.
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-md border">
          <Table data-testid="table-plugin-configs">
            <TableHeader>
              <TableRow>
                <SortableHead columnId={SORT_PLUGIN} label="Plugin" sort={sort} onToggle={toggleSort} />
                <SortableHead columnId={SORT_NAME} label="Name" sort={sort} onToggle={toggleSort} />
                {filterableFields.map((field) => (
                  <SortableHead
                    key={field.name}
                    columnId={`field:${field.name}`}
                    label={field.label}
                    sort={sort}
                    onToggle={toggleSort}
                  />
                ))}
                <SortableHead columnId={SORT_ENABLED} label="Enabled?" sort={sort} onToggle={toggleSort} />
                <SortableHead columnId={SORT_ORDER} label="Order" sort={sort} onToggle={toggleSort} />
                <SortableHead columnId={SORT_SIRIUS_ID} label="Sirius ID" sort={sort} onToggle={toggleSort} />
                <TableHead className="text-right">Tools</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedRows.map((config) => {
                const plugin = pluginById.get(config.pluginId)!;
                return (
                  <TableRow key={config.id} data-testid={`row-config-${config.id}`}>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="font-medium"
                          data-testid={`text-plugin-name-${config.id}`}
                        >
                          {plugin.name}
                        </span>
                        {(plugin.description || plugin.operations || kind === "wc-vendors") && (
                          <PluginInfoPopover
                            plugin={plugin}
                            configId={config.id}
                            refreshManifest={refetchPlugins}
                            showDestinationPolicy={kind === "wc-vendors"}
                          />
                        )}
                      </div>
                    </TableCell>
                    <TableCell data-testid={`text-config-name-${config.id}`}>
                      {config.name || "—"}
                    </TableCell>
                    {filterableFields.map((field) => {
                      const fieldMeta = labelMaps.get(field.name);
                      const value = config[field.name];
                      const display =
                        value === null || value === undefined || value === ""
                          ? "—"
                          : fieldMeta
                          ? fieldMeta.resolve(value)
                          : String(value);
                      return (
                        <TableCell
                          key={field.name}
                          data-testid={`cell-${field.name}-${config.id}`}
                        >
                          {display}
                        </TableCell>
                      );
                    })}
                    <TableCell>
                      <Badge variant={config.enabled ? "default" : "secondary"}>
                        {config.enabled ? "Enabled" : "Disabled"}
                      </Badge>
                    </TableCell>
                    <TableCell data-testid={`text-order-${config.id}`}>
                      {config.ordering}
                    </TableCell>
                    <TableCell data-testid={`text-sirius-id-${config.id}`}>
                      {config.siriusId === null || config.siriusId === undefined
                        ? "—"
                        : String(config.siriusId)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEdit(plugin, config)}
                          data-testid={`button-edit-${config.id}`}
                        >
                          <Settings className="mr-2 h-4 w-4" />
                          Edit
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="outline" size="sm" data-testid={`button-delete-${config.id}`}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete Configuration</AlertDialogTitle>
                              <AlertDialogDescription>
                                Are you sure you want to delete this configuration? This action cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => deleteMutation.mutate(config.id)}
                                data-testid={`button-confirm-delete-${config.id}`}
                              >
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {dialogPlugin && (
        <GenericConfigDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          kind={kind}
          plugin={dialogPlugin}
          refreshManifest={refetchPlugins}
          showDestinationPolicy={kind === "wc-vendors"}
          config={dialogConfig}
          {...dialogFields(dialogPlugin.id)}
          lockedEnvelope={lockedFilters}
        />
      )}
    </div>
  );
}

/**
 * Filter bar for the generic config list. Renders a universal "Plugin" dropdown
 * (sourced from the kind's manifest) plus one dropdown per field the kind marked
 * `filterable` in its adapter metadata. Selections drive the unified search;
 * nothing here is kind-specific — a kind gains filters by flagging its fields.
 */
function FilterBar({
  filterableFields,
  plugins,
  filters,
  onChange,
  onClear,
}: {
  filterableFields: PluginConfigEnvelopeField[];
  plugins: ManifestEntry[];
  filters: Record<string, string>;
  onChange: (name: string, value: string) => void;
  onClear: () => void;
}) {
  // Synthesize the universal Plugin filter as an envelope field so it renders
  // through the same dropdown control as the relational filters.
  const pluginField: PluginConfigEnvelopeField = {
    name: "pluginId",
    label: "Plugin",
    type: "string",
    options: {
      choices: plugins.map((p) => ({ value: p.id, label: p.name })),
    },
  };
  // Synthetic client-side Enabled/Disabled filter — universal to every kind.
  const enabledField: PluginConfigEnvelopeField = {
    name: ENABLED_FILTER_NAME,
    label: "Enabled?",
    type: "string",
    options: {
      choices: [
        { value: "true", label: "Enabled" },
        { value: "false", label: "Disabled" },
      ],
    },
  };
  const controls = [pluginField, enabledField, ...filterableFields];
  const hasActive = Object.values(filters).some((v) => v);

  return (
    <Card data-testid="card-filters">
      <CardContent className="pt-6">
        <div className="flex flex-wrap items-end gap-4">
          {controls.map((field) => (
            <div className="space-y-1 min-w-[12rem]" key={field.name}>
              <Label>{field.label}</Label>
              {field.options ? (
                <EnvelopeSelectField
                  field={field}
                  value={filters[field.name] ?? ""}
                  onChange={(value) => onChange(field.name, value)}
                  testIdPrefix="filter"
                />
              ) : (
                // Defensive fallback: a field can be flagged `filterable`
                // without `options` metadata. Render a free-text filter rather
                // than crashing EnvelopeSelectField (which assumes options).
                <Input
                  type={field.type === "number" ? "number" : "text"}
                  placeholder="Filter…"
                  value={filters[field.name] ?? ""}
                  onChange={(e) => onChange(field.name, e.target.value)}
                  data-testid={`input-filter-${field.name}`}
                />
              )}
            </div>
          ))}
          {hasActive && (
            <Button variant="ghost" onClick={onClear} data-testid="button-clear-filters">
              <X className="mr-2 h-4 w-4" />
              Clear filters
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Resolves relational envelope-field values to human-friendly labels using the
 * same `options` metadata that drives the edit-form dropdowns. Static-choice
 * fields (e.g. scope) map locally; endpoint-backed fields (e.g. employer,
 * account) fetch their source once and build an id→label map. The result is a
 * lookup keyed by field name: `{ label, resolve(value) }`.
 */
function useEnvelopeLabelMaps(envelopeFields: PluginConfigEnvelopeField[]) {
  const endpointFields = envelopeFields.filter(
    (f) => f.options?.endpoint && !f.options.choices,
  );

  const results = useQueries({
    queries: endpointFields.map((f) => ({
      queryKey: [f.options!.endpoint!],
      enabled: !!f.options!.endpoint,
    })),
  });

  const byField = new Map<
    string,
    { label: string; resolve: (value: unknown) => string }
  >();

  for (const field of envelopeFields) {
    const options = field.options;
    if (!options) continue;

    if (Array.isArray(options.choices)) {
      const map = new Map(options.choices.map((c) => [c.value, c.label]));
      byField.set(field.name, {
        label: field.label,
        // Multi-value fields store a comma-joined string (e.g. "start,continue");
        // single-value fields store one token. Split-map-join handles both since
        // a lone value has no comma.
        resolve: (value) =>
          String(value)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((v) => map.get(v) ?? v)
            .join(", "),
      });
      continue;
    }

    if (options.endpoint) {
      const idx = endpointFields.indexOf(field);
      const rows = (results[idx]?.data as Record<string, unknown>[] | undefined) ?? [];
      const map = new Map(
        rows.map((row) => [
          String(row[options.valueKey!] ?? ""),
          String(row[options.labelKey!] ?? ""),
        ]),
      );
      byField.set(field.name, {
        label: field.label,
        // Handle both single values and multi-value fields (arrays stringify
        // to a comma-joined list, e.g. the dashboard roles array).
        resolve: (value) =>
          String(value)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((v) => map.get(v) || v)
            .join(", "),
      });
    }
  }

  return byField;
}

/**
 * Small info trigger shown beside a plugin's name in the table. Opens a popover
 * with the plugin's manifest description and any declared operations so those
 * details don't have to sit inline in every row.
 */
function PluginInfoPopover({
  plugin,
  configId,
  refreshManifest,
  showDestinationPolicy,
}: {
  plugin: ManifestEntry;
  configId: string;
  refreshManifest: () => Promise<{ data?: ManifestEntry[]; isError: boolean }>;
  showDestinationPolicy: boolean;
}) {
  const [policyLoading, setPolicyLoading] = useState(false);
  const [policyError, setPolicyError] = useState(false);
  const [refreshedPolicy, setRefreshedPolicy] = useState<WcVendorDestinationPolicyView>();

  const handleOpenChange = async (open: boolean) => {
    if (!open || !showDestinationPolicy) return;
    setPolicyLoading(true);
    setPolicyError(false);
    setRefreshedPolicy(undefined);
    try {
      const result = await refreshManifest();
      if (result.isError || !result.data) {
        setPolicyError(true);
      } else {
        setRefreshedPolicy(
          result.data.find((entry) => entry.id === plugin.id)?.effectiveDestinationPolicy,
        );
      }
    } catch {
      setPolicyError(true);
    } finally {
      setPolicyLoading(false);
    }
  };

  return (
    <Popover onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground"
          aria-label={`About ${plugin.name}`}
          data-testid={`button-plugin-info-${configId}`}
        >
          <Info className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-96 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto text-sm"
        data-testid={`popover-plugin-info-${configId}`}
      >
        <p className="font-medium">{plugin.name}</p>
        {plugin.description && (
          <p className="mt-1 text-muted-foreground">{plugin.description}</p>
        )}
        {showDestinationPolicy && (
          <WcVendorDestinationPolicy
            policy={refreshedPolicy}
            loading={policyLoading}
            error={policyError}
          />
        )}
        {plugin.operations && (
          <div className="mt-4 border-t pt-3">
            <p className="mb-2 font-medium">Capabilities</p>
            {plugin.operations.length === 0 ? (
              <p
                className="text-muted-foreground"
                data-testid={`text-no-operations-${configId}`}
              >
                No operations declared.
              </p>
            ) : (
              <ul className="space-y-2">
                {plugin.operations.map((operation) => (
                  <li
                    key={operation.id}
                    className="space-y-1"
                    data-testid={`operation-${configId}-${operation.id}`}
                  >
                    <p>{operation.description}</p>
                    <Badge
                      variant={operation.needsWritableDatabase ? "default" : "secondary"}
                    >
                      {operation.needsWritableDatabase ? (
                        <Database className="mr-1 h-3 w-3" />
                      ) : (
                        <Eye className="mr-1 h-3 w-3" />
                      )}
                      {operation.needsWritableDatabase ? "Writes data" : "Read-only"}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * A clickable table header that toggles sorting for its column. Shows a
 * neutral up/down icon when inactive and the active direction otherwise.
 */
function SortableHead({
  columnId,
  label,
  sort,
  onToggle,
  className,
}: {
  columnId: string;
  label: string;
  sort: { column: string; direction: SortDirection } | null;
  onToggle: (column: string) => void;
  className?: string;
}) {
  const active = sort?.column === columnId;
  const Icon = active ? (sort!.direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <TableHead
      className={className}
      aria-sort={active ? (sort!.direction === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => onToggle(columnId)}
        className="flex items-center gap-1 hover:text-foreground"
        aria-label={`Sort by ${label}`}
        data-testid={`sort-${columnId.replace(":", "-")}`}
      >
        {label}
        <Icon
          className={cn(
            "h-3.5 w-3.5",
            active ? "text-foreground" : "text-muted-foreground/50",
          )}
        />
      </button>
    </TableHead>
  );
}

interface GenericConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: ArrayManifestPluginKind;
  plugin: ManifestEntry;
  refreshManifest: () => Promise<{ data?: ManifestEntry[]; isError: boolean }>;
  showDestinationPolicy: boolean;
  config?: PluginConfigRow | null;
  envelopeFields: PluginConfigEnvelopeField[];
  /**
   * Fields declared by the selected plugin (keyed by plugin id on the server).
   * Rendered alongside the kind's envelope fields and persisted inside `data`.
   */
  pluginFields: PluginConfigEnvelopeField[];
  /**
   * Envelope values locked by an embedding page (e.g. jobType on the job type
   * detail tab). Locked fields are pre-set on create and not editable.
   */
  lockedEnvelope?: Record<string, string>;
  /** Initial state of the Enabled switch on a new configuration. */
  defaultEnabled?: boolean;
  /** Receives the record the server returned after a successful save. */
  onSaved?: (saved: PluginConfigRow) => void;
}

/**
 * Generic add/edit dialog. Base envelope fields (name / enabled / ordering)
 * are plain inputs; the kind's relational (subsidiary) fields are rendered
 * from the adapter-provided `envelopeFields` metadata; the plugin-specific
 * settings (`data`) are rendered by the server-provided JSON Schema via
 * SchemaForm. Nothing here is kind-specific — adding a relational field to a
 * kind is a server-only change.
 */
export function GenericConfigDialog({
  open,
  onOpenChange,
  kind,
  plugin,
  refreshManifest,
  showDestinationPolicy,
  config,
  envelopeFields,
  pluginFields,
  lockedEnvelope = NO_LOCKED_FILTERS,
  defaultEnabled = false,
  onSaved,
}: GenericConfigDialogProps) {
  const { toast } = useToast();
  const isEditMode = !!config;
  const submitBtnRef = useRef<HTMLButtonElement>(null);
  const settingsSchema = plugin.configSchema ?? { type: "object", properties: {} };
  const settingsUiSchema = plugin.uiSchema;

  // Seed all state SYNCHRONOUSLY from the config on first mount (lazy
  // initializers). Seeding only in the effect below is not enough: on the
  // very first open after a page load the dialog mounts with empty settings,
  // the RJSF form instance mounts with that empty formData, and RJSF v6
  // fires a mount-time onChange when merging schema defaults changes the
  // form data. That onChange lands AFTER the seeding effect and clobbers
  // the saved data back to defaults-only — "settings appear cleared on the
  // first edit after a refresh". With lazy seeding, the first form instance
  // already carries the saved data, so its mount-time onChange is harmless.
  const [name, setName] = useState(() => config?.name ?? "");
  const [enabled, setEnabled] = useState(() => config?.enabled ?? defaultEnabled);
  const [ordering, setOrdering] = useState(() => config?.ordering ?? 0);
  const [siriusId, setSiriusId] = useState(() =>
    config?.siriusId === null || config?.siriusId === undefined
      ? ""
      : String(config.siriusId),
  );
  const [settings, setSettings] = useState<Record<string, unknown>>(() =>
    config
      ? sortArrayTableSettings(
          settingsSchema,
          (config.data as Record<string, unknown>) ?? {},
        )
      : {},
  );
  const [envelope, setEnvelope] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      envelopeFields.map((f) => {
        const v = config?.[f.name];
        return [f.name, v === null || v === undefined ? "" : String(v)];
      }),
    ),
  );
  // Per-plugin field values, seeded from / persisted into the config's `data`.
  const [pluginData, setPluginData] = useState<Record<string, string>>(() => {
    const data = (config?.data as Record<string, unknown>) ?? {};
    return Object.fromEntries(
      pluginFields.map((f) => {
        const v = data[f.name];
        return [f.name, v === null || v === undefined ? "" : String(v)];
      }),
    );
  });
  // Bumped after (re)seeding `settings` so the RJSF form remounts and
  // initializes from the seeded values. RJSF v6 does not reliably re-sync
  // custom `ui:field` components when the `formData` prop changes after
  // mount, so seeding state in an effect AFTER the form mounted left saved
  // selections (e.g. staff recipients) invisible on reopen. A key-based
  // remount guarantees the form's initial formData is the saved data.
  const [formSeedKey, setFormSeedKey] = useState(0);
  const [policyLoading, setPolicyLoading] = useState(false);
  const [policyError, setPolicyError] = useState(false);
  const [refreshedPolicy, setRefreshedPolicy] = useState<WcVendorDestinationPolicyView>();
  const refreshManifestRef = useRef(refreshManifest);
  refreshManifestRef.current = refreshManifest;

  useLayoutEffect(() => {
    if (!open || !showDestinationPolicy) return;
    let active = true;
    setPolicyLoading(true);
    setPolicyError(false);
    setRefreshedPolicy(undefined);
    refreshManifestRef.current()
      .then((result) => {
        if (!active) return;
        if (result.isError || !result.data) {
          setPolicyError(true);
          return;
        }
        setRefreshedPolicy(
          result.data.find((entry) => entry.id === plugin.id)?.effectiveDestinationPolicy,
        );
      })
      .catch(() => {
        if (active) setPolicyError(true);
      })
      .finally(() => {
        if (active) setPolicyLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, showDestinationPolicy, plugin.id]);

  // Seeding runs in the render phase (see useModalSeed): the settings form
  // must see the config's values on its FIRST render, or it initializes itself
  // from empty state and keeps that.
  //
  // envelopeFields/pluginFields/lockedEnvelope contribute to the key so a
  // create dialog opened before the kind metadata finishes loading still seeds
  // locked values (and per-field defaults) once the fields arrive.
  const seedKey = [
    config?.id ?? "new",
    plugin.id,
    envelopeFields.map((f) => f.name).join(","),
    pluginFields.map((f) => f.name).join(","),
    Object.entries(lockedEnvelope)
      .map(([k, v]) => `${k}=${v}`)
      .join(","),
  ].join("|");
  useModalSeed(open, seedKey, () => {
    const data = (config?.data as Record<string, unknown>) ?? {};
    if (config) {
      setName(config.name ?? "");
      setEnabled(config.enabled);
      setOrdering(config.ordering ?? 0);
      setSiriusId(
        config.siriusId === null || config.siriusId === undefined
          ? ""
          : String(config.siriusId),
      );
      setSettings(sortArrayTableSettings(settingsSchema, data));
      setEnvelope(
        Object.fromEntries(
          envelopeFields.map((f) => {
            const v = config[f.name] ?? f.defaultValue;
            return [f.name, v === null || v === undefined ? "" : String(v)];
          }),
        ),
      );
      setPluginData(
        Object.fromEntries(
          pluginFields.map((f) => {
            const v = data[f.name];
            return [f.name, v === null || v === undefined ? "" : String(v)];
          }),
        ),
      );
    } else {
      setName("");
      setEnabled(defaultEnabled);
      setOrdering(0);
      setSiriusId("");
      setSettings({});
      // New configs are pre-seeded with any locked envelope values so a
      // config created from an embedded tab belongs to the locking entity.
      setEnvelope(
        Object.fromEntries(
          envelopeFields.map((f) => [f.name, lockedEnvelope[f.name] ?? String(f.defaultValue ?? "")]),
        ),
      );
      setPluginData(Object.fromEntries(pluginFields.map((f) => [f.name, ""])));
    }
    setFormSeedKey((k) => k + 1);
  });

  // Envelope fields the server derives from the plugin's settings on every
  // save (e.g. cron `schedule` for derive-schedule plugins): shown read-only,
  // never required client-side, and omitted from the save payload.
  const derivedFieldNames = new Set(plugin.derivedEnvelopeFields ?? []);

  const handleSubmit = (validSettings: Record<string, unknown>) => {
    // Block save if any required envelope field is empty (client-side mirror of
    // the server-side adapter validation, e.g. charge's required account).
    const missing = envelopeFields.find(
      (f) =>
        f.required && !derivedFieldNames.has(f.name) && !(envelope[f.name] ?? "").trim(),
    );
    if (missing) {
      toast({
        title: "Missing required field",
        description: `${missing.label} is required.`,
        variant: "destructive",
      });
      return;
    }
    // Same client-side mirror for required per-plugin fields (e.g. Stripe's
    // publishable key). The server re-checks these authoritatively.
    const missingPluginField = pluginFields.find(
      (f) => f.required && !(pluginData[f.name] ?? "").trim(),
    );
    if (missingPluginField) {
      toast({
        title: "Missing required field",
        description: `${missingPluginField.label} is required.`,
        variant: "destructive",
      });
      return;
    }
    saveMutation.mutate(validSettings);
  };

  const saveMutation = useMutation({
    mutationFn: async (validSettings: Record<string, unknown>) => {
      // Empty string → null for optional fields; coerce number-typed fields.
      const envelopeBody: Record<string, unknown> = {};
      for (const f of envelopeFields) {
        // Derived fields are computed server-side from the settings; sending
        // a stale value would be ignored anyway, so omit them entirely.
        if (derivedFieldNames.has(f.name)) continue;
        const raw = envelope[f.name] ?? "";
        if (f.multiple && (f.multipleStorage === "array" || f.options?.endpoint)) {
          // Array-backed multi-selects persist as real arrays; endpoint-backed
          // fields retain their historical array behavior. The comma-joined
          // string is UI state only.
          envelopeBody[f.name] = raw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
        } else if (f.type === "boolean") {
          envelopeBody[f.name] = raw === "true";
        } else if (raw === "") {
          envelopeBody[f.name] = null;
        } else if (f.type === "number") {
          envelopeBody[f.name] = Number(raw);
        } else {
          envelopeBody[f.name] = raw;
        }
      }
      // Fold per-plugin field values into `data` (their authoritative store).
      // Trim strings; empty optional fields are dropped so they don't clobber.
      const pluginDataBody: Record<string, unknown> = {};
      for (const f of pluginFields) {
        const raw = (pluginData[f.name] ?? "").trim();
        if (raw === "") continue;
        pluginDataBody[f.name] = f.type === "number" ? Number(raw) : raw;
      }
      const body = {
        pluginId: plugin.id,
        name: name.trim() || null,
        enabled,
        ordering,
        siriusId: siriusId.trim() || null,
        ...envelopeBody,
        data: { ...validSettings, ...pluginDataBody },
      };
      if (isEditMode && config) {
        return apiRequest("PATCH", `${pluginConfigsUrl(kind)}/${config.id}`, body);
      }
      return apiRequest("POST", pluginConfigsUrl(kind), body);
    },
    onSuccess: (saved: PluginConfigRow) => {
      queryClient.invalidateQueries({ queryKey: pluginConfigsQueryKey(kind) });
      // Plugin configs can drive tab visibility (e.g. dispatch-eligibility
      // gates the job Interviews tab) — drop cached tab-access results.
      queryClient.invalidateQueries({ queryKey: ["/api/access/tabs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard-plugins/items"] });
      toast({ title: "Success", description: `Configuration ${isEditMode ? "updated" : "created"}.` });
      onOpenChange(false);
      onSaved?.(saved);
    },
    onError: (error: unknown) => {
      // A rejected save carries the specific reason(s) in `errors` (e.g. an
      // unsupported medium, a bad template token, a schema violation). Render
      // every one — showing only the summary message used to leave the author
      // with a bare "Invalid plugin configuration" and nothing to act on.
      const details = getApiErrorDetails(error);
      const fallback = getApiErrorMessage(
        error,
        `Failed to ${isEditMode ? "update" : "create"} configuration.`,
      );
      toast({
        title: "Error",
        description:
          details.length > 1 ? (
            <ul className="list-disc pl-4 space-y-1" data-testid="save-error-details">
              {details.map((detail, i) => (
                <li key={i}>{detail}</li>
              ))}
            </ul>
          ) : (
            <span data-testid="save-error-details">{details[0] ?? fallback}</span>
          ),
        variant: "destructive",
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col max-h-[85vh] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle data-testid="dialog-title">
            {isEditMode ? "Edit Configuration" : "New Configuration"}
          </DialogTitle>
          <DialogDescription>{plugin.name}</DialogDescription>
        </DialogHeader>

        <div className="py-2 flex-1 min-h-0 overflow-y-auto pr-1 space-y-5">
          {showDestinationPolicy && (
            <WcVendorDestinationPolicy
              policy={refreshedPolicy}
              loading={policyLoading}
              error={policyError}
            />
          )}
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 border rounded-md">
              <div>
                <Label>Enabled</Label>
                <p className="text-sm text-muted-foreground">
                  When enabled, this configuration is active.
                </p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} data-testid="switch-enabled" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Name</Label>
                <Input
                  placeholder="Optional label"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  data-testid="input-name"
                />
              </div>
              <div className="space-y-1">
                <Label>Ordering</Label>
                <Input
                  type="number"
                  value={ordering}
                  onChange={(e) => setOrdering(Number(e.target.value) || 0)}
                  data-testid="input-ordering"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Sirius ID</Label>
              <Input
                placeholder="Optional unique identifier"
                value={siriusId}
                onChange={(e) => setSiriusId(e.target.value)}
                data-testid="input-sirius-id"
              />
              <p className="text-xs text-muted-foreground">
                Optional, unique, stable identifier. Component-owned rows manage
                this automatically — leave blank for manual configs.
              </p>
            </div>

            {envelopeFields.length > 0 && (
              <div className="grid grid-cols-2 gap-4" data-testid="envelope-fields">
                {envelopeFields.map((field) => {
                  const isLocked = field.name in lockedEnvelope;
                  return (
                    <div className="space-y-1" key={field.name}>
                      <Label>
                        {field.label}
                        {field.required && !derivedFieldNames.has(field.name) && (
                          <span className="text-destructive"> *</span>
                        )}
                      </Label>
                      {derivedFieldNames.has(field.name) ? (
                        <div className="space-y-1">
                          <Input
                            value={envelope[field.name] || "(derived on save)"}
                            readOnly
                            disabled
                            data-testid={`input-envelope-${field.name}-derived`}
                          />
                          <p className="text-xs text-muted-foreground">
                            Derived automatically from this plugin's settings below —
                            it updates when you save.
                          </p>
                        </div>
                      ) : field.type === "boolean" ? (
                        <Switch
                          aria-label={field.label}
                          checked={envelope[field.name] === "true"}
                          onCheckedChange={(value) => setEnvelope(prev => ({ ...prev, [field.name]: String(value) }))}
                          disabled={isLocked}
                          data-testid={`input-envelope-${field.name}`}
                        />
                      ) : field.multiple && field.options ? (
                        <EnvelopeCheckboxField
                          field={field}
                          value={envelope[field.name] ?? ""}
                          onChange={(value) =>
                            setEnvelope((prev) => ({ ...prev, [field.name]: value }))
                          }
                        />
                      ) : field.options ? (
                        <EnvelopeSelectField
                          field={field}
                          value={envelope[field.name] ?? ""}
                          onChange={(value) =>
                            setEnvelope((prev) => ({ ...prev, [field.name]: value }))
                          }
                          disabled={isLocked}
                        />
                      ) : (
                        <Input
                          type={field.type === "number" ? "number" : "text"}
                          aria-label={field.label}
                          min={field.minimum}
                          max={field.maximum}
                          step={field.step}
                          placeholder={field.required ? "Required" : "Optional"}
                          value={envelope[field.name] ?? ""}
                          onChange={(e) =>
                            setEnvelope((prev) => ({ ...prev, [field.name]: e.target.value }))
                          }
                          disabled={isLocked || (!!field.enabledWhen && envelope[field.enabledWhen] !== "true")}
                          data-testid={`input-envelope-${field.name}`}
                        />
                      )}
                      {field.description && (
                        <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                          {field.description}
                        </p>
                      )}
                      {field.example && (
                        <code className="block overflow-x-auto rounded-md border bg-muted/50 px-3 py-2 text-xs text-foreground">
                          {field.example}
                        </code>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {pluginFields.length > 0 && (
              <div className="grid grid-cols-2 gap-4" data-testid="plugin-fields">
                {pluginFields.map((field) => (
                  <div className="space-y-1" key={field.name}>
                    <Label>
                      {field.label}
                      {field.required && <span className="text-destructive"> *</span>}
                    </Label>
                    <Input
                      type={field.type === "number" ? "number" : "text"}
                      placeholder={field.required ? "Required" : "Optional"}
                      value={pluginData[field.name] ?? ""}
                      onChange={(e) =>
                        setPluginData((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      data-testid={`input-plugin-field-${field.name}`}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t pt-4">
            <SchemaForm
              key={formSeedKey}
              schema={settingsSchema}
              uiSchema={settingsUiSchema}
              formData={settings}
              formContext={{
                configData: settings,
                // Deep-set one dotted path (e.g. "templates.email.subject")
                // into the live settings — lets the Template Studio edit
                // sibling channel fields from inside a single widget.
                updateConfigData: (path: string, value: unknown) => {
                  setSettings((prev) => {
                    const next: Record<string, unknown> = { ...prev };
                    const parts = path.split(".");
                    let cursor: Record<string, unknown> = next;
                    for (let i = 0; i < parts.length - 1; i++) {
                      const existing = cursor[parts[i]];
                      const copy =
                        existing && typeof existing === "object" && !Array.isArray(existing)
                          ? { ...(existing as Record<string, unknown>) }
                          : {};
                      cursor[parts[i]] = copy;
                      cursor = copy;
                    }
                    cursor[parts[parts.length - 1]] = value;
                    return next;
                  });
                },
              }}
              showErrorList="top"
              onChange={(e: IChangeEvent) => setSettings(e.formData as Record<string, unknown>)}
              onSubmit={(e: IChangeEvent) => handleSubmit(e.formData as Record<string, unknown>)}
            >
              <button ref={submitBtnRef} type="submit" hidden aria-hidden="true" tabIndex={-1} />
            </SchemaForm>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={saveMutation.isPending}
            data-testid="button-cancel"
          >
            Cancel
          </Button>
          <Button
            onClick={() => submitBtnRef.current?.click()}
            disabled={saveMutation.isPending}
            data-testid="button-save-config"
          >
            {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isEditMode ? "Update" : "Create"} Configuration
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Renders a relational envelope field as a dropdown populated from the remote
 * data source declared in the field's `options` metadata. Generic: the endpoint
 * and the value/label keys all come from the adapter metadata, so no field is
 * hardcoded here.
 */
function EnvelopeSelectField({
  field,
  value,
  onChange,
  testIdPrefix = "envelope",
  disabled = false,
}: {
  field: PluginConfigEnvelopeField;
  value: string;
  onChange: (value: string) => void;
  testIdPrefix?: string;
  disabled?: boolean;
}) {
  const options = field.options!;
  const isStatic = Array.isArray(options.choices);
  // Only hit the endpoint when this field is endpoint-backed (static choices
  // need no fetch). queryKey still needs a stable value, so fall back to a
  // dummy key with the query disabled.
  const { data = [], isLoading } = useQuery<Record<string, unknown>[]>({
    queryKey: [options.endpoint ?? `__static__${field.name}`],
    enabled: !isStatic && !!options.endpoint,
  });

  // Normalize both sources to a flat {value,label} list.
  const items: { value: string; label: string }[] = isStatic
    ? options.choices!.map((c) => ({ value: c.value, label: c.label }))
    : data.map((item) => {
        const itemValue = String(item[options.valueKey!] ?? "");
        return { value: itemValue, label: String(item[options.labelKey!] ?? itemValue) };
      });

  // Sentinel for the "clear selection" item — Radix SelectItem forbids an
  // empty-string value, so optional fields use this and map it back to "".
  const NONE = "__none__";

  return (
    <Select
      value={value || undefined}
      onValueChange={(v) => onChange(v === NONE ? "" : v)}
      disabled={disabled}
    >
      <SelectTrigger data-testid={`select-${testIdPrefix}-${field.name}`}>
        <SelectValue placeholder={isLoading ? "Loading…" : "Select…"} />
      </SelectTrigger>
      <SelectContent>
        {!field.required && (
          <SelectItem value={NONE} data-testid={`option-${testIdPrefix}-${field.name}-none`}>
            None
          </SelectItem>
        )}
        {items.map((item) => (
          <SelectItem
            key={item.value}
            value={item.value}
            data-testid={`option-${testIdPrefix}-${field.name}-${item.value}`}
          >
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Renders a multi-select envelope field as a checkbox group. Choices come
 * either from the field's fixed `options.choices` list or from its remote
 * `options.endpoint` (fetched once, mapped via valueKey/labelKey — e.g. the
 * dashboard "Visible to roles" field backed by the roles endpoint). The value
 * is stored as a comma-joined string of selected values (e.g.
 * "start,continue") so it round-trips through the flat envelope state; the
  * save path splits explicitly array-backed fields back into arrays.
 */
function EnvelopeCheckboxField({
  field,
  value,
  onChange,
}: {
  field: PluginConfigEnvelopeField;
  value: string;
  onChange: (value: string) => void;
}) {
  const options = field.options!;
  const isStatic = Array.isArray(options.choices);
  const { data = [], isLoading } = useQuery<Record<string, unknown>[]>({
    queryKey: [options.endpoint ?? `__static__${field.name}`],
    enabled: !isStatic && !!options.endpoint,
  });
  const choices: PluginConfigEnvelopeFieldChoice[] = isStatic
    ? options.choices!
    : data.map((item) => {
        const itemValue = String(item[options.valueKey!] ?? "");
        return {
          value: itemValue,
          label: String(item[options.labelKey!] ?? itemValue),
        };
      });
  const selected = new Set(
    value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

  // A choice the selected plugin can't accept is locked off — but only while
  // it is unselected. A config saved before the plugin's capabilities changed
  // (or written straight through the API) must stay clearable, otherwise the
  // row can never be brought back into a savable state from this form.
  const isLocked = (choice: PluginConfigEnvelopeFieldChoice) =>
    choice.disabled === true && !selected.has(choice.value);

  const toggle = (choiceValue: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) {
      next.add(choiceValue);
    } else {
      next.delete(choiceValue);
    }
    // Preserve the declared choice order when re-joining.
    onChange(
      choices
        .map((c) => c.value)
        .filter((v) => next.has(v))
        .join(","),
    );
  };

  return (
    <div className="space-y-2 pt-1" data-testid={`checkbox-group-envelope-${field.name}`}>
      {!isStatic && isLoading && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}
      {choices.map((choice) => {
        const locked = isLocked(choice);
        return (
          <div key={choice.value} className="flex items-center gap-2">
            <Checkbox
              id={`envelope-${field.name}-${choice.value}`}
              checked={selected.has(choice.value)}
              disabled={locked}
              onCheckedChange={(checked) => toggle(choice.value, checked === true)}
              data-testid={`checkbox-envelope-${field.name}-${choice.value}`}
            />
            <Label
              htmlFor={`envelope-${field.name}-${choice.value}`}
              className={
                locked
                  ? "font-normal text-muted-foreground"
                  : "font-normal cursor-pointer"
              }
            >
              {choice.label}
            </Label>
            {locked && (
              <span
                className="text-xs text-muted-foreground"
                data-testid={`unavailable-envelope-${field.name}-${choice.value}`}
              >
                — {choice.disabledReason ?? "Not available for this plugin"}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
