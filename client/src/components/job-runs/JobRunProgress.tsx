import { useEffect, useId, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { JobRunView } from "@shared/job-runs";
import { AlertCircle, Ban, CheckCircle2, Loader2, SkipForward, XCircle } from "lucide-react";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

export interface JobRunProgressProps {
  /** Job run ID to poll from `/api/job-runs/:id`. Omit when passing `run` directly. */
  runId?: string;
  /** Pre-loaded job run object (skips internal polling when provided). */
  run?: JobRunView;
  /** Show a Cancel button while the job is running. Defaults to true. */
  showCancel?: boolean;
  /** Polling interval in milliseconds while running. Defaults to 1500ms. */
  pollIntervalMs?: number;
  /** Compact single-block layout suitable for tables and embedded cards. */
  compact?: boolean;
  /** Invoked once when the job reaches a terminal state. */
  onTerminal?: (run: JobRunView) => void;
  /** Invoked after a cancel request succeeds so parent lists can refresh. */
  onCancelRequested?: (run: JobRunView) => void;
}

function statusBadgeProps(run: JobRunView): {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  if (run.status === "running") {
    return run.cancelRequested
      ? { label: "Cancelling…", variant: "outline" }
      : { label: "Running", variant: "default" };
  }
  if (run.status === "success") return { label: "Success", variant: "secondary" };
  if (run.status === "cancelled") return { label: "Cancelled", variant: "outline" };
  if (run.status === "skipped") return { label: "Skipped", variant: "outline" };
  if (run.status === "interrupted") return { label: "Interrupted", variant: "destructive" };
  return { label: "Error", variant: "destructive" };
}

function StatusIcon({ run }: { run: JobRunView }) {
  if (run.status === "running") {
    return <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 text-primary motion-safe:animate-spin" />;
  }
  if (run.status === "success") {
    return <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
  if (run.status === "cancelled") {
    return <Ban aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />;
  }
  if (run.status === "skipped") {
    return <SkipForward aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />;
  }
  return <XCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-destructive" />;
}

export function JobRunProgress({
  runId,
  run: providedRun,
  showCancel = true,
  pollIntervalMs = 1500,
  compact = false,
  onTerminal,
  onCancelRequested,
}: JobRunProgressProps) {
  const descriptionId = useId();
  const queryClient = useQueryClient();
  const terminalNotifiedRef = useRef<string | null>(null);

  const shouldFetch = Boolean(runId) && !providedRun;
  const queryKey = ["/api/job-runs", runId ?? ""];

  const { data: fetchedRun, isLoading, isError, error } = useQuery<JobRunView>({
    queryKey,
    queryFn: () => apiRequest("GET", `/api/job-runs/${encodeURIComponent(runId!)}`) as Promise<JobRunView>,
    enabled: shouldFetch,
    staleTime: 0,
    refetchInterval: (query) => {
      const current = query.state.data;
      if (!current) return pollIntervalMs;
      return current.status === "running" ? pollIntervalMs : false;
    },
    refetchIntervalInBackground: true,
  });

  const run = providedRun ?? fetchedRun;

  useEffect(() => {
    if (!run || !onTerminal) return;
    if (run.status !== "running" && terminalNotifiedRef.current !== `${run.id}:${run.status}`) {
      terminalNotifiedRef.current = `${run.id}:${run.status}`;
      onTerminal(run);
    }
  }, [run, onTerminal]);

  const cancelMutation = useMutation({
    mutationFn: async (id: string) =>
      apiRequest("POST", `/api/job-runs/${encodeURIComponent(id)}/cancel`) as Promise<JobRunView>,
    onSuccess: (updated) => {
      if (runId) {
        queryClient.setQueryData(queryKey, updated);
      }
      void queryClient.invalidateQueries({ queryKey: ["/api/job-runs"] });
      onCancelRequested?.(updated);
    },
  });

  if (shouldFetch && isLoading) {
    return (
      <div className="space-y-2" role="status" aria-label="Loading job progress" data-testid="job-run-loading">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-full" />
      </div>
    );
  }

  if (shouldFetch && isError) {
    return (
      <Alert variant="destructive" role="alert" data-testid="job-run-error">
        <AlertCircle className="h-4 w-4" aria-hidden="true" />
        <AlertDescription>
          {getApiErrorMessage(error, "Unable to load job progress.")}
        </AlertDescription>
      </Alert>
    );
  }

  if (!run) return null;

  const badge = statusBadgeProps(run);
  const measured =
    typeof run.percentComplete === "number" &&
    Number.isFinite(run.percentComplete) &&
    run.percentComplete >= 0 &&
    run.percentComplete <= 100;
  const isRunning = run.status === "running";
  const countLabel =
    run.totalCount !== null && run.totalCount > 0
      ? `${run.completeCount.toLocaleString()} / ${run.totalCount.toLocaleString()}`
      : run.completeCount > 0
        ? `${run.completeCount.toLocaleString()} completed`
        : null;

  return (
    <div
      className={compact ? "space-y-2" : "space-y-3 rounded-lg border bg-card p-4 text-card-foreground"}
      data-testid={`job-run-progress-${run.id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <StatusIcon run={run} />
          <span className="truncate text-sm font-medium" data-testid="job-run-title">
            {run.title}
          </span>
          <Badge variant={badge.variant} data-testid="job-run-status">
            {badge.label}
          </Badge>
          {run.errorCount > 0 && (
            <Badge variant="destructive" data-testid="job-run-errors">
              {run.errorCount.toLocaleString()} {run.errorCount === 1 ? "error" : "errors"}
            </Badge>
          )}
        </div>

        {showCancel && isRunning && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={run.cancelRequested || cancelMutation.isPending}
            onClick={() => cancelMutation.mutate(run.id)}
            data-testid={`button-cancel-job-run-${run.id}`}
          >
            {run.cancelRequested || cancelMutation.isPending ? "Cancelling…" : "Cancel"}
          </Button>
        )}
      </div>

      {measured ? (
        <Progress
          value={run.percentComplete}
          aria-label={run.title}
          aria-describedby={descriptionId}
          className="h-2.5 motion-reduce:[&>div]:transition-none"
        />
      ) : isRunning ? (
        <div
          role="progressbar"
          aria-label={run.title}
          aria-describedby={descriptionId}
          className="h-2.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div className="h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse" />
        </div>
      ) : null}

      <div
        id={descriptionId}
        role="status"
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground"
      >
        <span className="min-w-0 break-words" data-testid="job-run-note">
          {run.statusNote || (isRunning ? "In progress…" : badge.label)}
        </span>
        <span className="shrink-0 tabular-nums" data-testid="job-run-counts">
          {measured ? `${run.percentComplete}%` : null}
          {measured && countLabel ? " · " : null}
          {countLabel}
        </span>
      </div>

      {cancelMutation.isError && (
        <Alert variant="destructive" role="alert">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>
            {getApiErrorMessage(cancelMutation.error, "Unable to cancel job run.")}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
