import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { ArrowLeftRight, CheckCircle2, GitMerge, Loader2, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { apiRequest, getApiErrorMessage, queryClient } from "@/lib/queryClient";
import {
  BalancesTable,
  DropsList,
  MessageList,
  MovesTable,
  Section,
  WorkerSummaryCard,
} from "../components/workers/merge/merge-sections";
import { BlockersSection } from "../components/workers/merge/merge-blockers";
import type {
  WorkerMergeCompare,
  WorkerMergePreview,
  WorkerMergeResult,
} from "../../../shared/worker-merge";

type Step = "pick" | "preview" | "confirm" | "results";
const STEPS: Array<{ id: Step; label: string }> = [
  { id: "pick", label: "1. Pick workers" },
  { id: "preview", label: "2. Preview" },
  { id: "confirm", label: "3. Confirm" },
  { id: "results", label: "4. Results" },
];

interface SearchHit { id: string; siriusId: string | null; name: string | null; birthDate: string | null }

function WorkerPicker({ label, value, onChange, exclude, testId }: {
  label: string; value: string | null; onChange: (id: string | null) => void; exclude: string | null; testId: string;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const { data: hits = [], isFetching } = useQuery<SearchHit[]>({
    queryKey: ["/api/worker-merge/search", term],
    queryFn: () => apiRequest("GET", `/api/worker-merge/search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
  });
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, Sirius ID or full SSN" data-testid={`input-search-${testId}`} />
        <Button type="submit" variant="outline" data-testid={`button-search-${testId}`}>
          {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        </Button>
      </form>
      {term.length >= 2 && !isFetching && (
        <div className="border rounded-md divide-y max-h-56 overflow-auto">
          {hits.filter((h) => h.id !== exclude).length === 0 && <div className="p-2 text-sm text-muted-foreground">No workers found.</div>}
          {hits.filter((h) => h.id !== exclude).map((h) => (
            <button
              key={h.id}
              type="button"
              className={`w-full text-left p-2 text-sm hover:bg-muted ${value === h.id ? "bg-muted font-medium" : ""}`}
              onClick={() => onChange(h.id)}
              data-testid={`option-${testId}-${h.id}`}
            >
              {h.name ?? h.id} <span className="text-muted-foreground">— Sirius ID {h.siriusId ?? "none"}{h.birthDate ? `, born ${h.birthDate}` : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function WorkerMergePage() {
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const [step, setStep] = useState<Step>("pick");
  const [a, setA] = useState<string | null>(params.get("keep"));
  const [b, setB] = useState<string | null>(params.get("remove"));
  const [keepId, setKeepId] = useState<string | null>(params.get("keep") && params.get("remove") ? params.get("keep") : null);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<WorkerMergeResult | null>(null);

  const compare = useQuery<WorkerMergeCompare>({
    queryKey: ["/api/worker-merge/compare", a, b],
    queryFn: () => apiRequest("GET", `/api/worker-merge/compare?a=${encodeURIComponent(a!)}&b=${encodeURIComponent(b!)}`),
    enabled: !!a && !!b && a !== b,
  });
  useEffect(() => {
    // Default keep = more hours history, unless the URL preselected the pair.
    if (compare.data && (!keepId || ![a, b].includes(keepId))) setKeepId(compare.data.suggestedKeepId);
  }, [compare.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const removeId = keepId ? (keepId === a ? b : a) : null;

  const preview = useMutation<WorkerMergePreview>({
    mutationFn: () => apiRequest("POST", "/api/worker-merge/preview", { keepId, removeId }),
  });
  const run = useMutation<WorkerMergeResult>({
    mutationFn: () => apiRequest("POST", "/api/worker-merge/run", {
      keepId, removeId, note, fingerprint: preview.data?.fingerprint,
    }),
    onSuccess: (data) => {
      setResult(data);
      setStep("results");
      queryClient.invalidateQueries({ queryKey: ["/api/workers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/worker-duplicates/pairs"] });
    },
  });

  const goPreview = () => { preview.reset(); preview.mutate(); setStep("preview"); };
  const refreshPreview = () => { preview.mutate(); };
  const p = preview.data;
  const workers = compare.data?.workers ?? [];
  const keepSummary = workers.find((w) => w.id === keepId);
  const removeSummary = workers.find((w) => w.id === removeId);

  return (
    <div className="bg-background text-foreground min-h-screen">
      <PageHeader
        title="Merge duplicate workers"
        icon={<GitMerge className="text-primary-foreground" size={16} />}
        backLink={{ href: keepId ? `/workers/${keepId}` : "/workers", label: "Back to worker" }}
      />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <ol className="flex flex-wrap gap-2 text-sm" data-testid="merge-steps">
          {STEPS.map((s) => (
            <li key={s.id} className={`px-3 py-1 rounded-full border ${step === s.id ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{s.label}</li>
          ))}
        </ol>

        {step === "pick" && (
          <div className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              <WorkerPicker label="First worker" value={a} onChange={setA} exclude={b} testId="a" />
              <WorkerPicker label="Second worker" value={b} onChange={setB} exclude={a} testId="b" />
            </div>
            {compare.isError && <Alert variant="destructive"><AlertDescription>{getApiErrorMessage(compare.error, "Could not load the workers.")}</AlertDescription></Alert>}
            {compare.isLoading && a && b && <Loader2 className="h-5 w-5 animate-spin" />}
            {compare.data && (
              <div className="grid md:grid-cols-2 gap-6">
                {workers.map((w) => (
                  <WorkerSummaryCard
                    key={w.id}
                    worker={w}
                    role={w.id === keepId ? "Keep this record" : "Duplicate — will be removed"}
                    sameSsn={compare.data.sameSsn}
                    footer={w.id !== keepId ? (
                      <Button size="sm" variant="outline" onClick={() => setKeepId(w.id)} data-testid={`button-keep-${w.id}`}>
                        <ArrowLeftRight className="h-4 w-4 mr-1" /> Keep this one instead
                      </Button>
                    ) : undefined}
                  />
                ))}
              </div>
            )}
            <div className="flex justify-end">
              <Button disabled={!keepId || !removeId || !compare.data} onClick={goPreview} data-testid="button-next-preview">Preview merge</Button>
            </div>
          </div>
        )}

        {step === "preview" && (
          <div className="space-y-4">
            {preview.isPending && <div className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Checking every record…</div>}
            {preview.isError && (
              <Alert variant="destructive" data-testid="alert-preview-error">
                <AlertTitle>The preview could not be built</AlertTitle>
                <AlertDescription>{getApiErrorMessage(preview.error, "Preview failed.")}</AlertDescription>
              </Alert>
            )}
            {p && (
              <>
                <p className="text-sm">
                  Keep <strong>{p.keep.name}</strong> (Sirius ID {p.keep.siriusId ?? "none"}) and remove <strong>{p.remove.name}</strong> (Sirius ID {p.remove.siriusId ?? "none"}).
                </p>
                <BlockersSection
                  blocks={p.blocks}
                  keep={p.keep}
                  remove={p.remove}
                  refreshing={preview.isPending}
                  onResolved={refreshPreview}
                  testId="section-blocks"
                />
                <MessageList title="Please review" items={p.warnings} tone="warning" testId="section-warnings" />
                <MessageList title="What else will happen" items={p.notices} testId="section-notices" />
                <MovesTable moves={p.moves} keptName={p.keep.name} testId="section-moves" />
                <DropsList drops={p.drops} testId="section-drops" />
                <BalancesTable title="Balances right now" balances={p.balances} testId="section-balances" />
                <MessageList title="Still to do by hand" items={p.manual} testId="section-manual" />
              </>
            )}
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep("pick")}>Back</Button>
              <div className="flex gap-2">
                <Button variant="outline" onClick={refreshPreview} disabled={preview.isPending}>Refresh preview</Button>
                <Button disabled={!p?.canMerge || preview.isPending} onClick={() => setStep("confirm")} data-testid="button-next-confirm">Merge…</Button>
              </div>
            </div>
          </div>
        )}

        {step === "confirm" && p && (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <Alert variant="destructive">
                <AlertTitle>This cannot be undone</AlertTitle>
                <AlertDescription>
                  {p.remove.name} (Sirius ID {p.remove.siriusId ?? "none"}) will be removed and everything listed in the preview moves to {p.keep.name}.
                  The ledger is not changed. If anything changed since the preview, nothing is merged and you will be asked to review again.
                </AlertDescription>
              </Alert>
              <div className="space-y-2">
                <Label htmlFor="merge-note">Reason (required — saved in the note on {p.keep.name})</Label>
                <Textarea id="merge-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-testid="input-merge-reason" />
              </div>
              {run.isError && (
                <Alert variant="destructive" data-testid="alert-run-error">
                  <AlertTitle>Nothing was merged</AlertTitle>
                  <AlertDescription>{getApiErrorMessage(run.error, "The merge failed.")}</AlertDescription>
                </Alert>
              )}
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => { run.reset(); setStep("preview"); }}>Back to preview</Button>
                {run.isError
                  ? <Button variant="outline" onClick={() => { run.reset(); goPreview(); }}>Review new preview</Button>
                  : <Button variant="destructive" disabled={!note.trim() || run.isPending} onClick={() => run.mutate()} data-testid="button-run-merge">
                      {run.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <GitMerge className="h-4 w-4 mr-2" />}
                      Merge
                    </Button>}
              </div>
            </CardContent>
          </Card>
        )}

        {step === "results" && result && (
          <div className="space-y-4">
            <Alert data-testid="alert-merge-done">
              <CheckCircle2 className="h-4 w-4" />
              <AlertTitle>Merged {result.removedName} into {result.keptName}</AlertTitle>
              <AlertDescription>
                <Link href={`/workers/${result.keepId}`} className="underline">Open {result.keptName}</Link>
              </AlertDescription>
            </Alert>
            <Section title="Facts" testId="section-facts">
              <dl className="grid grid-cols-[12rem_1fr] gap-y-1 text-sm">
                <dt className="text-muted-foreground">Removed worker</dt><dd>{result.removedName} (Sirius ID {result.removedSiriusId ?? "none"})</dd>
                <dt className="text-muted-foreground">Merged by</dt><dd>{result.mergedBy}</dd>
                <dt className="text-muted-foreground">When</dt><dd>{new Date(result.mergedAt).toLocaleString()}</dd>
                <dt className="text-muted-foreground">Reason</dt><dd>{result.note}</dd>
                <dt className="text-muted-foreground">Contact record</dt><dd>{result.contactDeleted ? "Removed" : "Kept (still in use)"}</dd>
                <dt className="text-muted-foreground">S1 mappings updated</dt><dd>{result.idMapRows}</dd>
              </dl>
            </Section>
            <BalancesTable
              title={`Charges check: ${result.ledger.unchanged ? "no ledger changes" : "LEDGER CHANGED"} (${result.ledger.ledgerRowsBefore} entries before, ${result.ledger.ledgerRowsAfter} after)`}
              balances={result.ledger.balancesAfter}
              compareTo={result.ledger.balancesBefore}
              testId="section-ledger"
            />
            <MovesTable moves={result.moves} keptName={result.keptName} testId="section-result-moves" />
            <DropsList drops={result.drops} testId="section-result-drops" />
            <MessageList title="Other changes" items={result.notices} testId="section-result-notices" />
            <MessageList title="Still to do by hand" items={[...result.manual, ...result.warnings]} testId="section-result-manual" />
            <Collapsible>
              <CollapsibleTrigger asChild><Button variant="ghost" size="sm">Technical log</Button></CollapsibleTrigger>
              <CollapsibleContent>
                <pre className="text-xs bg-muted p-3 rounded-md overflow-auto">{result.log.join("\n")}</pre>
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}
      </main>
    </div>
  );
}
