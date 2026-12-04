import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  MessageSquare,
  FileText,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  Send,
  Inbox,
  Phone,
  Mail,
  Tag as TagIcon,
  WifiOff,
} from "lucide-react";
import { format } from "@/lib/date-format";
import { formatPhoneNumberForDisplay } from "@/lib/phone-utils";
import { useCommRecord } from "@/hooks/use-comm-record";
import { WinstonLog } from "@/lib/system-types";
import { recordGoHref } from "@shared/utils/record-go";
import { useCommViewAccess } from "@/hooks/use-comm-view-access";

const getLevelColor = (level: string | null) => {
  if (!level) return "default";
  const lowerLevel = level.toLowerCase();
  if (lowerLevel === "error") return "destructive";
  if (lowerLevel === "warn" || lowerLevel === "warning") return "warning";
  if (lowerLevel === "info") return "default";
  return "secondary";
};

const getStatusBadge = (status: string) => {
  const statusLower = status.toLowerCase();

  switch (statusLower) {
    case "delivered":
      return (
        <Badge variant="default" className="bg-green-600 dark:bg-green-700" data-testid="badge-status-delivered">
          <CheckCircle2 className="w-3 h-3 mr-1" />
          Delivered
        </Badge>
      );
    case "sent":
      return (
        <Badge variant="default" className="bg-blue-600 dark:bg-blue-700" data-testid="badge-status-sent">
          <Send className="w-3 h-3 mr-1" />
          Sent
        </Badge>
      );
    case "queued":
      return (
        <Badge variant="secondary" data-testid="badge-status-queued">
          <Clock className="w-3 h-3 mr-1" />
          Queued
        </Badge>
      );
    case "sending":
      return (
        <Badge variant="secondary" className="bg-yellow-500/20 text-yellow-700 dark:text-yellow-400" data-testid="badge-status-sending">
          <Clock className="w-3 h-3 mr-1" />
          Sending
        </Badge>
      );
    case "received":
      return (
        <Badge variant="default" data-testid="badge-status-received">
          <Inbox className="w-3 h-3 mr-1" />
          Received
        </Badge>
      );
    case "undelivered":
      return (
        <Badge variant="destructive" className="bg-orange-600 dark:bg-orange-700" data-testid="badge-status-undelivered">
          <AlertCircle className="w-3 h-3 mr-1" />
          Undelivered
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive" data-testid="badge-status-failed">
          <AlertCircle className="w-3 h-3 mr-1" />
          Failed
        </Badge>
      );
    case "offline":
      return (
        <Badge
          variant="secondary"
          title="Delivered out-of-band; delivery state is unverifiable"
          data-testid="badge-status-offline"
        >
          <WifiOff className="w-3 h-3 mr-1" />
          Offline
        </Badge>
      );
    default:
      return (
        <Badge variant="secondary" data-testid="badge-status-default">
          {status}
        </Badge>
      );
  }
};

const formatDate = (dateStr: string | null): string => {
  if (!dateStr) return "-";
  return format(new Date(dateStr), "MMM dd, yyyy HH:mm");
};

export interface CommDetailContentProps {
  /** Communication record to render. */
  commId: string;
  /**
   * Optional action rendered beside the status badge. Status-changing
   * actions belong to the surface that owns them (the detail page), never to
   * this read-only view.
   */
  statusAction?: ReactNode;
  /**
   * Rendered instead of the built-in loading / not-found states. The detail
   * page keeps its own framing for those, so it passes its own fallback.
   */
  renderFallback?: (state: { isLoading: boolean; notFound: boolean }) => ReactNode;
}

/**
 * Read-only rendering of one communication record: the message summary
 * (medium, status, recipient, bodies, data) plus its activity log with
 * per-entry details. Shared by the communication detail page and by the
 * dialog opened from other surfaces, so the two cannot drift apart.
 *
 * Its own queries mean it fetches when — and only when — it is mounted.
 */
