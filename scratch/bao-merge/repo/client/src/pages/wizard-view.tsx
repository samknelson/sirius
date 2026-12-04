import { ComponentSlot } from "@/lib/component-contributions";
import { useParams, useLocation, Link } from "wouter";
import { useEffect } from "react";
import { isEnrollmentWizard } from "@shared/enrollment-wizards";
import { useQuery, useMutation } from "@tanstack/react-query";
import { BAO_PROCESS_DELETE_REFUSAL, isBaoProcessAdmitted } from "@shared/wizard-process-lifecycle";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Wand2, ArrowLeft, Trash2, AlertTriangle, Clock, Undo2, FileText } from "lucide-react";
import { format } from "@/lib/date-format";
import { queryClient, apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAccessCheck } from "@/hooks/use-access-check";
import { RetentionSettings } from "@/components/wizards/RetentionSettings";
import { FrameworkWizardBody } from "@/components/wizards/framework/FrameworkWizardBody";
import type { WizardManifest } from "@/components/wizards/framework/types";
import type { WizardData } from "@shared/schema";
import type { ReportData } from "@shared/wizard-types";
import { Wizard, WizardType } from "@/lib/wizard-types";
import { Employer } from "@/lib/employer-types";
import { historicalEmployerUpload, isHistoricalCorrection, HISTORICAL_UPLOAD_REFUSAL } from "@shared/historical-employer-upload";
import { HistoricalUploadFiles, type HistoricalUploadFile } from "@/components/wizards/HistoricalUploadFiles";

