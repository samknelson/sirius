import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import { RunProgressView } from "@/components/wizards/framework/RunProgressView";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";
import { useCoverageReview } from "./use-coverage-review";
import { StaleMaintenanceNotice, formatWhen } from "./CoverageEntries";

export function RunView(props: WizardStepComponentProps) {
  const { review, refresh, ready, running, statusUnavailable, needsAcknowledgement } = useCoverageReview(props.wizardId, false);
  const coverageBlocker = review.isError || statusUnavailable
    ? "Coverage could not be checked. Refresh the coverage check before generating."
    : running
      ? "Coverage checking or generation is active."
      : !ready
        ? "Open Coverage sources and check coverage before generating."
        : review.isPending || review.isFetching
          ? "Checking coverage sources before generation."
          : needsAcknowledgement
            ? `This file would leave out ${review.data?.exclusionCount} coverage record group(s). Ask an administrator to open Coverage sources, review the exclusion list and acknowledge it before generating.`
            : undefined;
  const completed = props.data?.progress?.run?.status === "completed";
  const generated = completed ? props.data?.reportMeta?.coverage : null;
  const runWarnings = completed
    ? (props.data?.reportMeta?.runWarnings as { count: number; warnings: string[] } | null | undefined) ?? null
    : null;
  const acknowledged = ready && review.data?.applicable ? review.data.acknowledgement : null;
  const chosenCount = ready && review.data?.applicable ? (review.data.chosenCount ?? review.data.chosenSources?.length ?? 0) : 0;
  return <div className="space-y-4">
    {(needsAcknowledgement || review.isError) && <Alert>
      <AlertDescription>
        <p>{coverageBlocker}</p>
        <Button className="mt-3" size="sm" variant="outline" onClick={() => void refresh()} disabled={review.isFetching}>Refresh coverage check</Button>
      </AlertDescription>
    </Alert>}
    {ready && review.data?.applicable &&
      <StaleMaintenanceNotice staleMaintenance={review.data.staleMaintenance} maintenanceChanged={review.data.maintenanceChanged} phase="generate" />}
    {generated && <StaleMaintenanceNotice phase="generated" staleMaintenance={generated.staleMaintenance}
      maintenanceChanged={generated.maintenanceChanged} evidenceRefreshed={generated.evidenceRefreshed} />}
    {!!runWarnings?.count && <div className="rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-3 text-sm space-y-1" role="status" data-testid="edi-run-warnings">
      <p className="flex items-center gap-2 font-medium">
        <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
        {runWarnings.count} generation warning{runWarnings.count === 1 ? "" : "s"} — review affected workers before delivery.
      </p>
      <ul className="list-disc pl-6 space-y-0.5">
        {runWarnings.warnings.map((w, i) => (
          <li key={i} className="font-mono text-xs">{w}</li>
        ))}
        {runWarnings.count > runWarnings.warnings.length && (
          <li>and {runWarnings.count - runWarnings.warnings.length} more</li>
        )}
      </ul>
    </div>}
    {chosenCount > 0 && <p role="status" className="rounded-md border p-3 text-sm" data-testid="text-run-chosen-sources">
      This run applies {chosenCount} administrator-chosen coverage source{chosenCount === 1 ? "" : "s"} for this file only.
      Underlying coverage records are unchanged. Generation re-verifies every choice and stops if a choice is no longer valid.
    </p>}
    {acknowledged && <p role="status" className="rounded-md border p-3 text-sm">
      This file will leave out {acknowledged.exclusionCount} coverage record group(s), acknowledged by {acknowledged.acknowledgedBy} on {formatWhen(acknowledged.acknowledgedAt)}.
      Generation requires acknowledgement for any new or changed exclusions.
    </p>}
    <RunProgressView {...props} step={{ ...props.step, runBlocker: props.step.runBlocker || coverageBlocker }} />
  </div>;
}
