import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WizardLauncher } from "@/components/wizards/WizardLauncher";

export default function BaoExemptions() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-xl font-bold md:text-2xl" data-testid="page-title">BAO Exemptions</h1>
        <p className="text-muted-foreground">Upload eligibility exemptions for multiple existing workers.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>New bulk upload</CardTitle>
          <CardDescription>
            Upload a CSV or Excel file of worker identifiers, then select benefits,
            eligibility checks, and dates for the whole upload.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Review matched workers, rejected rows, and duplicate inputs before
            confirming. Nothing is granted until you run Process.
          </p>
          <WizardLauncher
            type="bao_exemptions"
            label="New Upload"
            successDescription="Your bulk BAO Exemptions upload is ready."
          />
        </CardContent>
      </Card>
    </div>
  );
}
