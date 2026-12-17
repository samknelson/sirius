import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AsyncTaskListResponse, AsyncTaskTerminalStatus } from "@shared/async-tasks";
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { getApiErrorMessage } from "@/lib/queryClient";
import { AsyncTaskProgress } from "@/components/async-tasks/AsyncTaskProgress";
import { AsyncTasksLayout } from "@/components/layouts/AsyncTasksLayout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const HISTORY_PAGE_SIZE = 25;

const HISTORY_STATUS_META: Record<
  AsyncTaskTerminalStatus,
  { title: string; description: string; emptyMessage: string; countLabel: string }
> = {
  error: {
    title: "Failed Tasks",
    description: "Background tasks that ended with an error.",
    emptyMessage: "No failed async tasks found.",
    countLabel: "failed tasks",
  },
  canceled: {
    title: "Canceled Tasks",
    description: "Background tasks that were canceled before completion.",
    emptyMessage: "No canceled async tasks found.",
    countLabel: "canceled tasks",
  },
  complete: {
    title: "Completed Tasks",
    description: "Background tasks that completed successfully.",
    emptyMessage: "No completed async tasks found.",
    countLabel: "completed tasks",
  },
};

function TaskTimestamp({ value }: { value: string | null }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return <span className="text-muted-foreground">Invalid</span>;
  }
  const iso = date.toISOString();
  return (
    <time dateTime={iso} title={iso} className="whitespace-nowrap font-mono text-xs">
      {iso.replace("T", " ").slice(0, 19)} UTC
    </time>
  );
}

function formatDuration(startedAt: string, completedAt: string | null): string {
  const start = Date.parse(startedAt);
  const end = completedAt ? Date.parse(completedAt) : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "—";
  const totalSec = Math.round((end - start) / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min < 60) return `${min}m ${sec}s`;
  const hrs = Math.floor(min / 60);
  return `${hrs}h ${min % 60}m`;
}

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "complete") return "secondary";
  if (status === "error") return "destructive";
  if (status === "canceled") return "outline";
  return "default";
}

function AsyncTasksErrorAlert({
  error,
  isFetching,
  onRetry,
}: {
  error: unknown;
  isFetching: boolean;
  onRetry: () => void;
}) {
  return (
    <Alert variant="destructive" role="alert" data-testid="error-async-tasks">
      <AlertCircle className="h-4 w-4" aria-hidden="true" />
      <AlertTitle>Unable to load async tasks</AlertTitle>
      <AlertDescription>
        <p>{getApiErrorMessage(error, "Async task status could not be retrieved. Please try again.")}</p>
        <Button
          className="mt-3"
          variant="outline"
          size="sm"
          onClick={onRetry}
          disabled={isFetching}
          data-testid="button-retry-async-tasks"
        >
          {isFetching ? "Retrying…" : "Retry"}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function AsyncTasksLoadingSkeleton() {
  return (
    <div role="status" aria-label="Loading async tasks" data-testid="loading-async-tasks" className="space-y-3">
      <span className="sr-only">Loading async tasks…</span>
      <Skeleton className="h-6 w-40" />
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-14 w-full" />
      ))}
    </div>
  );
}

