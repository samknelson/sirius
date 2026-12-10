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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Play,
  Loader2,
  ArrowRightLeft,
  Save,
} from "lucide-react";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

interface ValidationError {
  rowIndex: number;
  field: string;
  message: string;
  value?: any;
}

interface SsnWarning {
  rowIndex: number;
  value?: any;
  message: string;
}

interface ValidationResults {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errors: ValidationError[];
  errorSummary: Record<string, number>;
  unmappedStatuses?: string[];
  ssnWarnings?: SsnWarning[];
  dobWarnings?: SsnWarning[];
  completedAt?: string;
}

interface EmploymentStatusOption {
  id: string;
  name: string;
  code: string;
  employed: boolean;
}

interface ValidateData {
  validationResults: ValidationResults | null;
  existingMappings: Array<{ sourceStatus: string; targetStatusId: string }>;
  persistenceProblem?: string | null;
}

interface LiveWizard {
  data?: { progress?: Record<string, { status?: string; error?: string; percentComplete?: number; heartbeatAt?: string }>; validationResults?: ValidationResults };
}

/**
 * `validate` step for feeds with employment-status mappings, in the plugin
 * framework. Runs validation via the fixed dispatcher run route
 * (`POST /api/wizards/:id/dispatch/:stepId/run`), polls the wizard load
 * route for completion, and saves employment-status mappings through the
 * SAME generic submit route — no wizard-specific endpoint (the legacy
 * EventSource `/validate` and `/status-mappings` routes are gone).
 */
