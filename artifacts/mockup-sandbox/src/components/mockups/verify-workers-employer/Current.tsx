import "./_group.css";
import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  AlertCircle,
  Play,
  UserPlus,
  UserCheck,
  KeyRound,
  Undo2,
  Info,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  INITIAL_ROWS,
  AUTOMATIC_ROWS,
  SCAN_META,
  formatFundContactLine,
  type RowView,
} from "./_data";

const SCENARIO_SHORT: Record<string, string> = {
  A: "Scenario A",
  B: "Scenario B",
  C: "Scenario C",
  D: "Scenario D",
  new_worker: "Possible duplicate",
  exact: "Alternate ID match",
};

const EMPLOYER_ALTERNATIVE_OPTIONS = new Set([
  "acknowledge_a",
  "ssn_changed",
  "create_new_b",
  "create_new_possible_dup",
]);

export function Current() {
  const [rows, setRows] = useState<RowView[]>(INITIAL_ROWS);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({ 3: true });
  const [files, setFiles] = useState<Record<number, File | null>>({});

  const blockingCount = rows.filter((r) => r.stopped && !r.decision).length;
  const totalHours = rows.reduce((acc, r) => acc + r.impact.hoursValue, 0);
  const totalDollars = rows
    .reduce((acc, r) => acc + (r.impact.billedValue ? parseFloat(r.impact.billedValue) : 0), 0)
    .toFixed(2);
  const byScenario = rows.reduce<Record<string, number>>((acc, r) => {
    acc[r.scenario] = (acc[r.scenario] ?? 0) + 1;
    return acc;
  }, {});

  const resolveRow = (rowIndex: number, kind: string, label: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowIndex === rowIndex
          ? {
              ...r,
              stopped: false,
              decision: { kind, label, byStaff: false, decidedAt: new Date().toISOString() },
              options: ["clear"],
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
    <div className="min-h-screen bg-background text-foreground p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Verify Workers</CardTitle>
            <CardDescription>
              Check every row for a worker who may already be in our records before the upload is processed
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {blockingCount > 0 && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Rows stop this upload</AlertTitle>
                <AlertDescription>
                  {blockingCount} row{blockingCount === 1 ? "" : "s"} must be resolved before this upload can be processed.
                </AlertDescription>
              </Alert>
            )}

            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="secondary">{SCAN_META.checkedRows} rows checked</Badge>
                <Badge variant="outline">Stop and resolve</Badge>
              </div>
              <Button variant="outline" size="sm">
                <Play className="mr-2 h-4 w-4" /> Check again
              </Button>
            </div>

            <div className="rounded-md border p-3 flex flex-wrap items-center gap-3 text-sm">
              <span className="font-medium">{rows.length} flagged rows</span>
              {Object.entries(byScenario).map(([scenario, count]) => (
                <Badge key={scenario} variant="outline">
                  {SCENARIO_SHORT[scenario] ?? scenario}: {count}
                </Badge>
              ))}
              <span>{totalHours} hours affected</span>
              <span>${totalDollars} billed on these rows</span>
              <Badge variant={blockingCount > 0 ? "destructive" : "default"}>
                {blockingCount} row{blockingCount === 1 ? "" : "s"} blocking
              </Badge>
            </div>
          </CardContent>
        </Card>

        {rows.map((row) => {
          const uploadedName = [row.firstName, row.lastName].filter(Boolean).join(" ");
          const uploadedSsnLast4 = row.ssnMasked.slice(-4);
          const minimalEmployer = !!row.minimalEmployerPanel;
          const has = (o: string) => row.options.includes(o);
          const canExpand =
            !row.hardReject && row.options.some((o) => EMPLOYER_ALTERNATIVE_OPTIONS.has(o));
          const isOpen = !!expanded[row.rowIndex];

          return (
            <Card key={row.rowIndex} className={row.stopped ? "border-destructive" : undefined}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <CardTitle className="text-base">
                      {row.rowReference}: {uploadedName || "(no name)"}
                    </CardTitle>
                    <CardDescription>
                      SSN {row.ssnMasked}
                      {row.dateOfBirth ? ` · born ${row.dateOfBirth}` : ""}
                    </CardDescription>
                  </div>
                  {!minimalEmployer && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={row.stopped ? "destructive" : "secondary"}>
                        {row.scenarioLabel}
                      </Badge>
                      {row.stopped && <Badge variant="destructive">Stops the upload</Badge>}
                      {row.decision && <Badge variant="outline">Resolved by you</Badge>}
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {!minimalEmployer && row.reasons.length > 0 && (
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {row.reasons.map((reason, i) => (
                      <li key={i}>{reason}</li>
                    ))}
                  </ul>
                )}
                {row.employerNote && (
                  <Alert>
                    <Info className="h-4 w-4" />
                    <AlertDescription>{row.employerNote}</AlertDescription>
                  </Alert>
                )}

                {!minimalEmployer && (
                  <dl className="grid grid-cols-1 md:grid-cols-[10rem_1fr] gap-x-4 gap-y-1">
                    {row.impact.scenario && (
                      <>
                        <dt className="font-medium">Scenario</dt>
                        <dd>{row.impact.scenario}</dd>
                      </>
                    )}
                    <dt className="font-medium">Worker record</dt>
                    <dd>{row.impact.workerRecord.join(". ")}.</dd>
                    <dt className="font-medium">Hours</dt>
                    <dd>{row.impact.hours}</dd>
                    <dt className="font-medium">Benefits</dt>
                    <dd>{row.impact.benefits}</dd>
                    <dt className="font-medium">Employer balance</dt>
                    <dd>{row.impact.employerBalance}</dd>
                    {row.impact.followUp && (
                      <>
                        <dt className="font-medium">Follow-up</dt>
                        <dd>{row.impact.followUp}</dd>
                      </>
                    )}
                    {row.stopped && row.impact.stop && (
                      <>
                        <dt className="font-medium text-destructive">Why it stops</dt>
                        <dd className="text-destructive">{row.impact.stop.reason}</dd>
                      </>
                    )}
                  </dl>
                )}

                {row.stopped && (
                  <div className="rounded-md border p-3 space-y-3">
                    <p className="font-medium">
                      We think you need to fix your file and upload it again.
                    </p>
                    <div className="space-y-1">
                      <p className="font-medium">Fix file and re-upload</p>
                      <p className="text-muted-foreground">
                        Correct this row in your spreadsheet and return to the Upload step to upload the corrected file.
                        {row.impact.stop?.reason ? ` ${row.impact.stop.reason}` : ""}
                      </p>
                    </div>
                    {canExpand && (
                      <div className="border-t pt-2 space-y-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="px-0 h-auto font-medium text-primary hover:bg-transparent hover:underline"
                          onClick={() =>
                            setExpanded((prev) => ({ ...prev, [row.rowIndex]: !prev[row.rowIndex] }))
                          }
                        >
                          {isOpen ? (
                            <ChevronUp className="mr-1 h-4 w-4" />
                          ) : (
                            <ChevronDown className="mr-1 h-4 w-4" />
                          )}
                          See other ways to resolve this
                        </Button>
                        {isOpen && (
                          <div className="space-y-4 pl-2 border-l-2">
                            {has("ssn_changed") && (
                              <div className="space-y-2">
                                <p className="font-medium">
                                  This is the same worker, and the SSN changed
                                </p>
                                <p className="text-muted-foreground">
                                  Posts these hours to {row.target?.name ?? "this worker"}, saves the uploaded SSN ({row.ssnMasked}) as unconfirmed, and sends the change to the fund for review. This does not replace the worker's SSN on file until the fund confirms it.
                                </p>
                                <div className="space-y-1">
                                  <label className="text-xs font-medium text-muted-foreground block">
                                    SSN card or SSA letter (optional)
                                  </label>
                                  <Input
                                    type="file"
                                    accept=".pdf,.png,.jpg,.jpeg"
                                    className="max-w-xs"
                                    onChange={(e) =>
                                      setFiles((prev) => ({
                                        ...prev,
                                        [row.rowIndex]: e.target.files?.[0] ?? null,
                                      }))
                                    }
                                  />
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    resolveRow(
                                      row.rowIndex,
                                      "ssn_changed",
                                      files[row.rowIndex]
                                        ? "Same worker, SSN changed (document attached)"
                                        : "Same worker, SSN changed",
                                    )
                                  }
                                >
                                  <KeyRound className="mr-2 h-4 w-4" /> This is the same worker, and the SSN changed
                                </Button>
                              </div>
                            )}

                            {has("create_new_b") && (
                              <div className="space-y-2">
                                <p className="font-medium">
                                  This is a different person, create a new worker
                                </p>
                                <p className="text-muted-foreground">
                                  Creates a new worker with the uploaded SSN ({row.ssnMasked}) and records that they are not a duplicate of {row.target?.name ?? "the matched worker"}.
                                </p>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    resolveRow(row.rowIndex, "create", "Created as a different worker")
                                  }
                                >
                                  <UserPlus className="mr-2 h-4 w-4" /> This is a different person, create a new worker
                                </Button>
                              </div>
                            )}

                            {has("create_new_possible_dup") && (
                              <div className="space-y-2">
                                <p className="font-medium">This is a new worker</p>
                                <p className="text-muted-foreground">
                                  Creates a new worker with the uploaded SSN ({row.ssnMasked}).
                                </p>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    resolveRow(row.rowIndex, "create", "Confirmed as new worker")
                                  }
                                >
                                  <UserPlus className="mr-2 h-4 w-4" /> This is a new worker
                                </Button>
                              </div>
                            )}

                            {has("acknowledge_a") && (
                              <div className="space-y-2">
                                <p className="font-medium">
                                  The SSN on file for {row.target?.name ?? "this worker"}, SSN ending {row.target?.ssnLast4} is wrong. Use the SSN in this file (ending {uploadedSsnLast4}) for this worker from now on.
                                </p>
                                <p className="text-muted-foreground">
                                  Choosing this posts these hours to <strong>{row.target?.name}</strong>, saves the uploaded SSN (<strong>{row.ssnMasked}</strong>) as Reported SSN (unconfirmed), records your name and the time you confirmed on the review item and this worker's log, and opens a fund review item ("Which SSN is right?").
                                </p>
                                {row.earlierUploads && row.earlierUploads.length > 0 && (
                                  <div className="text-xs text-muted-foreground space-y-1">
                                    <p className="font-medium">
                                      Earlier uploads from your organization reporting {row.target?.name} (SSN ending {row.target?.ssnLast4}):
                                    </p>
                                    <ul className="list-disc pl-5 space-y-0.5">
                                      {row.earlierUploads.map((u) => (
                                        <li key={u.wizardId}>
                                          <a href={u.href} onClick={(e) => e.preventDefault()} className="text-primary hover:underline">
                                            {u.monthLabel} upload
                                          </a>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    resolveRow(
                                      row.rowIndex,
                                      "acknowledge_a",
                                      `Use SSN ending ${uploadedSsnLast4} and send to fund for review`,
                                    )
                                  }
                                >
                                  <UserCheck className="mr-2 h-4 w-4" /> The SSN on file is wrong — use ending {uploadedSsnLast4} for {row.target?.name}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <p className="text-muted-foreground">
                  {formatFundContactLine(row.rowReference)}
                </p>

                {has("clear") && (
                  <Button size="sm" variant="ghost" onClick={() => undoRow(row.rowIndex)}>
                    <Undo2 className="mr-2 h-4 w-4" /> Undo my choice
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Matched automatically</CardTitle>
            <CardDescription>
              These rows match a worker through an ID or name already on file. They post to that worker with no follow-up.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {AUTOMATIC_ROWS.map((r) => (
              <div key={r.rowIndex}>
                {r.rowReference}: {r.name} ({r.ssnMasked}) — {r.summary}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
