import "./_group.css";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  CheckCircle2,
  AlertCircle,
  Info,
  Upload,
  ArrowRight,
  Undo2,
  Clock,
  DollarSign,
  Calendar,
  FileUp,
  ChevronDown,
  ChevronUp,
  Phone,
} from "lucide-react";
import {
  INITIAL_ROWS,
  AUTOMATIC_ROWS,
  SCAN_META,
  FUND_CONTACT,
  type RowView,
} from "./_data";

interface ChoiceDef {
  id: string;
  label: string;
  detail: string;
  supportsUpload?: boolean;
  summary: string;
}

function getChoices(row: RowView): ChoiceDef[] {
  const ssnEnd = row.ssnMasked.slice(-4);
  const name = row.target?.name ?? "this worker";
  const out: ChoiceDef[] = [];
  if (row.options.includes("acknowledge_a")) {
    out.push({
      id: "acknowledge_a",
      label: `Use SSN ending ${ssnEnd} from this file`,
      detail: `Posts ${row.impact.hoursValue} hrs to ${name}, saves ***-**-${ssnEnd} as unconfirmed, and asks the fund to verify which SSN is right.`,
      summary: `Using SSN ending ${ssnEnd} (fund review requested)`,
    });
  }
  if (row.options.includes("ssn_changed")) {
    out.push({
      id: "ssn_changed",
      label: `Same worker — SSN changed to ending ${ssnEnd}`,
      detail: `Posts ${row.impact.hoursValue} hrs to ${name} and sends the SSN change to the fund for verification.`,
      supportsUpload: true,
      summary: `Reported SSN change for ${name}`,
    });
  }
  if (row.options.includes("create_new_b")) {
    out.push({
      id: "create_new_b",
      label: `Different person — create new worker`,
      detail: `Creates a separate worker with SSN ${row.ssnMasked} and marks them as not a duplicate of ${name}.`,
      summary: `Create separate worker (${row.ssnMasked})`,
    });
  }
  if (row.options.includes("create_new_possible_dup")) {
    out.push({
      id: "create_new_possible_dup",
      label: `Confirm as a new worker`,
      detail: `Creates a new worker record with SSN ${row.ssnMasked}.`,
      summary: `Confirmed new worker (${row.ssnMasked})`,
    });
  }
  return out;
}

