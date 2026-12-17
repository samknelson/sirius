import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  JobRunListResponse,
  JobRunScopeFilters,
  JobRunTerminalStatus,
  JobRunView,
} from "@shared/job-runs";
import { AlertCircle, ChevronLeft, ChevronRight, Eye, RefreshCw } from "lucide-react";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { format } from "@/lib/date-format";
import { JobRunProgress } from "@/components/job-runs/JobRunProgress";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type JobRunsTab = "running" | JobRunTerminalStatus;

const HISTORY_PAGE_SIZE = 25;

const TAB_ITEMS: Array<{ id: JobRunsTab; label: string }> = [
  { id: "running", label: "Running" },
  { id: "error", label: "Error" },
  { id: "interrupted", label: "Interrupted" },
  { id: "cancelled", label: "Cancelled" },
  { id: "skipped", label: "Skipped" },
  { id: "success", label: "Success" },
];

const HISTORY_STATUS_META: Record<
  JobRunTerminalStatus,
  { title: string; description: string; emptyMessage: string; countLabel: string }
> = {
  error: {
    title: "Failed Runs",
    description: "Jobs that ended with an error.",
    emptyMessage: "No failed job runs found.",
    countLabel: "failed runs",
  },
  interrupted: {
    title: "Interrupted Runs",
    description: "Jobs whose owning process stopped or lost execution ownership.",
    emptyMessage: "No interrupted job runs found.",
    countLabel: "interrupted runs",
  },
  cancelled: {
    title: "Cancelled Runs",
    description: "Jobs that were cancelled before completion.",
    emptyMessage: "No cancelled job runs found.",
    countLabel: "cancelled runs",
  },
  skipped: {
    title: "Skipped Runs",
    description: "Jobs deferred or skipped before execution.",
    emptyMessage: "No skipped job runs found.",
    countLabel: "skipped runs",
  },
  success: {
    title: "Successful Runs",
    description: "Jobs that completed successfully.",
    emptyMessage: "No successful job runs found.",
    countLabel: "successful runs",
  },
};

function buildJobRunsQueryUrl(
  params: { status?: JobRunTerminalStatus; page: number; pageSize: number },
  filters?: JobRunScopeFilters,
): string {
  const search = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
  });
  if (params.status) search.set("status", params.status);
  if (filters?.kind) search.set("kind", filters.kind);
  if (filters?.pluginKind) search.set("pluginKind", filters.pluginKind);
  if (filters?.pluginId) search.set("pluginId", filters.pluginId);
  if (filters?.configurationId) search.set("configurationId", filters.configurationId);
  return `/api/job-runs?${search.toString()}`;
}

function RunTimestamp({ value }: { value: string | null }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return <span className="text-muted-foreground">Invalid</span>;
  }
  return (
    <time dateTime={date.toISOString()} className="whitespace-nowrap font-mono text-xs">
      {format(date, "MMM d, yyyy HH:mm:ss")}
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
  if (status === "success") return "secondary";
  if (status === "error" || status === "interrupted") return "destructive";
  if (status === "cancelled" || status === "skipped") return "outline";
  return "default";
}

function formatTriggeredBy(run: JobRunView): string {
  if (!run.triggeredBy || run.triggeredBy === "scheduler") {
    return run.pluginKind === "cron" ? "Scheduler" : "System";
  }
  if (run.userEmail) {
    const fullName = [run.userFirstName, run.userLastName].filter(Boolean).join(" ");
    return fullName ? `${fullName} (${run.userEmail})` : run.userEmail;
  }
  return run.triggeredBy;
}

function prettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function JobRunsErrorAlert({
  error,
  isFetching,
  onRetry,
}: {
  error: unknown;
  isFetching: boolean;
  onRetry: () => void;
}) {
  return (
    <Alert variant="destructive" role="alert" data-testid="error-job-runs">
      <AlertCircle className="h-4 w-4" aria-hidden="true" />
      <AlertTitle>Unable to load job runs</AlertTitle>
      <AlertDescription>
        <p>{getApiErrorMessage(error, "Job run status could not be retrieved. Please try again.")}</p>
        <Button
          className="mt-3"
          variant="outline"
          size="sm"
          onClick={onRetry}
          disabled={isFetching}
          data-testid="button-retry-job-runs"
        >
          {isFetching ? "Retrying…" : "Retry"}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function JobRunsLoadingSkeleton() {
  return (
    <div role="status" aria-label="Loading job runs" data-testid="loading-job-runs" className="space-y-3">
      <span className="sr-only">Loading job runs…</span>
      <Skeleton className="h-6 w-40" />
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-14 w-full" />
      ))}
    </div>
  );
}

