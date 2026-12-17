import "./_group.css";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  CheckCircle2,
  AlertTriangle,
  Upload,
  ChevronDown,
  ChevronUp,
  Undo2,
  Phone,
  Clock,
  DollarSign,
  Calendar,
  Info,
  FileUp,
  RefreshCw,
} from "lucide-react";
import {
  INITIAL_ROWS,
  AUTOMATIC_ROWS,
  SCAN_META,
  FUND_CONTACT,
  type RowView,
} from "./_data";

type FilterTab = "all" | "blocking" | "resolved" | "info";

interface AlternativeChoice {
  id: string;
  title: string;
  description: string;
  supportsUpload?: boolean;
  resolvedLabel: string;
}

function getAlternatives(row: RowView): AlternativeChoice[] {
  const ssnEnd = row.ssnMasked.slice(-4);
  const targetName = row.target?.name ?? "this worker";
  const choices: AlternativeChoice[] = [];
  if (row.options.includes("acknowledge_a")) {
    choices.push({
      id: "acknowledge_a",
      title: `Keep SSN ending ${ssnEnd} from this file and flag for fund review`,
      description: `Posts ${row.impact.hoursValue} hrs to ${targetName}, records ***-**-${ssnEnd} as unconfirmed, and logs your confirmation for the fund to verify which SSN is right.`,
      resolvedLabel: `Using SSN ending ${ssnEnd} for ${targetName} (sent to fund for review)`,
    });
  }
  if (row.options.includes("ssn_changed")) {
    choices.push({
      id: "ssn_changed",
      title: `Same worker — ${targetName}'s SSN changed`,
      description: `Posts ${row.impact.hoursValue} hrs to ${targetName} and sends the new SSN (ending ${ssnEnd}) to the fund to verify. Does not overwrite the SSN on file yet.`,
      supportsUpload: true,
      resolvedLabel: `Marked as SSN change for ${targetName} (sent to fund)`,
    });
  }
  if (row.options.includes("create_new_b")) {
    choices.push({
      id: "create_new_b",
      title: `Different person — create a new worker record`,
      description: `Creates a separate worker with SSN ${row.ssnMasked} and notes they are not a duplicate of ${targetName}.`,
      resolvedLabel: `Will create a new worker record (${row.ssnMasked})`,
    });
  }
  if (row.options.includes("create_new_possible_dup")) {
    choices.push({
      id: "create_new_possible_dup",
      title: `Confirm this is a new worker`,
      description: `Creates a new worker record with SSN ${row.ssnMasked} instead of matching ${targetName}.`,
      resolvedLabel: `Confirmed as new worker (${row.ssnMasked})`,
    });
  }
  return choices;
}