export function StatusMappingValidate({ wizardId, step }: WizardStepComponentProps) {
  const [isValidating, setIsValidating] = useState(false);
  const [stalled, setStalled] = useState(false);
  const { data: stepData, isLoading, error: stepReadError } = useQuery<ValidateData>({
    queryKey: ["/api/wizards", wizardId, "dispatch", step.id, "data"],
    refetchInterval: stalled ? 4000 : false,
  });
  const { data: liveWizard, error: pollingError, refetch: refreshStatus } = useQuery<LiveWizard>({
    queryKey: [`/api/wizards/${wizardId}`],
    refetchInterval: (query) =>
      isValidating || query.state.status === "error" || (query.state.data as LiveWizard | undefined)?.data?.progress?.[step.id]?.status === "in_progress"
        ? 4000 : false,
    refetchIntervalInBackground: true,
    retry: 1,
  });

  const [results, setResults] = useState<ValidationResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mappingError, setMappingError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [statusMappings, setStatusMappings] = useState<Record<string, string>>(
    {},
  );
  const [isSavingMappings, setIsSavingMappings] = useState(false);
  const [mappingSaveSuccess, setMappingSaveSuccess] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!stepData || hydrated) return;
    setResults(stepData.validationResults ?? null);
    setHydrated(true);
  }, [stepData, hydrated]);

  const progress = liveWizard?.data?.progress?.[step.id];
  useEffect(() => {
    if (progress?.status !== "in_progress") {
      setStalled(false);
      return;
    }
    const heartbeatTime = progress.heartbeatAt ? Date.parse(progress.heartbeatAt) : NaN;
    const expiresAt = heartbeatTime + 120_000;
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      setStalled(true);
      return;
    }
    setStalled(false);
    // Query data can be structurally identical on every poll after a crash.
    // The timer, not a query render, must reveal Retry at lease expiry.
    const timer = setTimeout(() => setStalled(true), expiresAt - Date.now() + 1);
    return () => clearTimeout(timer);
  }, [progress?.status, progress?.heartbeatAt]);
  useEffect(() => {
    if (progress?.status === "in_progress") {
      setIsValidating(true);
      setStartError(null);
      setError(null);
      setResults(null);
    } else if (progress?.status === "completed" || progress?.status === "failed") {
      setIsValidating(false);
      if (progress.status === "failed") {
        setResults(null);
        setError(progress.error || "Validation failed. Please retry.");
      } else {
        setError(liveWizard?.data?.validationResults ? null :
          "The server reported completion without saved validation results. Refresh status; if this repeats, ask an administrator to check the server version and validation logs.");
        setResults(liveWizard?.data?.validationResults ?? null);
      }
    }
  }, [progress?.status, progress?.error, liveWizard?.data?.validationResults]);

  const { data: employmentStatusOptions } = useQuery<EmploymentStatusOption[]>({
    queryKey: ["/api/employment-status-options"],
    enabled: !!(
      results?.unmappedStatuses && results.unmappedStatuses.length > 0
    ),
  });

  const startValidation = async () => {
    setIsValidating(true);
    setError(null);
    setMappingError(null);
    setStartError(null);
    setResults(null);
    setStatusMappings({});
    setMappingSaveSuccess(false);
    try {
      // `run` is fire-and-forget on the server: it flips this step's progress
      // to `in_progress`, responds 202, then does the work asynchronously.
      // We therefore MUST poll the load route for the completed/failed
      // transition — reading `validationResults` right after the 202 would
      // return the previous run's stale results (e.g. after a re-validate).
      await apiRequest(
        "POST",
        `/api/wizards/${wizardId}/dispatch/${step.id}/run`,
        {},
      );
      await queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Could not confirm validation started");
      // A lost HTTP response is NOT proof that the server did not start.
      // Keep polling to discover the authoritative persisted run.
      const refreshed = await refreshStatus();
      setIsValidating(refreshed.data?.data?.progress?.[step.id]?.status === "in_progress");
    }
  };

  const handleSaveMappings = async () => {
    const mappingsToSave = Object.entries(statusMappings)
      .filter(([, targetId]) => targetId)
      .map(([sourceStatus, targetStatusId]) => ({
        sourceStatus,
        targetStatusId,
      }));

    if (mappingsToSave.length === 0) return;

    setIsSavingMappings(true);
    setMappingError(null);
    try {
      await apiRequest(
        "POST",
        `/api/wizards/${wizardId}/dispatch/${step.id}/submit`,
        { input: { mappings: mappingsToSave } },
      );
      setMappingSaveSuccess(true);
    } catch (err) {
      setMappingError(err instanceof Error ? err.message : "Failed to save mappings");
    } finally {
      setIsSavingMappings(false);
    }
  };

  const groupedErrors =
    results?.errors.reduce(
      (acc, err) => {
        const key = `${err.field}: ${err.message}`;
        if (!acc[key]) acc[key] = [];
        acc[key].push(err);
        return acc;
      },
      {} as Record<string, ValidationError[]>,
    ) || {};

  const hasUnmappedStatuses =
    results?.unmappedStatuses && results.unmappedStatuses.length > 0;
  const allMapped =
    hasUnmappedStatuses &&
    results!.unmappedStatuses!.every((s) => statusMappings[s]);
  const hasSsnWarnings = !!(
    results?.ssnWarnings && results.ssnWarnings.length > 0
  );
  const hasDobWarnings = !!(
    results?.dobWarnings && results.dobWarnings.length > 0
  );
  const hasWarnings = hasSsnWarnings || hasDobWarnings;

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
      {(pollingError || stepReadError) && (
        <Alert variant="destructive">
          <AlertTitle>Cannot read validation status</AlertTitle>
          <AlertDescription>
            The browser could not reach the server or read this upload. Validation may still be running.
            Check your connection and sign-in, then refresh status. This is not a validation failure.
            <Button variant="outline" size="sm" className="ml-3" onClick={() => {
              void refreshStatus();
              void queryClient.invalidateQueries({ queryKey: ["/api/wizards", wizardId, "dispatch", step.id, "data"] });
            }}>Refresh status</Button>
          </AlertDescription>
        </Alert>
      )}
      {startError && (
        <Alert variant="destructive">
          <AlertTitle>Could not confirm validation started</AlertTitle>
          <AlertDescription>{startError} Refresh status before retrying.</AlertDescription>
        </Alert>
      )}
      {mappingError && (
        <Alert variant="destructive">
          <AlertTitle>Could not save mappings</AlertTitle>
          <AlertDescription>
            {mappingError} Your selected mappings remain available to edit; correct the issue and save again.
          </AlertDescription>
        </Alert>
      )}
      {stepData?.persistenceProblem && (
        <Alert variant="destructive">
          <AlertTitle>Validation status could not be saved</AlertTitle>
          <AlertDescription>{stepData.persistenceProblem}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Validate Data</CardTitle>
          <CardDescription>
            Check data integrity and ensure all required fields are properly
            formatted
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!isValidating && !results && (
            <div className="flex flex-col items-center justify-center p-12 space-y-4">
              <AlertCircle className="h-12 w-12 text-muted-foreground" />
              <p className="text-muted-foreground text-center">
                Ready to validate your data. Click below to start.
              </p>
              <Button
                disabled={!!pollingError || !!stepReadError || !liveWizard}
                onClick={startValidation}
                size="lg"
                data-testid="button-start-validation"
              >
                <Play className="mr-2 h-4 w-4" />
                Start Validation
              </Button>
            </div>
          )}

          {isValidating && (
            <div className="space-y-4">
              <div className="flex items-center space-x-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                 <span className="text-sm font-medium">Validating data... {progress?.percentComplete ?? 0}%</span>
              </div>
              {stalled && !pollingError && (
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Validation may have stopped</AlertTitle>
                  <AlertDescription>
                    No server heartbeat has been saved for two minutes. Work may still be running, or its progress could not be saved.
                    Refresh status first. Retry will be refused while the server still holds the active validation lease.
                    <Button className="ml-3" variant="outline" size="sm" onClick={startValidation}>
                      Retry validation
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <XCircle className="h-4 w-4" />
              <AlertTitle>Validation Failed</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {results && !isValidating && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">Validation Results</h3>
                <Button
                  disabled={!!pollingError || !!stepReadError}
                  onClick={startValidation}
                  variant="outline"
                  size="sm"
                  data-testid="button-revalidate"
                >
                  <Play className="mr-2 h-3 w-3" />
                  Re-validate
                </Button>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <Card>
                  <CardContent className="pt-6">
                    <div className="text-center">
                      <p
                        className="text-2xl font-bold"
                        data-testid="text-total-rows"
                      >
                        {results.totalRows.toLocaleString()}
                      </p>
                      <p className="text-sm text-muted-foreground">Total Rows</p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-6">
                    <div className="text-center">
                      <div className="flex items-center justify-center space-x-2">
                        <CheckCircle2 className="h-5 w-5 text-green-600" />
                        <p
                          className="text-2xl font-bold text-green-600"
                          data-testid="text-valid-rows"
                        >
                          {results.validRows.toLocaleString()}
                        </p>
                      </div>
                      <p className="text-sm text-muted-foreground">Valid Rows</p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="pt-6">
                    <div className="text-center">
                      <div className="flex items-center justify-center space-x-2">
                        <XCircle className="h-5 w-5 text-red-600" />
                        <p
                          className="text-2xl font-bold text-red-600"
                          data-testid="text-invalid-rows"
                        >
                          {results.invalidRows.toLocaleString()}
                        </p>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Invalid Rows
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {hasUnmappedStatuses && (
                <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800">
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <ArrowRightLeft className="h-4 w-4 text-amber-600" />
                      Unrecognized Employment Statuses
                    </CardTitle>
                    <CardDescription>
                      The following employment statuses from your file don't
                      match any configured options. Map each one to an existing
                      status, save, then re-validate.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {results.unmappedStatuses!.map((sourceStatus) => (
                      <div key={sourceStatus} className="flex items-center gap-4">
                        <div className="flex-1 min-w-0">
                          <Badge
                            variant="outline"
                            className="font-mono text-sm"
                          >
                            {sourceStatus}
                          </Badge>
                        </div>
                        <ArrowRightLeft className="h-4 w-4 text-muted-foreground shrink-0" />
                        <div className="flex-1">
                          <Select
                            value={statusMappings[sourceStatus] || ""}
                            onValueChange={(value) => {
                              setStatusMappings((prev) => ({
                                ...prev,
                                [sourceStatus]: value,
                              }));
                              setMappingSaveSuccess(false);
                            }}
                          >
                            <SelectTrigger
                              data-testid={`select-mapping-${sourceStatus}`}
                            >
                              <SelectValue placeholder="Select status..." />
                            </SelectTrigger>
                            <SelectContent>
                              {employmentStatusOptions?.map((option) => (
                                <SelectItem key={option.id} value={option.id}>
                                  {option.name} ({option.code})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    ))}

                    <Separator />

                    <div className="flex items-center gap-3">
                      <Button
                        onClick={handleSaveMappings}
                        disabled={!allMapped || isSavingMappings}
                        data-testid="button-save-mappings"
                      >
                        {isSavingMappings ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="mr-2 h-4 w-4" />
                        )}
                        Save Mappings
                      </Button>

                      {mappingSaveSuccess && (
                        <Button
                          onClick={startValidation}
                          variant="outline"
                          data-testid="button-revalidate-after-mapping"
                        >
                          <Play className="mr-2 h-4 w-4" />
                          Re-validate with Mappings
                        </Button>
                      )}

                      {mappingSaveSuccess && (
                        <span className="text-sm text-green-600 flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Saved
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {hasSsnWarnings && (
                <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800">
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-amber-600" />
                      SSN Format Warnings
                    </CardTitle>
                    <CardDescription>
                      The following rows have a badly formatted SSN. These are
                      warnings only — the file can still be processed, and each
                      row will be imported as best it can.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="h-[240px]">
                      <div className="space-y-1">
                        {results.ssnWarnings!.map((warning, idx) => (
                          <div
                            key={idx}
                            className="text-sm text-muted-foreground border-l-2 border-amber-300 pl-3 py-1"
                            data-testid={`ssn-warning-${idx}`}
                          >
                            <span className="font-mono">
                              Row {warning.rowIndex + 1}
                            </span>
                            <span className="ml-2">{warning.message}</span>
                            {warning.value !== undefined &&
                              warning.value !== null && (
                                <span className="ml-2">
                                  (value:{" "}
                                  <span className="font-mono">
                                    {JSON.stringify(warning.value)}
                                  </span>
                                  )
                                </span>
                              )}
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              )}

              {hasDobWarnings && (
                <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800" data-testid="card-dob-warnings">
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-amber-600" />
                      Date of Birth Warnings
                    </CardTitle>
                    <CardDescription>
                      The following rows have a date of birth that looks like a
                      placeholder or is in the future. These are warnings only —
                      the file can still be processed.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="h-[240px]">
                      <div className="space-y-1">
                        {results.dobWarnings!.map((warning, idx) => (
                          <div
                            key={idx}
                            className="text-sm text-muted-foreground border-l-2 border-amber-300 pl-3 py-1"
                            data-testid={`dob-warning-${idx}`}
                          >
                            <span className="font-mono">
                              Row {warning.rowIndex + 1}
                            </span>
                            <span className="ml-2">{warning.message}</span>
                            {warning.value !== undefined &&
                              warning.value !== null && (
                                <span className="ml-2">
                                  (value:{" "}
                                  <span className="font-mono">
                                    {JSON.stringify(warning.value)}
                                  </span>
                                  )
                                </span>
                              )}
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              )}

              {results.invalidRows > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Validation Errors
                    </CardTitle>
                    <CardDescription>
                      Showing first 12 errors per type. Fix these issues before
                      proceeding.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="h-[400px]">
                      <div className="space-y-4">
                        {Object.entries(groupedErrors).map(
                          ([errorType, errors]) => (
                            <div key={errorType} className="space-y-2">
                              <div className="flex items-center justify-between">
                                <h4 className="font-medium text-sm">
                                  {errorType}
                                </h4>
                                <Badge variant="destructive">
                                  {results.errorSummary[
                                    errorType
                                  ]?.toLocaleString() || errors.length}{" "}
                                  errors
                                </Badge>
                              </div>
                              <div className="space-y-1 pl-4">
                                {errors.slice(0, 12).map((err, idx) => (
                                  <div
                                    key={idx}
                                    className="text-sm text-muted-foreground border-l-2 border-red-200 pl-3 py-1"
                                    data-testid={`error-item-${err.field}-${idx}`}
                                  >
                                    <span className="font-mono">
                                      Row {err.rowIndex + 1}
                                    </span>
                                    {err.value !== undefined &&
                                      err.value !== null && (
                                        <span className="ml-2">
                                          (value:{" "}
                                          <span className="font-mono">
                                            {JSON.stringify(err.value)}
                                          </span>
                                          )
                                        </span>
                                      )}
                                  </div>
                                ))}
                                {(results.errorSummary[errorType] || 0) > 12 && (
                                  <p className="text-xs text-muted-foreground italic pl-3">
                                    ... and{" "}
                                    {(
                                      (results.errorSummary[errorType] || 0) - 12
                                    ).toLocaleString()}{" "}
                                    more similar errors
                                  </p>
                                )}
                              </div>
                              <Separator />
                            </div>
                          ),
                        )}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              )}

              {results.invalidRows === 0 && !hasUnmappedStatuses && (
                <Alert>
                  <CheckCircle2 className="h-4 w-4" />
                  <AlertTitle>
                    {hasWarnings ? "Ready to Proceed" : "All Data Valid"}
                  </AlertTitle>
                  <AlertDescription>
                    {hasWarnings
                      ? `All ${results.totalRows.toLocaleString()} rows passed validation (with warnings noted above). You can proceed to the next step.`
                      : `All ${results.totalRows.toLocaleString()} rows passed validation. You can proceed to the next step.`}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
