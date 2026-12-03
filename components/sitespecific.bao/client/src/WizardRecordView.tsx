import type { ReactNode } from "react";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { format } from "@/lib/date-format";
import type { Wizard } from "@/lib/wizard-types";
import { historicalEmployerUpload, isHistoricalCorrection, HISTORICAL_UPLOAD_REFUSAL } from "../../shared/historical-employer-upload";
import { HistoricalUploadFiles, type HistoricalUploadFile } from "./components/wizards/HistoricalUploadFiles";

export default function BaoWizardRecordView({ wizard, wizardFiles, filesLoading, filesError, children }: {
  wizard: Wizard;
  wizardFiles: HistoricalUploadFile[];
  filesLoading: boolean;
  filesError: boolean;
  children?: ReactNode;
}) {
  const history = wizard.type === "bao_monthly_hours" ? historicalEmployerUpload(wizard.data) : undefined;
  if (!history) return children;
  return <div className="max-w-4xl mx-auto px-4 py-8">
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Historical employer upload
          {isHistoricalCorrection(history) &&
            <span className="text-xs px-2 py-1 rounded bg-muted text-muted-foreground font-normal" data-testid="badge-historical-correction">Correction</span>}
        </CardTitle>
        <CardDescription>{HISTORICAL_UPLOAD_REFUSAL}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-2">
          <dt>Reporting period</dt><dd>{history.year}-{String(history.month).padStart(2, "0")}</dd>
          <dt>Recorded status</dt><dd>{wizard.status}</dd>
          <dt>Original S1 status</dt><dd>{history.sourceStatus}</dd>
          <dt>Source upload type</dt><dd>{history.sourceType}</dd>
          <dt>Source upload ID</dt><dd>{history.feedNid}</dd>
          <dt>Source parent ID</dt><dd>{history.parentNid}</dd>
          <dt>Created</dt><dd>{format(new Date(wizard.date), "PPP p")}</dd>
        </dl>
        <HistoricalUploadFiles files={wizardFiles} isLoading={filesLoading} isError={filesError} />
        <p>No completed S2 steps or processing results were imported. The status preserves S1’s recorded outcome; it is not a new verification of the original file.</p>
        {history.sourceStatus === "complete" && history.postComplete === false &&
          <p role="note">S1 recorded complete, but its saved Post flag was false. Both pieces of source evidence have been retained.</p>}
        <Link href={`/employers/${wizard.entityId}/wizards`}><Button variant="outline">Back to employer uploads</Button></Link>
      </CardContent>
    </Card>
  </div>;
}
