import "./_group.css";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitMerge,
  Info,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MERGE_PREVIEW_MOCK, type PairWorker } from "./_data";

function GuidedWorkerCard({
  worker,
  role,
  sameSsn,
  recommended,
}: {
  worker: PairWorker;
  role: "keep" | "remove";
  sameSsn: boolean;
  recommended?: boolean;
}) {
  const isKeep = role === "keep";
  return (
    <Card
      className={`overflow-hidden ${
        isKeep
          ? "border-l-4 border-l-emerald-500 bg-card"
          : "border-l-4 border-l-destructive bg-rose-50/15"
      }`}
    >
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                variant={isKeep ? "outline" : "destructive"}
                className={isKeep ? "border-emerald-300 bg-emerald-50 text-emerald-800" : ""}
              >
                {isKeep ? "Keep this record" : "Duplicate — will be removed"}
              </Badge>
              {recommended && (
                <Badge variant="secondary" className="text-[11px] font-normal">
                  Recommended (more history)
                </Badge>
              )}
            </div>
            <h2 className="text-lg font-semibold pt-0.5">{worker.name}</h2>
          </div>
          <span className="font-mono text-xs px-2 py-1 rounded bg-muted">
            Sirius #{worker.siriusId ?? "none"}
          </span>
        </div>

        <dl className="grid grid-cols-[7.5rem_1fr] gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">SSN</dt>
          <dd className="font-mono">
            ***-**-{worker.ssnLast4 ?? "----"}
            <span className={`ml-2 text-xs font-sans ${sameSsn ? "text-emerald-700" : "text-rose-700 font-medium"}`}>
              {sameSsn ? "Matches both" : "Differs"}
            </span>
          </dd>
          <dt className="text-muted-foreground">Birth date</dt>
          <dd>{worker.birthDate ?? "Not recorded"}</dd>
          <dt className="text-muted-foreground">Email</dt>
          <dd>{worker.email ?? <span className="text-muted-foreground">None</span>}</dd>
          <dt className="text-muted-foreground">Hours history</dt>
          <dd>
            <strong>{worker.hoursRows}</strong> records ({worker.firstHoursMonth} – {worker.lastHoursMonth}) · {worker.employerCount} {worker.employerCount === 1 ? "employer" : "employers"}
          </dd>
          <dt className="text-muted-foreground">Benefits</dt>
          <dd>
            <strong>{worker.benefitRows}</strong> records
            {worker.lastBenefitMonth ? ` (latest ${worker.lastBenefitMonth})` : ""}
          </dd>
          <dt className="text-muted-foreground">Elections / Logins</dt>
          <dd>
            {worker.electionCount} elections · {worker.loginCount} {worker.loginCount === 1 ? "login" : "logins"}
          </dd>
        </dl>
      </CardContent>
    </Card>
  );
}

