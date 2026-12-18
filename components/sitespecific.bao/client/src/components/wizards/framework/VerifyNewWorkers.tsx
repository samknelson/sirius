import { useState, useRef, useEffect, Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/contexts/AuthContext";
import { PersonalText } from "@/privacy/MaskMode";
import type { PersonalField } from "@shared/privacy/mask-mode";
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
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Play,
  Loader2,
  ShieldCheck,
  UserPlus,
  UserCheck,
  KeyRound,
  Undo2,
  FileUp,
  OctagonAlert,
  Info,
  GitMerge,
  ChevronDown,
  ChevronUp,
  Upload,
} from "lucide-react";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

type Mode = "post_and_flag" | "stop_and_resolve" | null;

interface DisplayPart {
  text: string;
  kind?: PersonalField;
}

interface WorkerView {
  workerId: string;
  name: string | null;
  siriusId?: string | null;
  birthDate?: string | null;
  ssnLast4: string | null;
}

interface ImpactView {
  scenario: string | null;
  workerRecord: string[];
  workerRecordParts?: DisplayPart[][];
  hours: string;
  hoursParts?: DisplayPart[];
  benefits: string;
  benefitsParts?: DisplayPart[];
  employerBalance: string;
  followUp: string | null;
  followUpParts?: DisplayPart[] | null;
  stop: { reason: string | null; resolve: string } | null;
  hoursValue: number;
  billedValue: string | null;
  workerDependent: boolean;
}

interface EarlierUploadView {
  wizardId: string;
  year: number;
  month: number;
  monthLabel: string;
  href: string;
}

interface RowView {
  rowIndex: number;
  rowReference: string;
  ssnMasked: string;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  scenario: string;
  scenarioLabel: string;
  flagged: boolean;
  level: "strong" | "medium" | null;
  reasons: string[];
  reasonParts?: DisplayPart[][];
  impact: ImpactView;
  employerNote: string | null;
  minimalEmployerPanel?: boolean;
  hardReject?: boolean;
  incorrectlyReportedConfirm?: boolean;
  sameFileRow?: number | null;
  sameFileRowSummary?: {
    rowNumber: number;
    firstName: string | null;
    lastName: string | null;
    ssnMasked: string;
    dateOfBirth: string | null;
    nearSsnMatch?: boolean;
  } | null;
  earlierUploads?: EarlierUploadView[];
  target: WorkerView | null;
  workers: WorkerView[];
  stopped: boolean;
  options: string[];
  canUploadDocument: boolean;
  decision: { kind: string; byStaff: boolean; decidedAt: string } | null;
  reviewItemId?: string;
  reviewStatus?: string | null;
  employerWaiting?: boolean;
}

interface VerifyData {
  viewer: "staff" | "employer";
  mode: Mode;
  processBlocker: string | null;
  fundContact: { phone: string | null; email: string | null };
  scan: { mode: Mode; checkedRows: number; completedAt: string; workMonth: string | null } | null;
  modeChanged?: boolean;
  outdated?: boolean;
  summary?: {
    flaggedRows: number;
    byScenario: Record<string, number>;
    hours: number;
    dollars: string;
    workerDependentRows: number;
    blockingRows: number;
  };
  rows?: RowView[];
}

const MODE_LABEL: Record<string, string> = {
  post_and_flag: "Post and flag",
  stop_and_resolve: "Stop and resolve",
};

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
  "confirm_incorrect_ssn",
  "ssn_changed",
  "create_new_b",
  "create_new_possible_dup",
]);

type EmployerFilter = "all" | "blocking" | "resolved" | "info";

function getEmployerIssueTag(row: RowView): string {
  if (row.hardReject || row.scenario === "C") return "Invalid SSN";
  if (row.scenario === "A") return "SSN mismatch";
  if (row.scenario === "B") return "SSN changed?";
  if (row.scenario === "new_worker") return "Possible duplicate";
  if (row.minimalEmployerPanel || row.scenario === "D") return "Info only";
  return row.scenarioLabel;
}

export function formatFundContactLine(
  fundContact: { phone: string | null; email: string | null },
  rowReference: string,
): string {
  const parts = [fundContact.phone?.trim(), fundContact.email?.trim()].filter(Boolean);
  if (parts.length > 0) {
    return `Questions? Contact the fund at ${parts.join(" / ")} and mention ${rowReference} of this upload.`;
  }
  return `Contact the fund and mention ${rowReference} of this upload.`;
}

function DisplayParts({ parts }: { parts: DisplayPart[] }) {
  return (
    <>
      {parts.map((part, idx) => (
        <Fragment key={idx}>
          {part.kind ? <PersonalText kind={part.kind}>{part.text}</PersonalText> : part.text}
        </Fragment>
      ))}
    </>
  );
}

function CandidateWorkerLabel({ worker, staff }: { worker: WorkerView; staff: boolean }) {
  return (
    <>
      {worker.name ? <PersonalText kind="name">{worker.name}</PersonalText> : "Unnamed worker"}
      {worker.ssnLast4 ? (
        <>
          {" · SSN ending "}
          <PersonalText kind="ssn">{worker.ssnLast4}</PersonalText>
        </>
      ) : null}
      {staff && worker.siriusId ? (
        <>
          {" · ID "}
          <PersonalText kind="identifier">{worker.siriusId}</PersonalText>
        </>
      ) : null}
      {staff && worker.birthDate ? (
        <>
          {" · born "}
          <PersonalText kind="dob">{worker.birthDate}</PersonalText>
        </>
      ) : null}
    </>
  );
}

