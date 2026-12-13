import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { EmployerLayout, useEmployerLayout } from "@/components/layouts/EmployerLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Wand2, Plus } from "lucide-react";
import { format } from "@/lib/date-format";
import { WizardLauncher } from "@/components/wizards/WizardLauncher";
import { Wizard, WizardType } from "@/lib/wizard-types";
import { ComponentWrappers } from "@/lib/component-contributions";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function EmployerWizardsContent() {
  const { employer } = useEmployerLayout();
  const [, setLocation] = useLocation();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [selectedWizardType, setSelectedWizardType] = useState<string>("");

  const { data: wizardTypes } = useQuery<WizardType[]>({
    queryKey: ["/api/wizard-types"],
  });

  const { data: wizards, isLoading } = useQuery<Wizard[]>({
    queryKey: ["/api/wizards", { entityId: employer.id }],
    queryFn: async () => {
      const response = await fetch(`/api/wizards?entityId=${employer.id}`, { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch wizards");
      return response.json();
    },
  });

  const employerWizardTypes = wizardTypes?.filter(wt => wt.entityType === 'employer') || [];

  const closeDialog = () => {
    setIsCreateDialogOpen(false);
    setSelectedWizardType("");
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Wizards</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-2">
            <Wand2 className="h-5 w-5 text-muted-foreground" />
            <CardTitle>Wizards</CardTitle>
          </div>
          <Dialog
            open={isCreateDialogOpen}
            onOpenChange={(open) => (open ? setIsCreateDialogOpen(true) : closeDialog())}
          >
            <DialogTrigger asChild>
              <Button data-testid="button-create-wizard">
                <Plus className="h-4 w-4 mr-2" />
                Create Wizard
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create New Wizard</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="wizard-type">Wizard Type</Label>
                  <Select value={selectedWizardType} onValueChange={setSelectedWizardType}>
                    <SelectTrigger id="wizard-type" data-testid="select-wizard-type">
                      <SelectValue placeholder="Select wizard type..." />
                    </SelectTrigger>
                    <SelectContent>
                      {employerWizardTypes.map((wizardType) => (
                        <SelectItem key={wizardType.name} value={wizardType.name}>
                          {wizardType.displayName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedWizardType && (
                    <p className="text-sm text-muted-foreground">
                      {employerWizardTypes.find(wt => wt.name === selectedWizardType)?.description}
                    </p>
                  )}
                </div>

                {selectedWizardType ? (
                  <WizardLauncher
                    key={selectedWizardType}
                    inline
                    type={selectedWizardType}
                    entityId={employer.id}
                    successTitle="Wizard Created"
                    successDescription="The wizard has been created successfully."
                    submitLabel="Create"
                    onCancel={closeDialog}
                    onCreated={(wizard) => {
                      closeDialog();
                      setLocation(`/wizards/${wizard.id}`);
                    }}
                  />
                ) : (
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      onClick={closeDialog}
                      data-testid="button-cancel-create"
                    >
                      Cancel
                    </Button>
                    <Button disabled data-testid="button-confirm-create">
                      Create
                    </Button>
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent>
        {!wizards || wizards.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Wand2 className="h-12 w-12 mx-auto mb-3 opacity-50" />
            <p>No wizards found for this employer</p>
            <p className="text-sm mt-2">Create a wizard to get started</p>
          </div>
        ) : (
          <div className="space-y-3">
            {(() => {
              const correctionTypes = new Set(
                wizardTypes?.filter((wt) => wt.isCorrection).map((wt) => wt.name) ?? [],
              );
              return orderCorrectionsAfterOriginals(wizards, correctionTypes).map((wizard) => {
                const wizardType = wizardTypes?.find(wt => wt.name === wizard.type);
                const launchArgs = (wizard.data as any)?.launchArguments as { year?: number; month?: number } | undefined;
                const monthName = launchArgs?.month
                  ? MONTH_NAMES[Number(launchArgs.month) - 1] ?? null
                  : null;
                const isCorrection = isCorrectionUpload(wizard, correctionTypes);

                return (
                  <div
                    key={wizard.id}
                    className={`flex items-center justify-between p-4 border border-border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors${isCorrection ? " ml-6" : ""}`}
                    onClick={() => setLocation(`/wizards/${wizard.id}`)}
                    data-testid={`wizard-item-${wizard.id}`}
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h4 className="font-medium text-foreground">
                          {wizardType?.displayName || wizard.type}
                        </h4>
                        <ComponentWrappers name="employer-wizard.labels" props={{ wizard }}>
                        {launchArgs?.year && launchArgs?.month && (
                          <span className="text-xs px-2 py-1 rounded bg-primary/10 text-primary font-medium">
                            {monthName} {launchArgs.year}
                          </span>
                        )}
                        <span className="text-xs px-2 py-1 rounded bg-muted text-muted-foreground">
                          {wizard.status}
                        </span>
                        {isCorrection &&
                          <span className="text-xs px-2 py-1 rounded bg-muted text-muted-foreground" data-testid={`badge-correction-${wizard.id}`}>Correction</span>}
                        </ComponentWrappers>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="text-sm text-muted-foreground">
                          Created: {format(new Date(wizard.date), 'PPP')}
                        </p>
                        {wizard.currentStep && (
                          <>
                            <span className="text-muted-foreground">•</span>
                            <p className="text-sm text-muted-foreground">
                              Step: {wizard.currentStep}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Corrections are listed under their month: right after the monthly upload
 * they correct (by `correctsWizardId`, else the same employer/month upload),
 * oldest correction first. Other wizards keep the server's order.
 */
function uploadLaunchArguments(data: unknown): { year?: number; month?: number } {
  if (!data || typeof data !== "object") return {};
  const la = (data as Record<string, unknown>).launchArguments;
  return la && typeof la === "object" ? (la as { year?: number; month?: number }) : {};
}
function isCorrectionUpload(
  wizard: { type?: string; data?: unknown },
  correctionTypes?: ReadonlySet<string>,
): boolean {
  if (wizard.type && correctionTypes?.has(wizard.type)) return true;
  return Boolean((wizard.data as { correctsWizardId?: unknown } | null)?.correctsWizardId);
}

export function orderCorrectionsAfterOriginals(
  list: Wizard[],
  correctionTypes?: ReadonlySet<string>,
): Wizard[] {
  const monthKey = (w: Wizard) => {
    const la = uploadLaunchArguments(w.data);
    return la.year && la.month ? `${la.year}-${la.month}` : null;
  };
  const originals = list.filter((w) => !isCorrectionUpload(w, correctionTypes));
  const byMonth = new Map<string, string>();
  for (const w of originals) {
    const key = monthKey(w);
    if (!isCorrectionUpload(w, correctionTypes) && key && !byMonth.has(key)) byMonth.set(key, w.id);
  }
  const children = new Map<string, Wizard[]>();
  const orphans: Wizard[] = [];
  for (const c of list.filter((w) => isCorrectionUpload(w, correctionTypes))) {
    const linked = (c.data as { correctsWizardId?: string } | null)?.correctsWizardId;
    const key = monthKey(c);
    const parent = linked && originals.some((o) => o.id === linked) ? linked : key ? byMonth.get(key) : undefined;
    if (!parent) { orphans.push(c); continue; }
    children.set(parent, [...(children.get(parent) ?? []), c]);
  }
  const byDate = (a: Wizard, b: Wizard) => new Date(a.date).getTime() - new Date(b.date).getTime();
  const ordered: Wizard[] = [];
  for (const w of list) {
    if (isCorrectionUpload(w, correctionTypes)) {
      if (orphans.includes(w)) ordered.push(w);
      continue;
    }
    ordered.push(w, ...(children.get(w.id) ?? []).sort(byDate));
  }
  return ordered;
}

export default function EmployerWizards() {
  return (
    <EmployerLayout activeTab="wizards">
      <EmployerWizardsContent />
    </EmployerLayout>
  );
}
