import { Link } from "wouter";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Info, ListPlus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { format } from "@/lib/date-format";
import { WizardLauncher } from "@/components/wizards/WizardLauncher";
import type { Wizard } from "@/lib/wizard-types";
import { uploadLaunchArguments } from "@shared/s1-imported-upload";
import { BAO_MONTHLY_HOURS_CORRECTION_TYPE } from "../../../../components/sitespecific.bao/shared/wizard-process-lifecycle";

/** The original upload a correction was created against, when recorded. */
export function correctsWizardId(wizard: { data?: unknown }): string | null {
  const value = (wizard.data as { correctsWizardId?: unknown } | null | undefined)?.correctsWizardId;
  return typeof value === "string" && value ? value : null;
}

/** Banner on a correction's page: labels it and links the corrected upload. */
export function CorrectionBanner({ wizard }: { wizard: Wizard }) {
  const originalId = correctsWizardId(wizard);
  if (!originalId) return null;
  return (
    <Alert className="mb-4" data-testid="banner-correction">
      <Info className="h-4 w-4" />
      <AlertDescription className="flex flex-wrap items-center gap-2">
        <span className="text-xs px-2 py-1 rounded bg-muted text-muted-foreground" data-testid="badge-correction">Correction</span>
        <span>Each row replaces that worker's hours for this employer and month. Workers not in the file are not changed.</span>
        <Link href={`/wizards/${originalId}`} className="underline" data-testid="link-corrected-upload">
          Open the original monthly upload
        </Link>
      </AlertDescription>
    </Alert>
  );
}

/**
 * Corrections listed on a completed BAO monthly hours upload, with
 * "Add a correction". Corrections are separate wizards for the same
 * employer and month.
 */
export function MonthlyUploadCorrections({ wizard }: { wizard: Wizard }) {
  const launch = uploadLaunchArguments(wizard.data);
  const year = Number(launch.year);
  const month = Number(launch.month);
  const enabled = !!wizard.entityId && Number.isInteger(year) && Number.isInteger(month);
  const { data: corrections, isLoading, error } = useQuery<Wizard[]>({
    queryKey: ["/api/wizards", { entityId: wizard.entityId, type: BAO_MONTHLY_HOURS_CORRECTION_TYPE }],
    queryFn: async () => {
      const qs = new URLSearchParams({ entityId: wizard.entityId!, type: BAO_MONTHLY_HOURS_CORRECTION_TYPE });
      const res = await fetch(`/api/wizards?${qs}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load corrections");
      return res.json();
    },
    enabled,
  });
  const defaults = useMemo(() => ({ year, month }), [year, month]);
  if (!enabled) return null;
  const forMonth = (corrections ?? [])
    .filter((c) => {
      const la = uploadLaunchArguments(c.data);
      return Number(la.year) === year && Number(la.month) === month;
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  return (
    <Card className="mb-6" data-testid="section-corrections">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1">
          <CardTitle className="text-base">Corrections</CardTitle>
          <CardDescription>
            A correction file lists workers' corrected totals for this month. Processing it replaces only those workers' hours.
          </CardDescription>
        </div>
        <WizardLauncher
          type={BAO_MONTHLY_HOURS_CORRECTION_TYPE}
          entityId={wizard.entityId}
          defaults={defaults}
          dialogTitle="Add a correction"
          successTitle="Correction created"
          successDescription="Upload the correction file to continue."
          renderTrigger={({ onClick, disabled }) => (
            <Button size="sm" variant="outline" onClick={onClick} disabled={disabled} data-testid="button-add-correction">
              <ListPlus className="h-4 w-4 mr-2" />
              Add a correction
            </Button>
          )}
        />
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading corrections…</p>
        ) : error ? (
          <p className="text-sm text-destructive" data-testid="text-corrections-error">Corrections could not be loaded. Refresh to try again.</p>
        ) : forMonth.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="text-no-corrections">No corrections for this month.</p>
        ) : (
          <ul className="divide-y" data-testid="list-corrections">
            {forMonth.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2 text-sm" data-testid={`row-correction-${c.id}`}>
                <span>{format(new Date(c.date), "PPP p")}</span>
                <span className="text-xs px-2 py-1 rounded bg-muted text-muted-foreground">{c.status}</span>
                <Link href={`/wizards/${c.id}`} className="underline" data-testid={`link-correction-${c.id}`}>Open</Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
