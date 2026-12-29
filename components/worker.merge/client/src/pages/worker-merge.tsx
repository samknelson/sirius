import { format } from "@/lib/date-format";
import { useEffect, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { GitMerge } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { apiRequest, getApiErrorMessage, queryClient } from "@/lib/queryClient";
import { mergeSteps, type Draft, type Stage, type Pair } from "../../../shared/draft";

type RecordRow = { id: string; date: string; currentStep: Stage; data: Draft };
export default function WorkerMergePage() {
  const search = useSearch();
  const [, go] = useLocation();
  const params = new URLSearchParams(search);
  const draft = params.get("draft");
  const hasPair = params.has("keep") || params.has("remove");
  const drafts = useQuery<RecordRow[]>({
    queryKey: ["/api/wizards", "worker_merge"],
    queryFn: () => apiRequest("GET", "/api/wizards?type=worker_merge"),
    enabled: !draft && !hasPair,
    staleTime: 0,
    gcTime: 0,
  });
  function open(id: string, replace = false) {
    queryClient.removeQueries({ queryKey: [`/api/wizards/${id}`] });
    go(`/wizards/${encodeURIComponent(id)}`, { replace });
  }
  const {
    mutate: start,
    isPending,
    error,
  } = useMutation({
    mutationFn: (proposed?: Pair): Promise<RecordRow> =>
      apiRequest("POST", "/api/wizards", { type: "worker_merge", data: { proposed } }),
    onSuccess: (row, proposed) => open(row.id, !!proposed),
  });
  const discard = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/wizards/${id}`),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: [`/api/wizards/${id}`] });
      void drafts.refetch();
    },
  });
  const launched = useRef<string>();
  useEffect(() => {
    if (launched.current === search) return;
    launched.current = search;
    const link = new URLSearchParams(search);
    if (draft) go(`/wizards/${encodeURIComponent(draft)}`, { replace: true });
    else if (hasPair) start({ keepId: link.get("keep") ?? "", removeId: link.get("remove") ?? "" });
  }, [draft, hasPair, search, go, start]);
  return (
    <div className="bg-background text-foreground min-h-screen">
      <PageHeader
        title="Merge duplicate workers"
        icon={<GitMerge className="text-primary-foreground" size={16} />}
        backLink={{ href: "/workers/possible-duplicates", label: "Possible Duplicates" }}
      />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {(error || discard.error) && (
          <Alert variant="destructive">
            {getApiErrorMessage(error || discard.error, "Could not open or discard the merge.")}
          </Alert>
        )}
        {draft || hasPair ? (
          error ? (
            <Button onClick={() => go("/workers/merge", { replace: true })}>Back to merges</Button>
          ) : (
            <p role="status">Opening merge…</p>
          )
        ) : (
          <fieldset disabled={isPending || discard.isPending} className="space-y-4 min-w-0">
            <Button onClick={() => start(undefined)}>Start a merge</Button>
            {drafts.isLoading && <p role="status">Checking saved records…</p>}
            {drafts.isError && <Alert variant="destructive">Could not load saved merges.</Alert>}
            {drafts.data?.length === 0 && <p>No saved drafts or receipts.</p>}
            {!!drafts.data?.length && (
              <section className="rounded-lg border p-3 text-sm divide-y">
                <h2 className="font-medium pb-2">Saved drafts & receipts ({drafts.data.length})</h2>
                {drafts.data.map((r) => {
                  const pair = r.data.keepId ? r.data : r.data.proposed;
                  return (
                    <div className="flex items-center gap-2 py-2 flex-wrap" key={r.id}>
                      <span className="mr-auto">
                        {format(new Date(r.date), "PPp")} ·{" "}
                        {pair
                          ? `${pair.keepId.slice(0, 8)} / ${pair.removeId.slice(0, 8)}`
                          : "No pair selected"}{" "}
                        · {r.data.receipt ? "Completed" : mergeSteps[r.currentStep]}
                      </span>
                      <Button size="sm" variant="outline" onClick={() => open(r.id)}>
                        {r.data.receipt ? "View receipt" : "Resume"}
                      </Button>
                      {!r.data.receipt && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            if (window.confirm("Discard this draft and all its decisions?"))
                              discard.mutate(r.id);
                          }}
                        >
                          Discard
                        </Button>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
          </fieldset>
        )}
      </main>
    </div>
  );
}