export function MergeRevamp() {
  const [step, setStep] = useState<"compare" | "preview">("compare");
  const [swapped, setSwapped] = useState(false);
  const [showPickers, setShowPickers] = useState(false);
  const [blockerResolved, setBlockerResolved] = useState(false);

  const keep = swapped ? MERGE_PREVIEW_MOCK.remove : MERGE_PREVIEW_MOCK.keep;
  const remove = swapped ? MERGE_PREVIEW_MOCK.keep : MERGE_PREVIEW_MOCK.remove;
  const blocksRemaining = blockerResolved ? 0 : MERGE_PREVIEW_MOCK.blocks.length;

  return (
    <div className="min-h-screen bg-slate-50/70 text-foreground">
      {/* Header */}
      <header className="border-b bg-card px-6 py-3.5 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <a
            href="#pairs"
            onClick={(e) => e.preventDefault()}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Possible Duplicates
          </a>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm font-semibold">Merge duplicate workers</span>
        </div>

        {/* Stepper pills */}
        <ol className="flex items-center gap-1.5 text-xs">
          {[
            { id: "compare", label: "1. Compare & choose keeper" },
            { id: "preview", label: "2. Review impact" },
            { id: "confirm", label: "3. Confirm" },
            { id: "results", label: "4. Results" },
          ].map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={s.id === "confirm" || s.id === "results"}
                onClick={() => {
                  if (s.id === "compare" || s.id === "preview") setStep(s.id);
                }}
                className={`px-3 py-1 rounded-full border font-medium transition-colors ${
                  step === s.id
                    ? "bg-foreground text-background border-foreground"
                    : "bg-background text-muted-foreground border-border hover:bg-muted disabled:opacity-50"
                }`}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
        {step === "compare" && (
          <>
            {/* Action Summary Card */}
            <div className="rounded-xl border bg-card p-4 shadow-xs flex items-center justify-between gap-3 flex-wrap">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">
                  Keep <span className="text-emerald-700">{keep.name}</span> and remove{" "}
                  <span className="text-destructive">{remove.name}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  The kept worker retains all history; hours, wizards, and logs from the duplicate move over with zero ledger changes.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setSwapped((s) => !s)}>
                  <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" /> Swap Keep ↔ Remove
                </Button>
                <Button size="sm" onClick={() => setStep("preview")}>
                  Preview merge impact <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Side-by-side Keep vs Remove Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <GuidedWorkerCard
                worker={keep}
                role="keep"
                sameSsn={MERGE_PREVIEW_MOCK.sameSsn}
                recommended={keep.hoursRows >= remove.hoursRows}
              />
              <GuidedWorkerCard
                worker={remove}
                role="remove"
                sameSsn={MERGE_PREVIEW_MOCK.sameSsn}
              />
            </div>

            {/* Collapsible Worker Search Pickers */}
            <div className="rounded-xl border bg-card">
              <button
                type="button"
                onClick={() => setShowPickers((p) => !p)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-muted-foreground hover:bg-muted/40 rounded-xl"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Search className="h-3.5 w-3.5" /> Change selected workers
                </span>
                {showPickers ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showPickers && (
                <div className="px-4 pb-4 pt-2 border-t grid md:grid-cols-2 gap-4">
                  <Input placeholder="Search first worker by name, Sirius ID, or SSN…" className="h-9 text-sm" />
                  <Input placeholder="Search second worker by name, Sirius ID, or SSN…" className="h-9 text-sm" />
                </div>
              )}
            </div>
          </>
        )}

        {step === "preview" && (
          <>
            {/* Executive Readiness Strip (Verify Workers paradigm) */}
            <div className="rounded-xl border bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {blocksRemaining > 0 ? (
                      <Badge variant="destructive">{blocksRemaining} blocker must be resolved</Badge>
                    ) : (
                      <Badge className="bg-emerald-600 hover:bg-emerald-600">Ready to merge</Badge>
                    )}
                    <Badge variant="outline" className="font-normal gap-1">
                      <ShieldCheck className="h-3 w-3 text-emerald-600" /> Ledger unchanged
                    </Badge>
                  </div>
                  <p className="text-sm font-medium pt-0.5">
                    Merging <strong>{remove.name}</strong> (#{remove.siriusId}) into <strong>{keep.name}</strong> (#{keep.siriusId})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => setStep("compare")}>
                    Back
                  </Button>
                  <Button size="sm" disabled={blocksRemaining > 0}>
                    <GitMerge className="mr-1.5 h-3.5 w-3.5" /> Continue to confirm
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-1 text-xs">
                <div className="rounded-lg border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">Blockers</span>
                  <p className={`text-sm font-semibold mt-0.5 ${blocksRemaining > 0 ? "text-destructive" : "text-emerald-700"}`}>
                    {blocksRemaining}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">Records moving</span>
                  <p className="text-sm font-semibold mt-0.5">7 records</p>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">Duplicates dropped</span>
                  <p className="text-sm font-semibold mt-0.5">1 identical row</p>
                </div>
                <div className="rounded-lg border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">Warnings</span>
                  <p className="text-sm font-semibold mt-0.5">1 review note</p>
                </div>
              </div>
            </div>

            {/* Blocker Card with Side-by-Side Comparison */}
            {!blockerResolved ? (
              <Card className="border-l-4 border-l-destructive shadow-xs">
                <CardContent className="p-5 space-y-3.5">
                  <div className="flex items-center gap-2 text-destructive font-semibold text-sm">
                    <Ban className="h-4 w-4" /> Blocker: Conflicting hours for Nov 2026
                  </div>
                  <p className="text-sm text-muted-foreground">{MERGE_PREVIEW_MOCK.blocks[0].message}</p>
                  <div className="grid md:grid-cols-2 gap-3">
                    <div className="rounded-lg border bg-card p-3 space-y-1">
                      <Badge variant="secondary" className="text-[10px]">Kept · {keep.name}</Badge>
                      <p className="text-sm font-medium">{MERGE_PREVIEW_MOCK.blocks[0].keptValue}</p>
                    </div>
                    <div className="rounded-lg border bg-rose-50/40 border-rose-200 p-3 flex items-center justify-between gap-2">
                      <div className="space-y-1">
                        <Badge variant="outline" className="text-[10px]">Duplicate · {remove.name}</Badge>
                        <p className="text-sm font-medium">{MERGE_PREVIEW_MOCK.blocks[0].duplicateValue}</p>
                      </div>
                      <Button size="sm" variant="destructive" onClick={() => setBlockerResolved(true)}>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remove row
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 flex items-center justify-between text-sm text-emerald-900">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Blocker resolved — preview is clear to merge.
                </span>
                <button type="button" onClick={() => setBlockerResolved(false)} className="text-xs underline">
                  Reset demo
                </button>
              </div>
            )}

            {/* What Moves & Warnings Grid */}
            <div className="grid md:grid-cols-2 gap-4">
              <Card className="shadow-xs">
                <CardContent className="p-4 space-y-2.5">
                  <h3 className="text-sm font-semibold">What moves to {keep.name}</h3>
                  <div className="divide-y text-sm">
                    {MERGE_PREVIEW_MOCK.moves.map((m) => (
                      <div key={m.label} className="py-1.5 flex items-center justify-between">
                        <span className="text-muted-foreground">{m.label}</span>
                        <span className="font-semibold">{m.count}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card className="shadow-xs">
                <CardContent className="p-4 space-y-3">
                  <div className="space-y-1.5">
                    <h3 className="text-sm font-semibold flex items-center gap-1.5 text-amber-800">
                      <AlertTriangle className="h-4 w-4" /> Please review
                    </h3>
                    <p className="text-xs text-muted-foreground">{MERGE_PREVIEW_MOCK.warnings[0].message}</p>
                  </div>
                  <div className="space-y-1.5 pt-2 border-t">
                    <h3 className="text-sm font-semibold flex items-center gap-1.5">
                      <Info className="h-4 w-4 text-muted-foreground" /> What else will happen
                    </h3>
                    <ul className="list-disc pl-4 text-xs text-muted-foreground space-y-1">
                      {MERGE_PREVIEW_MOCK.notices.map((n) => <li key={n.code}>{n.message}</li>)}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