export default function AsyncTasksPage() {
  const { data, isLoading, isError, error, isFetching, refetch } = useQuery<AsyncTaskListResponse>({
    queryKey: ["/api/async-tasks?page=1&pageSize=1"],
    staleTime: 0,
    refetchInterval: (query) => {
      const runningCount = query.state.data?.running?.length ?? 0;
      return runningCount > 0 ? 3_000 : 15_000;
    },
  });

  const running = data?.running ?? [];

  return (
    <AsyncTasksLayout activeTab="running">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <CardTitle>
                Running Tasks{!isLoading && !isError ? ` (${running.length})` : ""}
              </CardTitle>
              <CardDescription>
                Currently active background tasks. Progress updates automatically.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
              data-testid="button-refresh-async-tasks"
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              {isFetching ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isError ? (
            <AsyncTasksErrorAlert error={error} isFetching={isFetching} onRetry={() => void refetch()} />
          ) : isLoading ? (
            <AsyncTasksLoadingSkeleton />
          ) : running.length === 0 ? (
            <div
              className="rounded-md border border-dashed px-6 py-8 text-center text-sm text-muted-foreground"
              data-testid="empty-running-tasks"
            >
              No async tasks are currently running.
            </div>
          ) : (
            <div className="space-y-3" data-testid="list-running-tasks">
              {running.map((task) => (
                <div key={task.id} className="space-y-2 rounded-lg border p-4">
                  <AsyncTaskProgress
                    task={task}
                    compact
                    showCancel
                    onCancelRequested={() => void refetch()}
                  />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <Badge variant="outline">{task.kind}</Badge>
                    <span>
                      Process: {task.processName ?? (task.processId ? task.processId.slice(0, 8) : "Unknown")}
                    </span>
                    <span>
                      Started: <TaskTimestamp value={task.startedAt} />
                    </span>
                    <span>Elapsed: {formatDuration(task.startedAt, null)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AsyncTasksLayout>
  );
}

export function AsyncTasksHistoryPage({ status }: { status: AsyncTaskTerminalStatus }) {
  const [pageState, setPageState] = useState<{ status: AsyncTaskTerminalStatus; page: number }>({
    status,
    page: 1,
  });
  const page = pageState.status === status ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ status, page: Math.max(1, nextPage) });

  const params = new URLSearchParams({
    status,
    page: String(page),
    pageSize: String(HISTORY_PAGE_SIZE),
  });

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery<AsyncTaskListResponse>({
    queryKey: [`/api/async-tasks?${params.toString()}`],
    staleTime: 0,
  });

  const history = data?.history;
  const entries = history?.entries ?? [];
  const meta = HISTORY_STATUS_META[status];

  return (
    <AsyncTasksLayout activeTab={status}>
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <CardTitle>{meta.title}</CardTitle>
              <CardDescription>{meta.description}</CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
              data-testid="button-refresh-async-tasks"
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              {isFetching ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {isError ? (
            <AsyncTasksErrorAlert error={error} isFetching={isFetching} onRetry={() => void refetch()} />
          ) : isLoading ? (
            <AsyncTasksLoadingSkeleton />
          ) : (
            <>
              <p className="text-sm text-muted-foreground" data-testid="text-history-count">
                Showing {entries.length} of {(history?.total ?? 0).toLocaleString()} {meta.countLabel}
              </p>

              <div className="rounded-md border" aria-busy={isFetching}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Task</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Counts</TableHead>
                      <TableHead>Status Note</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead>Completed (UTC)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entries.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="py-10 text-center text-muted-foreground"
                          data-testid="empty-history-tasks"
                        >
                          {meta.emptyMessage}
                        </TableCell>
                      </TableRow>
                    ) : (
                      entries.map((entry) => (
                        <TableRow key={entry.id} data-testid={`row-async-task-${entry.id}`}>
                          <TableCell className="min-w-[180px]">
                            <div className="font-medium">{entry.title}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">{entry.kind}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={statusVariant(entry.status)}>{entry.status}</Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs tabular-nums">
                            {entry.totalCount !== null && entry.totalCount > 0
                              ? `${entry.completeCount.toLocaleString()} / ${entry.totalCount.toLocaleString()}`
                              : entry.completeCount.toLocaleString()}
                            {entry.errorCount > 0 ? (
                              <span className="ml-2 text-destructive">
                                ({entry.errorCount.toLocaleString()} err)
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="max-w-[320px] break-words text-xs text-muted-foreground">
                            {entry.statusNote ?? "—"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs tabular-nums">
                            {formatDuration(entry.startedAt, entry.completedAt)}
                          </TableCell>
                          <TableCell>
                            <TaskTimestamp value={entry.completedAt} />
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground" data-testid="text-pagination">
                  Page {history?.page ?? page} of {Math.max(1, history?.totalPages ?? 1)}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(page - 1)}
                    disabled={page <= 1 || isFetching}
                    data-testid="button-previous-page"
                  >
                    <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(page + 1)}
                    disabled={!history || isFetching || page >= history.totalPages}
                    data-testid="button-next-page"
                  >
                    Next
                    <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </AsyncTasksLayout>
  );
}
