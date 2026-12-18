import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitMerge,
  Loader2,
  Search,
  ShieldCheck,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PersonalText } from "@/privacy/MaskMode";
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
  { id: "pick", label: "1. Compare & choose keeper" },
  { id: "preview", label: "2. Review impact" },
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
        <div className="border rounded-md divide-y max-h-56 overflow-auto bg-background">
          {hits.filter((h) => h.id !== exclude).length === 0 && <div className="p-2 text-sm text-muted-foreground">No workers found.</div>}
          {hits.filter((h) => h.id !== exclude).map((h) => (
            <button
              key={h.id}
              type="button"
              className={`w-full text-left p-2 text-sm hover:bg-muted ${value === h.id ? "bg-muted font-medium" : ""}`}
              onClick={() => onChange(h.id)}
              data-testid={`option-${testId}-${h.id}`}
            >
              {h.name ? <PersonalText kind="name">{h.name}</PersonalText> : h.id}{" "}
              <span className="text-muted-foreground">
                — Sirius ID {h.siriusId ? <PersonalText kind="identifier">{h.siriusId}</PersonalText> : "none"}
                {h.birthDate ? <>, born <PersonalText kind="dob">{h.birthDate}</PersonalText></> : ""}
              </span>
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
  const preselected = Boolean(params.get("keep") && params.get("remove"));
  const [step, setStep] = useState<Step>("pick");
  const [a, setA] = useState<string | null>(params.get("keep"));
  const [b, setB] = useState<string | null>(params.get("remove"));
  const [keepId, setKeepId] = useState<string | null>(preselected ? params.get("keep") : null);
  const [showPickers, setShowPickers] = useState(!preselected);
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
  const swapKeep = () => {
    if (removeId) setKeepId(removeId);
  };

  const p = preview.data;
  const workers = compare.data?.workers ?? [];
  const keepSummary = workers.find((w) => w.id === keepId);
  const removeSummary = workers.find((w) => w.id === removeId);
  const orderedWorkers = keepSummary && removeSummary ? [keepSummary, removeSummary] : workers;
  const totalMoving = p ? p.moves.reduce((n, m) => n + m.count, 0) : 0;

  return (
    <div className="bg-background text-foreground min-h-screen">
      <PageHeader
        title="Merge duplicate workers"
        icon={<GitMerge className="text-primary-foreground" size={16} />}
        backLink={{ href: "/workers/possible-duplicates", label: "Possible Duplicates" }}
      />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        <ol className="flex flex-wrap gap-2 text-xs" data-testid="merge-steps">
          {STEPS.map((s) => (
            <li
              key={s.id}
              className={`px-3 py-1 rounded-full border font-medium ${
                step === s.id
                  ? "bg-foreground text-background border-foreground"
                  : "bg-background text-muted-foreground border-border"
              }`}
            >
              {s.label}
            </li>
          ))}
        </ol>

        {step === "pick" && (
          <div className="space-y-5">
            {compare.isError && (
              <Alert variant="destructive">
                <AlertDescription>{getApiErrorMessage(compare.error, "Could not load the workers.")}</AlertDescription>
              </Alert>
            )}

            {compare.isLoading && a && b && (
              <Card>
                <CardContent className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading worker comparison…
                </CardContent>
              </Card>
            )}

            {compare.data && keepSummary && removeSummary && (
              <>
                <Card>
                  <CardContent className="p-4 flex items-center justify-between gap-4 flex-wrap">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold">
                        Keep{" "}
                        <span className="text-emerald-700 dark:text-emerald-300">
                          <PersonalText kind="name">{keepSummary.name}</PersonalText>
                        </span>{" "}
                        and remove{" "}
                        <span className="text-destructive">
                          <PersonalText kind="name">{removeSummary.name}</PersonalText>
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        The kept worker retains all history; hours, wizards, and logs from the duplicate move over with zero ledger changes.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={swapKeep}
                        data-testid={`button-keep-${removeSummary.id}`}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5 mr-1.5" /> Swap Keep ↔ Remove
                      </Button>
                      <Button
                        size="sm"
                        disabled={!keepId || !removeId || !compare.data}
                        onClick={goPreview}
                        data-testid="button-next-preview"
                      >
                        Preview merge impact <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <div className="grid md:grid-cols-2 gap-4">
                  {orderedWorkers.map((w) => {
                    const isKeep = w.id === keepId;
                    const recommended = w.id === compare.data?.suggestedKeepId;
                    return (
                      <WorkerSummaryCard
                        key={w.id}
                        worker={w}
                        variant={isKeep ? "keep" : "remove"}
                        role={isKeep ? "Keep this record" : "Duplicate — will be removed"}
                        recommended={isKeep && recommended}
                        sameSsn={compare.data?.sameSsn}
                      />
                    );
                  })}
                </div>
              </>
            )}

            <Card>
              <button
                type="button"
                onClick={() => setShowPickers((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-muted-foreground hover:bg-muted/40 rounded-xl"
                data-testid="toggle-worker-pickers"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Search className="h-3.5 w-3.5" />
                  {compare.data ? "Change selected workers" : "Select two workers to merge"}
                </span>
                {showPickers ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showPickers && (
                <CardContent className="border-t pt-4">
                  <div className="grid md:grid-cols-2 gap-6">
                    <WorkerPicker label="First worker" value={a} onChange={setA} exclude={b} testId="a" />
                    <WorkerPicker label="Second worker" value={b} onChange={setB} exclude={a} testId="b" />
                  </div>
                </CardContent>
              )}
            </Card>

            {!compare.data && (
              <div className="flex justify-end">
                <Button disabled={!keepId || !removeId || !compare.data} onClick={goPreview} data-testid="button-next-preview">
                  Preview merge impact <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                </Button>
              </div>
            )}
          </div>
        )}

        {step === "preview" && (
          <div className="space-y-4">
            {preview.isPending && (
              <Card>
                <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Checking every record…
                </CardContent>
              </Card>
            )}
            {preview.isError && (
              <Alert variant="destructive" data-testid="alert-preview-error">
                <AlertTitle>The preview could not be built</AlertTitle>
                <AlertDescription>{getApiErrorMessage(preview.error, "Preview failed.")}</AlertDescription>
              </Alert>
            )}
            {p && (
              <>
                <Card>
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {p.blocks.length > 0 ? (
                            <Badge variant="destructive">
                              {p.blocks.length} {p.blocks.length === 1 ? "blocker" : "blockers"} must be resolved
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white">Ready to merge</Badge>
                          )}
                          <Badge variant="outline" className="font-normal gap-1">
                            <ShieldCheck className="h-3 w-3 text-emerald-600" /> Ledger unchanged
                          </Badge>
                        </div>
                        <p className="text-sm pt-0.5">
                          Merging{" "}
                          <strong><PersonalText kind="name">{p.remove.name}</PersonalText></strong> (Sirius ID{" "}
                          {p.remove.siriusId ? <PersonalText kind="identifier">{p.remove.siriusId}</PersonalText> : "none"}) into{" "}
                          <strong><PersonalText kind="name">{p.keep.name}</PersonalText></strong> (Sirius ID{" "}
                          {p.keep.siriusId ? <PersonalText kind="identifier">{p.keep.siriusId}</PersonalText> : "none"}).
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => setStep("pick")}>Back</Button>
                        <Button size="sm" variant="outline" onClick={refreshPreview} disabled={preview.isPending}>
                          Refresh preview
                        </Button>
                        <Button
                          size="sm"
                          disabled={!p.canMerge || preview.isPending}
                          onClick={() => setStep("confirm")}
                          data-testid="button-next-confirm"
                        >
                          <GitMerge className="h-3.5 w-3.5 mr-1.5" /> Continue to confirm
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
                      <div className="rounded-lg border bg-muted/25 px-3 py-2">
                        <span className="text-muted-foreground">Blockers</span>
                        <p className={`text-sm font-semibold mt-0.5 ${p.blocks.length > 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-300"}`}>
                          {p.blocks.length}
                        </p>
                      </div>
                      <div className="rounded-lg border bg-muted/25 px-3 py-2">
                        <span className="text-muted-foreground">Records moving</span>
                        <p className="text-sm font-semibold mt-0.5">{totalMoving} {totalMoving === 1 ? "record" : "records"}</p>
                      </div>
                      <div className="rounded-lg border bg-muted/25 px-3 py-2">
                        <span className="text-muted-foreground">Duplicates dropped</span>
                        <p className="text-sm font-semibold mt-0.5">{p.drops.length} {p.drops.length === 1 ? "row" : "rows"}</p>
                      </div>
                      <div className="rounded-lg border bg-muted/25 px-3 py-2">
                        <span className="text-muted-foreground">Warnings</span>
                        <p className="text-sm font-semibold mt-0.5">{p.warnings.length} {p.warnings.length === 1 ? "note" : "notes"}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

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
            {!p && (
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep("pick")}>Back</Button>
                <Button variant="outline" onClick={refreshPreview} disabled={preview.isPending}>Refresh preview</Button>
              </div>
            )}
          </div>
        )}

        {step === "confirm" && p && (
          <Card className="border-l-4 border-l-destructive">
            <CardContent className="pt-6 space-y-4">
              <Alert variant="destructive">
                <AlertTitle>This cannot be undone</AlertTitle>
                <AlertDescription>
                  <PersonalText kind="name">{p.remove.name}</PersonalText> (Sirius ID{" "}
                  {p.remove.siriusId ? <PersonalText kind="identifier">{p.remove.siriusId}</PersonalText> : "none"}) will be removed and everything listed in the preview moves to{" "}
                  <PersonalText kind="name">{p.keep.name}</PersonalText>. The ledger is not changed. If anything changed since the preview, nothing is merged and you will be asked to review again.
                </AlertDescription>
              </Alert>
              <div className="space-y-2">
                <Label htmlFor="merge-note">
                  Reason (required — saved in the note on <PersonalText kind="name">{p.keep.name}</PersonalText>)
                </Label>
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
              <AlertTitle>
                Merged <PersonalText kind="name">{result.removedName}</PersonalText> into <PersonalText kind="name">{result.keptName}</PersonalText>
              </AlertTitle>
              <AlertDescription>
                <Link href={`/workers/${result.keepId}`} className="underline">
                  Open <PersonalText kind="name">{result.keptName}</PersonalText>
                </Link>
              </AlertDescription>
            </Alert>
            <Section title="Facts" testId="section-facts">
              <dl className="grid grid-cols-[12rem_1fr] gap-y-1 text-sm">
                <dt className="text-muted-foreground">Removed worker</dt>
                <dd>
                  <PersonalText kind="name">{result.removedName}</PersonalText> (Sirius ID{" "}
                  {result.removedSiriusId ? <PersonalText kind="identifier">{result.removedSiriusId}</PersonalText> : "none"})
                </dd>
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
