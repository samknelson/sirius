import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { HelpCircle, Plus, Loader2, Trash2, Pencil, X, Search, AlertTriangle } from "lucide-react";
import type { Help } from "@shared/schema";
import {
  HELP_AUDIENCE_LABELS,
  HELP_AUDIENCE_PRECEDENCE,
  type HelpAudience,
  type HelpResolutionPreview,
} from "@shared/help";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { SimpleHtmlEditor } from "@/components/ui/simple-html-editor";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";

interface HelpFormState {
  paths: string[];
  summary: string;
  details: string;
}

const emptyForm: HelpFormState = { paths: [""], summary: "", details: "" };

/** Strip HTML tags so the content filter matches visible text, not markup. */
function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ");
}

type HelpWithSource = Help & {
  source?: "system" | "config";
  audiences?: HelpAudience[];
  wizardTypes?: string[];
  wizardFallback?: boolean;
};

const CANDIDATE_STATUS_LABEL: Record<string, string> = {
  selected: "Selected",
  ambiguous_tie: "Ambiguous tie",
  outscoped_audience: "Different audience",
  outscoped_wizard: "Different wizard type",
  lower_priority: "Lower priority",
  fallback_unused: "Fallback unused",
};

export default function HelpsConfigPage() {
  usePageTitle("Help Text");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState<HelpFormState>(emptyForm);
  const [contentFilter, setContentFilter] = useState("");
  const [pathFilter, setPathFilter] = useState("");

  // Read-only resolution preview diagnostic state (separate from listing filters).
  const [previewPath, setPreviewPath] = useState("/wizards/example");
  const [previewAudience, setPreviewAudience] = useState<HelpAudience>("admin");
  const [previewWizardType, setPreviewWizardType] = useState<string>("__none__");
  const [submittedPreview, setSubmittedPreview] = useState<{
    path: string;
    audience: HelpAudience;
    wizardType: string;
  } | null>(null);

  const { data: helpEntries = [], isLoading } = useQuery<HelpWithSource[]>({
    queryKey: ["/api/helps"],
  });

  const knownWizardTypes = useMemo(() => {
    const set = new Set<string>();
    for (const h of helpEntries) {
      for (const t of h.wizardTypes ?? []) set.add(t);
    }
    return [...set].sort();
  }, [helpEntries]);

  const {
    data: previewResult,
    isFetching: previewLoading,
    error: previewError,
  } = useQuery<HelpResolutionPreview>({
    queryKey: ["/api/helps/preview", submittedPreview],
    enabled: submittedPreview !== null,
    queryFn: async () => {
      if (!submittedPreview) throw new Error("No preview requested");
      const params = new URLSearchParams({
        path: submittedPreview.path,
        audience: submittedPreview.audience,
      });
      if (submittedPreview.wizardType && submittedPreview.wizardType !== "__none__") {
        params.set("wizardType", submittedPreview.wizardType);
      }
      const res = await fetch(`/api/helps/preview?${params.toString()}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Preview failed (${res.status})`);
      }
      return res.json();
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/helps"] });
    queryClient.invalidateQueries({ queryKey: ["/api/helps/lookup"] });
    queryClient.invalidateQueries({ queryKey: ["/api/helps/preview"] });
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (help: Help) => {
    setEditingId(help.id);
    setForm({
      paths: help.paths.length > 0 ? [...help.paths] : [""],
      summary: help.summary,
      details: help.details || "",
    });
    setDialogOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: { paths: string[]; summary: string; details: string | null }) =>
      editingId
        ? apiRequest("PUT", `/api/helps/${editingId}`, payload)
        : apiRequest("POST", "/api/helps", payload),
    onSuccess: () => {
      invalidate();
      setDialogOpen(false);
      toast({ title: "Success", description: editingId ? "Help entry updated." : "Help entry created." });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: getApiErrorMessage(error, "Failed to save help entry."),
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => apiRequest("DELETE", `/api/helps/${id}`),
    onSuccess: () => {
      invalidate();
      setDeleteId(null);
      toast({ title: "Success", description: "Help entry deleted." });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: getApiErrorMessage(error, "Failed to delete help entry."),
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    const paths = form.paths.map((p) => p.trim()).filter((p) => p.length > 0);
    if (paths.length === 0) {
      toast({ title: "Validation Error", description: "At least one path pattern is required.", variant: "destructive" });
      return;
    }
    if (!form.summary.trim()) {
      toast({ title: "Validation Error", description: "Summary is required.", variant: "destructive" });
      return;
    }
    saveMutation.mutate({
      paths,
      summary: form.summary.trim(),
      details: form.details.trim() ? form.details : null,
    });
  };

  const handleRunPreview = () => {
    const trimmed = previewPath.trim();
    if (!trimmed.startsWith("/")) {
      toast({
        title: "Validation Error",
        description: "Enter a concrete browser path starting with /.",
        variant: "destructive",
      });
      return;
    }
    setSubmittedPreview({
      path: trimmed,
      audience: previewAudience,
      wizardType: previewWizardType,
    });
  };

  const setPath = (index: number, value: string) => {
    setForm((f) => ({ ...f, paths: f.paths.map((p, i) => (i === index ? value : p)) }));
  };

  const visibleEntries = useMemo(() => {
    const content = contentFilter.trim().toLowerCase();
    const path = pathFilter.trim().toLowerCase();
    const filtered = helpEntries.filter((h) => {
      if (content) {
        const haystack = `${h.summary} ${h.details ? stripHtml(h.details) : ""}`.toLowerCase();
        if (!haystack.includes(content)) return false;
      }
      if (path && !h.paths.some((p) => p.toLowerCase().includes(path))) {
        return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      const pa = a.paths[0]?.toLowerCase();
      const pb = b.paths[0]?.toLowerCase();
      if (pa === undefined && pb === undefined) {
        return a.summary.localeCompare(b.summary, undefined, { sensitivity: "base" });
      }
      if (pa === undefined) return 1;
      if (pb === undefined) return -1;
      return (
        pa.localeCompare(pb) ||
        a.summary.localeCompare(b.summary, undefined, { sensitivity: "base" })
      );
    });
  }, [helpEntries, contentFilter, pathFilter]);

  const deleteTarget = helpEntries.find((h) => h.id === deleteId);
  const wizardTypeOptions = previewResult?.availableWizardTypes?.length
    ? previewResult.availableWizardTypes
    : knownWizardTypes;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-helps-title">
            <HelpCircle className="h-6 w-6" />
            Help Text
          </h1>
          <p className="text-muted-foreground mt-1">
            Each page resolves one audience- and context-aware guide. Compatible local entries appear in the same Help dialog.
          </p>
        </div>
        <Button onClick={openCreate} data-testid="button-add-help">
          <Plus className="h-4 w-4 mr-2" />
          Add Help Entry
        </Button>
      </div>

      <Card data-testid="card-help-resolution-preview">
        <CardHeader>
          <CardTitle>Resolution Preview</CardTitle>
          <CardDescription>
            Inspect which single guide resolves for a concrete path, effective audience, and optional wizard type without accessing real wizard records.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="md:col-span-2 space-y-1.5">
              <Label htmlFor="preview-path">Concrete Path</Label>
              <Input
                id="preview-path"
                value={previewPath}
                onChange={(e) => setPreviewPath(e.target.value)}
                placeholder="/workers/example/ledger/accounts"
                className="font-mono"
                data-testid="input-preview-path"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="preview-audience">Effective Audience</Label>
              <Select
                value={previewAudience}
                onValueChange={(v) => setPreviewAudience(v as HelpAudience)}
              >
                <SelectTrigger id="preview-audience" data-testid="select-preview-audience">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HELP_AUDIENCE_PRECEDENCE.map((aud) => (
                    <SelectItem key={aud} value={aud}>
                      {HELP_AUDIENCE_LABELS[aud]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="preview-wizard-type">Wizard Type (optional)</Label>
              <Select value={previewWizardType} onValueChange={setPreviewWizardType}>
                <SelectTrigger id="preview-wizard-type" data-testid="select-preview-wizard-type">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None (no wizard type)</SelectItem>
                  {wizardTypeOptions.map((wt) => (
                    <SelectItem key={wt} value={wt}>
                      {wt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={handleRunPreview}
              disabled={previewLoading}
              data-testid="button-run-help-preview"
            >
              {previewLoading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Search className="h-4 w-4 mr-2" />
              )}
              Preview Resolution
            </Button>
          </div>

          {previewError && (
            <p className="text-sm text-destructive" data-testid="text-preview-error">
              {(previewError as Error).message}
            </p>
          )}

          {previewResult && (
            <div className="space-y-4 pt-2 border-t border-border" data-testid="container-preview-result">
              <div className="rounded-md border border-border bg-muted/30 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">Result:</span>
                  {previewResult.resolved.ambiguous ? (
                    <Badge variant="destructive" className="gap-1" data-testid="badge-preview-ambiguous">
                      <AlertTriangle className="h-3 w-3" />
                      Ambiguous ownership
                    </Badge>
                  ) : previewResult.resolved.guide ? (
                    <>
                      <Badge variant="default" className="font-mono" data-testid="badge-preview-selected-id">
                        {previewResult.resolved.guide.id}
                      </Badge>
                      <Badge variant="outline">
                        {previewResult.resolved.guide.source === "system" ? "System" : "Local"}
                      </Badge>
                    </>
                  ) : (
                    <Badge variant="secondary" data-testid="badge-preview-none">
                      No guide selected
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground" data-testid="text-preview-reason">
                  {previewResult.resolved.reason}
                </p>
                {previewResult.resolved.guide && (
                  <p className="text-sm text-foreground">
                    <strong>Summary:</strong> {previewResult.resolved.guide.summary}
                  </p>
                )}
              </div>

              {previewResult.localMatches.length > 0 && (
                <div className="space-y-1.5" data-testid="section-preview-local-matches">
                  <h4 className="text-sm font-semibold">
                    Local Organization Procedures ({previewResult.localMatches.length})
                  </h4>
                  <ul className="text-sm space-y-1 list-disc ml-5">
                    {previewResult.localMatches.map((local) => (
                      <li key={local.id}>
                        <span className="font-medium">{local.summary}</span>{" "}
                        <span className="text-muted-foreground font-mono text-xs">
                          ({local.paths.join(", ")})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {previewResult.competing.length > 0 && (
                <div className="space-y-1.5" data-testid="section-preview-competing">
                  <h4 className="text-sm font-semibold">
                    Matching Built-in Candidates ({previewResult.competing.length})
                  </h4>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Entry ID</TableHead>
                        <TableHead>Pattern</TableHead>
                        <TableHead>Audience</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Reason</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {previewResult.competing.map((c) => (
                        <TableRow key={c.id} data-testid={`row-preview-candidate-${c.id}`}>
                          <TableCell className="font-mono text-xs">{c.id}</TableCell>
                          <TableCell className="font-mono text-xs">{c.matchedPattern}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {c.audiences.map((aud) => (
                                <Badge key={aud} variant="outline" className="text-xs">
                                  {HELP_AUDIENCE_LABELS[aud]}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                c.status === "selected"
                                  ? "default"
                                  : c.status === "ambiguous_tie"
                                    ? "destructive"
                                    : "secondary"
                              }
                            >
                              {CANDIDATE_STATUS_LABEL[c.status] ?? c.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{c.explanation}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Help Entries</CardTitle>
          <CardDescription>
            Substring filters below search the inventory table; use Resolution Preview above to test actual page matching.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {helpEntries.length === 0 ? (
            <p className="text-muted-foreground text-sm py-8 text-center" data-testid="text-no-helps">
              No help entries yet. Add one to show help text on a page.
            </p>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2 mb-4">
                <Input
                  value={pathFilter}
                  onChange={(e) => setPathFilter(e.target.value)}
                  placeholder="Filter by path…"
                  className="sm:max-w-xs font-mono"
                  data-testid="input-filter-path"
                />
                <Input
                  value={contentFilter}
                  onChange={(e) => setContentFilter(e.target.value)}
                  placeholder="Filter by content (summary or details)…"
                  className="sm:max-w-sm"
                  data-testid="input-filter-content"
                />
              </div>
              {visibleEntries.length === 0 ? (
                <p className="text-muted-foreground text-sm py-8 text-center" data-testid="text-no-matching-helps">
                  No help entries match the current filters.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Paths</TableHead>
                      <TableHead>Audience / Context</TableHead>
                      <TableHead>Summary</TableHead>
                      <TableHead>Details</TableHead>
                      <TableHead className="w-24 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleEntries.map((help) => (
                      <TableRow key={help.id} data-testid={`row-help-${help.id}`}>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {help.paths.map((p, i) => (
                              <Badge key={i} variant="secondary" className="font-mono text-xs" data-testid={`badge-help-path-${help.id}-${i}`}>
                                {p}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {(help.audiences ?? ["general"]).map((aud) => (
                              <Badge key={aud} variant="outline" className="text-xs">
                                {HELP_AUDIENCE_LABELS[aud] ?? aud}
                              </Badge>
                            ))}
                            {help.wizardTypes?.map((wt) => (
                              <Badge key={wt} variant="secondary" className="font-mono text-xs">
                                {wt}
                              </Badge>
                            ))}
                            {help.wizardFallback && (
                              <Badge variant="secondary" className="text-xs">
                                fallback
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-md" data-testid={`text-help-summary-${help.id}`}>
                          <div className="flex items-center gap-2">
                            <span>{help.summary}</span>
                            {help.source === "system" && (
                              <Badge variant="outline" data-testid={`badge-help-system-${help.id}`}>
                                System
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {help.details ? (
                            <Badge variant="outline">Yes</Badge>
                          ) : (
                            <span className="text-muted-foreground text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {help.source === "system" ? (
                            <span className="text-muted-foreground text-xs" data-testid={`text-help-builtin-${help.id}`}>
                              Built-in
                            </span>
                          ) : (
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openEdit(help)}
                                data-testid={`button-edit-help-${help.id}`}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setDeleteId(help.id)}
                                data-testid={`button-delete-help-${help.id}`}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Help Entry" : "Add Help Entry"}</DialogTitle>
            <DialogDescription>
              Local path patterns use PostgreSQL <code>LIKE</code> matching; <code>%</code> is a wildcard (e.g.{" "}
              <code>/workers/%/hours</code>). Compatible local entries appear under Organization Procedures inside the page&apos;s Help dialog.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Path Patterns</Label>
              {form.paths.map((p, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    value={p}
                    onChange={(e) => setPath(i, e.target.value)}
                    placeholder="/config/example or /workers/%/hours"
                    className="font-mono"
                    data-testid={`input-help-path-${i}`}
                  />
                  {form.paths.length > 1 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setForm((f) => ({ ...f, paths: f.paths.filter((_, j) => j !== i) }))}
                      data-testid={`button-remove-help-path-${i}`}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setForm((f) => ({ ...f, paths: [...f.paths, ""] }))}
                data-testid="button-add-help-path"
              >
                <Plus className="h-4 w-4 mr-1" />
                Add Path
              </Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="help-summary">Summary</Label>
              <Textarea
                id="help-summary"
                value={form.summary}
                onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
                placeholder="Short help text shown inline on the page"
                rows={2}
                data-testid="input-help-summary"
              />
            </div>
            <div className="space-y-2">
              <Label>Details (optional)</Label>
              <SimpleHtmlEditor
                value={form.details}
                onChange={(value) => setForm((f) => ({ ...f, details: value }))}
                placeholder="Longer help content shown in the 'more' dialog"
                minHeight={160}
                data-testid="input-help-details"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} data-testid="button-cancel-help">
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saveMutation.isPending} data-testid="button-save-help">
              {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editingId ? "Save Changes" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Help Entry</DialogTitle>
            <DialogDescription>
              This will permanently remove the help entry{deleteTarget ? ` "${deleteTarget.summary.slice(0, 60)}"` : ""}. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)} data-testid="button-cancel-delete-help">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteId && deleteMutation.mutate(deleteId)}
              disabled={deleteMutation.isPending}
              data-testid="button-confirm-delete-help"
            >
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
