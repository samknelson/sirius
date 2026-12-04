import { useEffect } from "react";
import { RunProgressView } from "@/components/wizards/framework/RunProgressView";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";
import { queryClient } from "@/lib/queryClient";

export function RunView(props: WizardStepComponentProps) {
  useEffect(() => {
    if (props.step.id === "process" && ["completed", "failed"].includes(props.step.progress?.status ?? "")) {
      void queryClient.invalidateQueries({
        predicate: query => query.queryKey.includes("benefits-exemptions"),
      });
    }
  }, [props.step.id, props.step.progress?.status, props.step.progress?.runId]);
  return <RunProgressView {...props} />;
}
