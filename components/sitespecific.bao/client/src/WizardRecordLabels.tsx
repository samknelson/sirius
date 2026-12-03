import type { ReactNode } from "react";
import type { Wizard } from "@/lib/wizard-types";
import { historicalEmployerUpload, isHistoricalCorrection } from "../../shared/historical-employer-upload";

export default function BaoWizardRecordLabels({ wizard, children }: { wizard: Wizard; children?: ReactNode }) {
  const history = wizard.type === "bao_monthly_hours" ? historicalEmployerUpload(wizard.data) : undefined;
  if (!history) return children;
  const monthName = new Date(2000, history.month - 1).toLocaleString("default", { month: "long" });
  return <>
    {history.year && history.month && <span className="text-xs px-2 py-1 rounded bg-primary/10 text-primary font-medium">
      {monthName} {history.year}
    </span>}
    <span className="text-xs px-2 py-1 rounded bg-muted text-muted-foreground">{wizard.status}</span>
    <span className="text-xs text-muted-foreground">Historical</span>
    {isHistoricalCorrection(history) &&
      <span className="text-xs px-2 py-1 rounded bg-muted text-muted-foreground" data-testid={`badge-correction-${wizard.id}`}>Correction</span>}
  </>;
}