export function GuidedCards() {
  const [rows, setRows] = useState<RowView[]>(INITIAL_ROWS);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [openAlt, setOpenAlt] = useState<Record<number, boolean>>({ 3: true });
  const [selectedChoice, setSelectedChoice] = useState<Record<number, string>>({ 3: "acknowledge_a" });
  const [uploadedFiles, setUploadedFiles] = useState<Record<number, string>>({});
  const [showAuto, setShowAuto] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const totalBlockingInitial = INITIAL_ROWS.filter((r) => r.stopped).length;
  const remainingBlocking = rows.filter((r) => r.stopped && !r.decision).length;
  const resolvedCount = rows.filter((r) => !!r.decision).length;
  const infoCount = rows.filter((r) => !r.stopped && !r.decision).length;
  const progressPct = Math.round(((totalBlockingInitial - remainingBlocking) / Math.max(1, totalBlockingInitial)) * 100);

  const visibleRows = rows.filter((r) => {
    if (filter === "blocking") return r.stopped && !r.decision;
    if (filter === "resolved") return !!r.decision;
    if (filter === "info") return !r.stopped && !r.decision;
    return true;
  });

  const confirmAlternative = (row: RowView) => {
    const alts = getAlternatives(row);
    const chosenId = selectedChoice[row.rowIndex] ?? alts[0]?.id;
    const chosen = alts.find((a) => a.id === chosenId);
    if (!chosen) return;
    const fileNote = uploadedFiles[row.rowIndex] ? ` · attached ${uploadedFiles[row.rowIndex]}` : "";
    setRows((prev) =>
      prev.map((r) =>
        r.rowIndex === row.rowIndex
          ? {
              ...r,
              stopped: false,
              decision: {
                kind: chosen.id,
                label: `${chosen.resolvedLabel}${fileNote}`,
                byStaff: false,
                decidedAt: new Date().toISOString(),
              },
            }
          : r,
      ),
    );
  };

  const undoRow = (rowIndex: number) => {
    const original = INITIAL_ROWS.find((r) => r.rowIndex === rowIndex);
    if (!original) return;
    setRows((prev) => prev.map((r) => (r.rowIndex === rowIndex ? original : r)));
  };

  return (
    <div className="min-h-screen bg-slate-50/70 text-foreground p-6">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Top Progress & Filter Header */}
        <div className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight">Verify Workers</h1>
                <Badge variant="secondary" className="font-normal">
                  {SCAN_META.workMonth} · {SCAN_META.checkedRows} rows checked
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Review the rows that paused this upload. Fixing your spreadsheet is usually fastest, or you can resolve eligible rows below.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm">
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Re-check file
              </Button>
              <Button
                size="sm"
                variant="default"
                onClick={() => setUploadNotice("Would return you to the Upload step to submit a corrected spreadsheet.")}
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" /> Upload corrected file
              </Button>
            </div>
          </div>

          {uploadNotice && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-sm text-blue-900 flex items-center justify-between gap-3">
              <span>{uploadNotice}</span>
              <button
                type="button"
                className="text-xs font-medium underline"
                onClick={() => setUploadNotice(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Resolution progress bar */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium flex items-center gap-2">
                {remainingBlocking === 0 ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span className="text-emerald-700">All blocking rows resolved — ready for Preview</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    <span>
                      {totalBlockingInitial - remainingBlocking} of {totalBlockingInitial} blocking rows resolved
                    </span>
                  </>
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                Need help? Call {FUND_CONTACT.phone}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${remainingBlocking === 0 ? "bg-emerald-500" : "bg-primary"}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Filter pills */}
          <div className="flex items-center gap-2 flex-wrap pt-1">
            {(
              [
                { id: "all", label: `All flagged (${rows.length})` },
                { id: "blocking", label: `Needs action (${remainingBlocking})` },
                { id: "resolved", label: `Resolved (${resolvedCount})` },
                { id: "info", label: `Info only (${infoCount})` },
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

        {/* Row Cards */}
        <div className="space-y-4">
          {visibleRows.map((row) => {
            const uploadedName = [row.firstName, row.lastName].filter(Boolean).join(" ");
            const alts = getAlternatives(row);
            const isAltOpen = !!openAlt[row.rowIndex];
            const activeChoiceId = selectedChoice[row.rowIndex] ?? alts[0]?.id;

            // Collapsed 1-line state when resolved
            if (row.decision) {
              return (
                <div
                  key={row.rowIndex}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {row.rowReference}: {uploadedName}
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          ({row.ssnMasked})
                        </span>
                      </p>
                      <p className="text-xs text-emerald-800 truncate">{row.decision.label}</p>
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => undoRow(row.rowIndex)}>
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" /> Undo
                  </Button>
                </div>
              );
            }

            // Compact info-only card (cross-employer Scenario D)
            if (row.minimalEmployerPanel) {
              return (
                <div
                  key={row.rowIndex}
                  className="rounded-xl border bg-card px-4 py-3.5 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="flex items-start gap-3">
                    <Info className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-medium">
                        {row.rowReference}: {uploadedName}
                        <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
                          {row.ssnMasked}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {row.employerNote} No action needed from you.
                      </p>
                    </div>
                  </div>
                  <Badge variant="secondary" className="font-normal">
                    Info only
                  </Badge>
                </div>
              );
            }

            const ssnDiffers =
              !!row.target?.ssnLast4 && row.target.ssnLast4 !== row.ssnMasked.slice(-4);
            const nameDiffers =
              !!row.target?.name && row.target.name.toLowerCase() !== uploadedName.toLowerCase();

            return (
              <Card key={row.rowIndex} className="overflow-hidden border-l-4 border-l-amber-500">
                <CardContent className="p-5 space-y-4">
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {row.rowReference}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <h2 className="text-base font-semibold">{uploadedName}</h2>
                        <Badge
                          variant={row.hardReject ? "destructive" : "outline"}
                          className={
                            row.hardReject
                              ? ""
                              : "border-amber-300 bg-amber-50 text-amber-900"
                          }
                        >
                          {row.plainIssueTag}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{row.plainSummary}</p>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {row.impact.hoursValue} hrs
                      </span>
                      {row.impact.billedValue && (
                        <span className="inline-flex items-center gap-1">
                          <DollarSign className="h-3.5 w-3.5" />${row.impact.billedValue}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" /> {row.impact.benefitMonthLabel}
                      </span>
                    </div>
                  </div>

                  {/* Side-by-side comparison */}
                  {row.target && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="rounded-lg border bg-muted/30 p-3 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Your spreadsheet ({row.rowReference})
                        </p>
                        <div className="grid grid-cols-[5.5rem_1fr] gap-y-1 text-sm">
                          <span className="text-muted-foreground">Name</span>
                          <span className={nameDiffers ? "font-semibold text-amber-900" : "font-medium"}>
                            {uploadedName}
                          </span>
                          <span className="text-muted-foreground">SSN</span>
                          <span
                            className={`font-mono ${
                              ssnDiffers
                                ? "font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded w-fit"
                                : ""
                            }`}
                          >
                            {row.ssnMasked}
                          </span>
                          <span className="text-muted-foreground">Birth date</span>
                          <span>{row.dateOfBirth ?? "—"}</span>
                        </div>
                      </div>

                      <div className="rounded-lg border bg-card p-3 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Worker on file
                        </p>
                        <div className="grid grid-cols-[5.5rem_1fr] gap-y-1 text-sm">
                          <span className="text-muted-foreground">Name</span>
                          <span className="font-medium">{row.target.name}</span>
                          <span className="text-muted-foreground">SSN</span>
                          <span
                            className={`font-mono ${
                              ssnDiffers
                                ? "font-semibold text-foreground bg-muted px-1.5 py-0.5 rounded w-fit"
                                : ""
                            }`}
                          >
                            ***-**-{row.target.ssnLast4}
                          </span>
                          <span className="text-muted-foreground">Birth date</span>
                          <span>{row.target.birthDate ?? "—"}</span>
                        </div>
                        {row.earlierUploads && row.earlierUploads.length > 0 && (
                          <p className="text-xs text-muted-foreground pt-1 border-t">
                            Previously reported in:{" "}
                            {row.earlierUploads.map((u, idx) => (
                              <span key={u.wizardId}>
                                {idx > 0 ? ", " : ""}
                                <a
                                  href={u.href}
                                  onClick={(e) => e.preventDefault()}
                                  className="text-primary hover:underline font-medium"
                                >
                                  {u.monthLabel}
                                </a>
                              </span>
                            ))}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Primary Action Bar */}
                  <div className="rounded-lg border bg-slate-50 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="space-y-0.5">
                        <p className="text-sm font-medium">
                          {row.hardReject
                            ? "Fix this row in your spreadsheet and re-upload"
                            : "Recommended: fix this row in your spreadsheet and re-upload"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {row.hardReject
                            ? "Invalid SSNs cannot be resolved online."
                            : "Double-check the SSN in your payroll file before overriding."}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant={row.hardReject ? "default" : "outline"}
                          onClick={() =>
                            setUploadNotice(`Returning to Upload step to fix ${row.rowReference} (${uploadedName}).`)
                          }
                        >
                          <Upload className="mr-1.5 h-3.5 w-3.5" /> Return to Upload
                        </Button>
                        {alts.length > 0 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setOpenAlt((prev) => ({ ...prev, [row.rowIndex]: !prev[row.rowIndex] }))
                            }
                          >
                            {isAltOpen ? "Hide options" : "Resolve here instead"}
                            {isAltOpen ? (
                              <ChevronUp className="ml-1 h-4 w-4" />
                            ) : (
                              <ChevronDown className="ml-1 h-4 w-4" />
                            )}
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Clean mutually-exclusive alternative choices */}
                    {isAltOpen && alts.length > 0 && (
                      <div className="border-t pt-3 space-y-3">
                        <div className="space-y-2">
                          {alts.map((choice) => {
                            const checked = activeChoiceId === choice.id;
                            return (
                              <label
                                key={choice.id}
                                className={`block rounded-lg border p-3 cursor-pointer transition-colors ${
                                  checked
                                    ? "border-primary bg-background ring-1 ring-primary/20"
                                    : "border-border bg-background/60 hover:bg-background"
                                }`}
                              >
                                <div className="flex items-start gap-2.5">
                                  <input
                                    type="radio"
                                    name={`alt-${row.rowIndex}`}
                                    checked={checked}
                                    onChange={() =>
                                      setSelectedChoice((prev) => ({
                                        ...prev,
                                        [row.rowIndex]: choice.id,
                                      }))
                                    }
                                    className="mt-1"
                                  />
                                  <div className="space-y-1 flex-1">
                                    <p className="text-sm font-medium">{choice.title}</p>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                      {choice.description}
                                    </p>
                                    {choice.supportsUpload && checked && (
                                      <div className="pt-2 flex items-center gap-2 flex-wrap">
                                        <FileUp className="h-3.5 w-3.5 text-muted-foreground" />
                                        <span className="text-xs text-muted-foreground">
                                          SSN card or SSA letter (optional):
                                        </span>
                                        <Input
                                          type="file"
                                          accept=".pdf,.png,.jpg,.jpeg"
                                          className="h-8 max-w-[230px] text-xs"
                                          onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            setUploadedFiles((prev) => ({
                                              ...prev,
                                              [row.rowIndex]: f?.name ?? "",
                                            }));
                                          }}
                                        />
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" /> Questions about {row.rowReference}? {FUND_CONTACT.phone}
                          </span>
                          <Button size="sm" onClick={() => confirmAlternative(row)}>
                            Confirm & resolve {row.rowReference}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Collapsible Matched Automatically */}
        <div className="rounded-xl border bg-card">
          <button
            type="button"
            onClick={() => setShowAuto((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-muted/40 transition-colors rounded-xl"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span className="text-sm font-medium">
                Matched automatically ({AUTOMATIC_ROWS.length} rows)
              </span>
              <span className="text-xs text-muted-foreground">
                No action required
              </span>
            </div>
            {showAuto ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          </button>
          {showAuto && (
            <div className="px-4 pb-3 pt-1 border-t space-y-1.5 text-xs text-muted-foreground">
              {AUTOMATIC_ROWS.map((r) => (
                <div key={r.rowIndex}>
                  <span className="font-medium text-foreground">{r.rowReference}: {r.name}</span>{" "}
                  ({r.ssnMasked}) — {r.summary}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
