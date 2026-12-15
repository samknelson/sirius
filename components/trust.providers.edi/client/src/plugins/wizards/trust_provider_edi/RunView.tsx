import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
  const generated = props.data?.progress?.run?.status === "completed" ? props.data?.reportMeta?.coverage : null;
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