/**
 * `verify` step for the BAO monthly hours upload and its correction
 * (duplicate workers v2). No row is held: every flagged row shows what will
 * happen to the worker record, hours, benefits and the employer balance.
 * In "Post and flag" every row posts and the fund follows up; in "Stop and
 * resolve" a stopped row must be resolved before Process. The server decides
 * what each action does and which actions each viewer has.
 */
export function VerifyNewWorkers({ wizardId, step }: WizardStepComponentProps) {
  const { hasPermission } = useAuth();
  const isAdmin = hasPermission("admin");
  const dataKey = ["/api/wizards", wizardId, "dispatch", step.id, "data"];
  const { data: stepData, isLoading } = useQuery<VerifyData>({ queryKey: dataKey });

  const [isScanning, setIsScanning] = useState(false);
  const [isReturningToUpload, setIsReturningToUpload] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, { message: string; mergeUrl?: string }>>({});
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [employerFilter, setEmployerFilter] = useState<EmployerFilter>("all");
  const [autoExpanded, setAutoExpanded] = useState(true);
  const autoScanKeyRef = useRef<string | null>(null);

  const rows = stepData?.rows ?? [];
  const scan = stepData?.scan ?? null;
  const outdated = Boolean(stepData?.outdated);
  const staff = stepData?.viewer === "staff";
  const runProgress = step.progress;
  const runFailed = runProgress?.status === "failed";
  const runActive = runProgress?.status === "in_progress";
  const heartbeatTime = Date.parse(runProgress?.heartbeatAt ?? "");
  const staleRun = runActive && (!Number.isFinite(heartbeatTime) || Date.now() - heartbeatTime > 120_000);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
    queryClient.invalidateQueries({ queryKey: dataKey });
  };

  const returnToUpload = async () => {
    if (isReturningToUpload) return;
    setIsReturningToUpload(true);
    setError(null);
    try {
      await apiRequest("PATCH", `/api/wizards/${wizardId}`, { currentStep: "upload" });
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not return to the Upload step");
    } finally {
      setIsReturningToUpload(false);
    }
  };

  const pollForCompletion = async () => {
    for (let attempt = 0; attempt < 60; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 1200 : 4000));
      const res = await fetch(`/api/wizards/${wizardId}`, { credentials: "include" });
      if (!res.ok) continue;
      const wizard = await res.json();
      const progress = wizard?.data?.progress?.[step.id]?.status;
      if (progress === "completed" || progress === "failed") {
        setIsScanning(false);
        refresh();
        if (progress === "failed") setError(wizard?.data?.progress?.[step.id]?.error || "Check failed");
        return;
      }
    }
    setError("The check is taking longer than expected. Please refresh the page to see the results.");
    setIsScanning(false);
  };

  const startScan = async () => {
    setIsScanning(true);
    setError(null);
    setRowErrors({});
    try {
      await apiRequest("POST", `/api/wizards/${wizardId}/dispatch/${step.id}/run`, {});
      await pollForCompletion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check failed");
      setIsScanning(false);
    }
  };

  // Auto-run Verify Workers when the step opens with no scan or an outdated
  // scan (e.g. after a new file was uploaded and validated).
  useEffect(() => {
    if (isLoading || !stepData || isScanning || runActive || runFailed || error) return;
    if (scan && !outdated) return;
    const key = `${wizardId}:${scan?.completedAt ?? "none"}:${outdated ? "outdated" : "empty"}`;
    if (autoScanKeyRef.current === key) return;
    autoScanKeyRef.current = key;
    void startScan();
  }, [isLoading, stepData, scan, outdated, isScanning, runActive, runFailed, error, wizardId]);

  const clearRowError = (rowIndex: number) => {
    setRowErrors((prev) => {
      if (!(rowIndex in prev)) return prev;
      const next = { ...prev };
      delete next[rowIndex];
      return next;
    });
  };

  const act = async (rowIndex: number, action: string, workerId?: string | null) => {
    setBusyRow(rowIndex);
    setError(null);
    clearRowError(rowIndex);
    try {
      const res = await fetch(`/api/wizards/${wizardId}/dispatch/${step.id}/submit`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: { rowIndex, action, ...(workerId ? { workerId } : {}) } }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setRowErrors((prev) => ({
          ...prev,
          [rowIndex]: {
            message: body.message || "Failed to save",
            ...(typeof body.mergeUrl === "string" ? { mergeUrl: body.mergeUrl } : {}),
          },
        }));
        return;
      }
      refresh();
    } catch (err) {
      setRowErrors((prev) => ({
        ...prev,
        [rowIndex]: { message: err instanceof Error ? err.message : "Failed to save" },
      }));
    } finally {
      setBusyRow(null);
    }
  };

  const uploadDocument = async (rowIndex: number, file: File, workerId?: string | null) => {
    setBusyRow(rowIndex);
    setError(null);
    clearRowError(rowIndex);
    try {
      const form = new FormData();
      form.append("rowIndex", String(rowIndex));
      if (workerId) form.append("workerId", workerId);
      form.append("file", file);
      const res = await fetch(`/api/wizards/${wizardId}/dispatch/${step.id}/upload`, {
        method: "POST", credentials: "include", body: form,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setRowErrors((prev) => ({
          ...prev,
          [rowIndex]: {
            message: body.message || "Failed to upload the SSN document",
            ...(typeof body.mergeUrl === "string" ? { mergeUrl: body.mergeUrl } : {}),
          },
        }));
        return;
      }
      refresh();
    } catch (err) {
      setRowErrors((prev) => ({
        ...prev,
        [rowIndex]: { message: err instanceof Error ? err.message : "Failed to upload the SSN document" },
      }));
    } finally {
      setBusyRow(null);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </CardContent>
      </Card>
    );
  }

  const mode = scan?.mode ?? stepData?.mode ?? null;
  const flaggedRows = rows.filter((r) => r.flagged);
  const otherRows = rows.filter((r) => !r.flagged);

  const employerBlockingCount = flaggedRows.filter((r) => r.stopped && !r.decision).length;
  const employerResolvedCount = flaggedRows.filter((r) => !!r.decision).length;
  const employerInfoCount = flaggedRows.filter((r) => !r.stopped && !r.decision).length;
  const employerActionableTotal = employerBlockingCount + employerResolvedCount;
  const employerProgressPct =
    employerActionableTotal > 0
      ? Math.round((employerResolvedCount / employerActionableTotal) * 100)
      : 100;

  const visibleFlaggedRows = staff
    ? flaggedRows
    : flaggedRows.filter((r) => {
        if (employerFilter === "blocking") return r.stopped && !r.decision;
        if (employerFilter === "resolved") return !!r.decision;
        if (employerFilter === "info") return !r.stopped && !r.decision;
        return true;
      });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle>Verify Workers</CardTitle>
                {scan?.workMonth && (
                  <Badge variant="secondary" className="font-normal">
                    {scan.workMonth}
                  </Badge>
                )}
              </div>
              <CardDescription>
                {staff
                  ? "Check every row for a worker who may already be in our records before the upload is processed"
                  : "Review rows that need attention before processing. Fixing your spreadsheet is usually fastest, or resolve eligible rows below."}
              </CardDescription>
            </div>
            {!isScanning && scan && (
              <div className="flex items-center gap-2 flex-wrap">
                <Button variant="outline" size="sm" onClick={startScan} disabled={runActive} data-testid="button-rescan">
                  <Play className="mr-2 h-4 w-4" /> Check again
                </Button>
                {!staff && employerBlockingCount > 0 && (
                  <Button
                    size="sm"
                    onClick={() => void returnToUpload()}
                    disabled={isReturningToUpload}
                    data-testid="button-upload-corrected-file"
                  >
                    <Upload className="mr-2 h-4 w-4" /> Upload corrected file
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <Alert variant="destructive" data-testid="alert-verify-error">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {runFailed && (
            <Alert variant="destructive" data-testid="alert-verify-run-failed">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Worker check failed</AlertTitle>
              <AlertDescription>
                {runProgress?.error || "The check did not finish."} This check is safe to retry after reviewing the failure details.
              </AlertDescription>
            </Alert>
          )}
          {staleRun && (
            <Alert data-testid="alert-verify-run-stale">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Worker check may still be running</AlertTitle>
              <AlertDescription>A stale heartbeat is not proof that the check stopped. Refresh status before retrying.</AlertDescription>
            </Alert>
          )}
          {stepData?.processBlocker && scan && (
            <Alert variant="destructive" data-testid="alert-verify-blocker">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Rows stop this upload</AlertTitle>
              <AlertDescription>{stepData.processBlocker}</AlertDescription>
            </Alert>
          )}

          {isScanning && (
            <div className="flex flex-col items-center justify-center p-12 space-y-4">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-muted-foreground">Checking workers…</p>
            </div>
          )}

          {!isScanning && !scan && (
            <div className="flex flex-col items-center justify-center p-12 space-y-4">
              <ShieldCheck className="h-12 w-12 text-muted-foreground" />
              <p className="text-muted-foreground text-center" data-testid="text-verify-ready">
                {stepData?.outdated
                  ? "This upload was checked by an older version of this step. Run the check again."
                  : "Ready to check the uploaded file for workers who may already be in our records."}
              </p>
              <Button onClick={startScan} size="lg" disabled={runActive} data-testid="button-start-scan">
                <Play className="mr-2 h-4 w-4" />
                {runFailed ? "Retry Check" : "Check Workers"}
              </Button>
            </div>
          )}

          {!isScanning && scan && rows.length === 0 && (
            <Alert data-testid="alert-no-matches">
              <CheckCircle2 className="h-4 w-4" />
              <AlertTitle>No possible duplicates</AlertTitle>
              <AlertDescription>
                All {scan.checkedRows} rows were checked and none needs a second look. You can continue to the next step.
              </AlertDescription>
            </Alert>
          )}

          {!isScanning && scan && outdated && (
            <Alert variant="destructive" data-testid="alert-verify-outdated">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>The file changed since the last check</AlertTitle>
              <AlertDescription className="flex items-center justify-between gap-3 flex-wrap">
                <span>The uploaded file or validation changed since this check ran. Re-check before continuing.</span>
                <Button variant="outline" size="sm" onClick={startScan} disabled={runActive} data-testid="button-recheck-verify">
                  <Play className="mr-2 h-4 w-4" /> Re-check
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {!isScanning && scan && stepData?.modeChanged && (
            <Alert variant="destructive" data-testid="alert-verify-mode-changed">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Upload setting changed</AlertTitle>
              <AlertDescription>
                The duplicate-worker upload setting changed since this check ran. Run the check again.
              </AlertDescription>
            </Alert>
          )}

          {!isScanning && scan && (
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="secondary" data-testid="badge-checked-count">{scan.checkedRows} rows checked</Badge>
                {isAdmin ? (
                  <Link
                    href="/config/duplicate-worker-uploads"
                    data-testid="link-duplicate-worker-uploads-settings"
                    className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                  >
                    <Badge variant="outline" className="cursor-pointer hover:bg-accent underline underline-offset-2" data-testid="badge-mode">
                      {mode ? MODE_LABEL[mode] : "Upload mode not set: matches are warnings only"}
                    </Badge>
                  </Link>
                ) : (
                  <Badge variant="outline" data-testid="badge-mode">
                    {mode ? MODE_LABEL[mode] : "Upload mode not set: matches are warnings only"}
                  </Badge>
                )}
              </div>
            </div>
          )}

          {!isScanning && scan && !staff && mode === "stop_and_resolve" && employerActionableTotal > 0 && (
            <div className="space-y-2 pt-1" data-testid="employer-progress-bar">
              <div className="flex items-center justify-between text-sm flex-wrap gap-2">
                <span className="font-medium flex items-center gap-2">
                  {employerBlockingCount === 0 ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span className="text-emerald-700 dark:text-emerald-400">
                        All blocking rows resolved — ready to continue
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      <span>
                        {employerResolvedCount} of {employerActionableTotal} blocking row{employerActionableTotal === 1 ? "" : "s"} resolved
                      </span>
                    </>
                  )}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${employerBlockingCount === 0 ? "bg-emerald-500" : "bg-primary"}`}
                  style={{ width: `${employerProgressPct}%` }}
                />
              </div>
            </div>
          )}

          {!isScanning && scan && stepData?.summary && flaggedRows.length > 0 && (
            <SummaryBar summary={stepData.summary} mode={mode} />
          )}

          {!isScanning && scan && !staff && flaggedRows.length > 1 && (
            <div className="flex items-center gap-2 flex-wrap pt-1" data-testid="employer-filter-tabs">
              {(
                [
                  { id: "all", label: `All flagged (${flaggedRows.length})` },
                  { id: "blocking", label: `Needs action (${employerBlockingCount})` },
                  { id: "resolved", label: `Resolved (${employerResolvedCount})` },
                  ...(employerInfoCount > 0 ? [{ id: "info" as const, label: `Info only (${employerInfoCount})` }] : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEmployerFilter(tab.id)}
                  data-testid={`filter-verify-${tab.id}`}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors border ${
                    employerFilter === tab.id
                      ? "bg-foreground text-background border-foreground"
                      : "bg-background text-muted-foreground border-border hover:bg-muted"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {!isScanning && scan && visibleFlaggedRows.map((row) => (
        <RowPanel
          key={row.rowIndex}
          row={row}
          staff={staff}
          mode={mode}
          busy={busyRow === row.rowIndex}
          returningToUpload={isReturningToUpload}
          rowError={rowErrors[row.rowIndex] ?? null}
          fundContact={stepData?.fundContact ?? { phone: null, email: null }}
          onAct={act}
          onUpload={uploadDocument}
          onReturnToUpload={() => void returnToUpload()}
        />
      ))}

      {!isScanning && scan && otherRows.length > 0 && (
        <Card data-testid="card-automatic-matches">
          <CardHeader className="pb-3">
            <button
              type="button"
              onClick={() => setAutoExpanded((prev) => !prev)}
              className="w-full flex items-center justify-between text-left gap-2"
              data-testid="toggle-automatic-matches"
            >
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Matched automatically ({otherRows.length})
                </CardTitle>
                <CardDescription>
                  These rows match a worker through an ID or name already on file. They post to that worker with no follow-up.
                </CardDescription>
              </div>
              {autoExpanded ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
            </button>
          </CardHeader>
          {autoExpanded && (
            <CardContent className="space-y-1 text-sm">
              {otherRows.map((r) => {
                const uploadedName = [r.firstName, r.lastName].filter(Boolean).join(" ");
                return (
                  <div key={r.rowIndex} data-testid={`row-automatic-${r.rowIndex}`}>
                    {r.rowReference}: {uploadedName ? <PersonalText kind="name">{uploadedName}</PersonalText> : ""} (
                    <PersonalText kind="ssn">{r.ssnMasked}</PersonalText>) —{" "}
                    {r.impact.workerRecordParts ? (
                      r.impact.workerRecordParts.map((parts, idx) => (
                        <Fragment key={idx}>
                          {idx > 0 ? "; " : null}
                          <DisplayParts parts={parts} />
                        </Fragment>
                      ))
                    ) : (
                      r.impact.workerRecord.join("; ")
                    )}
                  </div>
                );
              })}
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}

function SummaryBar({ summary, mode }: { summary: NonNullable<VerifyData["summary"]>; mode: Mode }) {
  return (
    <div className="rounded-md border p-3 flex flex-wrap items-center gap-3 text-sm" data-testid="summary-bar">
      <span className="font-medium" data-testid="text-summary-flagged">
        {summary.flaggedRows} flagged row{summary.flaggedRows === 1 ? "" : "s"}
      </span>
      {Object.entries(summary.byScenario).map(([scenario, count]) => (
        <Badge key={scenario} variant="outline" data-testid={`badge-summary-${scenario}`}>
          {SCENARIO_SHORT[scenario] ?? scenario}: {count}
        </Badge>
      ))}
      <span data-testid="text-summary-hours">{summary.hours} hours affected</span>
      <span data-testid="text-summary-dollars">${summary.dollars} billed on these rows</span>
      {summary.workerDependentRows > 0 && (
        <span data-testid="text-summary-worker-dependent">
          {summary.workerDependentRows} row{summary.workerDependentRows === 1 ? "" : "s"} with a worker-dependent charge
        </span>
      )}
      {mode === "stop_and_resolve" && (
        <Badge variant={summary.blockingRows > 0 ? "destructive" : "default"} data-testid="badge-summary-blocking">
          {summary.blockingRows} row{summary.blockingRows === 1 ? "" : "s"} blocking
        </Badge>
      )}
    </div>
  );
}

function RowPanel({
  row, staff, mode, busy, returningToUpload, rowError, fundContact, onAct, onUpload, onReturnToUpload,
}: {
  row: RowView;
  staff: boolean;
  mode: Mode;
  busy: boolean;
  returningToUpload: boolean;
  rowError: { message: string; mergeUrl?: string } | null;
  fundContact: { phone: string | null; email: string | null };
  onAct: (rowIndex: number, action: string, workerId?: string | null) => void;
  onUpload: (rowIndex: number, file: File, workerId?: string | null) => void;
  onReturnToUpload: () => void;
}) {
  const [otherWorkerId, setOtherWorkerId] = useState("");
  const [showOtherOptions, setShowOtherOptions] = useState(false);
  const [scenarioBFile, setScenarioBFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTargetWorkerIdRef = useRef<string | null>(null);
  const has = (o: string) => row.options.includes(o);
  const expandableEmployerOptions = row.options.filter((o) => EMPLOYER_ALTERNATIVE_OPTIONS.has(o));
  const canExpandOtherOptions = !row.hardReject && expandableEmployerOptions.length > 0;
  const uploadedName = [row.firstName, row.lastName].filter(Boolean).join(" ");
  const uploadedSsnLast4 = row.ssnMasked.slice(-4);
  const id = row.rowIndex;
  const minimalEmployer = !staff && !!row.minimalEmployerPanel;
  const employerResolved = !staff && !row.stopped && !!row.decision;
  const candidateWorkers = row.target && !row.workers.some((w) => w.workerId === row.target!.workerId)
    ? [...row.workers, row.target]
    : row.workers;
  const ssnDiffers = !!row.target?.ssnLast4 && row.target.ssnLast4 !== uploadedSsnLast4;
  const nameDiffers = !!row.target?.name && !!uploadedName && row.target.name.toLowerCase() !== uploadedName.toLowerCase();

  const cardClassName = !staff
    ? employerResolved
      ? "border-emerald-200 bg-emerald-50/30 dark:border-emerald-900/60 dark:bg-emerald-950/20"
      : row.stopped
        ? row.hardReject
          ? "border-l-4 border-l-destructive"
          : "border-l-4 border-l-amber-500"
        : undefined
    : row.stopped
      ? "border-destructive"
      : undefined;

  return (
    <Card data-testid={`card-verify-row-${id}`} className={cardClassName}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <CardTitle className="text-base" data-testid={`text-row-title-${id}`}>
              {row.rowReference}: {uploadedName ? <PersonalText kind="name">{uploadedName}</PersonalText> : "(no name)"}
            </CardTitle>
            <CardDescription data-testid={`text-row-description-${id}`}>
              SSN <PersonalText kind="ssn">{row.ssnMasked}</PersonalText>
              {row.dateOfBirth ? (
                <>
                  {" · born "}
                  <PersonalText kind="dob">{row.dateOfBirth}</PersonalText>
                </>
              ) : null}
            </CardDescription>
          </div>
          {!minimalEmployer && (
            <div className="flex items-center gap-2 flex-wrap">
              {!staff ? (
                <Badge
                  variant={row.hardReject ? "destructive" : "outline"}
                  className={
                    row.hardReject
                      ? undefined
                      : employerResolved
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                        : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
                  }
                  data-testid={`badge-scenario-${id}`}
                >
                  {getEmployerIssueTag(row)}
                </Badge>
              ) : (
                <Badge variant={row.stopped ? "destructive" : "secondary"} data-testid={`badge-scenario-${id}`}>
                  {row.scenarioLabel}
                </Badge>
              )}
              {row.stopped && <Badge variant="destructive" data-testid={`badge-stopped-${id}`}>Stops the upload</Badge>}
              {row.decision && (
                <Badge variant="outline" data-testid={`badge-decided-${id}`}>
                  {row.decision.kind === "review_resolved" ? "Resolved by the fund" : row.decision.byStaff ? "Decided by the fund" : "Resolved by you"}
                </Badge>
              )}
              {staff && row.employerWaiting && <Badge variant="outline" data-testid={`badge-waiting-${id}`}>Employer is waiting</Badge>}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {rowError && (
          <Alert variant="destructive" data-testid={`alert-row-error-${id}`}>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="space-y-2">
              <p>{rowError.message}</p>
              {rowError.mergeUrl && (
                <div>
                  <Button size="sm" variant="outline" asChild data-testid={`button-open-merge-${id}`}>
                    <Link href={rowError.mergeUrl}>
                      <GitMerge className="mr-2 h-4 w-4" /> Open merge wizard
                    </Link>
                  </Button>
                </div>
              )}
            </AlertDescription>
          </Alert>
        )}
        {!minimalEmployer && row.reasons.length > 0 && (
          <ul className="list-disc pl-5 text-muted-foreground" data-testid={`list-reasons-${id}`}>
            {row.reasons.map((r, i) => (
              <li key={i}>{row.reasonParts?.[i] ? <DisplayParts parts={row.reasonParts[i]} /> : r}</li>
            ))}
          </ul>
        )}
        {row.employerNote && (
          <Alert data-testid={`alert-employer-note-${id}`}>
            <Info className="h-4 w-4" />
            <AlertDescription>{row.employerNote}</AlertDescription>
          </Alert>
        )}

        {/* Item 1: Same-file duplicate detail card (employer supplied both rows). */}
        {!minimalEmployer && row.sameFileRowSummary && (
          <div className="rounded-lg border bg-muted/30 p-3 space-y-1.5" data-testid={`same-file-card-${id}`}>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Earlier row in this file (Row {row.sameFileRowSummary.rowNumber})
            </p>
            <div className="grid grid-cols-[5.5rem_1fr] gap-y-1 text-sm">
              <span className="text-muted-foreground">Name</span>
              <span className="font-medium">
                {[row.sameFileRowSummary.firstName, row.sameFileRowSummary.lastName].filter(Boolean).length > 0 ? (
                  <PersonalText kind="name">
                    {[row.sameFileRowSummary.firstName, row.sameFileRowSummary.lastName].filter(Boolean).join(" ")}
                  </PersonalText>
                ) : (
                  "(no name)"
                )}
              </span>
              <span className="text-muted-foreground">SSN</span>
              <span className="font-mono">
                <PersonalText kind="ssn">{row.sameFileRowSummary.ssnMasked}</PersonalText>
              </span>
              {row.sameFileRowSummary.dateOfBirth && (
                <>
                  <span className="text-muted-foreground">Birth date</span>
                  <span>
                    <PersonalText kind="dob">{row.sameFileRowSummary.dateOfBirth}</PersonalText>
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Employer side-by-side comparison when a matched worker on file is visible. */}
        {!staff && !minimalEmployer && row.target && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3" data-testid={`comparison-${id}`}>
            <div className="rounded-lg border bg-muted/30 p-3 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Your spreadsheet ({row.rowReference})
              </p>
              <div className="grid grid-cols-[5.5rem_1fr] gap-y-1 text-sm">
                <span className="text-muted-foreground">Name</span>
                <span className={nameDiffers ? "font-semibold text-amber-900 dark:text-amber-200" : "font-medium"}>
                  {uploadedName ? <PersonalText kind="name">{uploadedName}</PersonalText> : "(no name)"}
                </span>
                <span className="text-muted-foreground">SSN</span>
                <span
                  className={`font-mono ${
                    ssnDiffers
                      ? "font-semibold text-rose-700 bg-rose-50 dark:text-rose-200 dark:bg-rose-950/60 px-1.5 py-0.5 rounded w-fit"
                      : ""
                  }`}
                >
                  <PersonalText kind="ssn">{row.ssnMasked}</PersonalText>
                </span>
                {row.dateOfBirth && (
                  <>
                    <span className="text-muted-foreground">Birth date</span>
                    <span><PersonalText kind="dob">{row.dateOfBirth}</PersonalText></span>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Worker on file
              </p>
              <div className="grid grid-cols-[5.5rem_1fr] gap-y-1 text-sm">
                <span className="text-muted-foreground">Name</span>
                <span className="font-medium">
                  {row.target.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "Unnamed worker"}
                </span>
                {row.target.ssnLast4 && (
                  <>
                    <span className="text-muted-foreground">SSN ending</span>
                    <span
                      className={`font-mono ${
                        ssnDiffers
                          ? "font-semibold bg-muted px-1.5 py-0.5 rounded w-fit"
                          : ""
                      }`}
                    >
                      <PersonalText kind="ssn">{row.target.ssnLast4}</PersonalText>
                    </span>
                  </>
                )}
                {row.target.birthDate && (
                  <>
                    <span className="text-muted-foreground">Birth date</span>
                    <span><PersonalText kind="dob">{row.target.birthDate}</PersonalText></span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {!minimalEmployer && (
          <dl className="grid grid-cols-1 md:grid-cols-[10rem_1fr] gap-x-4 gap-y-1 rounded-md bg-muted/20 p-3 border" data-testid={`impact-${id}`}>
            {staff && row.impact.scenario && (<><dt className="font-medium">Scenario</dt><dd>{row.impact.scenario}</dd></>)}
            <dt className="font-medium">Worker record</dt>
            <dd data-testid={`impact-record-${id}`}>
              {row.impact.workerRecordParts ? (
                row.impact.workerRecordParts.map((parts, idx) => (
                  <Fragment key={idx}>
                    {idx > 0 ? ". " : null}
                    <DisplayParts parts={parts} />
                  </Fragment>
                ))
              ) : (
                row.impact.workerRecord.join(". ")
              )}
              .
            </dd>
            <dt className="font-medium">Hours</dt>
            <dd data-testid={`impact-hours-${id}`}>
              {row.impact.hoursParts ? <DisplayParts parts={row.impact.hoursParts} /> : row.impact.hours}
            </dd>
            <dt className="font-medium">Benefits</dt>
            <dd data-testid={`impact-benefits-${id}`}>
              {row.impact.benefitsParts ? <DisplayParts parts={row.impact.benefitsParts} /> : row.impact.benefits}
            </dd>
            <dt className="font-medium">Employer balance</dt>
            <dd data-testid={`impact-balance-${id}`}>{row.impact.employerBalance}</dd>
            {row.impact.followUp && (
              <>
                <dt className="font-medium">Follow-up</dt>
                <dd data-testid={`impact-followup-${id}`}>
                  {row.impact.followUpParts ? <DisplayParts parts={row.impact.followUpParts} /> : row.impact.followUp}
                </dd>
              </>
            )}
            {row.impact.stop && (
              <>
                <dt className="font-medium text-destructive">Why it stops</dt>
                <dd className="text-destructive" data-testid={`impact-stop-${id}`}>{row.impact.stop.reason}</dd>
              </>
            )}
          </dl>
        )}

        {/* Employer: fix-file primary action, with other options collapsed by default. */}
        {!staff && row.stopped && (
          <div className="rounded-lg border bg-muted/25 p-3.5 space-y-3" data-testid={`options-${id}`}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1 flex-1 min-w-[220px]" data-testid={`option-fix-file-${id}`}>
                <p className="font-medium" data-testid={`employer-headline-${id}`}>
                  We think you need to fix your file and upload it again.
                </p>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Correct this row in your spreadsheet and return to the Upload step to upload the corrected file.
                  {row.impact.stop?.reason ? ` ${row.impact.stop.reason}` : ""}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={row.hardReject ? "default" : "outline"}
                disabled={busy || returningToUpload}
                onClick={onReturnToUpload}
                data-testid={`button-return-upload-${id}`}
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" /> Return to Upload
              </Button>
            </div>
            {canExpandOtherOptions && (
              <div className="border-t pt-2.5 space-y-3">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="px-0 h-auto font-medium text-primary hover:bg-transparent hover:underline"
                  onClick={() => setShowOtherOptions((prev) => !prev)}
                  data-testid={`toggle-other-options-${id}`}
                >
                  {showOtherOptions ? (
                    <ChevronUp className="mr-1 h-4 w-4" />
                  ) : (
                    <ChevronDown className="mr-1 h-4 w-4" />
                  )}
                  See other ways to resolve this
                </Button>
                {showOtherOptions && (
                  <div className="space-y-3" data-testid={`other-options-panel-${id}`}>
                    {has("ssn_changed") && (
                      <div className="rounded-lg border bg-background p-3 space-y-2" data-testid={`option-ssn-changed-${id}`}>
                        <p className="font-medium">This is the same worker, and the SSN changed</p>
                        <p className="text-muted-foreground">
                          Posts these hours to {row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "this worker"}, saves the uploaded SSN (<PersonalText kind="ssn">{row.ssnMasked}</PersonalText>) as unconfirmed, and sends the change to the fund for review. This does not replace the worker's SSN on file until the fund confirms it.
                        </p>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground block" htmlFor={`employer-ssn-doc-${id}`}>
                            SSN card or SSA letter (optional)
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              id={`employer-ssn-doc-${id}`}
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg"
                              className="max-w-xs"
                              disabled={busy}
                              data-testid={`input-employer-ssn-file-${id}`}
                              onChange={(e) => setScenarioBFile(e.target.files?.[0] ?? null)}
                            />
                            {scenarioBFile && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => setScenarioBFile(null)}
                                data-testid={`button-clear-employer-ssn-file-${id}`}
                              >
                                Remove file
                              </Button>
                            )}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            if (scenarioBFile) {
                              onUpload(id, scenarioBFile, row.target?.workerId ?? null);
                              setScenarioBFile(null);
                            } else {
                              onAct(id, "ssn_changed", row.target?.workerId ?? null);
                            }
                          }}
                          data-testid={`button-ssn-changed-employer-${id}`}
                        >
                          <KeyRound className="mr-2 h-4 w-4" /> This is the same worker, and the SSN changed
                        </Button>
                      </div>
                    )}

                    {has("create_new_b") && (
                      <div className="rounded-lg border bg-background p-3 space-y-2" data-testid={`option-create-new-b-${id}`}>
                        <p className="font-medium">This is a different person, create a new worker</p>
                        <p className="text-muted-foreground">
                          Creates a new worker with the uploaded SSN (<PersonalText kind="ssn">{row.ssnMasked}</PersonalText>) and records that they are not a duplicate of {row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "the matched worker"}.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => onAct(id, "create")}
                          data-testid={`button-create-new-b-${id}`}
                        >
                          <UserPlus className="mr-2 h-4 w-4" /> This is a different person, create a new worker
                        </Button>
                      </div>
                    )}

                    {has("create_new_possible_dup") && (
                      <div className="rounded-lg border bg-background p-3 space-y-2" data-testid={`option-create-new-possible-dup-${id}`}>
                        <p className="font-medium">This is a new worker</p>
                        <p className="text-muted-foreground">
                          Creates a new worker with the uploaded SSN (<PersonalText kind="ssn">{row.ssnMasked}</PersonalText>).
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => onAct(id, "create")}
                          data-testid={`button-create-new-possible-dup-${id}`}
                        >
                          <UserPlus className="mr-2 h-4 w-4" /> This is a new worker
                        </Button>
                      </div>
                    )}

                    {has("confirm_incorrect_ssn") && (
                      <div className="rounded-lg border bg-background p-3 space-y-2" data-testid={`option-confirm-incorrect-ssn-${id}`}>
                        <p className="font-medium">
                          Yes, this is {row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "this worker"}
                        </p>
                        <p className="text-muted-foreground">
                          Posts these hours to <strong>{row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "this worker"}</strong> without changing their SSN on file, and logs your confirmation on the worker record.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => onAct(id, "confirm_incorrect_ssn")}
                          data-testid={`button-confirm-incorrect-ssn-${id}`}
                        >
                          <UserCheck className="mr-2 h-4 w-4" /> Yes, this is {row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "this worker"}
                        </Button>
                      </div>
                    )}

                    {has("acknowledge_a") && (
                      <div className="rounded-lg border bg-background p-3 space-y-2" data-testid={`option-acknowledge-a-${id}`}>
                        <p className="font-medium">
                          The SSN on file for {row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "this worker"}
                          {row.target?.ssnLast4 ? (
                            <>
                              , SSN ending <PersonalText kind="ssn">{row.target.ssnLast4}</PersonalText>
                            </>
                          ) : null} is wrong. Use the SSN in this file (ending <PersonalText kind="ssn">{uploadedSsnLast4}</PersonalText>) for this worker from now on.
                        </p>
                        <p className="text-muted-foreground">
                          Choosing this posts these hours to <strong>{row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "this worker"}</strong>, saves the uploaded SSN (<strong><PersonalText kind="ssn">{row.ssnMasked}</PersonalText></strong>) as Reported SSN (unconfirmed), records your name and the time you confirmed on the review item and this worker's log, and opens a fund review item ("Which SSN is right?").
                        </p>
                        {row.earlierUploads && row.earlierUploads.length > 0 && (
                          <div className="text-xs text-muted-foreground space-y-1" data-testid={`earlier-uploads-${id}`}>
                            <p className="font-medium">
                              Earlier uploads from your organization reporting {row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "this worker"}
                              {row.target?.ssnLast4 ? (
                                <>
                                  {" (SSN ending "}
                                  <PersonalText kind="ssn">{row.target.ssnLast4}</PersonalText>
                                  {")"}
                                </>
                              ) : null}:
                            </p>
                            <ul className="list-disc pl-5 space-y-0.5">
                              {row.earlierUploads.map((u) => (
                                <li key={u.wizardId}>
                                  <Link href={u.href} className="text-primary hover:underline" data-testid={`link-earlier-upload-${id}-${u.wizardId}`}>
                                    {u.monthLabel} upload
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => onAct(id, "acknowledge_a")}
                          data-testid={`button-acknowledge-a-${id}`}
                        >
                          <UserCheck className="mr-2 h-4 w-4" /> The SSN on file is wrong — use ending <PersonalText kind="ssn">{uploadedSsnLast4}</PersonalText> for {row.target?.name ? <PersonalText kind="name">{row.target.name}</PersonalText> : "this worker"}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {!staff && (
          <p className="text-muted-foreground" data-testid={`fund-contact-${id}`}>
            {formatFundContactLine(fundContact, row.rowReference)}
          </p>
        )}
        {!staff && has("clear") && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onAct(id, "clear")} data-testid={`button-clear-${id}`}>
            <Undo2 className="mr-2 h-4 w-4" /> Undo my choice
          </Button>
        )}

        {/* Staff override of the provisional decision. */}
        {staff && mode !== null && (
          <div className="rounded-md border p-3 space-y-2" data-testid={`staff-actions-${id}`}>
            <p className="font-medium">Fund decision</p>
            <div className="flex flex-wrap gap-2">
              {candidateWorkers.map((w) => (
                <Button key={`attach-${w.workerId}`} size="sm" variant="outline" disabled={busy}
                  onClick={() => onAct(id, "attach", w.workerId)} data-testid={`button-attach-${id}-${w.workerId}`}>
                  <UserCheck className="mr-2 h-4 w-4" /> Attach to <CandidateWorkerLabel worker={w} staff />
                </Button>
              ))}
              {candidateWorkers.map((w) => (
                <Button key={`ssn-nodoc-${w.workerId}`} size="sm" variant="outline" disabled={busy}
                  onClick={() => onAct(id, "ssn_changed", w.workerId)} data-testid={`button-ssn-changed-${id}-${w.workerId}`}>
                  <KeyRound className="mr-2 h-4 w-4" /> SSN changed: <CandidateWorkerLabel worker={w} staff /> (no document)
                </Button>
              ))}
              {candidateWorkers.map((w) => (
                <Button key={`ssn-doc-${w.workerId}`} size="sm" variant="outline" disabled={busy}
                  onClick={() => {
                    uploadTargetWorkerIdRef.current = w.workerId;
                    fileRef.current?.click();
                  }}
                  data-testid={`button-staff-upload-ssn-${id}-${w.workerId}`}>
                  <FileUp className="mr-2 h-4 w-4" /> SSN changed: <CandidateWorkerLabel worker={w} staff />, upload SSN document
                </Button>
              ))}
              {has("same_file_row") && row.sameFileRow != null && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onAct(id, "same_file_row")}
                  data-testid={`button-same-file-row-${id}`}
                >
                  <UserCheck className="mr-2 h-4 w-4" /> Same person as Row {row.sameFileRow}
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onAct(id, "create")} data-testid={`button-create-${id}`}>
                <UserPlus className="mr-2 h-4 w-4" /> Create a new worker
              </Button>
              {has("clear") && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => onAct(id, "clear")} data-testid={`button-staff-clear-${id}`}>
                  <Undo2 className="mr-2 h-4 w-4" /> Back to the provisional decision
                </Button>
              )}
            </div>
            <div className="flex gap-2 items-center">
              <Input value={otherWorkerId} onChange={(e) => setOtherWorkerId(e.target.value)}
                placeholder="Another worker's record ID" className="max-w-xs" data-testid={`input-other-worker-${id}`} />
              <Button size="sm" variant="outline" disabled={busy || !otherWorkerId.trim()}
                onClick={() => onAct(id, "attach", otherWorkerId.trim())} data-testid={`button-attach-other-${id}`}>
                Attach to this worker
              </Button>
            </div>
          </div>
        )}
        <input ref={fileRef} type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg"
          data-testid={`input-ssn-file-${id}`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            const targetWorkerId = uploadTargetWorkerIdRef.current ?? row.target?.workerId ?? null;
            uploadTargetWorkerIdRef.current = null;
            if (file) onUpload(id, file, targetWorkerId);
            e.target.value = "";
          }} />
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {!row.stopped && !row.decision && mode === "post_and_flag" && staff && (
          <p className="text-muted-foreground flex items-center gap-1"><CheckCircle2 className="h-4 w-4" /> Posts under the provisional decision unless you change it.</p>
        )}
        {row.stopped && staff && (
          <p className="text-destructive flex items-center gap-1"><OctagonAlert className="h-4 w-4" /> The employer cannot process this upload until this row is resolved.</p>
        )}
      </CardContent>
    </Card>
  );
}
