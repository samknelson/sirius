import { format } from "@/lib/date-format";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { DecisionCard } from "../components/workers/merge/merge-blockers";
import { mergeSteps, type Draft, type Stage, type MergePlan } from "../../../shared/draft";
import type { WorkerMergeCompare } from "../../../shared/worker-merge";
interface SearchHit {
  id: string;
  siriusId: string | null;
  name: string | null;
  birthDate: string | null;
}

function WorkerPicker({
  label,
  value,
  onChange,
  exclude,
  testId,
}: {
  label: string;
  value: string | null;
  onChange: (id: string | null) => void;
  exclude: string | null;
  testId: string;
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
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setTerm(q.trim());
        }}
      >
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Name, Sirius ID or full SSN"
          data-testid={`input-search-${testId}`}
        />
        <Button type="submit" variant="outline" data-testid={`button-search-${testId}`}>
          {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        </Button>
      </form>
      {term.length >= 2 && !isFetching && (
        <div className="border rounded-md divide-y max-h-56 overflow-auto bg-background">
          {hits.filter((h) => h.id !== exclude).length === 0 && (
            <div className="p-2 text-sm text-muted-foreground">No workers found.</div>
          )}
          {hits
            .filter((h) => h.id !== exclude)
            .map((h) => (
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
                  {h.birthDate ? (
                    <>
                      , born <PersonalText kind="dob">{h.birthDate}</PersonalText>
                    </>
                  ) : (
                    ""
                  )}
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
  const [a, setA] = useState<string | null>(params.get("keep"));
  const [b, setB] = useState<string | null>(params.get("remove"));
  const [keepId, setKeepId] = useState<string | null>(preselected ? params.get("keep") : null);
  const [showPickers, setShowPickers] = useState(!preselected);
  const [note, setNote] = useState("");
  const compare = useQuery<WorkerMergeCompare>({
    queryKey: ["/api/worker-merge/compare", a, b],
    queryFn: () =>
      apiRequest("GET", `/api/worker-merge/compare?a=${encodeURIComponent(a!)}&b=${encodeURIComponent(b!)}`),
    enabled: !!a && !!b && a !== b,
  });
  useEffect(() => {
    // Default keep = more hours history, unless the URL preselected the pair.
    if (compare.data && (!keepId || ![a, b].includes(keepId))) setKeepId(compare.data.suggestedKeepId);
  }, [compare.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const removeId = keepId ? (keepId === a ? b : a) : null;
  type RecordRow = { type: string; id: string; date: string; currentStep: Stage; status: string; data: Draft };
  const [row, setRow] = useState<RecordRow>();
  const [p, setPlan] = useState<MergePlan>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const drafts = useQuery<RecordRow[]>({
    queryKey: ["/api/wizards", "worker_merge"],
    queryFn: () => apiRequest("GET", "/api/wizards?type=worker_merge"),
    staleTime: 0,
    gcTime: 0,
  });
  const result = row?.data.receipt;
  const step = result ? "results" : (row?.currentStep ?? "pick");
  const path = (r: RecordRow) => `/api/wizards/${r.id}/dispatch`;
  const active = (plan?: MergePlan) =>
    (Object.keys(mergeSteps) as Stage[]).filter(
      (s) => ["pick", "review", "confirm", "results"].includes(s) || plan?.decisions.some((d) => d.section === s),
    );
  const visible = active(p);
  const unresolved = p ? p.blocks.length + p.decisions.filter((d) => !d.outcome).length : 0;
  const work = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save. Resume the latest draft before continuing."));
    } finally {
      setBusy(false);
      void drafts.refetch();
    }
  };
  const submit = (r: RecordRow, input: object): Promise<RecordRow> =>
    apiRequest("POST", `${path(r)}/${r.currentStep}/submit`, { input: { revision: r.data.revision, ...input } });
  const refresh = async (r: RecordRow) => {
    setRow(r);
    setPlan(undefined);
    const plan = await apiRequest("GET", `${path(r)}/review/data`);
    if (plan.revision !== r.data.revision) throw new Error("Resume the latest revision.");
    setPlan(plan);
    return plan as MergePlan;
  };
  const navigate = async (r: RecordRow, target: Stage) => {
    const order = Object.keys(mergeSteps);
    for (let i = 0; r.currentStep !== target && i < order.length; i++) {
      const direction = order.indexOf(target) > order.indexOf(r.currentStep) ? "next" : "previous";
      const next = await apiRequest("POST", `${path(r)}/navigate`, { direction, expectedStep: r.currentStep });
      if (!next || next.data.revision !== r.data.revision) throw new Error("Resume the latest revision.");
      r = next;
      setRow(r);
    }
    window.scrollTo(0, 0);
  };
  const resume = (id: string) =>
    work(async () => {
      const r: RecordRow = await apiRequest("GET", `/api/wizards/${id}`);
      if (r.type !== "worker_merge") throw new Error("Not a merge draft");
      setNote("");
      setRow(r);
      setPlan(undefined);
      if (r.data.receipt) return;
      setA(r.data.keepId ?? null);
      setB(r.data.removeId ?? null);
      setKeepId(r.data.keepId ?? null);
      setShowPickers(!r.data.keepId);
      if (!r.data.keepId) return;
      const plan = await refresh(r);
      if (!active(plan).includes(r.currentStep) || r.currentStep === "confirm" || r.currentStep === "results")
        await navigate(r, "review");
    });
  const loaded = useRef("");
  useEffect(() => {
    const draft = params.get("draft");
    if (draft && loaded.current !== draft) {
      loaded.current = draft;
      void resume(draft);
    }
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  const goPreview = () =>
    work(async () => {
      setNote("");
      const r = row ?? (await apiRequest("POST", "/api/wizards", { type: "worker_merge" }));
      setRow(r);
      const saved = await submit(r, { keepId, removeId, reset: !!p?.stale });
      const plan = await refresh(saved);
      await navigate(saved, active(plan)[1]);
    });
  const close = () => {
    if (params.has("draft")) history.replaceState(null, "", "/workers/merge");
    setRow(undefined);
    setPlan(undefined);
    setA(null);
    setB(null);
    setKeepId(null);
    setNote("");
    setShowPickers(true);
    setError("");
  };
  const discard = (id: string) =>
    work(async () => {
      await apiRequest("DELETE", `/api/wizards/${id}`);
      if (row?.id === id) close();
    });
  const swapKeep = () => setKeepId(removeId);
  const workers = compare.data?.workers ?? [];
  const keepSummary = workers.find((w) => w.id === keepId);
  const removeSummary = workers.find((w) => w.id === removeId);
  const orderedWorkers = keepSummary && removeSummary ? [keepSummary, removeSummary] : workers;

  return (
    <div className="bg-background text-foreground min-h-screen">
      <PageHeader
        title="Merge duplicate workers"
        icon={<GitMerge className="text-primary-foreground" size={16} />}
        backLink={{ href: "/workers/possible-duplicates", label: "Possible Duplicates" }}
      />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              {error}{" "}
              {row && (
                <Button variant="outline" onClick={() => resume(row.id)}>
                  Reload saved record
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
        {busy && (
          <p role="status" className="flex gap-2 text-sm">
            <Loader2 className="animate-spin h-4 w-4" />
            Checking saved records…
          </p>
        )}
        <fieldset disabled={busy} className="space-y-4 min-w-0">
          {!row && drafts.isError && <Alert variant="destructive">Could not load saved merges.</Alert>}
          {!row && !!drafts.data?.length && (
            <details className="rounded-lg border p-3 text-sm" open>
              <summary className="cursor-pointer font-medium">
                Saved drafts & receipts ({drafts.data.length})
              </summary>
              <div className="max-h-52 overflow-y-auto divide-y">
                {drafts.data.map((r) => (
                  <div className="flex items-center gap-2 py-2 flex-wrap" key={r.id}>
                    <span className="mr-auto">
                      {format(new Date(r.date), "PPp")} · {r.data.keepId?.slice(0, 8)} /{" "}
                      {r.data.removeId?.slice(0, 8)} · {r.data.receipt ? "Completed" : mergeSteps[r.currentStep]}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => resume(r.id)}>
                      {r.data.receipt ? "View receipt" : "Resume"}
                    </Button>
                    {!r.data.receipt && (
                      <Button size="sm" variant="ghost" onClick={() => discard(r.id)}>
                        Discard
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
          {row && (
            <div className="flex items-center flex-wrap gap-2">
              <span className="text-sm mr-auto text-muted-foreground">
                {result ? "Saved receipt" : `Draft saved · Revision ${row.data.revision} · No live changes`}
              </span>
              <Button variant="outline" size="sm" onClick={close}>
                {result ? "Back to merges" : step === "pick" ? "Close saved draft" : "Save & exit"}
              </Button>
              {!result && (
                <Button variant="ghost" size="sm" onClick={() => discard(row.id)}>
                  Discard draft
                </Button>
              )}
            </div>
          )}
          {!result && (
            <ol className="flex flex-wrap gap-2 text-xs" data-testid="merge-steps">
              {visible.map((s, i) => (
                <li
                  key={s}
                  className={`border rounded-full px-3 py-1 ${s === step ? "bg-foreground text-background" : "text-muted-foreground"}`}
                >
                  {i + 1}. {mergeSteps[s]}
                </li>
              ))}
            </ol>
          )}
          {step === "pick" && p?.stale && (
            <Alert variant="destructive">Source records changed. Saving the pair will reset all decisions.</Alert>
          )}
          {step === "pick" && (
            <div className="space-y-5">
              {compare.isError && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {getApiErrorMessage(compare.error, "Could not load the workers.")}
                  </AlertDescription>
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
                          The kept worker retains all history; hours, wizards, and logs from the duplicate move
                          over with only approved ledger corrections.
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
                          Save pair & review <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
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
                  <Button
                    disabled={!keepId || !removeId || !compare.data}
                    onClick={goPreview}
                    data-testid="button-next-preview"
                  >
                    Save pair & review <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                  </Button>
                </div>
              )}
            </div>
          )}
          {row && !result && step !== "pick" && p && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <strong>
                  Keep <PersonalText kind="name">{p.keep.name}</PersonalText> · Duplicate{" "}
                  <PersonalText kind="name">{p.remove.name}</PersonalText>
                </strong>
                <Badge variant={unresolved ? "destructive" : "secondary"}>{unresolved} unresolved</Badge>
                <Badge variant="outline">
                  {p.corrections.length ? `${p.corrections.length} proposed corrections` : "Ledger unchanged"}
                </Badge>
              </div>
              {p.stale && (
                <Alert variant="destructive">
                  Source records changed. Prior decisions are invalid.{" "}
                  <Button
                    variant="outline"
                    onClick={() =>
                      work(async () => {
                        await navigate(row, "pick");
                      })
                    }
                  >
                    Return to selection
                  </Button>
                </Alert>
              )}
              {step !== "confirm" && (
                <>
                  <div className="flex gap-2 flex-wrap">
                    {visible
                      .filter((s) => !["confirm", "results", step].includes(s))
                      .map((s) => (
                        <Button key={s} size="sm" variant="outline" onClick={() => work(() => navigate(row, s))}>
                          {mergeSteps[s]} {p.decisions.filter((d) => d.section === s && !d.outcome).length || ""}
                        </Button>
                      ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {step === "review"
                      ? "Review the proposed outcome. Warnings do not prevent confirmation."
                      : "Choose an outcome for each conflict. Changes are saved only in this draft."}
                  </p>
                  {p.decisions
                    .filter((d) => step === "review" || d.section === step)
                    .map((item) => (
                      <DecisionCard
                        item={item}
                        key={item.id}
                        save={
                          step === "review" || p.stale
                            ? undefined
                            : (option, value) =>
                                work(async () => {
                                  await refresh(await submit(row, { choice: { id: item.id, option, value } }));
                                })
                        }
                      />
                    ))}
                  {step === "review" && (
                    <>
                      <div className="grid md:grid-cols-2 gap-3">
                        <WorkerSummaryCard worker={p.keep} role="Kept" variant="keep" />
                        <WorkerSummaryCard worker={p.remove} role="Duplicate" variant="remove" />
                      </div>
                      <MessageList
                        title="Cannot merge safely"
                        items={p.blocks}
                        tone="danger"
                        testId="section-blocks"
                      />
                      <MessageList
                        title="Informational warnings"
                        items={p.warnings}
                        tone="warning"
                        testId="section-warnings"
                      />
                      <MessageList title="Other outcomes" items={p.notices} testId="section-notices" />
                      <MovesTable moves={p.moves} keptName={p.keep.name} testId="section-moves" />
                      <DropsList drops={p.drops} testId="section-drops" />
                    </>
                  )}
                  {(step === "review" || step === "finance") && (
                    <BalancesTable
                      title="Projected balances"
                      balances={p.projected}
                      compareTo={p.balances}
                      testId="section-balances"
                    />
                  )}
                </>
              )}
              {step === "confirm" && (
                <Card className="border-l-4 border-l-destructive">
                  <CardContent className="pt-5 space-y-3">
                    <strong>Confirm irreversible merge</strong>
                    <p className="text-sm">
                      The duplicate will be removed. Only the reviewed decisions and corrections below will be
                      applied.
                    </p>
                    {p.decisions.map((d) => (
                      <p className="text-sm" key={d.id}>
                        {d.title}: <PersonalText kind="identifier">{d.outcome}</PersonalText>
                      </p>
                    ))}
                    <Label htmlFor="merge-note">Reason (required)</Label>
                    <Textarea
                      id="merge-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={2000}
                      data-testid="input-merge-reason"
                    />
                  </CardContent>
                </Card>
              )}
              <div className="flex justify-between gap-2 flex-wrap">
                <Button
                  variant="outline"
                  onClick={() => work(() => navigate(row, visible[visible.indexOf(step) - 1]))}
                >
                  Back
                </Button>
                {step === "confirm" ? (
                  <Button
                    variant="destructive"
                    data-testid="button-run-merge"
                    disabled={!note.trim() || !p.canMerge || row.data.approval !== p.fingerprint}
                    onClick={() =>
                      work(async () => {
                        const saved = await submit(row, { fingerprint: p.fingerprint, note });
                        setA(null);
                        setB(null);
                        setRow(saved);
                        setPlan(undefined);
                        void queryClient.invalidateQueries({ queryKey: ["/api/workers"] });
                        void queryClient.invalidateQueries({ queryKey: ["/api/worker-duplicates/pairs"] });
                      })
                    }
                  >
                    Merge
                  </Button>
                ) : (
                  <Button
                    disabled={p.stale || (step === "review" && !p.canMerge)}
                    onClick={() =>
                      work(async () => {
                        const saved = step === "review" ? await submit(row, { fingerprint: p.fingerprint }) : row;
                        await navigate(saved, visible[visible.indexOf(step) + 1]);
                      })
                    }
                  >
                    {step === "review" ? "Continue to confirm" : "Continue"}{" "}
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                )}
              </div>
            </>
          )}
          {step === "results" && result && (
            <div className="space-y-4">
              <Alert data-testid="alert-merge-done">
                <CheckCircle2 className="h-4 w-4" />
                <AlertTitle>
                  Merged <PersonalText kind="name">{result.removedName}</PersonalText> into{" "}
                  <PersonalText kind="name">{result.keptName}</PersonalText>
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
                    {result.removedSiriusId ? (
                      <PersonalText kind="identifier">{result.removedSiriusId}</PersonalText>
                    ) : (
                      "none"
                    )}
                    )
                  </dd>
                  <dt className="text-muted-foreground">Merged by</dt>
                  <dd>{result.mergedBy}</dd>
                  <dt className="text-muted-foreground">When</dt>
                  <dd>{format(new Date(result.mergedAt), "PPp")}</dd>
                  <dt className="text-muted-foreground">Reason</dt>
                  <dd>{result.note}</dd>
                  <dt className="text-muted-foreground">Contact record</dt>
                  <dd>{result.contactDeleted ? "Removed" : "Kept (still in use)"}</dd>
                  <dt className="text-muted-foreground">S1 mappings updated</dt>
                  <dd>{result.idMapRows}</dd>
                </dl>
              </Section>
              <Section title="Completed decisions" testId="decisions">
                {result.decisions.map((d, i) => (
                  <p key={i}>
                    <PersonalText kind="identifier">{d}</PersonalText>
                  </p>
                ))}
                {result.corrections.map((c) => (
                  <p key={c.source}>
                    Adjustment {c.entryId}: {c.amount} {c.currency} · {c.statement} · source {c.source}
                  </p>
                ))}
              </Section>
              <BalancesTable
                title={`Charges check: ${result.ledger.unchanged ? "no ledger changes" : "approved adjustments"} (${result.ledger.ledgerRowsBefore} entries before, ${result.ledger.ledgerRowsAfter} after)`}
                balances={result.ledger.balancesAfter}
                compareTo={result.ledger.balancesBefore}
                testId="section-ledger"
              />
              <MovesTable moves={result.moves} keptName={result.keptName} testId="section-result-moves" />
              <DropsList drops={result.drops} testId="section-result-drops" />
              <MessageList
                title="Unchanged history"
                items={result.notices.filter((n) => ["history-stays", "shared-contact"].includes(n.code))}
                testId="history"
              />
              <MessageList
                title="Other changes"
                items={result.notices.filter((n) => !["history-stays", "shared-contact"].includes(n.code))}
                testId="changes"
              />
              <MessageList
                title="Informational warnings"
                items={result.warnings}
                tone="warning"
                testId="warnings"
              />
              <Collapsible>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm">
                    Technical log
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <pre className="text-xs bg-muted p-3 rounded-md overflow-auto">{result.log.join("\n")}</pre>
                </CollapsibleContent>
              </Collapsible>
            </div>
          )}
        </fieldset>
      </main>
    </div>
  );
}
