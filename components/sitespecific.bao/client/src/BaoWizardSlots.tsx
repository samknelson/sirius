import { s1ImportedUpload } from "../../shared/s1-imported-upload";
import { isBaoUploadCompleted } from "../../shared/wizard-process-lifecycle";
import { MigratedUploadBanner } from "./components/wizards/MigratedUploadBanner";
import { CorrectionBanner, MonthlyUploadCorrections } from "./components/wizards/BaoCorrections";
import type { Wizard } from "@/lib/wizard-types";

export function BaoWizardBanners({ wizard }: { wizard: Wizard }) {
  const migrated = s1ImportedUpload(wizard?.data);
  return (
    <>
      {migrated && <MigratedUploadBanner wizard={wizard} provenance={migrated} />}
      <CorrectionBanner wizard={wizard} />
      {wizard.type === "bao_monthly_hours" && isBaoUploadCompleted(wizard) && (
        <MonthlyUploadCorrections wizard={wizard} />
      )}
    </>
  );
}

export function BaoEmployerWizardLabels({ wizard, children }: { wizard: Wizard; children?: React.ReactNode }) {
  const migrated = s1ImportedUpload(wizard?.data);
  return (
    <>
      {children}
      {migrated && (
        <span className="text-xs text-muted-foreground" data-testid={`badge-migrated-${wizard.id}`}>
          Migrated from S1
        </span>
      )}
    </>
  );
}
