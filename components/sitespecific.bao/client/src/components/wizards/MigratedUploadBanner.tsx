import { Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { format } from "@/lib/date-format";
import { isCorrectionUpload, type S1ImportedUpload } from "../../../../shared/s1-imported-upload";

/**
 * Shown above a migrated S1 employer upload. The upload itself is an ordinary
 * wizard; this only states where it came from and what S1 last recorded.
 */
export function MigratedUploadBanner({ wizard, provenance }: {
  wizard: { type: string; data?: unknown };
  provenance: S1ImportedUpload;
}) {
  const recordedEpoch = provenance.changedEpoch ?? provenance.createdEpoch;
  const recordedOn = Number.isFinite(recordedEpoch)
    ? format(new Date(recordedEpoch * 1000), "PPP")
    : "an unknown date";
  return (
    <Alert className="mb-4" data-testid="banner-migrated-upload">
      <Info className="h-4 w-4" />
      <AlertDescription className="flex flex-wrap items-center gap-2">
        <span>Migrated from S1. S1 recorded this upload as {provenance.sourceStatus} on {recordedOn}.</span>
        {/* A linked correction is labeled by the correction banner, which also links the original. */}
        {isCorrectionUpload(wizard) && !(wizard.data as { correctsWizardId?: unknown } | undefined)?.correctsWizardId &&
          <span className="text-xs px-2 py-1 rounded bg-muted text-muted-foreground" data-testid="badge-migrated-correction">Correction</span>}
      </AlertDescription>
    </Alert>
  );
}
