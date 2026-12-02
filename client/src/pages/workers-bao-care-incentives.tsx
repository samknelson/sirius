import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WizardLauncher } from "@/components/wizards/WizardLauncher";

export default function BaoCareIncentives() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-xl font-bold md:text-2xl" data-testid="page-title">BAO Care Incentives</h1>
        <p className="text-muted-foreground">Import an eligibility report and credit eligible primary-care appointments to workers.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>New care incentive import</CardTitle>
          <CardDescription>Upload a BAO report, review matched workers and eligibility, then confirm the credits to apply.</CardDescription>
        </CardHeader>
        <CardContent>
          <WizardLauncher
            type="bao_care_incentives"
            label="New Import"
            successDescription="Your BAO Care Incentives import is ready."
          />
        </CardContent>
      </Card>
    </div>
  );
}
