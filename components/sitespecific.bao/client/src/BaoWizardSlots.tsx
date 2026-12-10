import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const S1_CATEGORY_LABELS: Record<string, string> = {
  cobra: "COBRA",
  domestic_partnership: "Domestic Partnership",
  ee_contribution: "EE Contribution",
  ee_hours_purchase: "EE Hours Purchase",
};
function s1CategoryLabel(value: string): string {
  return S1_CATEGORY_LABELS[value] ?? value;
}
function formatS1Month(value: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return value;
  const name = MONTH_NAMES[Number(m[2]) - 1];
  return name ? `${name} ${m[1]}` : value;
}

export function BaoLedgerAccountsActions() {
  return (
    <Link href="/ledger/payments/deferred-from-s1">
      <Button variant="outline" data-testid="link-s1-deferred-payments">
        Payments deferred from S1
      </Button>
    </Link>
  );
}

export function BaoPaymentS1Details({ details }: { details: Record<string, unknown> }) {
  return (
    <>
      {(typeof details.s1StatementMonth === "string" || details.s1StatementDefer === true) && (
        <div>
          <label className="text-sm font-medium text-muted-foreground">Statement month (S1)</label>
          <div className="mt-1" data-testid="text-s1-statement-month">
            {typeof details.s1StatementMonth === "string" ? formatS1Month(details.s1StatementMonth) : "Not set"}
            {details.s1StatementDefer === true && (
              <Badge className="ml-2" variant="outline" data-testid="badge-s1-deferred">
                Deferred from S1: split across months after cutover
              </Badge>
            )}
          </div>
        </div>
      )}
      {typeof details.s1Category === "string" && (
        <div>
          <label className="text-sm font-medium text-muted-foreground">Category (S1)</label>
          <p className="mt-1" data-testid="text-s1-category">{s1CategoryLabel(details.s1Category)}</p>
        </div>
      )}
    </>
  );
}
