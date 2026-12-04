import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  CheckCircle2,
  AlertCircle,
  Play,
  Loader2,
  ShieldCheck,
  Save,
  Send,
  Trash2,
  UserPlus,
  UserCheck,
  KeyRound,
  Undo2,
} from "lucide-react";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

type Decision = "use_existing" | "ssn_changed" | "create_new" | "remove";
type Level = "strong" | "medium";

interface MatchView {
  key: string;
  workerId?: string;
  rowIndex?: number;
  level: Level;
  name?: string | null;
  siriusId?: string | null;
  birthDate?: string | null;
  ssnLast4?: string | null;
  reportedByEmployer?: boolean;
  reasons: string[];
}

interface RowView {
  rowIndex: number;
  kind: "new_ssn" | "known_ssn";
  ssnMasked: string;
  firstName: string | null;
  lastName: string | null;
  dateOfBirth: string | null;
  level: Level | null;
  held: boolean;
  heldMessage: string | null;
  reviewItemId?: string;
  message: string | null;
  matches: MatchView[];
  hiddenMatches: boolean;
  choices: Decision[];
  decision: { decision: Decision; workerId: string | null; decidedAt: string; ssnChangePending: boolean } | null;
}

interface VerifyData {
  viewer: "staff" | "employer";
  blocking: boolean;
  processBlocker: string | null;
  scan: { checkedRows: number; completedAt: string; blocking: boolean } | null;
  outdated?: boolean;
  outstanding?: { strong: number; medium: number };
  rows?: RowView[];
}

type LocalDecision = { decision: Decision; workerId?: string | null } | null;

const DECISION_LABEL: Record<Decision, string> = {
  use_existing: "Use existing worker",
  ssn_changed: "SSN changed",
  create_new: "Different person — create new",
  remove: "Remove from this upload",
};

function LevelBadge({ level }: { level: Level | null }) {
  if (!level) return null;
  return level === "strong" ? (
    <Badge variant="destructive" data-testid="badge-level-strong">Strong match</Badge>
  ) : (
    <Badge variant="secondary" data-testid="badge-level-medium">Possible match</Badge>
  );
}

/**
 * `verify` step for the BAO monthly hours upload and its correction. Every
 * row is checked for a possible existing worker. Staff see every match with
 * its reasons; employer users see only workers they report (name and SSN
 * last 4), and a row matching anyone else is shown as sent to the fund for
 * review. Decisions are saved through the generic submit route; the server
 * enforces which choices each viewer has.
 */
