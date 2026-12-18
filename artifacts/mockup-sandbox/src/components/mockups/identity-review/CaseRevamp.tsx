import "./_group.css";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileUp,
  GitMerge,
  ShieldAlert,
  UserCheck,
  XCircle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CASE_DETAIL } from "./_data";

export function CaseRevamp() {
  const d = CASE_DETAIL;
  const [ssnRow, setSsnRow] = useState(d.reportedSsns[0].id);
  const [ssnChoice, setSsnChoice] = useState<"keep_actual" | "use_reported">("keep_actual");
  const [ssnNote, setSsnNote] = useState("");
  const [showOtherActions, setShowOtherActions] = useState(false);
  const [resolvedBanner, setResolvedBanner] = useState<string | null>(null);

  const selectedReported = d.reportedSsns.find((r) => r.id === ssnRow) ?? d.reportedSsns[0];
  const ssnDiffers = !!d.worker?.ssnLast4 && d.worker.ssnLast4 !== d.uploaded.ssnLast4;

  return (
    <div className="min-h-screen bg-slate-50/70 text-foreground">
      {/* Top Breadcrumb Bar */}
      <header className="border-b bg-card px-6 py-3.5 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <a
            href="#list"
            onClick={(e) => e.preventDefault()}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Identity Review
          </a>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm font-semibold">{d.uploaded.name}</span>
          <Badge variant="outline" className="font-mono text-[11px] font-normal">
            {d.id.slice(0, 8)}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline">
            Open {d.uploadMonthLabel} upload <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-5">
        {resolvedBanner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-emerald-950">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{resolvedBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setResolvedBanner(null)}
              className="text-xs font-medium underline text-emerald-900"
            >
              Reopen preview
            </button>
          </div>
        )}

        {/* Case Summary & Side-by-Side Comparison Card (Verify Workers paradigm) */}
        <Card className="overflow-hidden border-l-4 border-l-destructive shadow-xs">
          <CardContent className="p-5 space-y-4">
            {/* Title + Urgency Badges */}
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="destructive">Employer is waiting</Badge>
                  <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">
                    {d.plainTag}
                  </Badge>
                  <Badge variant="secondary" className="font-normal">
                    Open
                  </Badge>
                </div>
                <h1 className="text-lg font-semibold pt-0.5">
                  Confirm which SSN is right for {d.uploaded.name}
                </h1>
                <p className="text-sm text-muted-foreground">{d.reason}</p>
              </div>
              <div className="flex flex-col items-end gap-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 text-foreground font-medium">
                  <Building2 className="h-3.5 w-3.5 text-muted-foreground" /> {d.employerName}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" /> {d.uploadMonthLabel} · Row {(d.rowIndex ?? 0) + 1}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" /> Open {d.daysOpen} days
                </span>
              </div>
            </div>

            {/* Side-by-Side Identity Comparison */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-lg border bg-muted/30 p-3.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Uploaded row (Row {(d.rowIndex ?? 0) + 1})
                </p>
                <div className="grid grid-cols-[5.5rem_1fr] gap-y-1.5 text-sm">
                  <span className="text-muted-foreground">Name</span>
                  <span className="font-medium">{d.uploaded.name}</span>
                  <span className="text-muted-foreground">SSN</span>
                  <span
                    className={`font-mono ${
                      ssnDiffers
                        ? "font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded w-fit border border-rose-200"
                        : ""
                    }`}
                  >
                    ***-**-{d.uploaded.ssnLast4}
                  </span>
                  <span className="text-muted-foreground">Birth date</span>
                  <span>{d.uploaded.dateOfBirth}</span>
                </div>
              </div>

              <div className="rounded-lg border bg-card p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Worker on file
                  </p>
                  <a href="#worker" onClick={(e) => e.preventDefault()} className="text-xs font-medium text-primary hover:underline">
                    View profile →
                  </a>
                </div>
                <div className="grid grid-cols-[5.5rem_1fr] gap-y-1.5 text-sm">
                  <span className="text-muted-foreground">Name</span>
                  <span className="font-medium">{d.worker?.name}</span>
                  <span className="text-muted-foreground">SSN</span>
                  <span className="font-mono font-semibold bg-muted px-1.5 py-0.5 rounded w-fit">
                    ***-**-{d.worker?.ssnLast4}
                  </span>
                  <span className="text-muted-foreground">Birth date</span>
                  <span>{d.worker?.birthDate}</span>
                  <span className="text-muted-foreground">Sirius ID</span>
                  <span className="font-mono text-xs">{d.worker?.siriusId}</span>
                </div>
              </div>
            </div>

            {/* Employer Acknowledgment Strip */}
            {d.employerAcknowledgment && (
              <div className="rounded-lg border bg-blue-50/50 border-blue-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap text-xs">
                <span className="inline-flex items-center gap-2 text-blue-950">
                  <UserCheck className="h-4 w-4 text-primary shrink-0" />
                  <span>
                    <strong>Employer acknowledged:</strong> {d.employerAcknowledgment.userName} ({d.employerAcknowledgment.userEmail}) confirmed this SSN mismatch on {d.employerAcknowledgment.acknowledgedAt}.
                  </span>
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Primary Guided Decision Card: Confirm Correct SSN */}
        <Card className="shadow-xs">
          <CardContent className="p-5 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-primary" />
                <h2 className="text-base font-semibold">Recommended action: Confirm correct SSN</h2>
              </div>
              <p className="text-sm text-muted-foreground">
                Pick which SSN belongs to {d.worker?.name}. The other number is retained as an incorrectly reported SSN so future uploads match cleanly.
              </p>
            </div>

            {/* Reported SSN selector (when multiple unconfirmed SSNs exist) */}
            {d.reportedSsns.length > 1 && (
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="font-medium text-muted-foreground">Reported SSN being reviewed:</span>
                {d.reportedSsns.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSsnRow(r.id)}
                    className={`rounded-full px-3 py-1 font-mono border transition-colors ${
                      ssnRow === r.id
                        ? "bg-foreground text-background border-foreground"
                        : "bg-background text-muted-foreground border-border hover:bg-muted"
                    }`}
                  >
                    ***-**-{r.last4}{r.matchesUpload ? " (this upload)" : ""}
                  </button>
                ))}
              </div>
            )}

            {/* Mutually exclusive decision cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label
                className={`block rounded-lg border p-3.5 cursor-pointer transition-colors ${
                  ssnChoice === "keep_actual"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                    : "border-border hover:bg-muted/30"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="ssn-choice"
                    checked={ssnChoice === "keep_actual"}
                    onChange={() => setSsnChoice("keep_actual")}
                    className="mt-1"
                  />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">
                      Keep SSN on file (***-**-{d.worker?.ssnLast4})
                    </p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Marks ***-**-{selectedReported.last4} as an incorrectly reported SSN on {d.worker?.name} and closes this review item.
                    </p>
                  </div>
                </div>
              </label>

              <label
                className={`block rounded-lg border p-3.5 cursor-pointer transition-colors ${
                  ssnChoice === "use_reported"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                    : "border-border hover:bg-muted/30"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="ssn-choice"
                    checked={ssnChoice === "use_reported"}
                    onChange={() => setSsnChoice("use_reported")}
                    className="mt-1"
                  />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">
                      Update to reported SSN (***-**-{selectedReported.last4})
                    </p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Sets ***-**-{selectedReported.last4} as {d.worker?.name}'s primary SSN and preserves ***-**-{d.worker?.ssnLast4} in history.
                    </p>
                  </div>
                </div>
              </label>
            </div>

            {ssnChoice === "use_reported" && (
              <div className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium flex items-center gap-1.5">
                    <FileUp className="h-3.5 w-3.5 text-muted-foreground" /> SSN card or SSA letter (optional)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Attaching a document records a documented change and keeps the old SSN as Previous SSN.
                  </p>
                </div>
                <Input type="file" accept=".pdf,.png,.jpg,.jpeg" className="h-8 max-w-[240px] text-xs bg-background" />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground block" htmlFor="revamp-note">
                Internal review note (optional)
              </label>
              <Textarea
                id="revamp-note"
                value={ssnNote}
                onChange={(e) => setSsnNote(e.target.value)}
                placeholder="Record verification details (e.g., confirmed with payroll contact or SSA letter)…"
                rows={2}
                className="text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
              <Button
                variant="ghost"
                size="sm"
                className="px-0 text-muted-foreground hover:text-foreground"
                onClick={() => setShowOtherActions((prev) => !prev)}
              >
                {showOtherActions ? <ChevronUp className="mr-1 h-4 w-4" /> : <ChevronDown className="mr-1 h-4 w-4" />}
                Other actions & matching candidates ({d.candidates.length})
              </Button>
              <Button
                onClick={() =>
                  setResolvedBanner(
                    ssnChoice === "keep_actual"
                      ? `Confirmed SSN ending ${d.worker?.ssnLast4} for ${d.worker?.name} and closed this case.`
                      : `Updated ${d.worker?.name} to reported SSN ending ${selectedReported.last4} and closed this case.`,
                  )
                }
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Confirm correct SSN
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Secondary / Escalation Actions (Collapsed by default to eliminate competing cards) */}
        {showOtherActions && (
          <Card className="shadow-xs">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b">
                <div>
                  <h3 className="text-sm font-semibold">Alternative resolutions</h3>
                  <p className="text-xs text-muted-foreground">
                    Use these if this row actually belongs to a different person or requires a worker merge.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Button size="sm" variant="outline">
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Confirm upload as-is
                  </Button>
                  <Button size="sm" variant="outline">
                    <XCircle className="mr-1.5 h-3.5 w-3.5" /> Not the same person
                  </Button>
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Matching workers (strongest first)
                </p>
                {d.candidates.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border p-3.5 flex items-start justify-between gap-3 flex-wrap bg-background"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <a href="#candidate" onClick={(e) => e.preventDefault()} className="text-sm font-medium text-primary hover:underline">
                          {c.name}
                        </a>
                        <Badge variant={c.level === "strong" ? "secondary" : "outline"} className="text-[11px] font-normal">
                          {c.level} match
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground font-mono">
                        Sirius #{c.siriusId} · ***-**-{c.ssnLast4} · DOB {c.birthDate}
                      </p>
                      <ul className="list-disc pl-4 text-xs text-muted-foreground">
                        {c.reasons.map((r, i) => <li key={i}>{r}</li>)}
                      </ul>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Button size="sm" variant="outline">
                        <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5" /> Move hours here
                      </Button>
                      <Button size="sm" variant="outline">
                        <GitMerge className="mr-1.5 h-3.5 w-3.5" /> Merge workers
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
