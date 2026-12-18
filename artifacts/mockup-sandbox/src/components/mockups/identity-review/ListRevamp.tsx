import "./_group.css";
import { useState } from "react";
import {
  UserCheck,
  Search,
  Clock,
  FileCheck2,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  FileX2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { REVIEW_LIST_ITEMS, type ReviewListItem } from "./_data";

type QueueFilter = "all" | "waiting" | "ssn" | "duplicate" | "name";

export function ListRevamp() {
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"urgent" | "oldest">("urgent");

  const waitingCount = REVIEW_LIST_ITEMS.filter((i) => i.employerWaiting).length;
  const ssnCount = REVIEW_LIST_ITEMS.filter((i) => i.scenario === "A" || i.scenario === "B").length;
  const dupCount = REVIEW_LIST_ITEMS.filter((i) => i.scenario === "new_worker").length;
  const nameCount = REVIEW_LIST_ITEMS.filter((i) => i.scenario === "D").length;
  const docCount = REVIEW_LIST_ITEMS.filter((i) => i.documentAttached === true).length;

  const filtered = REVIEW_LIST_ITEMS.filter((item) => {
    if (filter === "waiting" && !item.employerWaiting) return false;
    if (filter === "ssn" && item.scenario !== "A" && item.scenario !== "B") return false;
    if (filter === "duplicate" && item.scenario !== "new_worker") return false;
    if (filter === "name" && item.scenario !== "D") return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      const hay = `${item.uploaded.name ?? ""} ${item.worker?.name ?? ""} ${item.employerName ?? ""} ${item.plainTag}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === "oldest") return b.daysOpen - a.daysOpen;
    if (a.employerWaiting !== b.employerWaiting) return a.employerWaiting ? -1 : 1;
    return b.daysOpen - a.daysOpen;
  });

  const borderFor = (item: ReviewListItem) => {
    if (item.employerWaiting) return "border-l-4 border-l-destructive";
    if (item.scenario === "A" || item.scenario === "B" || item.scenario === "new_worker") {
      return "border-l-4 border-l-amber-500";
    }
    return "border-l-4 border-l-slate-300";
  };

  return (
    <div className="min-h-screen bg-slate-50/70 text-foreground">
      {/* Header */}
      <header className="border-b bg-card px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
            <UserCheck className="h-4 w-4 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-tight">Worker Identity Review</h1>
            <p className="text-xs text-muted-foreground">
              Verify worker matches, SSN discrepancies, and employer-submitted SSN changes
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {waitingCount > 0 && (
            <Badge variant="destructive" className="gap-1">
              <AlertTriangle className="h-3 w-3" /> {waitingCount} employer waiting
            </Badge>
          )}
          <Badge variant="secondary" className="font-normal">
            {REVIEW_LIST_ITEMS.length} open total
          </Badge>
          <Badge variant="outline" className="font-normal">
            {docCount} with SSN doc
          </Badge>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
        {/* Filter & Search Toolbar Card (Verify Workers paradigm) */}
        <div className="rounded-xl border bg-card p-4 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by worker name, employer, or issue…"
                className="pl-9 h-9"
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">Sort:</span>
              <button
                type="button"
                onClick={() => setSortBy("urgent")}
                className={`px-2.5 py-1 rounded-md border font-medium ${
                  sortBy === "urgent" ? "bg-secondary text-foreground border-border" : "border-transparent text-muted-foreground hover:bg-muted"
                }`}
              >
                Employer waiting first
              </button>
              <button
                type="button"
                onClick={() => setSortBy("oldest")}
                className={`px-2.5 py-1 rounded-md border font-medium ${
                  sortBy === "oldest" ? "bg-secondary text-foreground border-border" : "border-transparent text-muted-foreground hover:bg-muted"
                }`}
              >
                Oldest first
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                { id: "all", label: `All open (${REVIEW_LIST_ITEMS.length})` },
                { id: "waiting", label: `Employer waiting (${waitingCount})` },
                { id: "ssn", label: `SSN verification (${ssnCount})` },
                { id: "duplicate", label: `Possible duplicates (${dupCount})` },
                { id: "name", label: `Name variations (${nameCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors border ${
                  filter === tab.id
                    ? "bg-foreground text-background border-foreground"
                    : "bg-background text-muted-foreground border-border hover:bg-muted"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Guided Queue Cards */}
        <div className="space-y-3.5">
          {filtered.map((item) => {
            const ssnDiffers = !!item.worker?.ssnLast4 && item.worker.ssnLast4 !== item.uploaded.ssnLast4;
            const nameDiffers = !!item.worker?.name && item.worker.name.toLowerCase() !== (item.uploaded.name ?? "").toLowerCase();

            return (
              <div
                key={item.id}
                className={`rounded-xl border bg-card p-4 shadow-xs hover:border-primary/40 transition-colors space-y-3.5 ${borderFor(item)}`}
              >
                {/* Top row: Issue tag + Employer waiting + Employer/Upload + Open CTA */}
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {item.employerWaiting && (
                        <Badge variant="destructive" className="text-[11px]">
                          Employer is waiting
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className="border-amber-300 bg-amber-50 text-amber-900 text-[11px]"
                      >
                        {item.plainTag}
                      </Badge>
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5" />
                        <span className="font-medium text-foreground">{item.employerName}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        · {item.uploadMonthLabel}
                        {item.rowIndex !== null ? ` · Row ${item.rowIndex + 1}` : ""}
                      </span>
                      <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                        · <Clock className="h-3 w-3" /> {item.daysOpen}d open
                      </span>
                    </div>
                    {item.reason && (
                      <p className="text-sm text-muted-foreground">{item.reason}</p>
                    )}
                  </div>
                  <Button size="sm" variant={item.employerWaiting ? "default" : "outline"} className="shrink-0">
                    Review case <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                  </Button>
                </div>

                {/* Compact Side-by-Side Comparison Strip */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg border bg-muted/30 px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Uploaded {item.rowIndex !== null ? `(Row ${item.rowIndex + 1})` : "(Direct report)"}
                      </p>
                      <p className={`text-sm ${nameDiffers ? "font-semibold text-amber-900" : "font-medium"}`}>
                        {item.uploaded.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        DOB {item.uploaded.dateOfBirth}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xs px-2 py-1 rounded ${
                        ssnDiffers
                          ? "font-semibold text-rose-700 bg-rose-50 border border-rose-200"
                          : "bg-background border text-foreground"
                      }`}
                    >
                      ***-**-{item.uploaded.ssnLast4}
                    </span>
                  </div>

                  <div className="rounded-lg border bg-background px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                    {item.worker ? (
                      <>
                        <div className="space-y-0.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Went to · Sirius #{item.worker.siriusId}
                          </p>
                          <p className="text-sm font-medium text-primary">
                            {item.worker.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            DOB {item.worker.birthDate}
                          </p>
                        </div>
                        <span
                          className={`font-mono text-xs px-2 py-1 rounded ${
                            ssnDiffers
                              ? "font-semibold bg-muted text-foreground"
                              : "bg-muted/50 text-muted-foreground"
                          }`}
                        >
                          ***-**-{item.worker.ssnLast4}
                        </span>
                      </>
                    ) : (
                      <div className="space-y-0.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Went to
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Not posted yet — awaiting match decision
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Evidence Footer Chips (only when present) */}
                {(item.employerAcknowledgment || typeof item.documentAttached === "boolean") && (
                  <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground pt-0.5">
                    {item.employerAcknowledgment && (
                      <span className="inline-flex items-center gap-1.5 text-foreground">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Employer acknowledged by <strong>{item.employerAcknowledgment.userName}</strong> ({item.employerAcknowledgment.acknowledgedAt})
                      </span>
                    )}
                    {item.documentAttached === true && (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                        <FileCheck2 className="h-3.5 w-3.5" /> SSN document attached
                      </span>
                    )}
                    {item.documentAttached === false && (
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <FileX2 className="h-3.5 w-3.5" /> No SSN document provided
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