export function VerifyNewWorkers({ wizardId, step }: WizardStepComponentProps) {
  const dataKey = ["/api/wizards", wizardId, "dispatch", step.id, "data"];
  const { data: stepData, isLoading } = useQuery<VerifyData>({ queryKey: dataKey });

  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, LocalDecision>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!stepData || hydrated) return;
    const initial: Record<string, LocalDecision> = {};
    for (const r of stepData.rows ?? []) {
      initial[String(r.rowIndex)] = r.decision ? { decision: r.decision.decision, workerId: r.decision.workerId } : null;
    }
    setDecisions(initial);
    setDirty(new Set());
    setHydrated(true);
  }, [stepData, hydrated]);

  const rows = stepData?.rows ?? [];
  const scan = stepData?.scan ?? null;
  const staff = stepData?.viewer === "staff";
  const blocking = !!stepData?.blocking;
  const runProgress = step.progress;
  const runFailed = runProgress?.status === "failed";
  const runActive = runProgress?.status === "in_progress";
  const heartbeatTime = Date.parse(runProgress?.heartbeatAt ?? "");
  const staleRun = runActive && (!Number.isFinite(heartbeatTime) || Date.now() - heartbeatTime > 120_000);

  const refresh = () => {
    setHydrated(false);
    queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
    queryClient.invalidateQueries({ queryKey: dataKey });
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
    setSaveSuccess(false);
    try {
      await apiRequest("POST", `/api/wizards/${wizardId}/dispatch/${step.id}/run`, {});
      await pollForCompletion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check failed");
      setIsScanning(false);
    }
  };

  const choose = (rowIndex: number, value: LocalDecision) => {
    const key = String(rowIndex);
    setSaveSuccess(false);
    setDecisions((d) => ({ ...d, [key]: value }));
    setDirty((s) => new Set(s).add(key));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSaveSuccess(false);
    try {
      const payload: Record<string, LocalDecision> = {};
      for (const key of Array.from(dirty)) payload[key] = decisions[key] ?? null;
      await apiRequest("POST", `/api/wizards/${wizardId}/dispatch/${step.id}/submit`, { input: { decisions: payload } });
      setSaveSuccess(true);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save decisions");
    } finally {
      setIsSaving(false);
    }
  };

  const decidable = rows.filter((r) => r.choices.length > 0);
  const decidedCount = decidable.filter((r) => decisions[String(r.rowIndex)]).length;
  const heldCount = rows.filter((r) => r.held).length;

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Verify Workers</CardTitle>
          <CardDescription>
            Check every row for a worker who may already be in our records before the upload is processed
          </CardDescription>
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
              <AlertTitle>Decisions needed before Process</AlertTitle>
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
                All {scan.checkedRows} rows were checked and none look like a different record of an existing
                worker. You can continue to the next step.
              </AlertDescription>
            </Alert>
          )}

          {!isScanning && scan && (
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="secondary" data-testid="badge-checked-count">{scan.checkedRows} rows checked</Badge>
                {rows.length > 0 && (
                  <Badge variant="outline" data-testid="badge-match-count">
                    {rows.length} row{rows.length === 1 ? "" : "s"} to review
                  </Badge>
                )}
                {decidable.length > 0 && (
                  <Badge variant={decidedCount === decidable.length ? "default" : "outline"} data-testid="badge-decided-count">
                    {decidedCount}/{decidable.length} decided
                  </Badge>
                )}
                {heldCount > 0 && (
                  <Badge variant="outline" data-testid="badge-held-count">{heldCount} sent to the fund for review</Badge>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={startScan} disabled={runActive} data-testid="button-rescan">
                <Play className="mr-2 h-4 w-4" />
                {runFailed ? "Retry Check" : "Check Again"}
              </Button>
            </div>
          )}

          {!isScanning && scan && rows.length > 0 && (
            <div className="space-y-4">
              <Separator />
              {rows.map((row) => {
                const local = decisions[String(row.rowIndex)] ?? null;
                const workerMatches = row.matches.filter((m) => m.workerId);
                const fileMatches = row.matches.filter((m) => m.rowIndex !== undefined);
                const employerHeld = row.held && !staff;
                return (
                  <Card key={row.rowIndex} data-testid={`card-verify-row-${row.rowIndex}`}
                    className={local?.decision === "remove" ? "border-destructive/50" : local ? "border-green-500/50" : ""}>
                    <CardContent className="pt-6 space-y-3">
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div>
                          <p className="font-medium" data-testid={`text-verify-name-${row.rowIndex}`}>
                            {[row.firstName, row.lastName].filter(Boolean).join(" ") || "(no name)"}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            SSN {row.ssnMasked}
                            {row.dateOfBirth ? ` · DOB ${row.dateOfBirth}` : ""}
                            {" · row "}
                            {row.rowIndex + 1}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {!employerHeld && <LevelBadge level={row.level} />}
                          {row.held && <Badge variant="outline" data-testid={`badge-held-${row.rowIndex}`}>Fund review</Badge>}
                        </div>
                      </div>

                      {employerHeld ? (
                        <Alert data-testid={`alert-held-${row.rowIndex}`}>
                          <Send className="h-4 w-4" />
                          <AlertDescription>
                            {row.heldMessage} This row is left out of this upload's hours and charges; the rest of
                            the upload can be submitted.
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <>
                          {row.held && staff && (
                            <p className="text-sm text-muted-foreground" data-testid={`text-held-staff-${row.rowIndex}`}>
                              Held for fund review: the employer does not report the matched worker. Deciding here
                              resolves the review item.
                            </p>
                          )}
                          {row.message && (
                            <p className="text-sm font-medium" data-testid={`text-row-message-${row.rowIndex}`}>{row.message}</p>
                          )}
                          {workerMatches.map((m) => (
                            <div key={m.key} className="rounded-md border p-3 space-y-2" data-testid={`match-${row.rowIndex}-${m.workerId}`}>
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="text-sm">
                                  <span className="font-medium">{m.name || "Existing worker"}</span>
                                  {m.siriusId ? ` (#${m.siriusId})` : ""}
                                  {m.birthDate ? ` · DOB ${m.birthDate}` : ""}
                                  {m.ssnLast4 ? ` · SSN ***-**-${m.ssnLast4}` : ""}
                                  {staff && m.reportedByEmployer === false && (
                                    <span className="text-muted-foreground"> · not reported by this employer</span>
                                  )}
                                </div>
                                <LevelBadge level={m.level} />
                              </div>
                              {m.reasons.length > 0 && (
                                <ul className="text-xs text-muted-foreground list-disc pl-4">
                                  {m.reasons.map((r, i) => <li key={i}>{r}</li>)}
                                </ul>
                              )}
                              <div className="flex gap-2 flex-wrap">
                                {row.choices.includes("use_existing") && (
                                  <Button size="sm"
                                    variant={local?.decision === "use_existing" && local.workerId === m.workerId ? "default" : "outline"}
                                    onClick={() => choose(row.rowIndex, { decision: "use_existing", workerId: m.workerId })}
                                    data-testid={`button-use-existing-${row.rowIndex}-${m.workerId}`}>
                                    <UserCheck className="mr-1 h-4 w-4" /> {DECISION_LABEL.use_existing}
                                  </Button>
                                )}
                                {row.choices.includes("ssn_changed") && (
                                  <Button size="sm"
                                    variant={local?.decision === "ssn_changed" && local.workerId === m.workerId ? "default" : "outline"}
                                    onClick={() => choose(row.rowIndex, { decision: "ssn_changed", workerId: m.workerId })}
                                    data-testid={`button-ssn-changed-${row.rowIndex}-${m.workerId}`}>
                                    <KeyRound className="mr-1 h-4 w-4" /> {DECISION_LABEL.ssn_changed}
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                          {fileMatches.map((m) => (
                            <div key={m.key} className="rounded-md border p-3 text-sm" data-testid={`match-${row.rowIndex}-row-${m.rowIndex}`}>
                              <div className="flex items-center justify-between gap-2">
                                <span>{m.reasons[0]}</span>
                                <LevelBadge level={m.level} />
                              </div>
                            </div>
                          ))}
                          {row.hiddenMatches && !row.message && (
                            <p className="text-sm text-muted-foreground">This worker may already be in our system.</p>
                          )}
                          <div className="flex gap-2 flex-wrap">
                            {row.choices.includes("create_new") && (
                              <Button size="sm" variant={local?.decision === "create_new" ? "default" : "outline"}
                                onClick={() => choose(row.rowIndex, { decision: "create_new" })}
                                data-testid={`button-create-new-${row.rowIndex}`}>
                                <UserPlus className="mr-1 h-4 w-4" /> {DECISION_LABEL.create_new}
                              </Button>
                            )}
                            {row.choices.includes("remove") && (
                              <Button size="sm" variant={local?.decision === "remove" ? "destructive" : "outline"}
                                onClick={() => choose(row.rowIndex, { decision: "remove" })}
                                data-testid={`button-remove-${row.rowIndex}`}>
                                <Trash2 className="mr-1 h-4 w-4" /> {DECISION_LABEL.remove}
                              </Button>
                            )}
                            {local && (
                              <Button size="sm" variant="ghost" onClick={() => choose(row.rowIndex, null)}
                                data-testid={`button-clear-${row.rowIndex}`}>
                                <Undo2 className="mr-1 h-4 w-4" /> Clear
                              </Button>
                            )}
                          </div>
                          {!row.choices.includes("create_new") && row.kind === "new_ssn" && row.level === "strong" && (
                            <p className="text-xs text-muted-foreground" data-testid={`text-strong-note-${row.rowIndex}`}>
                              A Strong match cannot be submitted as a new worker.
                            </p>
                          )}
                          {local?.decision === "ssn_changed" && (
                            <p className="text-xs text-muted-foreground">
                              Hours post to the existing worker. The SSN change itself is completed separately.
                            </p>
                          )}
                        </>
                      )}
                    </CardContent>
                  </Card>
                );
              })}

              {decidable.length > 0 && (
                <div className="flex items-center gap-3 flex-wrap">
                  <Button onClick={handleSave} disabled={isSaving || dirty.size === 0} data-testid="button-save-decisions">
                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Save Decisions
                  </Button>
                  {saveSuccess && (
                    <span className="text-sm text-green-600 dark:text-green-400 flex items-center gap-1" data-testid="text-save-success">
                      <CheckCircle2 className="h-4 w-4" /> Decisions saved
                    </span>
                  )}
                  <span className="text-sm text-muted-foreground" data-testid="text-verify-policy">
                    {blocking
                      ? "Every row listed here needs a decision before Process."
                      : "Matches are warnings for now. Undecided rows are processed as before, with a warning in the results."}
                  </span>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
