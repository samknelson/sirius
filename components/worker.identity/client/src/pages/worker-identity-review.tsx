import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Loader2, UserCheck } from "lucide-react";
import { EMPLOYER_WAITING_LABEL, type IdentityReviewListResponse } from "../../../shared/worker-identity-review";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import {
  REVIEW_ITEMS_KEY, UploadedIdentity, WorkerIdentity, formatInstant, formatUploadMonth,
} from "../components/worker-identity-review/format";

/** Staff list of open Worker Identity Review items (duplicate-workers v2, section 6). */
export default function WorkerIdentityReviewPage() {
  const list = useQuery<IdentityReviewListResponse>({
    queryKey: [REVIEW_ITEMS_KEY],
    queryFn: () => apiRequest("GET", REVIEW_ITEMS_KEY),
    refetchOnMount: "always",
  });
  const data = list.data;

  return (
    <>
      <PageHeader title="Worker Identity Review" icon={<UserCheck className="h-4 w-4 text-primary-foreground" />} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Open items</CardTitle>
            <CardDescription data-testid="text-review-summary">
              {data
                ? `${data.total} open${data.waiting ? `, ${data.waiting} with the employer waiting` : ""}. Each item is a decision an upload made about which worker a row belongs to.`
                : "Decisions uploads made about which worker a row belongs to."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {list.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
            ) : list.isError || !data ? (
              <div className="text-sm text-destructive" data-testid="text-review-error">
                {getApiErrorMessage(list.error, "Could not load the review list.")}
              </div>
            ) : data.items.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground" data-testid="text-no-items">No open items.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Scenario</TableHead>
                    <TableHead>Employer</TableHead>
                    <TableHead>Upload month</TableHead>
                    <TableHead>Uploaded</TableHead>
                    <TableHead>Went to</TableHead>
                    <TableHead className="text-right">Days open</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((item) => (
                    <TableRow key={item.id} data-testid={`row-review-${item.id}`}>
                      <TableCell className="align-top">
                        <div className="space-y-1">
                          {item.employerWaiting && (
                            <Badge variant="destructive" data-testid={`badge-waiting-${item.id}`}>{EMPLOYER_WAITING_LABEL}</Badge>
                          )}
                          <div className="text-sm font-medium">{item.scenarioLabel}</div>
                          {item.reason && <div className="text-xs text-muted-foreground">{item.reason}</div>}
                          {item.employerAcknowledgment && (
                            <div className="text-xs text-muted-foreground" data-testid={`text-ack-${item.id}`}>
                              Acknowledged by {item.employerAcknowledgment.userName || item.employerAcknowledgment.userEmail || item.employerAcknowledgment.userId || "employer"} ({formatInstant(item.employerAcknowledgment.acknowledgedAt)})
                            </div>
                          )}
                          {typeof item.documentAttached === "boolean" && (
                            <Badge variant={item.documentAttached ? "secondary" : "outline"} data-testid={`badge-doc-${item.id}`}>
                              {item.documentAttached ? "SSN document provided" : "No SSN document provided"}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="align-top text-sm">
                        {item.employerId
                          ? <Link href={`/employers/${item.employerId}`} className="text-primary hover:underline">{item.employerName ?? "Employer"}</Link>
                          : "—"}
                      </TableCell>
                      <TableCell className="align-top text-sm">
                        {item.wizardId ? formatUploadMonth(item.uploadMonth) : "Direct report"}
                        {item.rowIndex !== null && <div className="text-xs text-muted-foreground">Row {item.rowIndex + 1}</div>}
                      </TableCell>
                      <TableCell className="align-top"><UploadedIdentity uploaded={item.uploaded} testId={`uploaded-${item.id}`} /></TableCell>
                      <TableCell className="align-top">
                        {item.worker
                          ? <WorkerIdentity worker={item.worker} testId={`worker-${item.id}`} />
                          : <span className="text-sm text-muted-foreground">Not posted yet</span>}
                      </TableCell>
                      <TableCell className="align-top text-right text-sm" data-testid={`text-days-${item.id}`}>{item.daysOpen}</TableCell>
                      <TableCell className="align-top text-right">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/workers/identity-review/${item.id}`} data-testid={`button-open-${item.id}`}>Review</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </main>
    </>
  );
}
