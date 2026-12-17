import { useEffect, useId, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AsyncTaskView } from "@shared/async-tasks";
import { AlertCircle, Ban, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

export interface AsyncTaskProgressProps {
  /** Task ID to poll from `/api/async-tasks/:id`. Omit when passing `task` directly. */
  taskId?: string;
  /** Pre-loaded task object (skips internal polling when provided). */
  task?: AsyncTaskView;
  /** Show a Cancel button while the task is running. Defaults to true. */
  showCancel?: boolean;
  /** Polling interval in milliseconds while running. Defaults to 1500ms. */
  pollIntervalMs?: number;
  /** Compact single-block layout suitable for tables and embedded cards. */
  compact?: boolean;
  /** Invoked once when the task reaches a terminal state (complete, error, canceled). */
  onTerminal?: (task: AsyncTaskView) => void;
  /** Invoked after a cancel request succeeds so parent lists can refresh. */
  onCancelRequested?: (task: AsyncTaskView) => void;
}

function statusBadgeProps(task: AsyncTaskView): {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  if (task.status === "running") {
    return task.cancelRequested
      ? { label: "Canceling…", variant: "outline" }
      : { label: "Running", variant: "default" };
  }
  if (task.status === "complete") return { label: "Complete", variant: "secondary" };
  if (task.status === "canceled") return { label: "Canceled", variant: "outline" };
  return { label: "Error", variant: "destructive" };
}

function StatusIcon({ task }: { task: AsyncTaskView }) {
  if (task.status === "running") {
    return <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 text-primary motion-safe:animate-spin" />;
  }
  if (task.status === "complete") {
    return <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
  if (task.status === "canceled") {
    return <Ban aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />;
  }
  return <XCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-destructive" />;
}

export function AsyncTaskProgress({
  taskId,
  task: providedTask,
  showCancel = true,
  pollIntervalMs = 1500,
  compact = false,
  onTerminal,
  onCancelRequested,
}: AsyncTaskProgressProps) {
  const descriptionId = useId();
  const queryClient = useQueryClient();
  const terminalNotifiedRef = useRef<string | null>(null);

  const shouldFetch = Boolean(taskId) && !providedTask;
  const queryKey = ["/api/async-tasks", taskId ?? ""];

  const { data: fetchedTask, isLoading, isError, error } = useQuery<AsyncTaskView>({
    queryKey,
    queryFn: () => apiRequest("GET", `/api/async-tasks/${encodeURIComponent(taskId!)}`) as Promise<AsyncTaskView>,
    enabled: shouldFetch,
    staleTime: 0,
    refetchInterval: (query) => {
      const current = query.state.data;
      if (!current) return pollIntervalMs;
      return current.status === "running" ? pollIntervalMs : false;
    },
    refetchIntervalInBackground: true,
  });

  const task = providedTask ?? fetchedTask;

  useEffect(() => {
    if (!task || !onTerminal) return;
    if (task.status !== "running" && terminalNotifiedRef.current !== `${task.id}:${task.status}`) {
      terminalNotifiedRef.current = `${task.id}:${task.status}`;
      onTerminal(task);
    }
  }, [task, onTerminal]);

  const cancelMutation = useMutation({
    mutationFn: async (id: string) =>
      apiRequest("POST", `/api/async-tasks/${encodeURIComponent(id)}/cancel`) as Promise<AsyncTaskView>,
    onSuccess: (updated) => {
      if (taskId) {
        queryClient.setQueryData(queryKey, updated);
      }
      void queryClient.invalidateQueries({ queryKey: ["/api/async-tasks"] });
      onCancelRequested?.(updated);
    },
  });

  if (shouldFetch && isLoading) {
    return (
      <div className="space-y-2" role="status" aria-label="Loading task progress" data-testid="async-task-loading">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-full" />
      </div>
    );
  }

  if (shouldFetch && isError) {
    return (
      <Alert variant="destructive" role="alert" data-testid="async-task-error">
        <AlertCircle className="h-4 w-4" aria-hidden="true" />
        <AlertDescription>
          {getApiErrorMessage(error, "Unable to load task progress.")}
        </AlertDescription>
      </Alert>
    );
  }

  if (!task) return null;

  const badge = statusBadgeProps(task);
  const measured =
    typeof task.percentComplete === "number" &&
    Number.isFinite(task.percentComplete) &&
    task.percentComplete >= 0 &&
    task.percentComplete <= 100;
  const isRunning = task.status === "running";
  const countLabel =
    task.totalCount !== null && task.totalCount > 0
      ? `${task.completeCount.toLocaleString()} / ${task.totalCount.toLocaleString()}`
      : task.completeCount > 0
        ? `${task.completeCount.toLocaleString()} completed`
        : null;

  return (
    <div
      className={compact ? "space-y-2" : "space-y-3 rounded-lg border bg-card p-4 text-card-foreground"}
      data-testid={`async-task-progress-${task.id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <StatusIcon task={task} />
          <span className="truncate text-sm font-medium" data-testid="async-task-title">
            {task.title}
          </span>
          <Badge variant={badge.variant} data-testid="async-task-status">
            {badge.label}
          </Badge>
          {task.errorCount > 0 && (
            <Badge variant="destructive" data-testid="async-task-errors">
              {task.errorCount.toLocaleString()} {task.errorCount === 1 ? "error" : "errors"}
            </Badge>
          )}
        </div>

        {showCancel && isRunning && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={task.cancelRequested || cancelMutation.isPending}
            onClick={() => cancelMutation.mutate(task.id)}
            data-testid={`button-cancel-async-task-${task.id}`}
          >
            {task.cancelRequested || cancelMutation.isPending ? "Canceling…" : "Cancel"}
          </Button>
        )}
      </div>

      {measured ? (
        <Progress
          value={task.percentComplete}
          aria-label={task.title}
          aria-describedby={descriptionId}
          className="h-2.5 motion-reduce:[&>div]:transition-none"
        />
      ) : isRunning ? (
        <div
          role="progressbar"
          aria-label={task.title}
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
        <span className="min-w-0 break-words" data-testid="async-task-note">
          {task.statusNote || (isRunning ? "In progress…" : badge.label)}
        </span>
        <span className="shrink-0 tabular-nums" data-testid="async-task-counts">
          {measured ? `${task.percentComplete}%` : null}
          {measured && countLabel ? " · " : null}
          {countLabel}
        </span>
      </div>

      {cancelMutation.isError && (
        <Alert variant="destructive" role="alert">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>
            {getApiErrorMessage(cancelMutation.error, "Unable to cancel task.")}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