export function TriageSplitView() {
  const [rows, setRows] = useState<RowView[]>(INITIAL_ROWS);
  const [selectedIdx, setSelectedIdx] = useState<number>(INITIAL_ROWS[0].rowIndex);
  const [chosenByRow, setChosenByRow] = useState<Record<number, string>>({});
  const [filesByRow, setFilesByRow] = useState<Record<number, string>>({});
  const [showAuto, setShowAuto] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const selected = rows.find((r) => r.rowIndex === selectedIdx) ?? rows[0];
  const blockingRows = rows.filter((r) => INITIAL_ROWS.find((o) => o.rowIndex === r.rowIndex)?.stopped);
  const infoRows = rows.filter((r) => !INITIAL_ROWS.find((o) => o.rowIndex === r.rowIndex)?.stopped);
  const unresolvedCount = blockingRows.filter((r) => r.stopped && !r.decision).length;
  const resolvedCount = blockingRows.length - unresolvedCount;

  const choices = getChoices(selected);
  const activeChoice = chosenByRow[selected.rowIndex] ?? "";

  const saveAndAdvance = () => {
    const def = choices.find((c) => c.id === activeChoice);
    if (!def) return;
    const fileTag = filesByRow[selected.rowIndex] ? ` · ${filesByRow[selected.rowIndex]}` : "";
    const nextRows = rows.map((r) =>
      r.rowIndex === selected.rowIndex
        ? {
            ...r,
            stopped: false,
            decision: {
              kind: def.id,
              label: `${def.summary}${fileTag}`,
              byStaff: false,
              decidedAt: new Date().toISOString(),
            },
          }
        : r,
    );
    setRows(nextRows);
    const nextUnresolved = nextRows.find((r) => r.stopped && !r.decision && r.rowIndex !== selected.rowIndex);
    if (nextUnresolved) setSelectedIdx(nextUnresolved.rowIndex);
  };

  const undoSelected = () => {
    const orig = INITIAL_ROWS.find((r) => r.rowIndex === selected.rowIndex);
    if (!orig) return;
    setRows((prev) => prev.map((r) => (r.rowIndex === selected.rowIndex ? orig : r)));
  };

  const uploadedName = [selected.firstName, selected.lastName].filter(Boolean).join(" ");
  const ssnDiffers =
    !!selected.target?.ssnLast4 && selected.target.ssnLast4 !== selected.ssnMasked.slice(-4);
  const nameDiffers =
    !!selected.target?.name && selected.target.name.toLowerCase() !== uploadedName.toLowerCase();

  return (
    <div className="min-h-screen bg-slate-50 text-foreground flex flex-col">
      {/* Top Status Bar */}
      <header className="border-b bg-card px-6 py-3.5 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold tracking-tight">Verify Workers</h1>
          <span className="text-xs text-muted-foreground">
            {SCAN_META.workMonth} · {SCAN_META.checkedRows} rows checked
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-sm">
            {unresolvedCount === 0 ? (
              <Badge className="bg-emerald-600 hover:bg-emerald-600">
                All {blockingRows.length} resolved
              </Badge>
            ) : (
              <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">
                {resolvedCount} / {blockingRows.length} blocking rows resolved
              </Badge>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setBanner("Navigating back to the Upload step to upload a corrected spreadsheet.")}
          >
            <Upload className="mr-1.5 h-3.5 w-3.5" /> Upload corrected file
          </Button>
          <Button size="sm" disabled={unresolvedCount > 0}>
            Continue to Preview <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        </div>
      </header>

      {banner && (
        <div className="bg-blue-50 border-b border-blue-200 px-6 py-2 text-xs text-blue-900 flex items-center justify-between">
          <span>{banner}</span>
          <button type="button" className="underline font-medium" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Split Pane */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[310px_1fr] max-w-6xl w-full mx-auto">
        {/* Left Queue */}
        <aside className="border-r bg-card/80 flex flex-col">
          <div className="p-3 border-b">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
              Needs your action ({unresolvedCount} remaining)
            </p>
          </div>
          <div className="divide-y">
            {blockingRows.map((row) => {
              const name = [row.firstName, row.lastName].filter(Boolean).join(" ");
              const active = row.rowIndex === selected.rowIndex;
              const resolved = !!row.decision;
              return (
                <button
                  key={row.rowIndex}
                  type="button"
                  onClick={() => setSelectedIdx(row.rowIndex)}
                  className={`w-full text-left px-4 py-3 transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? "bg-primary/8 border-l-2 border-l-primary"
                      : "hover:bg-muted/50 border-l-2 border-l-transparent"
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {row.rowReference}
                      </span>
                      <span className="text-sm font-medium truncate">{name}</span>
                    </div>
                    <p className="text-xs font-mono text-muted-foreground">{row.ssnMasked}</p>
                    <p
                      className={`text-[11px] font-medium ${
                        resolved
                          ? "text-emerald-700"
                          : row.hardReject
                            ? "text-rose-700"
                            : "text-amber-800"
                      }`}
                    >
                      {resolved ? "Resolved" : row.plainIssueTag}
                    </p>
                  </div>
                  {resolved ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        row.hardReject ? "text-rose-600" : "text-amber-500"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Informational rows */}
          <div className="p-3 border-y bg-muted/20">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
              Informational ({infoRows.length})
            </p>
          </div>
          <div className="divide-y">
            {infoRows.map((row) => {
              const name = [row.firstName, row.lastName].filter(Boolean).join(" ");
              const active = row.rowIndex === selected.rowIndex;
              return (
                <button
                  key={row.rowIndex}
                  type="button"
                  onClick={() => setSelectedIdx(row.rowIndex)}
                  className={`w-full text-left px-4 py-3 transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? "bg-primary/8 border-l-2 border-l-primary"
                      : "hover:bg-muted/50 border-l-2 border-l-transparent"
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {row.rowReference}
                      </span>
                      <span className="text-sm font-medium truncate">{name}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">Matched · no action needed</p>
                  </div>
                  <Info className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                </button>
              );
            })}
          </div>

          {/* Collapsible automatic matches */}
          <div className="mt-auto border-t">
            <button
              type="button"
              onClick={() => setShowAuto((p) => !p)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-xs text-muted-foreground hover:bg-muted/40"
            >
              <span>Matched automatically ({AUTOMATIC_ROWS.length})</span>
              {showAuto ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {showAuto && (
              <div className="px-4 pb-3 space-y-1 text-xs text-muted-foreground">
                {AUTOMATIC_ROWS.map((r) => (
                  <p key={r.rowIndex}>
                    <span className="font-medium text-foreground">{r.rowReference}:</span> {r.name}
                  </p>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Right Focus Workspace */}
        <main className="p-6 space-y-5 overflow-y-auto">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{selected.rowReference}</Badge>
                <h2 className="text-lg font-semibold">{uploadedName}</h2>
                {selected.decision ? (
                  <Badge className="bg-emerald-600 hover:bg-emerald-600">Resolved</Badge>
                ) : selected.minimalEmployerPanel ? (
                  <Badge variant="outline">Info only</Badge>
                ) : (
                  <Badge
                    variant={selected.hardReject ? "destructive" : "outline"}
                    className={selected.hardReject ? "" : "border-amber-300 bg-amber-50 text-amber-900"}
                  >
                    {selected.plainIssueTag}
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">{selected.plainSummary}</p>
            </div>
          </div>

          {/* Impact metrics strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg border bg-card px-3.5 py-2.5">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" /> Reported hours
              </p>
              <p className="text-sm font-semibold mt-0.5">
                {selected.impact.hoursValue} hrs ({SCAN_META.workMonth})
              </p>
            </div>
            <div className="rounded-lg border bg-card px-3.5 py-2.5">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                <DollarSign className="h-3 w-3" /> Billed amount
              </p>
              <p className="text-sm font-semibold mt-0.5">
                ${selected.impact.billedValue ?? "0.00"}
              </p>
            </div>
            <div className="rounded-lg border bg-card px-3.5 py-2.5">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Calendar className="h-3 w-3" /> Eligibility month
              </p>
              <p className="text-sm font-semibold mt-0.5">{selected.impact.benefitMonthLabel}</p>
            </div>
          </div>

          {/* 2-Column Identity Diff Table */}
          {selected.target && (
            <div className="rounded-xl border bg-card overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="py-2.5 px-4 font-medium w-32">Field</th>
                    <th className="py-2.5 px-4 font-medium">Your spreadsheet ({selected.rowReference})</th>
                    <th className="py-2.5 px-4 font-medium">Worker on file</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <td className="py-2.5 px-4 text-muted-foreground">Name</td>
                    <td className={`py-2.5 px-4 ${nameDiffers ? "font-semibold bg-amber-50/70" : "font-medium"}`}>
                      {uploadedName}
                    </td>
                    <td className="py-2.5 px-4 font-medium">{selected.target.name}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-muted-foreground">SSN</td>
                    <td className={`py-2.5 px-4 font-mono ${ssnDiffers ? "font-semibold text-rose-700 bg-rose-50/70" : ""}`}>
                      {selected.ssnMasked}
                    </td>
                    <td className="py-2.5 px-4 font-mono">***-**-{selected.target.ssnLast4}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-muted-foreground">Birth date</td>
                    <td className="py-2.5 px-4">{selected.dateOfBirth ?? "—"}</td>
                    <td className="py-2.5 px-4">{selected.target.birthDate ?? "—"}</td>
                  </tr>
                </tbody>
              </table>
              {selected.earlierUploads && selected.earlierUploads.length > 0 && (
                <div className="px-4 py-2.5 border-t bg-muted/20 text-xs text-muted-foreground">
                  Previously reported by your organization in{" "}
                  {selected.earlierUploads.map((u, idx) => (
                    <span key={u.wizardId}>
                      {idx > 0 ? " and " : ""}
                      <a href={u.href} onClick={(e) => e.preventDefault()} className="text-primary font-medium hover:underline">
                        {u.monthLabel}
                      </a>
                    </span>
                  ))}
                  .
                </div>
              )}
            </div>
          )}

          {/* Resolution Area */}
          {selected.decision ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-emerald-950">Choice saved for {selected.rowReference}</p>
                  <p className="text-xs text-emerald-800 mt-0.5">{selected.decision.label}</p>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={undoSelected}>
                <Undo2 className="mr-1.5 h-3.5 w-3.5" /> Change choice
              </Button>
            </div>
          ) : selected.minimalEmployerPanel ? (
            <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground flex items-start gap-2.5">
              <Info className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{selected.employerNote} This row does not block processing.</span>
            </div>
          ) : (
            <div className="rounded-xl border bg-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap pb-3 border-b">
                <div>
                  <p className="text-sm font-semibold">
                    Option 1 (Recommended): Fix in your spreadsheet
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {selected.hardReject
                      ? "Correct the invalid SSN in your spreadsheet and upload the file again."
                      : "If this was a typo in payroll, correct the spreadsheet and re-upload."}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={selected.hardReject ? "default" : "outline"}
                  onClick={() => setBanner(`Returning to Upload step to fix ${selected.rowReference}.`)}
                >
                  <Upload className="mr-1.5 h-3.5 w-3.5" /> Go to Upload step
                </Button>
              </div>

              {choices.length > 0 && (
                <div className="space-y-3">
                  <p className="text-sm font-semibold">
                    Option 2: Resolve {selected.rowReference} without re-uploading
                  </p>
                  <div className="space-y-2">
                    {choices.map((c) => {
                      const picked = activeChoice === c.id;
                      return (
                        <label
                          key={c.id}
                          className={`block rounded-lg border p-3 cursor-pointer transition-colors ${
                            picked
                              ? "border-primary bg-primary/5"
                              : "border-border hover:bg-muted/30"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <input
                              type="radio"
                              name={`triage-${selected.rowIndex}`}
                              checked={picked}
                              onChange={() =>
                                setChosenByRow((prev) => ({ ...prev, [selected.rowIndex]: c.id }))
                              }
                              className="mt-1"
                            />
                            <div className="space-y-1 flex-1">
                              <p className="text-sm font-medium">{c.label}</p>
                              <p className="text-xs text-muted-foreground">{c.detail}</p>
                              {c.supportsUpload && picked && (
                                <div className="pt-2 flex items-center gap-2 flex-wrap">
                                  <FileUp className="h-3.5 w-3.5 text-muted-foreground" />
                                  <span className="text-xs text-muted-foreground">
                                    Optional SSA document:
                                  </span>
                                  <Input
                                    type="file"
                                    accept=".pdf,.png,.jpg,.jpeg"
                                    className="h-8 max-w-[230px] text-xs"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      setFilesByRow((prev) => ({
                                        ...prev,
                                        [selected.rowIndex]: f?.name ?? "",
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
                  <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                    <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                      <Phone className="h-3 w-3" /> Mention {selected.rowReference} if calling {FUND_CONTACT.phone}
                    </span>
                    <Button size="sm" disabled={!activeChoice} onClick={saveAndAdvance}>
                      Save & next row <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
