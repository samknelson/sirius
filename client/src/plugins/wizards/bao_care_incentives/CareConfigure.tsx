import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, LockKeyhole } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

interface Source {
  id: string;
  name: string;
}

interface ConfigureData {
  sources: Source[];
  selectedSources: string[];
  locked: boolean;
  setup: { accountId: string; accountName: string; rate: number } | null;
  setupError: string | null;
}

export function CareConfigure({ wizardId, step }: WizardStepComponentProps) {
  const { toast } = useToast();
  const queryKey = ["/api/wizards", wizardId, "dispatch", step.id, "data"];
  const { data, isLoading, isError, error, refetch } = useQuery<ConfigureData>({ queryKey });
  const [selected, setSelected] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!data || hydrated) return;
    setSelected(data.selectedSources ?? []);
    setHydrated(true);
  }, [data, hydrated]);

  const locked = Boolean(data?.locked);
  const submit = useMutation({
    mutationFn: async () =>
      apiRequest("POST", `/api/wizards/${wizardId}/dispatch/${step.id}/submit`, {
        input: { sources: selected },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
      queryClient.invalidateQueries({ queryKey });
      toast({ title: "Sources saved", description: "Care incentive source selection is ready for review." });
    },
    onError: (saveError: Error) =>
      toast({ title: "Could not save sources", description: saveError.message, variant: "destructive" }),
  });

  const toggleSource = (id: string, checked: boolean) => {
    setSelected((current) => checked
      ? current.includes(id) ? current : [...current, id]
      : current.filter((sourceId) => sourceId !== id));
  };

  if (isLoading) return (
    <Card>
      <CardHeader><div className="h-5 w-48 animate-pulse rounded bg-muted" /><div className="h-4 w-72 animate-pulse rounded bg-muted" /></CardHeader>
      <CardContent className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded bg-muted/70" />)}</CardContent>
    </Card>
  );

  if (isError || !data) return (
    <Card><CardContent className="py-8">
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" /><AlertTitle>Configuration unavailable</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          <span>{error instanceof Error ? error.message : "Care incentive configuration could not be loaded."}</span>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
        </AlertDescription>
      </Alert>
    </CardContent></Card>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{step.name}</CardTitle>
        <CardDescription>Select every source this file uses. Matching is performed only against the selected identifier types.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {data.setupError ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Care incentive setup is incomplete</AlertTitle>
            <AlertDescription>{data.setupError}</AlertDescription>
          </Alert>
        ) : data.setup ? (
          <section className="rounded-md border bg-muted/20 p-4" aria-label="Care incentive prerequisites">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Credit destination and rate</p>
            <p className="mt-2 font-medium">{data.setup.accountName}</p>
            <p className="mt-1 text-sm text-muted-foreground">Account {data.setup.accountId} · ${Number(data.setup.rate).toFixed(2)} per eligible appointment</p>
          </section>
        ) : (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" /><AlertTitle>Care incentive setup is missing</AlertTitle>
            <AlertDescription>No destination account or incentive rate is configured. An administrator must complete the care incentive setup before this import can proceed.</AlertDescription>
          </Alert>
        )}

        {locked && <Alert><LockKeyhole className="h-4 w-4" /><AlertTitle>Configuration is locked</AlertTitle><AlertDescription>This import can no longer be changed.</AlertDescription></Alert>}

        <fieldset disabled={locked} className="space-y-3">
          <legend className="mb-3 font-semibold">Worker identifier sources</legend>
          <p className="text-sm text-muted-foreground">Sirius and configured worker ID types are available. Select one or more; unmatched values are skipped.</p>
          {data.sources.length ? data.sources.map((source) => (
            <label key={source.id} className="flex cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors hover:bg-muted/30">
              <Checkbox
                id={`care-source-${source.id}`}
                checked={selected.includes(source.id)}
                onCheckedChange={(checked) => toggleSource(source.id, checked === true)}
                data-testid={`checkbox-care-source-${source.id}`}
              />
              <span className="min-w-0">
                <span className="block font-medium">{source.name}</span>
                <span className="mt-1 block font-mono text-xs text-muted-foreground">{source.id}</span>
              </span>
            </label>
          )) : <div className="rounded-md border border-dashed p-5 text-sm text-muted-foreground">No identifier sources are configured. Ask an administrator to configure Sirius or worker ID types.</div>}
        </fieldset>

        {selected.length > 0 && <Alert><CheckCircle2 className="h-4 w-4" /><AlertTitle>{selected.length} source{selected.length === 1 ? "" : "s"} selected</AlertTitle><AlertDescription>Save to apply this source selection to review.</AlertDescription></Alert>}

        <div className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">At least one source is required. The configured account receives eligible ledger credits.</p>
          <Button onClick={() => submit.mutate()} disabled={locked || !selected.length || Boolean(data.setupError) || !data.setup || submit.isPending} data-testid="button-save-care-configure">
            {submit.isPending ? "Saving…" : "Save sources"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
