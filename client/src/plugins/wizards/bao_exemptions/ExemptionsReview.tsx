import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Download, LockKeyhole } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";
import { formatYmd } from "@shared/utils/date";

interface ReviewSummary {
  identifierLabel: string;
  startYmd: string;
  endYmd: string | null;
  description: string | null;
  benefits: Array<{ name: string; plugins: string[] }>;
  matchedWorkers: number;
  proposedExemptions: number;
  rejected: number;
  duplicates: number;
}

interface ReviewColumn {
  key: string;
  label: string;
}

interface ReviewRecord {
  row: number;
  identifier: string;
  workerId: string | null;
  status: string;
  reason: string | null;
  [key: string]: unknown;
}

interface ReviewData {
  summary: ReviewSummary;
  columns: ReviewColumn[];
  records: ReviewRecord[];
  snapshot: string | null;
  confirmed: boolean;
  locked: boolean;
}

function displayDate(value: string | null | undefined) {
  if (!value) return "No end date";
  return formatYmd(value);
}

function recordValue(record: ReviewRecord, key: string) {
  const value = record[key];
  if (value !== null && value !== undefined && value !== "") return String(value);
  if (key === "workerId" || key === "worker_id") return record.workerId ?? "—";
  if (key === "identifier") return record.identifier || "—";
  if (key === "row") return String(record.row);
  if (key === "reason") return record.reason || "—";
  if (key === "status") return record.status || "—";
  return "—";
}

