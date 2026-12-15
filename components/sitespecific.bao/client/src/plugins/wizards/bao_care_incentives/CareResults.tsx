import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ExternalLink } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useWorkerEntityDisplay } from "@/privacy/PersonalDisplay";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

interface ResultRow {
  row: number;
  identifier: string;
  serviceDate: string;
  workerId: string | null;
  candidates: Array<{ id: string; label: string }>;
  status: string;
  reason: string;
  entryId?: string | null;
  noteId?: string | null;
}
interface ResultsData {
  rows: ResultRow[];
  setup: { accountId: string; accountName: string; rate: number };
}

function category(status: string) {
  const value = status.toLowerCase();
  if (value.includes("duplicate")) return "duplicate";
  if (value.includes("fail") || value.includes("error")) return "failed";
  if (value.includes("credit") || value === "eligible" || value === "matched" || value === "success") return "credited";
  return "skipped";
}

export function CareResults({ wizardId, step }: WizardStepComponentProps) {
  const displayWorker = useWorkerEntityDisplay();
  const { data, isLoading, isError, error, refetch } = useQuery<ResultsData>({
    queryKey: ["/api/wizards", wizardId, "dispatch", step.id, "data"],
  });

  if (isLoading) return <Card><CardHeader><div className="h-5 w-48 animate-pulse rounded bg-muted" /></CardHeader><CardContent className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded bg-muted/70" />)}</CardContent></Card>;
  if (isError || !data) return <Card><CardContent className="py-8"><Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Results unavailable</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{error instanceof Error ? error.message : "Care incentive results could not be loaded."}</span><Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button></AlertDescription></Alert></CardContent></Card>;

  const counts = data.rows.reduce<Record<string, number>>((acc, row) => {
    const key = category(row.status);
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, { credited: 0, skipped: 0, duplicate: 0, failed: 0 });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{step.name}</CardTitle>
        <CardDescription>Final disposition for every appointment row. Credits are ledger entries, not payments.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="flex flex-col gap-4 rounded-md border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Configured account</p><p className="mt-1 font-medium">{data.setup.accountName}</p><p className="text-sm text-muted-foreground">Account {data.setup.accountId} · ${Number(data.setup.rate).toFixed(2)} per eligible appointment</p></div>
          <a href={`/ledger/accounts/${encodeURIComponent(data.setup.accountId)}/participants?workersNonzero=1`} className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent">
            <ExternalLink className="h-4 w-4" />Workers with nonzero balances
          </a>
        </section>
        <Alert><AlertCircle className="h-4 w-4" /><AlertTitle>Ledger credits are not payments</AlertTitle><AlertDescription>Credits and internal notes are recorded for eligible appointments. No payment is initiated by this import.</AlertDescription></Alert>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Result totals">
          {(["credited", "skipped", "duplicate", "failed"] as const).map((kind) => <div key={kind} className="rounded-md border p-4">
            <p className="text-sm capitalize text-muted-foreground">{kind}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{counts[kind].toLocaleString()}</p>
          </div>)}
        </section>

        {!!counts.failed && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Some rows failed</AlertTitle><AlertDescription>Review each failure reason below. Successful credits remain visible in this result set.</AlertDescription></Alert>}

        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="font-semibold">All row outcomes</h3><p className="text-sm text-muted-foreground">Credited, skipped, duplicate, and failed rows are all included.</p></div><span className="text-sm text-muted-foreground">{data.rows.length.toLocaleString()} rows</span></div>
          {!data.rows.length ? <div className="rounded-md border border-dashed px-4 py-8 text-center"><p className="font-medium">No result rows</p><p className="mt-1 text-sm text-muted-foreground">There are no appointment outcomes to show.</p></div> : <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-muted/50"><tr>{["Row", "Identifier", "Service date", "Worker", "Status", "Reason", "Ledger entry", "Internal note"].map((heading) => <th key={heading} className="px-3 py-3 font-medium text-muted-foreground">{heading}</th>)}</tr></thead>
              <tbody className="divide-y">{data.rows.map((row) => {
                const label = row.candidates.find((candidate) => candidate.id === row.workerId)?.label;
                return <tr key={`${row.row}-${row.identifier}`} className="align-top">
                  <td className="px-3 py-3 font-mono tabular-nums">{row.row}</td>
                  <td className="px-3 py-3 font-mono">{row.identifier || "—"}</td>
                  <td className="px-3 py-3">{row.serviceDate || "—"}</td>
                  <td className="px-3 py-3">{row.workerId ? <>{displayWorker("worker", label, row.workerId)} <span className="font-mono text-xs text-muted-foreground">({row.workerId})</span></> : "—"}</td>
                  <td className="px-3 py-3 font-medium">{row.status || "—"}</td>
                  <td className="max-w-sm px-3 py-3 text-muted-foreground">{row.reason || "—"}</td>
                  <td className="px-3 py-3 font-mono text-xs">{row.entryId || "—"}</td>
                  <td className="px-3 py-3 font-mono text-xs">{row.noteId || "—"}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
        </section>
      </CardContent>
    </Card>
  );
}