export function CommDetailContent(props: CommDetailContentProps) {
  const access = useCommViewAccess(props.commId);
  if (!access.canView || access.isFetching) {
    const isLoading = access.isPending || access.isFetching;
    if (props.renderFallback) return <>{props.renderFallback({ isLoading, notFound: !isLoading })}</>;
    return (
      <div className="text-center py-8 text-muted-foreground" data-testid="text-comm-detail-access">
        {isLoading ? "Checking communication access..." : "You do not have access to this communication."}
      </div>
    );
  }
  return <AuthorizedCommDetailContent key={`${access.viewerKey}:${props.commId}`} {...props} viewerKey={access.viewerKey} />;
}

/** Read renderer for hosts that have already enforced comm.view (including CommLayout). */
export function AuthorizedCommDetailContent({ commId, statusAction, renderFallback, viewerKey }: CommDetailContentProps & { viewerKey: string }) {
  const [moduleFilter, setModuleFilter] = useState<string>("");
  const [operationFilter, setOperationFilter] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [selectedLog, setSelectedLog] = useState<WinstonLog | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const { data: comm, isLoading: commLoading, error: commError } = useCommRecord(commId, viewerKey);

  const params = new URLSearchParams();
  if (moduleFilter) params.append("module", moduleFilter);
  if (operationFilter) params.append("operation", operationFilter);
  if (startDate) params.append("startDate", startDate);
  if (endDate) params.append("endDate", endDate);

  const { data: loadedLogs, isLoading: logsLoading, error: logsError } = useQuery<WinstonLog[]>({
    queryKey: ["/api/comm", commId, "logs", { viewerKey }, moduleFilter, operationFilter, startDate, endDate],
    queryFn: async ({ signal }) => {
      const queryString = params.toString();
      const url = `/api/comm/${commId}/logs${queryString ? `?${queryString}` : ''}`;
      const response = await fetch(url, { credentials: "include", cache: "no-store", signal });
      if (!response.ok) {
        throw new Error("Failed to fetch logs");
      }
      return response.json();
    },
    enabled: !!commId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const logs = logsError ? [] : loadedLogs ?? [];

  const uniqueModules = Array.from(new Set(logs.map(log => log.module).filter(Boolean)));
  const uniqueOperations = Array.from(new Set(logs.map(log => log.operation).filter(Boolean)));

  const handleShowDetails = (log: WinstonLog) => {
    setSelectedLog(log);
    setIsDetailsOpen(true);
  };

  const handleClearFilters = () => {
    setModuleFilter("");
    setOperationFilter("");
    setStartDate("");
    setEndDate("");
  };

  if (commLoading || commError || !comm) {
    const state = { isLoading: commLoading, notFound: !commLoading };
    if (renderFallback) return <>{renderFallback(state)}</>;
    return commLoading ? (
      <div className="text-center py-8 text-muted-foreground" data-testid="text-comm-detail-loading">
        Loading communication details...
      </div>
    ) : (
      <div className="text-center py-8" data-testid="text-comm-detail-error">
        <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
        <p className="text-muted-foreground">Communication record not found.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5" />
            Message Details
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {comm.tags && comm.tags.length > 0 && (
            <div>
              <Label className="text-muted-foreground">Tags</Label>
              <div className="flex flex-wrap gap-2 mt-2" data-testid="tags-comm-detail">
                {comm.tags.map((tag) => (
                  <Badge
                    key={tag.id}
                    variant="secondary"
                    className="gap-1"
                    data-testid={`badge-detail-tag-${tag.id}`}
                  >
                    <TagIcon className="h-3 w-3" />
                    {tag.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <Label className="text-muted-foreground">Medium</Label>
              <div className="flex items-center gap-2 mt-1">
                {comm.medium === "sms" && <Phone className="w-4 h-4" />}
                {comm.medium === "email" && <Mail className="w-4 h-4" />}
                <span className="capitalize font-medium" data-testid="text-comm-medium">{comm.medium}</span>
              </div>
            </div>
            <div>
              <Label className="text-muted-foreground">Status</Label>
              <div className="mt-1 flex items-center gap-2 flex-wrap" data-testid="text-comm-status">
                {getStatusBadge(comm.status)}
                {statusAction}
              </div>
            </div>
            <div>
              <Label className="text-muted-foreground">Sent</Label>
              <div className="font-mono text-sm mt-1" data-testid="text-comm-sent">
                {formatDate(comm.sent)}
              </div>
            </div>
            <div>
              <Label className="text-muted-foreground">To</Label>
              <div className="font-mono text-sm mt-1" data-testid="text-comm-to">
                {comm.medium === 'sms' && comm.smsDetails?.to
                  ? formatPhoneNumberForDisplay(comm.smsDetails.to)
                  : comm.medium === 'email' && comm.emailDetails?.to
                    ? comm.emailDetails.to
                    : comm.medium === 'postal' && comm.postalDetails
                      ? (
                        <div className="space-y-0.5">
                          {comm.postalDetails.toName && <div>{comm.postalDetails.toName}</div>}
                          {comm.postalDetails.toAddressLine1 && <div>{comm.postalDetails.toAddressLine1}</div>}
                          {comm.postalDetails.toAddressLine2 && <div>{comm.postalDetails.toAddressLine2}</div>}
                          <div>
                            {[comm.postalDetails.toCity, comm.postalDetails.toState, comm.postalDetails.toZip].filter(Boolean).join(', ')}
                          </div>
                        </div>
                      )
                      : "-"}
              </div>
            </div>
          </div>

          {comm.sendKey && (
            <div>
              <Label className="text-muted-foreground">Send Key</Label>
              <div
                className="font-mono text-sm mt-1 break-all"
                title="This message was sent at most once: a later send with the same key, to this contact, on this medium is refused."
                data-testid="text-comm-send-key"
              >
                {comm.sendKey}
              </div>
            </div>
          )}

          {comm.smsDetails?.body && (
            <div>
              <Label className="text-muted-foreground">Message Body</Label>
              <div
                className="mt-2 p-4 bg-muted rounded-md whitespace-pre-wrap text-sm"
                data-testid="text-comm-body"
              >
                {comm.smsDetails.body}
              </div>
            </div>
          )}

          {comm.emailDetails?.subject && (
            <div>
              <Label className="text-muted-foreground">Subject</Label>
              <div
                className="mt-2 p-4 bg-muted rounded-md text-sm"
                data-testid="text-comm-subject"
              >
                {comm.emailDetails.subject}
              </div>
            </div>
          )}

          {comm.emailDetails?.bodyText && (
            <div>
              <Label className="text-muted-foreground">Email Body</Label>
              <div
                className="mt-2 p-4 bg-muted rounded-md whitespace-pre-wrap text-sm"
                data-testid="text-comm-email-body"
              >
                {comm.emailDetails.bodyText}
              </div>
            </div>
          )}

          {comm.smsDetails?.data && Object.keys(comm.smsDetails.data).length > 0 && (
            <div>
              <Label className="text-muted-foreground">SMS Data</Label>
              <pre
                className="mt-2 p-4 bg-muted rounded-md text-xs overflow-x-auto"
                data-testid="text-comm-sms-data"
              >
                {JSON.stringify(comm.smsDetails.data, null, 2)}
              </pre>
            </div>
          )}

          {comm.emailDetails?.data && Object.keys(comm.emailDetails.data).length > 0 && (
            <div>
              <Label className="text-muted-foreground">Email Data</Label>
              <pre
                className="mt-2 p-4 bg-muted rounded-md text-xs overflow-x-auto"
                data-testid="text-comm-email-data"
              >
                {JSON.stringify(comm.emailDetails.data, null, 2)}
              </pre>
            </div>
          )}

          {comm.postalDetails && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {comm.postalDetails.description && (
                  <div>
                    <Label className="text-muted-foreground">Description</Label>
                    <div className="mt-1 text-sm" data-testid="text-postal-description">
                      {comm.postalDetails.description}
                    </div>
                  </div>
                )}
                {comm.postalDetails.mailType && (
                  <div>
                    <Label className="text-muted-foreground">Mail Type</Label>
                    <div className="mt-1 text-sm" data-testid="text-postal-mail-type">
                       {comm.postalDetails.mailType === 'usps_first_class' ? 'USPS First Class' :
                        comm.postalDetails.mailType === 'usps_standard' ? 'USPS Standard' :
                       comm.postalDetails.mailType}
                    </div>
                  </div>
                )}
              </div>
              {comm.postalDetails.body && (
                <div>
                  <Label className="text-muted-foreground">Letter Body</Label>
                  {(comm.postalDetails.data as Record<string, unknown> | null)?.messageDefaults ? (
                    <iframe title="Recorded letter PDF preview" src={`/api/comm/${comm.id}/postal-preview`}
                      className="mt-1 w-full h-[70vh] rounded-md border bg-white" data-testid="iframe-postal-body" />
                  ) : <iframe
                    title="Letter body preview"
                    sandbox=""
                    srcDoc={comm.postalDetails.body}
                    className="mt-1 w-full h-96 rounded-md border bg-white"
                    data-testid="iframe-postal-body"
                  />}
                </div>
              )}
              {comm.postalDetails.fromName && (
                <div>
                  <Label className="text-muted-foreground">From</Label>
                  <div className="font-mono text-sm mt-1 space-y-0.5" data-testid="text-postal-from">
                    <div>{comm.postalDetails.fromName}</div>
                    {comm.postalDetails.fromAddressLine1 && <div>{comm.postalDetails.fromAddressLine1}</div>}
                    {comm.postalDetails.fromAddressLine2 && <div>{comm.postalDetails.fromAddressLine2}</div>}
                    <div>
                      {[comm.postalDetails.fromCity, comm.postalDetails.fromState, comm.postalDetails.fromZip].filter(Boolean).join(', ')}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {comm.postalDetails?.data && Object.keys(comm.postalDetails.data).length > 0 && (
            <div>
              <Label className="text-muted-foreground">Postal Data</Label>
              <pre
                className="mt-2 p-4 bg-muted rounded-md text-xs overflow-x-auto"
                data-testid="text-comm-postal-data"
              >
                {JSON.stringify(comm.postalDetails.data, null, 2)}
              </pre>
            </div>
          )}

          {comm.data && Object.keys(comm.data).length > 0 && (
            <div>
              <Label className="text-muted-foreground">Communication Data</Label>
              <pre
                className="mt-2 p-4 bg-muted rounded-md text-xs overflow-x-auto"
                data-testid="text-comm-data"
              >
                {JSON.stringify(comm.data, null, 2)}
              </pre>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5" />
            Activity Logs
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <Label htmlFor="module-filter">Module</Label>
              <Input
                id="module-filter"
                placeholder="Filter by module"
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                list="modules-list"
                data-testid="input-module-filter"
              />
              <datalist id="modules-list">
                {uniqueModules.map((module) => (
                  <option key={module} value={module || ""} />
                ))}
              </datalist>
            </div>
            <div>
              <Label htmlFor="operation-filter">Operation</Label>
              <Input
                id="operation-filter"
                placeholder="Filter by operation"
                value={operationFilter}
                onChange={(e) => setOperationFilter(e.target.value)}
                list="operations-list"
                data-testid="input-operation-filter"
              />
              <datalist id="operations-list">
                {uniqueOperations.map((operation) => (
                  <option key={operation} value={operation || ""} />
                ))}
              </datalist>
            </div>
            <div>
              <Label htmlFor="start-date">Start Date</Label>
              <Input
                id="start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                data-testid="input-start-date"
              />
            </div>
            <div>
              <Label htmlFor="end-date">End Date</Label>
              <Input
                id="end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                data-testid="input-end-date"
              />
            </div>
          </div>

          {(moduleFilter || operationFilter || startDate || endDate) && (
            <div className="mb-4 flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleClearFilters}
                data-testid="button-clear-filters"
              >
                <Filter className="w-4 h-4 mr-2" />
                Clear Filters
              </Button>
            </div>
          )}

          {logsError ? (
            <div className="text-center py-8 text-destructive">Unable to load communication history.</div>
          ) : logsLoading ? (
            <div className="text-center py-8 text-muted-foreground">Loading logs...</div>
          ) : logs.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No log entries found for this communication.
            </div>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Module</TableHead>
                    <TableHead>Operation</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow key={log.id} data-testid={`row-log-${log.id}`}>
                      <TableCell className="font-mono text-sm">
                        {log.timestamp ? format(new Date(log.timestamp), "MMM dd, yyyy HH:mm:ss") : "N/A"}
                      </TableCell>
                      <TableCell>
                        {log.level && (
                          <Badge variant={getLevelColor(log.level) as "default" | "secondary" | "destructive"}>
                            {log.level.toUpperCase()}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="font-medium">{log.module || "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{log.operation || "—"}</TableCell>
                      <TableCell className="max-w-md truncate">{log.description || log.message || "—"}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleShowDetails(log)}
                          data-testid={`button-details-${log.id}`}
                        >
                          Details
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!logsError && isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Log Entry Details</DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-muted-foreground">ID</Label>
                  <div className="font-mono" data-testid="text-log-id">{selectedLog.id}</div>
                </div>
                <div>
                  <Label className="text-muted-foreground">Level</Label>
                  <div>
                    {selectedLog.level && (
                      <Badge variant={getLevelColor(selectedLog.level) as "default" | "secondary" | "destructive"} data-testid="badge-log-level">
                        {selectedLog.level.toUpperCase()}
                      </Badge>
                    )}
                  </div>
                </div>
                <div>
                  <Label className="text-muted-foreground">Timestamp</Label>
                  <div className="font-mono" data-testid="text-log-timestamp">
                    {selectedLog.timestamp ? format(new Date(selectedLog.timestamp), "PPpp") : "N/A"}
                  </div>
                </div>
                <div>
                  <Label className="text-muted-foreground">Source</Label>
                  <div data-testid="text-log-source">{selectedLog.source || "—"}</div>
                </div>
                <div>
                  <Label className="text-muted-foreground">Module</Label>
                  <div className="font-medium" data-testid="text-log-module">{selectedLog.module || "—"}</div>
                </div>
                <div>
                  <Label className="text-muted-foreground">Operation</Label>
                  <div data-testid="text-log-operation">{selectedLog.operation || "—"}</div>
                </div>
                <div className="col-span-2">
                  <Label className="text-muted-foreground">Entity ID</Label>
                  <div className="font-mono text-sm" data-testid="text-log-entity-id">
                    {selectedLog.entityId ? (
                      <a href={recordGoHref(selectedLog.entityId)} className="text-primary underline">
                        {selectedLog.entityId}
                      </a>
                    ) : (
                      "—"
                    )}
                  </div>
                </div>
              </div>

              <div>
                <Label className="text-muted-foreground">Message</Label>
                <div className="mt-1 p-3 bg-muted rounded-md text-sm" data-testid="text-log-message">
                  {selectedLog.message || "—"}
                </div>
              </div>

              {selectedLog.description && (
                <div>
                  <Label className="text-muted-foreground">Description</Label>
                  <div className="mt-1 p-3 bg-muted rounded-md text-sm" data-testid="text-log-description">
                    {selectedLog.description}
                  </div>
                </div>
              )}

              {selectedLog.meta && (
                <div>
                  <Label className="text-muted-foreground">Metadata</Label>
                  <pre className="mt-1 p-3 bg-muted rounded-md text-xs overflow-x-auto" data-testid="text-log-meta">
                    {JSON.stringify(selectedLog.meta, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
