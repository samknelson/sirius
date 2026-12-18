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
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [showLeftovers, setShowLeftovers] = useState(false);

  const openPairs = PAIRS_DATA.filter((p) => !dismissedIds.has(p.id));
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
    setDismissedIds((prev) => new Set(prev).add(pair.id));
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
        <Button size="sm">
          <GitMerge className="mr-1.5 h-4 w-4" /> Merge any two workers
        </Button>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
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
          {filtered.map((pair) => {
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
                    <Button size="sm">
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
              {S1_LEFTOVERS.map((w) => (
                <div key={w.workerId} className="py-2.5 flex items-center justify-between gap-3 flex-wrap text-sm">
                  <div>
                    <span className="font-medium text-primary">{w.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      Sirius #{w.siriusId} · DOB {w.birthDate} · S1 {w.s1Ids.join(", ")}
                    </span>
                  </div>
                  <Button size="sm" variant="destructive">
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
