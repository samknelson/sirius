import type { WizardStepComponentProps } from "@/components/wizards/framework/types";
import { useState, useEffect } from "react";
import { useNextSubmission } from "@/components/wizards/framework/NextSubmission";
import type { Draft } from "../../../shared/draft";
import { useMergePlan, useMergeSubmit } from "./use-merge";
import { WorkerSummaryCard } from "../components/workers/merge/merge-sections";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, ChevronDown, ChevronUp, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { PersonalText } from "@/privacy/MaskMode";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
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
                  — Sirius ID{" "}
                  {h.siriusId ? <PersonalText kind="identifier">{h.siriusId}</PersonalText> : "none"}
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

export function MergePickStep(props: WizardStepComponentProps) {
  return <Picker key={props.data.revision} {...props} />;
}
function Picker(props: WizardStepComponentProps) {
  const draft = props.data as Draft;
  const pair = draft.keepId ? draft : draft.proposed;
  const [a, setA] = useState(pair?.keepId ?? null);
  const [b, setB] = useState(pair?.removeId ?? null);
  const [keepId, setKeepId] = useState(pair?.keepId ?? null);
  const [showPickers, setShowPickers] = useState(!pair);
  const plan = useMergePlan(props.wizardId, draft);
  const save = useMergeSubmit(props);
  const compare = useQuery<WorkerMergeCompare>({
    queryKey: ["/api/worker-merge/compare", a, b],
    queryFn: () =>
      apiRequest("GET", `/api/worker-merge/compare?a=${encodeURIComponent(a!)}&b=${encodeURIComponent(b!)}`),
    staleTime: 0,
    gcTime: 0,
    enabled: !!a && !!b && a !== b,
  });
  useEffect(() => {
    // Default keep = more hours history, unless the draft preselected the pair.
    if (compare.data && (!keepId || ![a, b].includes(keepId))) setKeepId(compare.data.suggestedKeepId);
  }, [compare.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const removeId = keepId ? (keepId === a ? b : a) : null;
  const swapKeep = () => setKeepId(removeId);
  const workers = compare.data?.workers ?? [];
  const keepSummary = workers.find((w) => w.id === keepId);
  const removeSummary = workers.find((w) => w.id === removeId);
  const orderedWorkers = keepSummary && removeSummary ? [keepSummary, removeSummary] : workers;
  const navigating = useNextSubmission({
    ready:
      !!keepSummary &&
      !!removeSummary &&
      keepId !== removeId &&
      !compare.isFetching &&
      !compare.isError &&
      (!draft.keepId || plan.isSuccess || (plan.isError && (draft.keepId !== keepId || draft.removeId !== removeId))),
    guidance: "Select two different workers and wait for the comparison before continuing.",
    submit: () => save.mutateAsync({ keepId, removeId, ...(plan.data?.stale ? { reset: true } : {}) }),
  });
  return (
    <fieldset disabled={navigating} className="min-w-0 space-y-4">
      <p className="text-sm text-muted-foreground">
        Next saves the selected pair. Changing either worker or swapping them resets prior decisions.
      </p>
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
                    The kept worker retains all history; hours, wizards, and logs from the duplicate move over
                    with only approved ledger corrections.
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
      </div>
    </fieldset>
  );
}
