import "./_group.css";
import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  GitMerge,
  HeartPulse,
  Search,
  Trash2,
  Users,
  XCircle,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LEVEL_LABELS, PAIRS_DATA, S1_LEFTOVERS, type DupLevel, type DuplicatePair, type PairWorker } from "./_data";

function borderFor(level: DupLevel) {
  if (level === "same_worker") return "border-l-4 border-l-destructive";
  if (level === "strong") return "border-l-4 border-l-amber-500";
  return "border-l-4 border-l-slate-300";
}

function WorkerPanel({
  worker,
  other,
  recommendedKeeper,
}: {
  worker: PairWorker;
  other: PairWorker;
  recommendedKeeper: boolean;
}) {
  const ssnSame = !!worker.ssnLast4 && worker.ssnLast4 === other.ssnLast4;
  const ssnDiffers = !!worker.ssnLast4 && !!other.ssnLast4 && worker.ssnLast4 !== other.ssnLast4;

  return (
    <div
      className={`rounded-lg border p-3.5 space-y-2 ${
        recommendedKeeper ? "bg-emerald-50/35 border-emerald-200/80" : "bg-muted/25"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <a href="#worker" onClick={(e) => e.preventDefault()} className="text-sm font-semibold text-primary hover:underline">
              {worker.name}
            </a>
            {recommendedKeeper && (
              <Badge variant="outline" className="text-[10px] border-emerald-300 bg-emerald-50 text-emerald-800 font-medium">
                More history
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Sirius #{worker.siriusId ?? "none"} · DOB {worker.birthDate ?? "—"}
          </p>
        </div>
        {worker.ssnLast4 ? (
          <span
            className={`font-mono text-xs px-2 py-0.5 rounded shrink-0 ${
              ssnSame
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold"
                : ssnDiffers
                  ? "bg-rose-50 text-rose-700 border border-rose-200 font-semibold"
                  : "bg-background border text-foreground"
            }`}
          >
            ***-**-{worker.ssnLast4}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground italic">No SSN</span>
        )}
      </div>

      <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground pt-1 border-t">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3" />
          <strong className="text-foreground">{worker.hoursRows}</strong> hrs records
          {worker.firstHoursMonth && (
            <span>
              ({worker.firstHoursMonth === worker.lastHoursMonth ? worker.firstHoursMonth : `${worker.firstHoursMonth}–${worker.lastHoursMonth}`})
            </span>
          )}
        </span>
        <span className="inline-flex items-center gap-1">
          <HeartPulse className="h-3 w-3" />
          <strong className="text-foreground">{worker.benefitRows}</strong> benefits
        </span>
      </div>
    </div>
  );
}

export function ListRevamp() {
  const [level, setLevel] = useState<DupLevel | "all">("all");
  const [query, setQuery] = useState("");
  const [resolvedIds, setResolvedIds] = useState<Set<string>>(new Set());
  const [dismissing, setDismissing] = useState<DuplicatePair | null>(null);
  const [dismissNote, setDismissNote] = useState("");
  const [selectedMerge, setSelectedMerge] = useState<DuplicatePair | null>(null);
  const [keepWorkerId, setKeepWorkerId] = useState<string | null>(null);
  const [mergePreview, setMergePreview] = useState(false);
  const [showMergePicker, setShowMergePicker] = useState(false);
  const [leftovers, setLeftovers] = useState(S1_LEFTOVERS);
  const [deletingLeftover, setDeletingLeftover] = useState<(typeof S1_LEFTOVERS)[number] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showLeftovers, setShowLeftovers] = useState(false);

  const openPairs = PAIRS_DATA.filter((p) => !resolvedIds.has(p.id));
  const filtered = openPairs.filter((p) => {
    if (level !== "all" && p.level !== level) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      const hay = `${p.workerA.name} ${p.workerB.name} ${p.workerA.siriusId ?? ""} ${p.workerB.siriusId ?? ""} ${p.reasons.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dismiss = (pair: DuplicatePair) => {
    setDismissing(pair);
    setDismissNote("");
  };

  const confirmNotDuplicate = () => {
    if (!dismissing) return;
    setResolvedIds((prev) => new Set(prev).add(dismissing.id));
    setNotice(`${dismissing.workerA.name} and ${dismissing.workerB.name} were marked as different people. The pair will no longer be suggested.`);
    setDismissing(null);
    setDismissNote("");
  };

  const openMerge = (pair: DuplicatePair) => {
    setSelectedMerge(pair);
    setKeepWorkerId(pair.workerA.hoursRows >= pair.workerB.hoursRows ? pair.workerA.id : pair.workerB.id);
    setMergePreview(false);
    setShowMergePicker(false);
  };

  const closeMerge = () => {
    setSelectedMerge(null);
    setMergePreview(false);
  };

  const confirmDeleteLeftover = () => {
    if (!deletingLeftover) return;
    setLeftovers((current) => current.filter((worker) => worker.workerId !== deletingLeftover.workerId));
    setNotice(`${deletingLeftover.name} was removed from the S1 leftovers list. This is a preview; no worker data was changed.`);
    setDeletingLeftover(null);
  };

  return (
    <div className="min-h-screen bg-slate-50/70 text-foreground">
      <header className="border-b bg-card px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
            <Users className="h-4 w-4 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-tight">Possible Duplicate Workers</h1>
            <p className="text-xs text-muted-foreground">
              Last nightly scan: Dec 17, 2026 3:15 AM · Compare pairs side-by-side before merging
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => { setSelectedMerge(null); setShowMergePicker((value) => !value); }}>
          <GitMerge className="mr-1.5 h-4 w-4" /> Merge any two workers
        </Button>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-sm text-emerald-950 flex items-start justify-between gap-3" role="status">
            <span className="inline-flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" />
              {notice}
            </span>
            <button type="button" className="text-xs font-medium underline shrink-0" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}

        {showMergePicker && (
          <div className="rounded-xl border bg-card p-4 shadow-xs space-y-3" data-testid="adhoc-merge-picker">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Start a merge</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Choose a suggested pair below, or search for another worker pair.</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setShowMergePicker(false)}>Close</Button>
            </div>
            <Input placeholder="Search worker name or Sirius ID…" value={query} onChange={(event) => setQuery(event.target.value)} />
            {openPairs.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {openPairs.slice(0, 4).map((pair) => (
                  <Button key={pair.id} size="sm" variant="outline" onClick={() => openMerge(pair)}>
                    {pair.workerA.name} / {pair.workerB.name}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No suggested pairs are available.</p>
            )}
            <p className="text-[11px] text-muted-foreground">Preview only: this sandbox does not search the worker database or run a merge.</p>
          </div>
        )}

        {/* Filter & Search Toolbar Card */}
        <div className="rounded-xl border bg-card p-4 shadow-xs space-y-3.5">
          <div className="relative">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by worker name, Sirius ID, or match reason…"
              className="pl-9 h-9"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                { id: "all", label: `All open (${openPairs.length})` },
                { id: "same_worker", label: `Same worker (${openPairs.filter((p) => p.level === "same_worker").length})` },
                { id: "strong", label: `Strong match (${openPairs.filter((p) => p.level === "strong").length})` },
                { id: "medium", label: `Medium match (${openPairs.filter((p) => p.level === "medium").length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLevel(tab.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors border ${
                  level === tab.id
                    ? "bg-foreground text-background border-foreground"
                    : "bg-background text-muted-foreground border-border hover:bg-muted"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Guided Pair Cards */}
        <div className="space-y-3.5">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card px-6 py-12 text-center">
              <CheckCircle2 className="h-8 w-8 mx-auto text-emerald-600" />
              <h2 className="mt-3 text-sm font-semibold">No duplicate pairs to review</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {openPairs.length === 0
                  ? "All suggested pairs have been reviewed."
                  : "Try a different search or match-level filter."}
              </p>
              {resolvedIds.size > 0 && (
                <Button size="sm" variant="outline" className="mt-4" onClick={() => { setResolvedIds(new Set()); setNotice(null); }}>
                  Restore dismissed demo pairs
                </Button>
              )}
            </div>
          ) : filtered.map((pair) => {
            const aHasMore = pair.workerA.hoursRows >= pair.workerB.hoursRows;
            return (
              <div
                key={pair.id}
                className={`rounded-xl border bg-card p-4 shadow-xs space-y-3.5 ${borderFor(pair.level)}`}
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant={pair.level === "same_worker" ? "destructive" : "outline"}
                        className={
                          pair.level === "strong"
                            ? "border-amber-300 bg-amber-50 text-amber-900"
                            : pair.level === "medium"
                              ? "bg-muted text-muted-foreground"
                              : ""
                        }
                      >
                        {LEVEL_LABELS[pair.level]}
                      </Badge>
                      {pair.noLongerMatches && (
                        <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
                          Not found by last scan
                        </Badge>
                      )}
                      <span className="text-xs text-muted-foreground">First seen {pair.firstSeen}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {pair.reasons.map((r, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-xs text-foreground"
                        >
                          <Sparkles className="h-3 w-3 text-muted-foreground" /> {r}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button size="sm" variant="outline" onClick={() => dismiss(pair)}>
                      <XCircle className="mr-1.5 h-3.5 w-3.5" /> Not a duplicate
                    </Button>
                    <Button size="sm" onClick={() => openMerge(pair)}>
                      <GitMerge className="mr-1.5 h-3.5 w-3.5" /> Review & merge
                    </Button>
                  </div>
                </div>

                {/* Side-by-side Worker A vs Worker B */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <WorkerPanel worker={pair.workerA} other={pair.workerB} recommendedKeeper={aHasMore} />
                  <WorkerPanel worker={pair.workerB} other={pair.workerA} recommendedKeeper={!aHasMore} />
                </div>
              </div>
            );
          })}
        </div>

        {/* Collapsible S1 Leftovers Card */}
        <div className="rounded-xl border bg-card">
          <button
            type="button"
            onClick={() => setShowLeftovers((p) => !p)}
            className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-muted/40 transition-colors rounded-xl"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">
                Empty leftovers from S1 ({S1_LEFTOVERS.length})
              </span>
              <span className="text-xs text-muted-foreground">
                Deleted in S1 with no hours, elections, or ledger accounts
              </span>
            </div>
            {showLeftovers ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          </button>
          {showLeftovers && (
            <div className="px-4 pb-4 pt-2 border-t divide-y">
              {leftovers.length === 0 ? (
                <p className="py-3 text-sm text-muted-foreground">No empty S1 leftovers remain in this preview.</p>
              ) : leftovers.map((w) => (
                <div key={w.workerId} className="py-2.5 flex items-center justify-between gap-3 flex-wrap text-sm">
                  <div>
                    <span className="font-medium text-primary">{w.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      Sirius #{w.siriusId} · DOB {w.birthDate} · S1 {w.s1Ids.join(", ")}
                    </span>
                  </div>
                  <Button size="sm" variant="destructive" onClick={() => setDeletingLeftover(w)}>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {dismissing && (
        <div className="fixed inset-0 z-50 bg-slate-950/35 p-4 flex items-center justify-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDismissing(null); }}>
          <section className="w-full max-w-lg rounded-xl border bg-card p-5 shadow-xl space-y-4" role="dialog" aria-modal="true" aria-labelledby="not-duplicate-title">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <XCircle className="h-4 w-4 text-muted-foreground" />
                <h2 id="not-duplicate-title" className="text-base font-semibold">Record as not a duplicate?</h2>
              </div>
              <p className="text-sm text-muted-foreground">
                {dismissing.workerA.name} and {dismissing.workerB.name} will be recorded as different people. This pair will close and will not be suggested again.
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Worker 1</p>
                <p className="font-medium">{dismissing.workerA.name}</p>
                <p className="font-mono text-xs text-muted-foreground">SSN ending {dismissing.workerA.ssnLast4 ?? "—"}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Worker 2</p>
                <p className="font-medium">{dismissing.workerB.name}</p>
                <p className="font-mono text-xs text-muted-foreground">SSN ending {dismissing.workerB.ssnLast4 ?? "—"}</p>
              </div>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Reason (optional)</span>
              <textarea
                value={dismissNote}
                onChange={(event) => setDismissNote(event.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Add a short note about why these are different people…"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <p className="text-[11px] text-muted-foreground">Preview only — no worker records will be changed.</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDismissing(null)}>Cancel</Button>
              <Button variant="destructive" onClick={confirmNotDuplicate} data-testid="confirm-not-duplicate">
                <XCircle className="mr-1.5 h-3.5 w-3.5" /> Mark different people
              </Button>
            </div>
          </section>
        </div>
      )}

      {deletingLeftover && (
        <div className="fixed inset-0 z-50 bg-slate-950/35 p-4 flex items-center justify-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeletingLeftover(null); }}>
          <section className="w-full max-w-md rounded-xl border bg-card p-5 shadow-xl space-y-4" role="dialog" aria-modal="true" aria-labelledby="delete-leftover-title">
            <div className="space-y-1">
              <h2 id="delete-leftover-title" className="text-base font-semibold">Delete this empty S1 leftover?</h2>
              <p className="text-sm text-muted-foreground">
                {deletingLeftover.name} has no hours, elections, or ledger accounts in this sample. This action is only simulated in the preview.
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              {deletingLeftover.name} · Sirius #{deletingLeftover.siriusId} · DOB {deletingLeftover.birthDate}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeletingLeftover(null)}>Cancel</Button>
              <Button variant="destructive" onClick={confirmDeleteLeftover}>Delete from preview</Button>
            </div>
          </section>
        </div>
      )}

      {selectedMerge && (
        <div className="fixed inset-0 z-40 bg-slate-950/35 p-3 sm:p-6 flex items-center justify-center overflow-y-auto" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeMerge(); }}>
          <section className="w-full max-w-3xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border bg-background shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="merge-pair-title">
            <div className="sticky top-0 z-10 border-b bg-card px-5 py-4 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant={selectedMerge.level === "same_worker" ? "destructive" : "outline"}>
                    {LEVEL_LABELS[selectedMerge.level]}
                  </Badge>
                  <span className="text-xs text-muted-foreground">Review pair · first seen {selectedMerge.firstSeen}</span>
                </div>
                <h2 id="merge-pair-title" className="text-base font-semibold">
                  {mergePreview ? "Merge impact preview" : "Choose which worker to keep"}
                </h2>
              </div>
              <Button size="sm" variant="ghost" onClick={closeMerge}>Close</Button>
            </div>

            <div className="p-5 space-y-4">
              {!mergePreview ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    The kept record retains its identity. History from the duplicate moves to it. Choose the keeper before reviewing the impact.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {[selectedMerge.workerA, selectedMerge.workerB].map((worker) => {
                      const isKeep = worker.id === keepWorkerId;
                      const other = worker.id === selectedMerge.workerA.id ? selectedMerge.workerB : selectedMerge.workerA;
                      return (
                        <button
                          key={worker.id}
                          type="button"
                          onClick={() => setKeepWorkerId(worker.id)}
                          aria-pressed={isKeep}
                          className={`rounded-xl border p-4 text-left space-y-3 transition-colors ${
                            isKeep ? "border-emerald-300 bg-emerald-50/50 ring-1 ring-emerald-200" : "hover:bg-muted/30"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <Badge variant={isKeep ? "outline" : "secondary"} className={isKeep ? "border-emerald-300 bg-emerald-50 text-emerald-900" : ""}>
                                {isKeep ? "Keep this record" : "Will be removed"}
                              </Badge>
                              <p className="mt-2 font-semibold">{worker.name}</p>
                              <p className="text-xs text-muted-foreground">Sirius #{worker.siriusId ?? "none"} · DOB {worker.birthDate ?? "—"}</p>
                            </div>
                            <span className="font-mono text-xs rounded bg-muted px-2 py-1">
                              {worker.ssnLast4 ? `***-**-${worker.ssnLast4}` : "No SSN"}
                            </span>
                          </div>
                          <div className="border-t pt-2 text-xs text-muted-foreground flex gap-3 flex-wrap">
                            <span>{worker.hoursRows} hours rows</span>
                            <span>{worker.benefitRows} benefits</span>
                            <span>{worker.electionCount} elections</span>
                            <span>{worker.loginCount} logins</span>
                          </div>
                          {isKeep && (
                            <span className="text-xs font-medium text-emerald-800 inline-flex items-center gap-1">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Recommended — more hours history
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground">
                    Match reasons: {selectedMerge.reasons.join(" · ")}
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={closeMerge}>Cancel</Button>
                    <Button onClick={() => setMergePreview(true)}>
                      Preview merge impact <GitMerge className="ml-1.5 h-3.5 w-3.5" />
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 space-y-1">
                    <p className="text-sm font-semibold text-amber-950">Review before any merge</p>
                    <p className="text-sm text-amber-900">
                      {selectedMerge.workerA.name} and {selectedMerge.workerB.name} have overlapping November 2026 hours at the same employer. These records need reconciliation before a real merge can proceed.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg border bg-muted/25 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Keep</p>
                      <p className="mt-1 font-medium">
                        {[selectedMerge.workerA, selectedMerge.workerB].find((w) => w.id === keepWorkerId)?.name}
                      </p>
                      <p className="text-xs text-muted-foreground">Existing identity and history retained</p>
                    </div>
                    <div className="rounded-lg border bg-muted/25 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Remove after review</p>
                      <p className="mt-1 font-medium">
                        {[selectedMerge.workerA, selectedMerge.workerB].find((w) => w.id !== keepWorkerId)?.name}
                      </p>
                      <p className="text-xs text-muted-foreground">History and references transfer to the kept record</p>
                    </div>
                  </div>
                  <div className="rounded-lg border divide-y text-sm">
                    <div className="px-3 py-2 flex justify-between gap-3"><span>Hours history</span><span className="font-medium">Reassigned after conflict review</span></div>
                    <div className="px-3 py-2 flex justify-between gap-3"><span>Benefit and election history</span><span className="font-medium">Preserved</span></div>
                    <div className="px-3 py-2 flex justify-between gap-3"><span>Ledger balances</span><span className="font-medium text-emerald-700">Unchanged</span></div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">Preview only. This sandbox does not call the merge API or modify worker records.</p>
                  <div className="flex justify-between gap-2">
                    <Button variant="outline" onClick={() => setMergePreview(false)}>Back to keeper choice</Button>
                    <Button disabled title="Resolve the hours conflict in the live merge preview first">Merge unavailable in preview</Button>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