export function ExemptionsReview({ wizardId, step }: WizardStepComponentProps) {
  const { toast } = useToast();
  const [acceptValidSubset, setAcceptValidSubset] = useState(false);
  const queryKey = ["/api/wizards", wizardId, "dispatch", step.id, "data"];
  const { data, isLoading, isError, error, refetch } = useQuery<ReviewData>({ queryKey });
  const hasExcludedRows = Boolean(data && (data.summary.rejected > 0 || data.summary.duplicates > 0));
  const canConfirm = Boolean(
    data &&
    data.summary.proposedExemptions > 0 &&
    data.snapshot &&
    !data.confirmed &&
    !data.locked &&
    (!hasExcludedRows || acceptValidSubset),
  );

  const confirmMutation = useMutation({
    mutationFn: async () =>
      apiRequest("POST", `/api/wizards/${wizardId}/dispatch/confirm/submit`, {
        input: { snapshot: data?.snapshot, acceptValidSubset: true },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({
        queryKey: ["/api/wizards", wizardId, "dispatch", "confirm", "data"],
      });
      toast({
        title: "Exemptions confirmed",
        description: "The reviewed valid subset is confirmed. Process applies the grants.",
      });
    },
    onError: (confirmError: Error) => {
      toast({
        title: "Confirmation failed",
        description: confirmError.message,
        variant: "destructive",
      });
    },
  });

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <div className="h-5 w-48 animate-pulse rounded bg-muted" />
          <div className="h-4 w-72 animate-pulse rounded bg-muted" />
        </CardHeader>
        <CardContent className="space-y-4">
          {[0, 1, 2, 3].map((item) => <div key={item} className="h-12 animate-pulse rounded bg-muted/70" />)}
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Review data unavailable</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>{error instanceof Error ? error.message : "The exemption results could not be loaded."}</span>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  const { summary } = data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{step.name}</CardTitle>
        <CardDescription>
          Verify the scope and row outcomes below. Confirmation authorizes the valid subset; Process writes the grants.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {data.confirmed ? (
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>Exemption scope confirmed</AlertTitle>
            <AlertDescription>The reviewed exemption set is confirmed. Continue to Process to apply it. Confirmation alone creates no grants.</AlertDescription>
          </Alert>
        ) : data.locked ? (
          <Alert>
            <LockKeyhole className="h-4 w-4" />
            <AlertTitle>Review is locked</AlertTitle>
            <AlertDescription>This exemption run is no longer available for confirmation.</AlertDescription>
          </Alert>
        ) : null}

        <section className="rounded-md border bg-muted/20 p-4" aria-labelledby="exemption-scope-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 id="exemption-scope-title" className="font-semibold">Exemption scope</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {displayDate(summary.startYmd)} – {displayDate(summary.endYmd)}
              </p>
              <p className="mt-1 text-sm">Worker identifier: <span className="font-medium">{summary.identifierLabel}</span></p>
              {summary.description && <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{summary.description}</p>}
            </div>
            <a
              href={`/api/wizards/${wizardId}/dispatch/confirm/export`}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              download
            >
              <Download className="h-4 w-4" />
              Export review
            </a>
          </div>
          <div className="mt-4 border-t pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Selected benefits and rules</p>
            {summary.benefits.length ? (
              <ul className="mt-2 space-y-2">
                {summary.benefits.map((benefit, index) => (
                  <li key={`${benefit.name}-${index}`} className="text-sm">
                    <span className="font-medium">{benefit.name}</span>
                    <span className="text-muted-foreground">
                      {benefit.plugins.length ? ` · ${benefit.plugins.join(", ")}` : " · No specific eligibility rules selected"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted-foreground">No benefit details were returned.</p>}
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Review totals">
          <div className="rounded-md border p-4">
            <p className="text-sm text-muted-foreground">Matched workers</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{summary.matchedWorkers.toLocaleString()}</p>
          </div>
          <div className="rounded-md border p-4">
            <p className="text-sm text-muted-foreground">Proposed exemptions</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{summary.proposedExemptions.toLocaleString()}</p>
          </div>
          <div className="rounded-md border p-4">
            <p className="text-sm text-muted-foreground">Rejected rows</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{summary.rejected.toLocaleString()}</p>
          </div>
          <div className="rounded-md border p-4">
            <p className="text-sm text-muted-foreground">Duplicate rows</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{summary.duplicates.toLocaleString()}</p>
          </div>
        </section>

        {hasExcludedRows && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Some rows will not be included</AlertTitle>
            <AlertDescription>
              There are {summary.rejected.toLocaleString()} rejected and {summary.duplicates.toLocaleString()} duplicate row(s).
              Review the outcomes below. Confirmation authorizes the valid subset only.
            </AlertDescription>
          </Alert>
        )}

        <section className="space-y-3" aria-labelledby="exemption-records-title">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 id="exemption-records-title" className="font-semibold">Row-by-row results</h3>
              <p className="text-sm text-muted-foreground">Check each status and reason before confirming.</p>
            </div>
            <span className="text-sm text-muted-foreground">{data.records.length.toLocaleString()} rows</span>
          </div>
          {data.records.length === 0 ? (
            <div className="rounded-md border border-dashed px-4 py-8 text-center">
              <p className="font-medium">No row results to display</p>
              <p className="mt-1 text-sm text-muted-foreground">There are no matched records in this review.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    {data.columns.map((column) => (
                      <th key={column.key} scope="col" className="px-3 py-3 font-medium text-muted-foreground">{column.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.records.map((record, index) => (
                    <tr key={`${record.row}-${index}`} className="align-top">
                      {data.columns.map((column) => (
                        <td key={column.key} className="px-3 py-3">
                          {column.key === "status" ? (
                            <span className="font-medium">{recordValue(record, column.key)}</span>
                          ) : (
                            recordValue(record, column.key)
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {hasExcludedRows && !data.confirmed && !data.locked && (
          <div className="flex items-start gap-3 rounded-md border p-4">
            <Checkbox
              id="accept-valid-subset"
              checked={acceptValidSubset}
              onCheckedChange={(checked) => setAcceptValidSubset(checked === true)}
            />
            <div className="space-y-1">
              <Label htmlFor="accept-valid-subset" className="cursor-pointer font-medium">
                I reviewed the excluded rows and want to submit only the valid subset.
              </Label>
              <p className="text-sm text-muted-foreground">
                Rejected and duplicate rows will not be submitted as exemptions.
              </p>
            </div>
          </div>
        )}

        {summary.proposedExemptions === 0 && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>No exemptions to confirm</AlertTitle>
            <AlertDescription>Confirmation is unavailable because the review contains no proposed exemptions.</AlertDescription>
          </Alert>
        )}
        {!data.snapshot && !data.confirmed && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Review snapshot unavailable</AlertTitle>
            <AlertDescription>Refresh the review before confirming so the submitted results match what you reviewed.</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-sm text-muted-foreground">
            {data.confirmed ? "This scope is confirmed." : "Confirmation authorizes this scope. Process applies the grants."}
          </p>
          <Button
            onClick={() => confirmMutation.mutate()}
            disabled={!canConfirm || confirmMutation.isPending}
            data-testid="button-confirm-exemptions"
          >
            {confirmMutation.isPending ? "Submitting…" : "Confirm exemptions"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
