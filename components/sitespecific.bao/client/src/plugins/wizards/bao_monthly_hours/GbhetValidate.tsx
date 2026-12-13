import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { StatusMappingValidate } from "@/components/wizards/framework/feed/StatusMappingValidate";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

interface HintedValidationError {
  rowIndex: number;
  field: string;
  message: string;
  hintWorkerId?: string;
  hintWorkerName?: string;
  hintWorkerSsnLast4?: string | null;
}

interface BaoValidateData {
  viewer?: "staff" | "employer";
  validationResults: { errors?: HintedValidationError[] } | null;
}

interface LiveWizard {
  data?: { validationResults?: { errors?: HintedValidationError[] } };
}

/**
 * BAO Validate step wrapper: uses the shared StatusMappingValidate step and,
 * for staff viewers only, links any D8/B3 employer-scoped worker hints directly
 * to the matched worker's record.
 */
export function GbhetValidate(props: WizardStepComponentProps) {
  const { wizardId, step } = props;
  const { data: stepData } = useQuery<BaoValidateData>({
    queryKey: ["/api/wizards", wizardId, "dispatch", step.id, "data"],
  });
  const { data: liveWizard } = useQuery<LiveWizard>({
    queryKey: [`/api/wizards/${wizardId}`],
  });

  const isStaff = stepData?.viewer === "staff";
  const errors = liveWizard?.data?.validationResults?.errors ?? stepData?.validationResults?.errors ?? [];
  const hintedErrors = isStaff
    ? errors.filter((e): e is HintedValidationError & { hintWorkerId: string; hintWorkerName: string } =>
        Boolean(e.hintWorkerId && e.hintWorkerName))
    : [];

  return (
    <div className="space-y-4">
      <StatusMappingValidate {...props} />
      {hintedErrors.length > 0 && (
        <Card data-testid="card-staff-validation-hints">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Matched workers on rejected rows (staff links)</CardTitle>
            <CardDescription>
              Employer-reported workers whose name and date of birth matched a rejected SSN row.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {hintedErrors.map((err) => (
              <div key={`${err.rowIndex}-${err.hintWorkerId}`} data-testid={`staff-hint-row-${err.rowIndex}`}>
                <span className="font-mono">Row {err.rowIndex + 1}</span>
                {" — "}
                <Link
                  href={`/workers/${err.hintWorkerId}`}
                  className="text-primary hover:underline"
                  data-testid={`link-hint-worker-${err.rowIndex}`}
                >
                  {err.hintWorkerName}
                  {err.hintWorkerSsnLast4 ? ` (SSN ending ${err.hintWorkerSsnLast4})` : ""}
                </Link>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