export default function WizardView() {
  const { id } = useParams<{ id: string }>();
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const { canAccess: isAdmin } = useAccessCheck("admin", id);

  const { data: wizard, isLoading: wizardLoading, error: wizardError } = useQuery<Wizard>({
    queryKey: [`/api/wizards/${id}`],
    enabled: !!id,
    // Framework wizards attach a manifest; poll while a run step is in
    // progress so progress updates flow off this same load route.
    refetchInterval: (query) => {
      const m = (query.state.data as any)?.manifest as WizardManifest | undefined;
      if (!m) return false;
      return m.steps.some(s => s.kind === "run" && s.progress?.status === "in_progress") ? 1000 : false;
    },
  });

  const manifest = (wizard as any)?.manifest as WizardManifest | undefined;
  useEffect(() => {
    if (wizard?.type === "bao_exemptions" && location === `/wizards/${id}`) {
      setLocation(`/wizards/bao-exemptions/${id}`, { replace: true });
    }
  }, [wizard?.type, id, location, setLocation]);

  const { data: allWizardTypes } = useQuery<WizardType[]>({
    queryKey: ["/api/wizard-types"],
    enabled: !!wizard && !isEnrollmentWizard(wizard.type),
  });

  const wizardType = allWizardTypes?.find(t => t.name === wizard?.type);
  // Running a global report does not grant permission to edit retention
  // or delete the wizard. Keep existing entity-wizard controls unchanged.
  const canManageWizard = isAdmin || !!wizard?.entityId;

  const { data: employer } = useQuery<Employer>({
    queryKey: [`/api/employers/${wizard?.entityId}`],
    enabled: !!wizard?.entityId && wizardType?.entityType === 'employer',
  });

  // Historical uploads list their migrated S1 files read-only too.
  const { data: wizardFiles = [], isLoading: filesLoading, isError: filesError } = useQuery<any[]>({
    queryKey: ["/api/wizards", id, "files"],
    enabled: !!wizard && !!id,
  });

  const deleteWizardMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("DELETE", `/api/wizards/${id}`, {});
    },
    onSuccess: () => {
      // Invalidate wizard list caches before navigating so lists refresh
      queryClient.invalidateQueries({ queryKey: ['/api/wizards'] });
      // Also invalidate the employer-specific wizard list if applicable
      if (wizard?.entityId) {
        queryClient.invalidateQueries({ queryKey: ['/api/wizards', { entityId: wizard.entityId }] });
      }

      toast({
        title: "Wizard Deleted",
        description: "The wizard and all associated files have been deleted successfully.",
      });
      // Navigate back to employer wizards page or homepage
      if (wizard?.entityId && wizardType?.entityType === 'employer') {
        setLocation(`/employers/${wizard.entityId}/wizards`);
      } else {
        setLocation("/");
      }
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: getApiErrorMessage(error, "Failed to delete wizard"),
        variant: "destructive",
      });
    },
  });

  const wizardData = wizard?.data as WizardData | undefined;
  const history = historicalEmployerUpload(wizard?.data);

  const isCancelled = wizard?.status === "cancelled";

  if (wizard && history) {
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
          <HistoricalUploadFiles files={wizardFiles as HistoricalUploadFile[]} isLoading={filesLoading} isError={filesError} />
          <p>No completed S2 steps or processing results were imported. The status preserves S1’s recorded outcome; it is not a new verification of the original file.</p>
          {history.sourceStatus === "complete" && history.postComplete === false &&
            <p role="note">S1 recorded complete, but its saved Post flag was false. Both pieces of source evidence have been retained.</p>}
          <Link href={`/employers/${wizard.entityId}/wizards`}><Button variant="outline">Back to employer uploads</Button></Link>
        </CardContent>
      </Card>
    </div>;
  }

  if (wizardError && !wizard) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-4">
              <Wand2 className="text-muted-foreground" size={32} />
            </div>
            <h3 className="text-lg font-medium text-foreground mb-2">Cannot read wizard status</h3>
            <p className="text-muted-foreground text-center">
              Status could not be loaded. This does not prove processing stopped. Refresh to check again; do not resubmit Process.
            </p>
            <Link href="/employers">
              <Button className="mt-4" data-testid="button-return-to-employers">
                Return to Employers
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (wizardLoading || !wizard) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Skeleton className="h-16 w-16 rounded-full mb-4" />
            <Skeleton className="h-6 w-48 mb-2" />
            <Skeleton className="h-4 w-64" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      {wizardError && <p role="alert" className="mb-4 text-destructive">Cannot refresh wizard status. Showing the last saved status; polling will continue. Do not resubmit Process.</p>}
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
              <Wand2 className="text-primary-foreground" size={20} />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-semibold text-foreground" data-testid="text-wizard-title">
                {manifest?.displayName || wizardType?.displayName || wizard.type}
              </h1>
              <p className="text-sm text-muted-foreground">
                Created {format(new Date(wizard.date), 'PPP')}
                {isCancelled && (
                  <Badge variant="destructive" className="ml-2" data-testid="badge-cancelled">Cancelled</Badge>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {wizardType?.isReport && (
              <Link href={`/reports/${wizard.type}`}>
                <Button variant="outline" size="sm" data-testid="button-view-report-type">
                  <FileText size={16} className="mr-2" />
                  View all runs
                </Button>
              </Link>
            )}
            {employer && (
              <Link href={`/employers/${employer.id}/wizards`}>
                <Button variant="outline" size="sm" data-testid="button-back-to-employer">
                  <ArrowLeft size={16} className="mr-2" />
                  Back to {employer.name}
                </Button>
              </Link>
            )}
          </div>
        </div>
      </div>

      <Tabs defaultValue="wizard" className="w-full">
        <TabsList className="mb-6">
          <TabsTrigger value="wizard" data-testid="tab-wizard">
            <Wand2 className="h-4 w-4 mr-2" />
            Wizard
          </TabsTrigger>
          {wizardType?.isReport && canManageWizard && (
            <TabsTrigger value="retention" data-testid="tab-retention">
              <Clock className="h-4 w-4 mr-2" />
              Retention
            </TabsTrigger>
          )}
          <ComponentSlot name="wizard.tab-triggers" props={{ wizard, canManageWizard }} />
          {canManageWizard && <TabsTrigger value="delete" data-testid="tab-delete">
            <Trash2 className="h-4 w-4 mr-2" />
            Delete
          </TabsTrigger>}
        </TabsList>

        <TabsContent value="wizard">
          {manifest ? (
            /* Framework (plugin-based) wizard: manifest-driven stepper + body */
            <FrameworkWizardBody
              wizardId={wizard.id}
              wizardType={wizard.type}
              data={wizardData}
              manifest={manifest}
            />
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                This wizard is not available.
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {wizardType?.isReport && canManageWizard && (
          <TabsContent value="retention">
            <RetentionSettings 
              wizardId={wizard.id} 
              currentRetention={(wizardData as ReportData)?.retention}
              wizardData={(wizardData as ReportData) ?? {}}
            />
          </TabsContent>
        )}

        <ComponentSlot name="wizard.panels" props={{ wizard, canManageWizard }} />

        {canManageWizard && <TabsContent value="delete">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                Delete Wizard
              </CardTitle>
              <CardDescription>
                Permanently delete this wizard and all associated files
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isBaoProcessAdmitted(wizard) && <p className="text-sm font-medium" data-testid="wizard-delete-refused">
                {BAO_PROCESS_DELETE_REFUSAL}
              </p>}
              <div className="p-4 border border-destructive/20 bg-destructive/5 rounded-lg">
                <h3 className="font-medium mb-2">This action cannot be undone</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Deleting this wizard will:
                </p>
                <ul className="text-sm text-muted-foreground space-y-1 ml-4 list-disc">
                  <li>Permanently delete the wizard record</li>
                  <li>Delete all associated files from storage ({wizardFiles.length} file{wizardFiles.length !== 1 ? 's' : ''})</li>
                  <li>Remove all progress and validation data</li>
                  <li>This data cannot be recovered</li>
                </ul>
              </div>

              <div className="flex justify-end">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button 
                      variant="destructive" 
                      disabled={deleteWizardMutation.isPending || isBaoProcessAdmitted(wizard)}
                      data-testid="button-delete-wizard"
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      {deleteWizardMutation.isPending ? "Deleting..." : "Delete Wizard"}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will permanently delete the wizard "{wizardType?.displayName || wizard.type}" 
                        and all {wizardFiles.length} associated file{wizardFiles.length !== 1 ? 's' : ''}. 
                        This action cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => deleteWizardMutation.mutate()}
                        disabled={deleteWizardMutation.isPending || isBaoProcessAdmitted(wizard)}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        data-testid="button-confirm-delete"
                      >
                        Delete Wizard
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </CardContent>
          </Card>
        </TabsContent>}
      </Tabs>
    </div>
  );
}
