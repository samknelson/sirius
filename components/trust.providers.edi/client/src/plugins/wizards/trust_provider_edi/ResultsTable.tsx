import { ResultsTable as FrameworkResultsTable } from "@/components/wizards/framework/ResultsTable";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";
import { GeneratedExclusions } from "./CoverageEntries";

/** The standard results preview, with what the file left out stated above it. */
export function ResultsTable(props: WizardStepComponentProps) {
  const status = props.data?.progress?.run?.status;
  const readState = {
    ready: !!props.data?.reportMeta && (!status || status === "completed"),
    queryKeyParts: [{ generation: props.data?.reportMeta?.generatedAt ?? props.data?.progress?.run?.runId ?? "legacy" }],
    notReadyMessage: "Save Parameters and complete generation before viewing Results.",
    readErrorMessage: "Could not read completed Results. Reload the wizard before exporting.",
  };
  return <div className="space-y-4">
    <GeneratedExclusions wizardId={props.wizardId} coverage={props.data?.reportMeta?.coverage} />
    <FrameworkResultsTable {...props} readState={readState} />
  </div>;
}