export function JobRunsRunningView({ filters }: { filters?: JobRunScopeFilters }) {
  const url = buildJobRunsQueryUrl({ page: 1, pageSize: 1 }, filters);
  const { data, isLoading, isError, error, isFetching, refetch } = useQuery<JobRunListResponse>({
    queryKey: [url],
    staleTime: 0,
    refetchInterval: (query) => {
      const runningCount = query.state.data?.running?.length ?? 0;
      return runningCount > 0 ? 3_000 : 15_000;
    },
  });

  const running = data?.running ?? [];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>
              Running Jobs{!isLoading && !isError ? ` (${running.length})` : ""}
            </CardTitle>
            <CardDescription>
              Currently active jobs across all processes. Progress updates automatically.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
            data-testid="button-refresh-job-runs"
          >
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            {isFetching ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isError ? (
          <JobRunsErrorAlert error={error} isFetching={isFetching} onRetry={() => void refetch()} />
        ) : isLoading ? (
          <JobRunsLoadingSkeleton />
        ) : running.length === 0 ? (
          <div
            className="rounded-md border border-dashed px-6 py-8 text-center text-sm text-muted-foreground"
            data-testid="empty-running-jobs"
          >
            No jobs are currently running.
          </div>
        ) : (
          <div className="space-y-3" data-testid="list-running-jobs">
            {running.map((run) => (
              <div key={run.id} className="space-y-2 rounded-lg border p-4">
                <JobRunProgress
                  run={run}
                  compact
                  showCancel
                  onCancelRequested={() => void refetch()}
                />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <Badge variant="outline">{run.kind}</Badge>
                  {run.mode === "test" ? <Badge variant="outline">Test</Badge> : null}
                  <span>
                    Process: {run.processName ?? (run.processId ? run.processId.slice(0, 8) : "Unknown")}
                  </span>
                  <span>
                    Started: <RunTimestamp value={run.startedAt} />
                  </span>
                  <span>Elapsed: {formatDuration(run.startedAt, null)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function JobRunsHistoryView({
  status,
  filters,
}: {
  status: JobRunTerminalStatus;
  filters?: JobRunScopeFilters;
}) {
  const scopeKey = JSON.stringify(filters ?? {});
  const [pageState, setPageState] = useState<{ status: JobRunTerminalStatus; scopeKey: string; page: number }>({
    status,
    scopeKey,
    page: 1,
  });
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const page = pageState.status === status && pageState.scopeKey === scopeKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ status, scopeKey, page: Math.max(1, nextPage) });

  const url = buildJobRunsQueryUrl({ status, page, pageSize: HISTORY_PAGE_SIZE }, filters);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery<JobRunListResponse>({
    queryKey: [url],
    staleTime: 0,
  });

  const {
    data: selectedRun,
    isLoading: detailLoading,
    isError: detailError,
    refetch: retryDetail,
  } = useQuery<JobRunView>({
    queryKey: ["/api/job-runs", selectedRunId ?? ""],
    queryFn: () => apiRequest("GET", `/api/job-runs/${encodeURIComponent(selectedRunId!)}`) as Promise<JobRunView>,
    enabled: Boolean(selectedRunId),
    staleTime: 0,
  });

  const history = data?.history;
  const entries = history?.entries ?? [];
  const meta = HISTORY_STATUS_META[status];

  return (
    <>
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
              data-testid="button-refresh-job-runs"
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              {isFetching ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {isError ? (
            <JobRunsErrorAlert error={error} isFetching={isFetching} onRetry={() => void refetch()} />
          ) : isLoading ? (
            <JobRunsLoadingSkeleton />
          ) : (
            <>
              <p className="text-sm text-muted-foreground" data-testid="text-history-count">
                Showing {entries.length} of {(history?.total ?? 0).toLocaleString()} {meta.countLabel}
              </p>

              <div className="rounded-md border" aria-busy={isFetching}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Job</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Counts</TableHead>
                      <TableHead>Summary / Error</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead>Completed</TableHead>
                      <TableHead className="w-[90px]">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entries.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="py-10 text-center text-muted-foreground"
                          data-testid="empty-history-jobs"
                        >
                          {meta.emptyMessage}
                        </TableCell>
                      </TableRow>
                    ) : (
                      entries.map((entry) => (
                        <TableRow key={entry.id} data-testid={`row-job-run-${entry.id}`}>
                          <TableCell className="min-w-[180px]">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{entry.title}</span>
                              {entry.mode === "test" ? <Badge variant="outline">Test</Badge> : null}
                            </div>
                            <div className="mt-0.5 text-xs text-muted-foreground">{entry.kind}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={statusVariant(entry.status)}>{entry.status}</Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs tabular-nums">
                            {entry.totalCount !== null && entry.totalCount > 0
                              ? `${entry.completeCount.toLocaleString()} / ${entry.totalCount.toLocaleString()}`
                              : entry.completeCount > 0
                                ? entry.completeCount.toLocaleString()
                                : "—"}
                            {entry.errorCount > 0 ? (
                              <span className="ml-2 text-destructive">
                                ({entry.errorCount.toLocaleString()} err)
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="max-w-[320px] break-words text-xs text-muted-foreground">
                            {entry.error ? (
                              <span className="text-destructive">{entry.error}</span>
                            ) : (
                              entry.statusNote ?? "—"
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs tabular-nums">
                            {formatDuration(entry.startedAt, entry.completedAt)}
                          </TableCell>
                          <TableCell>
                            <RunTimestamp value={entry.completedAt} />
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedRunId(entry.id)}
                              data-testid={`button-view-job-run-${entry.id}`}
                            >
                              <Eye className="mr-1 h-4 w-4" aria-hidden="true" />
                              View
                            </Button>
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

      <Dialog open={selectedRunId !== null} onOpenChange={(open) => !open && setSelectedRunId(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto" data-testid="dialog-job-run-detail">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <DialogTitle>{selectedRun?.title ?? "Job Run Details"}</DialogTitle>
                <DialogDescription>
                  {selectedRun ? `${selectedRun.kind} · ` : null}
                  {selectedRun ? <RunTimestamp value={selectedRun.startedAt} /> : null}
                </DialogDescription>
              </div>
              {selectedRun ? (
                <div className="flex items-center gap-2">
                  {selectedRun.mode === "test" ? <Badge variant="outline">Test</Badge> : null}
                  <Badge variant={statusVariant(selectedRun.status)}>{selectedRun.status}</Badge>
                </div>
              ) : null}
            </div>
          </DialogHeader>
          {detailLoading ? <p className="text-sm text-muted-foreground">Loading run details…</p> : null}
          {detailError ? (
            <div role="alert" className="text-sm text-destructive">
              Failed to load run details.{" "}
              <Button variant="outline" size="sm" onClick={() => void retryDetail()}>
                Retry
              </Button>
            </div>
          ) : null}
          {selectedRun ? (
            <div className="min-w-0 space-y-5">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="font-medium text-muted-foreground">Triggered By</p>
                  <p className="mt-1">{formatTriggeredBy(selectedRun)}</p>
                </div>
                <div>
                  <p className="font-medium text-muted-foreground">Process</p>
                  <p className="mt-1">
                    {selectedRun.processName ?? (selectedRun.processId ? selectedRun.processId.slice(0, 8) : "Unknown")}
                  </p>
                </div>
                <div>
                  <p className="font-medium text-muted-foreground">Started</p>
                  <p className="mt-1"><RunTimestamp value={selectedRun.startedAt} /></p>
                </div>
                <div>
                  <p className="font-medium text-muted-foreground">Completed</p>
                  <p className="mt-1">
                    {selectedRun.completedAt ? <RunTimestamp value={selectedRun.completedAt} /> : "In Progress"}
                  </p>
                </div>
              </div>

              {selectedRun.statusNote ? (
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Status Note</p>
                  <p className="mt-1 text-sm">{selectedRun.statusNote}</p>
                </div>
              ) : null}

              {selectedRun.error ? (
                <>
                  <Separator />
                  <div>
                    <p className="text-sm font-medium text-muted-foreground mb-2">Error</p>
                    <pre
                      className="text-xs bg-destructive/10 text-destructive p-4 rounded-md max-h-[40vh] overflow-auto whitespace-pre-wrap"
                      data-testid="detail-job-run-error"
                    >
                      {selectedRun.error}
                    </pre>
                  </div>
                </>
              ) : null}

              {selectedRun.output ? (
                <>
                  <Separator />
                  <div>
                    <p className="text-sm font-medium text-muted-foreground mb-2">Output</p>
                    <pre
                      className="text-xs bg-muted p-4 rounded-md max-h-[50vh] overflow-auto whitespace-pre"
                      data-testid="detail-job-run-output"
                    >
                      {prettyJson(selectedRun.output)}
                    </pre>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function JobRunsTabbedView({
  filters,
  defaultTab = "running",
}: {
  filters?: JobRunScopeFilters;
  defaultTab?: JobRunsTab;
}) {
  const [activeTab, setActiveTab] = useState<JobRunsTab>(defaultTab);

  return (
    <div className="space-y-4">
      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as JobRunsTab)}>
        <TabsList className="flex flex-wrap h-auto" data-testid="tabs-job-runs-scoped">
          {TAB_ITEMS.map((tab) => (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              data-testid={`tab-job-runs-${tab.id}`}
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {activeTab === "running" ? (
        <JobRunsRunningView filters={filters} />
      ) : (
        <JobRunsHistoryView status={activeTab} filters={filters} />
      )}
    </div>
  );
}
