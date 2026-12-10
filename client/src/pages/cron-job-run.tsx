import { useMutation } from "@tanstack/react-query";
import { useParams } from "wouter";
import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Play, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { queryClient, getApiErrorMessage } from "@/lib/queryClient";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { CronJobLayout, useCronJobLayout } from "@/components/layouts/CronJobLayout";
import { format } from "@/lib/date-format";
import { CronJobRun as CronJobRunType } from "@/lib/cron-types";
import { cronRunOutcome } from "@/lib/cron-run-outcome";

interface CronJobOutputData {
  message?: string;
  executionTimeMs: number;
  executionTimeSec: string;
  summary: {
    [key: string]: any;
  };
}

function CronJobRunContent() {
  const { name } = useParams<{ name: string }>();
  const { job } = useCronJobLayout();
  const { toast } = useToast();
  const [runMode, setRunMode] = useState<"live" | "test">("test");
  const [pollingRunId, setPollingRunId] = useState<string | null>(null);
  const [completedRun, setCompletedRun] = useState<CronJobRunType | null>(null);

  const runMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("POST", `/api/cron-jobs/${encodeURIComponent(name!)}/run`, {
        mode: runMode,
      });
    },
    onSuccess: (data: CronJobRunType) => {
      const outcome = cronRunOutcome(data);
      if (outcome) {
        setPollingRunId(null);
        setCompletedRun(data);
        queryClient.invalidateQueries({ queryKey: ["/api/cron-jobs", name] });
        toast(outcome);
        return;
      }
      setCompletedRun(null);
      setPollingRunId(data.id);
      toast({
        title: "Job Started",
        description: `The cron job has been manually triggered in ${runMode} mode.`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to Run Job",
        description: getApiErrorMessage(error, "Failed to trigger the cron job"),
        variant: "destructive",
      });
    },
  });

  // Poll for job completion
  useEffect(() => {
    if (!pollingRunId) return;

    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`/api/cron-jobs/${encodeURIComponent(name!)}/runs/${encodeURIComponent(pollingRunId)}`);
        if (!response.ok) return;

        const latestRun = await response.json();

        if (latestRun && latestRun.id === pollingRunId) {
          const outcome = cronRunOutcome(latestRun);
          if (outcome) {
            setPollingRunId(null);
            setCompletedRun(latestRun);
            queryClient.invalidateQueries({ queryKey: ["/api/cron-jobs", name] });
            queryClient.invalidateQueries({ queryKey: ["/api/cron-jobs", name, "runs"] });

            toast(outcome);
          }
        }
      } catch (error) {
        console.error("Polling error:", error);
      }
    }, 1000); // Poll every second

    return () => clearInterval(pollInterval);
  }, [pollingRunId, name, toast]);

  const parseOutputData = (output: string | null): CronJobOutputData | null => {
    if (!output) return null;
    try {
      return JSON.parse(output);
    } catch {
      return null;
    }
  };

  const formatSummaryValue = (value: any): React.ReactNode => {
    if (typeof value === 'object' && value !== null) {
      if (Array.isArray(value)) {
        return (
          <div className="space-y-1">
            {value.map((item, idx) => (
              <div key={idx} className="text-xs">• {formatSummaryValue(item)}</div>
            ))}
          </div>
        );
      }
      return (
        <div className="space-y-1">
          {Object.entries(value).map(([k, v]) => (
            <div key={k} className="text-xs">
              <span className="font-medium">{k}:</span> {typeof v === 'object' ? JSON.stringify(v) : String(v)}
            </div>
          ))}
        </div>
      );
    }
    return String(value);
  };

  const isPolling = !!pollingRunId;
  const completedOutput = completedRun ? parseOutputData(completedRun.output) : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Run Job</CardTitle>
          <CardDescription>
            {job.executionPolicy.allowed
              ? `Trigger ${job.name} to run immediately, regardless of its schedule`
              : job.executionPolicy.reason}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <Label className="text-sm font-medium mb-3 block">Execution Mode</Label>
              <RadioGroup
                value={runMode}
                onValueChange={(value) => setRunMode(value as "live" | "test")}
                className="space-y-3"
                disabled={isPolling || !job.executionPolicy.allowed}
              >
                <div className="flex items-start space-x-3">
                  <RadioGroupItem value="live" id="mode-live" data-testid="radio-mode-live" disabled={isPolling || !job.executionPolicy.allowed} />
                  <div className="flex-1">
                    <Label htmlFor="mode-live" className="font-medium cursor-pointer">
                      Live Mode
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      Execute the job and make database changes
                    </p>
                  </div>
                </div>
                <div className="flex items-start space-x-3">
                  <RadioGroupItem value="test" id="mode-test" data-testid="radio-mode-test" disabled={isPolling || !job.executionPolicy.allowed} />
                  <div className="flex-1">
                    <Label htmlFor="mode-test" className="font-medium cursor-pointer">
                      Test Mode
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      Dry run - no database changes will be made
                    </p>
                  </div>
                </div>
              </RadioGroup>
            </div>
            <Button
              onClick={() => runMutation.mutate()}
              disabled={runMutation.isPending || isPolling || !job.executionPolicy.allowed}
              data-testid="button-run-now"
            >
              {isPolling ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Running...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 mr-2" />
                  Run Now ({runMode === "live" ? "Live" : "Test"})
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {completedRun && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  {completedRun.status === "success" ? (
                    <CheckCircle2 className="h-5 w-5 text-green-600" />
                  ) : (
                    <XCircle className="h-5 w-5 text-destructive" />
                  )}
                  Execution Results
                </CardTitle>
                <CardDescription>
                  Latest manual execution completed at{" "}
                  {completedRun.completedAt
                    ? format(new Date(completedRun.completedAt), "MMM d, yyyy HH:mm:ss")
                    : "—"}
                </CardDescription>
              </div>
              <Badge variant={completedRun.mode === "test" ? "outline" : "default"} data-testid="badge-run-mode">
                {completedRun.mode === "test" ? "Test" : "Live"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Badge variant="outline">{completedRun.status}</Badge>
            {completedRun.error && (
              <div className="rounded-md bg-destructive/10 p-3" data-testid="text-run-error">
                <p className="text-sm font-medium text-destructive mb-1">Error</p>
                <p className="text-sm text-destructive whitespace-pre-wrap">{completedRun.error}</p>
              </div>
            )}

            {completedOutput && (
              <div className="space-y-3" data-testid="container-run-output">
                {completedOutput.message && <p className="text-sm">{completedOutput.message}</p>}
                {completedOutput.executionTimeSec != null && (
                <div className="text-sm text-muted-foreground">
                  Execution time: {completedOutput.executionTimeSec}s
                </div>
                )}
                {completedOutput.summary && Object.keys(completedOutput.summary).length > 0 && (
                  <div className="rounded-md border p-3 space-y-2">
                    <p className="text-sm font-medium">Summary</p>
                    {Object.entries(completedOutput.summary).map(([key, value]) => (
                      <div key={key} className="text-sm" data-testid={`text-summary-${key}`}>
                        <span className="font-medium">{key}:</span> {formatSummaryValue(value)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function CronJobRun() {
  return (
    <CronJobLayout activeTab="run">
      <CronJobRunContent />
    </CronJobLayout>
  );
}
