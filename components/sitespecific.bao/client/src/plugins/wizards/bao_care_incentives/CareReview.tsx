import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, LockKeyhole } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWorkerEntityDisplay } from "@/privacy/PersonalDisplay";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

interface Candidate { id: string; label: string; }
interface CareRow {
  row: number;
  identifier: string;
  serviceDate: string;
  workerId: string | null;
  candidates: Candidate[];
  status: string;
  reason: string;
}
interface ReviewData {
  rows: CareRow[];
  snapshot: string | null;
  confirmed: boolean;
  locked: boolean;
  setup: { accountId: string; accountName: string; rate: number };
  resolutions: Record<string, string>;
}

const rowKey = (row: CareRow) => String(row.row);
const outcomeTone = (status: string) => {
  const value = status.toLowerCase();
  if (value.includes("credit") || value === "eligible" || value === "matched") return "text-emerald-700 dark:text-emerald-400";
  if (value.includes("duplicate")) return "text-amber-700 dark:text-amber-400";
  if (value.includes("skip") || value.includes("unmatched") || value.includes("unresolved")) return "text-muted-foreground";
  if (value.includes("fail") || value.includes("error") || value.includes("conflict")) return "text-destructive";
  return "text-foreground";
};

export function CareReview({ wizardId, step }: WizardStepComponentProps) {
  const { toast } = useToast();
  const displayWorker = useWorkerEntityDisplay();
  const queryKey = ["/api/wizards", wizardId, "dispatch", step.id, "data"];
  const { data, isLoading, isError, error, refetch } = useQuery<ReviewData>({ queryKey });
  const [resolutions, setResolutions] = useState<Record<string, string>>({});
  const [hydrated, setHydrated] = useState(false);
  const [acceptSubset, setAcceptSubset] = useState(false);

  useEffect(() => {
    if (!data || hydrated) return;
    setResolutions(data.resolutions ?? {});
    setHydrated(true);
  }, [data, hydrated]);

  const saveMutation = useMutation({
    mutationFn: async (confirm: boolean) => apiRequest(
      "POST",
      `/api/wizards/${wizardId}/dispatch/${step.id}/submit`,
      { input: { snapshot: data?.snapshot, resolutions, confirm } },
    ),
    onSuccess: (_result, confirm) => {
      queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
      queryClient.invalidateQueries({ queryKey });
      toast({
        title: confirm ? "Care incentives confirmed" : "Resolutions saved",
        description: confirm
          ? "The confirmed eligible appointments can be processed. No payments are made."
          : "The server reruns validation. Review the refreshed row outcomes before confirming.",
      });
      if (!confirm) setAcceptSubset(false);
    },
    onError: (submitError: Error) => toast({
      title: "Could not submit review",
      description: submitError.message,
      variant: "destructive",
    }),
  });

  if (isLoading) return <Card><CardHeader><div className="h-5 w-48 animate-pulse rounded bg-muted" /></CardHeader><CardContent className="space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded bg-muted/70" />)}</CardContent></Card>;
  if (isError || !data) return <Card><CardContent className="py-8"><Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Review data unavailable</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{error instanceof Error ? error.message : "Care incentive review could not be loaded."}</span><Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button></AlertDescription></Alert></CardContent></Card>;

  const canSubmit = Boolean(data.snapshot && !data.confirmed && !data.locked && !saveMutation.isPending);
  const unresolved = data.rows.filter((row) => row.candidates.length > 1 && !resolutions[rowKey(row)]).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{step.name}</CardTitle>
        <CardDescription>Inspect every appointment and its current outcome. Ambiguous matches must be resolved to a listed candidate; no free-form worker IDs are accepted.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="rounded-md border bg-muted/20 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Credit destination</p>
          <p className="mt-2 font-medium">{data.setup.accountName}</p>
          <p className="mt-1 text-sm text-muted-foreground">Account {data.setup.accountId} · ${Number(data.setup.rate).toFixed(2)} per eligible appointment</p>
        </section>

        {data.confirmed ? <Alert><CheckCircle2 className="h-4 w-4" /><AlertTitle>Review confirmed</AlertTitle><AlertDescription>The resolved eligible subset is confirmed for processing. Confirmation does not create payments.</AlertDescription></Alert>
          : data.locked ? <Alert><LockKeyhole className="h-4 w-4" /><AlertTitle>Review is locked</AlertTitle><AlertDescription>This import is no longer available for changes.</AlertDescription></Alert> : null}

        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>What confirmation does</AlertTitle>
          <AlertDescription>Confirming creates ledger credits for eligible appointments and internal notes. It does not make payments. Unmatched, unresolved, duplicate, or otherwise ineligible rows are skipped. A file containing only duplicates may be confirmed as a zero-write import.</AlertDescription>
        </Alert>

        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div><h3 className="font-semibold">Appointment outcomes</h3><p className="text-sm text-muted-foreground">Every imported row is listed, including rows that will not receive a credit.</p></div>
            <span className="text-sm text-muted-foreground">{data.rows.length.toLocaleString()} rows</span>
          </div>
          {!data.rows.length ? <div className="rounded-md border border-dashed px-4 py-8 text-center"><p className="font-medium">No appointment rows</p><p className="mt-1 text-sm text-muted-foreground">The current review contains no rows to evaluate.</p></div> : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-muted/50"><tr>
                  <th className="px-3 py-3 font-medium text-muted-foreground">File row</th><th className="px-3 py-3 font-medium text-muted-foreground">Identifier</th><th className="px-3 py-3 font-medium text-muted-foreground">Service date</th><th className="px-3 py-3 font-medium text-muted-foreground">Worker match</th><th className="px-3 py-3 font-medium text-muted-foreground">Outcome</th><th className="px-3 py-3 font-medium text-muted-foreground">Reason</th>
                </tr></thead>
                <tbody className="divide-y">{data.rows.map((row) => {
                  const key = rowKey(row);
                  const ambiguous = row.candidates.length > 1;
                  return <tr key={`${key}-${row.identifier}`} className="align-top">
                    <td className="px-3 py-3 font-mono tabular-nums">{row.row}</td>
                    <td className="px-3 py-3 font-mono">{row.identifier || "—"}</td>
                    <td className="px-3 py-3">{row.serviceDate || "—"}</td>
                    <td className="px-3 py-3">
                      {ambiguous && !data.confirmed && !data.locked ? (
                        <Select value={resolutions[key] ?? ""} onValueChange={(value) => setResolutions((current) => ({ ...current, [key]: value }))}>
                          <SelectTrigger aria-label={`Choose worker for row ${row.row}`} className="min-w-64"><SelectValue placeholder="Choose a candidate…" /></SelectTrigger>
                          <SelectContent>{row.candidates.map((candidate) => <SelectItem key={candidate.id} value={candidate.id}>
                            {displayWorker("worker", candidate.label, candidate.id)} <span className="font-mono text-xs text-muted-foreground">· {candidate.id}</span>
                          </SelectItem>)}</SelectContent>
                        </Select>
                      ) : row.workerId ? <span>{displayWorker("worker", row.candidates.find((candidate) => candidate.id === row.workerId)?.label, row.workerId)} <span className="font-mono text-xs text-muted-foreground">({row.workerId})</span></span>
                        : ambiguous ? <span className="text-amber-700 dark:text-amber-400">{resolutions[key] ? "Candidate selected" : "Unresolved conflict"}</span>
                          : <span className="text-muted-foreground">No worker match</span>}
                      {ambiguous && <div className="mt-1 text-xs text-muted-foreground">{row.candidates.length} candidates · select an exact listed Sirius ID/UUID</div>}
                    </td>
                    <td className={`px-3 py-3 font-medium ${outcomeTone(row.status)}`}>{row.status || "—"}</td>
                    <td className="max-w-sm px-3 py-3 text-muted-foreground">{row.reason || "—"}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
          )}
        </section>

        {!data.snapshot && !data.confirmed && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Review snapshot unavailable</AlertTitle><AlertDescription>Reload the review before saving or confirming so the submission matches the outcomes shown.</AlertDescription></Alert>}

        {!data.confirmed && !data.locked && (
          <div className="space-y-4 border-t pt-5">
            <div className="flex items-start gap-3 rounded-md border p-4">
              <Checkbox id="care-confirm-subset" checked={acceptSubset} onCheckedChange={(checked) => setAcceptSubset(checked === true)} />
              <div className="space-y-1">
                <Label htmlFor="care-confirm-subset" className="cursor-pointer font-medium">I reviewed the outcomes and want to confirm the currently resolved eligible subset.</Label>
                <p className="text-sm text-muted-foreground">Ledger credits and internal notes will be created when this import is processed. No payments are made. Unmatched and unresolved rows are skipped; an all-duplicate import can be confirmed with zero writes.</p>
              </div>
            </div>
            {unresolved > 0 && <p className="text-sm text-amber-700 dark:text-amber-400">{unresolved} conflict row{unresolved === 1 ? "" : "s"} remain unresolved and will be skipped unless you select a listed candidate.</p>}
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => saveMutation.mutate(false)} disabled={!canSubmit} data-testid="button-save-care-resolutions">{saveMutation.isPending ? "Saving…" : "Save resolutions & revalidate"}</Button>
              <Button onClick={() => saveMutation.mutate(true)} disabled={!canSubmit || !acceptSubset} data-testid="button-confirm-care-incentives">{saveMutation.isPending ? "Submitting…" : "Confirm resolved subset"}</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
