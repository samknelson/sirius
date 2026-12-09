import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Save, ShieldCheck } from "lucide-react";
import {
  WORKER_MATCH_SETTING_VARIABLES,
  WORKER_MATCH_STOP_LEVELS,
  WORKER_MATCH_UPLOAD_MODES,
  type WorkerMatchStopLevel,
  type WorkerMatchUploadMode,
} from "@shared/worker-identity";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { useVariableValue } from "@/lib/use-variable";
import { ApiError, apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";

type UploadModeSelection = "not_set" | WorkerMatchUploadMode;

interface FormState {
  uploadMode: UploadModeSelection;
  stopLevels: WorkerMatchStopLevel[];
  allowInvalidTaxId: boolean;
  fundContactPhone: string;
  fundContactEmail: string;
}

type FieldKey = keyof FormState;
type FieldErrors = Partial<Record<FieldKey, string>>;

const DEFAULT_STOP_LEVELS: WorkerMatchStopLevel[] = ["strong"];

const UPLOAD_MODE_OPTIONS: ReadonlyArray<{
  value: UploadModeSelection;
  label: string;
  description: string;
  testId: string;
}> = [
  {
    value: "not_set",
    label: "Not set (warnings only)",
    description:
      "Matches are warnings only. Rows post as before, no review items are opened, and nothing is refused.",
    testId: "radio-upload-mode-not-set",
  },
  {
    value: "post_and_flag",
    label: "Post and flag",
    description:
      "Process posts and bills every row under the decision shown on its panel, and each flagged row opens a Worker Identity Review item for the fund.",
    testId: "radio-upload-mode-post-and-flag",
  },
  {
    value: "stop_and_resolve",
    label: "Stop and resolve",
    description:
      "Process is refused while any row is stopped. Stopped rows open a review item marked Employer is waiting.",
    testId: "radio-upload-mode-stop-and-resolve",
  },
];

const STOP_LEVEL_OPTIONS: ReadonlyArray<{
  value: WorkerMatchStopLevel;
  label: string;
  testId: string;
}> = [
  { value: "strong", label: "Strong", testId: "checkbox-stop-level-strong" },
  { value: "medium", label: "Medium", testId: "checkbox-stop-level-medium" },
];

function parseUploadMode(value: unknown): UploadModeSelection {
  if (
    typeof value === "string" &&
    (WORKER_MATCH_UPLOAD_MODES as readonly string[]).includes(value)
  ) {
    return value as WorkerMatchUploadMode;
  }
  return "not_set";
}

function canonicalStopLevels(levels: WorkerMatchStopLevel[]): WorkerMatchStopLevel[] {
  const set = new Set(levels);
  return WORKER_MATCH_STOP_LEVELS.filter((level) => set.has(level));
}

function parseStopLevels(value: unknown): WorkerMatchStopLevel[] {
  if (!Array.isArray(value)) return [...DEFAULT_STOP_LEVELS];
  const valid = value.filter(
    (item): item is WorkerMatchStopLevel =>
      typeof item === "string" &&
      (WORKER_MATCH_STOP_LEVELS as readonly string[]).includes(item),
  );
  const canonical = canonicalStopLevels(valid);
  return canonical.length > 0 ? canonical : [...DEFAULT_STOP_LEVELS];
}

function parseAllowInvalidTaxId(value: unknown): boolean {
  return typeof value === "boolean" ? value : false;
}

function parseTextValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function sameLevels(a: WorkerMatchStopLevel[], b: WorkerMatchStopLevel[]): boolean {
  const left = canonicalStopLevels(a);
  const right = canonicalStopLevels(b);
  return left.length === right.length && left.every((level, i) => level === right[i]);
}

function extractVariableErrorMessage(error: unknown, fallback = "Invalid value"): string {
  if (error instanceof ApiError) {
    const errors = error.data?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      for (const issue of errors) {
        if (typeof issue === "string" && issue.trim()) {
          return issue.trim();
        }
        if (issue && typeof issue === "object") {
          const record = issue as {
            code?: unknown;
            message?: unknown;
            unionErrors?: Array<{ issues?: Array<{ code?: unknown; message?: unknown }> }>;
          };
          if (record.code === "invalid_union" && Array.isArray(record.unionErrors)) {
            for (const branch of record.unionErrors) {
              const branchIssues = branch?.issues ?? [];
              const informative = branchIssues.find(
                (i) => i.code !== "invalid_literal" && typeof i.message === "string" && i.message.trim(),
              );
              if (informative && typeof informative.message === "string") {
                return informative.message.trim();
              }
            }
          }
          if (typeof record.message === "string" && record.message.trim()) {
            return record.message.trim();
          }
        }
      }
    }
  }
  return getApiErrorMessage(error, fallback);
}

export default function DuplicateWorkerUploadsSettingsPage() {
  usePageTitle("Duplicate worker uploads");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const uploadModeQuery = useVariableValue(WORKER_MATCH_SETTING_VARIABLES.uploadMode);
  const stopLevelsQuery = useVariableValue(WORKER_MATCH_SETTING_VARIABLES.stopLevels);
  const allowInvalidTaxIdQuery = useVariableValue(WORKER_MATCH_SETTING_VARIABLES.allowInvalidTaxId);
  const fundContactPhoneQuery = useVariableValue(WORKER_MATCH_SETTING_VARIABLES.fundContactPhone);
  const fundContactEmailQuery = useVariableValue(WORKER_MATCH_SETTING_VARIABLES.fundContactEmail);

  const isLoading =
    uploadModeQuery.isLoading ||
    stopLevelsQuery.isLoading ||
    allowInvalidTaxIdQuery.isLoading ||
    fundContactPhoneQuery.isLoading ||
    fundContactEmailQuery.isLoading;

  const loadError =
    uploadModeQuery.error ||
    stopLevelsQuery.error ||
    allowInvalidTaxIdQuery.error ||
    fundContactPhoneQuery.error ||
    fundContactEmailQuery.error;

  const initial = useMemo<FormState>(
    () => ({
      uploadMode: parseUploadMode(uploadModeQuery.data),
      stopLevels: parseStopLevels(stopLevelsQuery.data),
      allowInvalidTaxId: parseAllowInvalidTaxId(allowInvalidTaxIdQuery.data),
      fundContactPhone: parseTextValue(fundContactPhoneQuery.data),
      fundContactEmail: parseTextValue(fundContactEmailQuery.data),
    }),
    [
      uploadModeQuery.data,
      stopLevelsQuery.data,
      allowInvalidTaxIdQuery.data,
      fundContactPhoneQuery.data,
      fundContactEmailQuery.data,
    ],
  );

  const initialKey = JSON.stringify(initial);
  const [form, setForm] = useState<FormState>(initial);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isLoading && !loadError) {
      setForm(initial);
    }
  }, [isLoading, loadError, initialKey]);

  const isStopMode = form.uploadMode === "stop_and_resolve";
  const showEmptyContactWarning =
    isStopMode &&
    form.fundContactPhone.trim().length === 0 &&
    form.fundContactEmail.trim().length === 0;

  const uploadModeChanged = form.uploadMode !== initial.uploadMode;
  const stopLevelsChanged =
    isStopMode && (!sameLevels(form.stopLevels, initial.stopLevels) || form.stopLevels.length === 0);
  const allowInvalidTaxIdChanged =
    isStopMode && form.allowInvalidTaxId !== initial.allowInvalidTaxId;
  const fundContactPhoneChanged = form.fundContactPhone.trim() !== initial.fundContactPhone;
  const fundContactEmailChanged = form.fundContactEmail.trim() !== initial.fundContactEmail;

  const hasChanges =
    uploadModeChanged ||
    stopLevelsChanged ||
    allowInvalidTaxIdChanged ||
    fundContactPhoneChanged ||
    fundContactEmailChanged;

  const clearFieldError = (field: FieldKey) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const toggleStopLevel = (level: WorkerMatchStopLevel, checked: boolean) => {
    clearFieldError("stopLevels");
    setForm((prev) => {
      const nextLevels = checked
        ? canonicalStopLevels([...prev.stopLevels, level])
        : prev.stopLevels.filter((item) => item !== level);
      return { ...prev, stopLevels: nextLevels };
    });
  };

  const handleSave = async () => {
    if (!hasChanges || isSaving) return;
    setIsSaving(true);
    setFieldErrors({});

    const nextErrors: FieldErrors = {};
    const invalidated: string[] = [];

    const putVariable = async (field: FieldKey, name: string, value: unknown) => {
      try {
        await apiRequest("PUT", `/api/variables/by-name/${encodeURIComponent(name)}`, { value });
        invalidated.push(name);
      } catch (err) {
        nextErrors[field] = extractVariableErrorMessage(err);
      }
    };

    try {
      // Validate/save secondary fields before switching uploadMode so an invalid
      // stop-level or email value does not leave uploadMode partially updated.
      if (stopLevelsChanged) {
        await putVariable(
          "stopLevels",
          WORKER_MATCH_SETTING_VARIABLES.stopLevels,
          canonicalStopLevels(form.stopLevels),
        );
      }
      if (allowInvalidTaxIdChanged) {
        await putVariable(
          "allowInvalidTaxId",
          WORKER_MATCH_SETTING_VARIABLES.allowInvalidTaxId,
          form.allowInvalidTaxId,
        );
      }
      if (fundContactPhoneChanged) {
        await putVariable(
          "fundContactPhone",
          WORKER_MATCH_SETTING_VARIABLES.fundContactPhone,
          form.fundContactPhone.trim(),
        );
      }
      if (fundContactEmailChanged) {
        await putVariable(
          "fundContactEmail",
          WORKER_MATCH_SETTING_VARIABLES.fundContactEmail,
          form.fundContactEmail.trim(),
        );
      }

      if (Object.keys(nextErrors).length === 0 && uploadModeChanged) {
        const modeVar = WORKER_MATCH_SETTING_VARIABLES.uploadMode;
        if (form.uploadMode === "not_set") {
          if (initial.uploadMode !== "not_set") {
            try {
              await apiRequest("DELETE", `/api/variables/by-name/${encodeURIComponent(modeVar)}`);
              invalidated.push(modeVar);
            } catch (err) {
              nextErrors.uploadMode = extractVariableErrorMessage(err);
            }
          }
        } else {
          await putVariable("uploadMode", modeVar, form.uploadMode);
        }
      }

      await Promise.all(
        invalidated.map((name) =>
          queryClient.invalidateQueries({ queryKey: ["/api/variables/by-name", name] }),
        ),
      );

      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        toast({
          title: "Could not save settings",
          description: "Review the highlighted fields and try again.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Settings saved",
          description: "Duplicate worker upload settings have been updated.",
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        <div>
          <h1
            className="text-xl md:text-2xl font-bold text-foreground"
            data-testid="heading-duplicate-worker-uploads"
          >
            Duplicate worker uploads
          </h1>
        </div>
        <Alert variant="destructive" data-testid="alert-load-error">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            {getApiErrorMessage(loadError, "Failed to load duplicate worker upload settings.")}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1
          className="text-xl md:text-2xl font-bold text-foreground"
          data-testid="heading-duplicate-worker-uploads"
        >
          Duplicate worker uploads
        </h1>
        <p className="text-muted-foreground mt-2">
          Control how monthly hours uploads handle possible duplicate workers and invalid tax IDs.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5" />
            Upload handling
          </CardTitle>
          <CardDescription>
            Choose the upload mode, stop rules, and fund contact information shown to employers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3">
            <Label className="text-base font-medium">Upload mode</Label>
            <RadioGroup
              value={form.uploadMode}
              onValueChange={(value) => {
                clearFieldError("uploadMode");
                clearFieldError("stopLevels");
                setForm((prev) => ({ ...prev, uploadMode: value as UploadModeSelection }));
              }}
              disabled={isSaving}
              className="space-y-3"
              data-testid="radiogroup-upload-mode"
            >
              {UPLOAD_MODE_OPTIONS.map((option) => (
                <div
                  key={option.value}
                  className="flex items-start gap-3 rounded-md border p-4"
                >
                  <RadioGroupItem
                    value={option.value}
                    id={`upload-mode-${option.value}`}
                    data-testid={option.testId}
                    className="mt-0.5"
                  />
                  <div className="space-y-1">
                    <Label
                      htmlFor={`upload-mode-${option.value}`}
                      className="cursor-pointer font-medium"
                    >
                      {option.label}
                    </Label>
                    <p className="text-sm text-muted-foreground">{option.description}</p>
                  </div>
                </div>
              ))}
            </RadioGroup>
            {fieldErrors.uploadMode && (
              <p
                role="alert"
                className="text-sm text-destructive"
                data-testid="error-upload-mode"
              >
                {fieldErrors.uploadMode}
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <Label className={isStopMode ? "text-base font-medium" : "text-base font-medium text-muted-foreground"}>
                Levels that stop an upload
              </Label>
              <p className="text-sm text-muted-foreground mt-1">
                Applies only when Stop and resolve is selected.
              </p>
            </div>
            <div className="flex flex-wrap gap-6" data-testid="group-stop-levels">
              {STOP_LEVEL_OPTIONS.map((option) => {
                const checked = form.stopLevels.includes(option.value);
                return (
                  <div key={option.value} className="flex items-center gap-2">
                    <Checkbox
                      id={`stop-level-${option.value}`}
                      checked={checked}
                      disabled={!isStopMode || isSaving}
                      onCheckedChange={(value) => toggleStopLevel(option.value, value === true)}
                      data-testid={option.testId}
                    />
                    <Label
                      htmlFor={`stop-level-${option.value}`}
                      className={isStopMode ? "cursor-pointer" : "text-muted-foreground cursor-not-allowed"}
                    >
                      {option.label}
                    </Label>
                  </div>
                );
              })}
            </div>
            {fieldErrors.stopLevels && (
              <p
                role="alert"
                className="text-sm text-destructive"
                data-testid="error-stop-levels"
              >
                {fieldErrors.stopLevels}
              </p>
            )}
          </div>

          <div className="flex items-start justify-between gap-4 rounded-md border p-4">
            <div className="space-y-1">
              <Label
                htmlFor="allow-invalid-tax-id"
                className={isStopMode ? "cursor-pointer font-medium" : "font-medium text-muted-foreground cursor-not-allowed"}
              >
                Let invalid tax IDs with no match post
              </Label>
              <p className="text-sm text-muted-foreground">
                Applies only in Stop and resolve. When on, a row with an invalid tax ID and no match posts as a new worker with no SSN instead of stopping the upload.
              </p>
              {fieldErrors.allowInvalidTaxId && (
                <p
                  role="alert"
                  className="text-sm text-destructive"
                  data-testid="error-allow-invalid-tax-id"
                >
                  {fieldErrors.allowInvalidTaxId}
                </p>
              )}
            </div>
            <Switch
              id="allow-invalid-tax-id"
              checked={form.allowInvalidTaxId}
              disabled={!isStopMode || isSaving}
              onCheckedChange={(checked) => {
                clearFieldError("allowInvalidTaxId");
                setForm((prev) => ({ ...prev, allowInvalidTaxId: checked }));
              }}
              data-testid="switch-allow-invalid-tax-id"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="fund-contact-phone">Fund contact phone</Label>
              <Input
                id="fund-contact-phone"
                type="text"
                value={form.fundContactPhone}
                disabled={isSaving}
                onChange={(event) => {
                  clearFieldError("fundContactPhone");
                  setForm((prev) => ({ ...prev, fundContactPhone: event.target.value }));
                }}
                placeholder="Example: (555) 555-0100"
                data-testid="input-fund-contact-phone"
              />
              {fieldErrors.fundContactPhone && (
                <p
                  role="alert"
                  className="text-sm text-destructive"
                  data-testid="error-fund-contact-phone"
                >
                  {fieldErrors.fundContactPhone}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="fund-contact-email">Fund contact email</Label>
              <Input
                id="fund-contact-email"
                type="text"
                value={form.fundContactEmail}
                disabled={isSaving}
                onChange={(event) => {
                  clearFieldError("fundContactEmail");
                  setForm((prev) => ({ ...prev, fundContactEmail: event.target.value }));
                }}
                placeholder="Example: benefits@example.org"
                data-testid="input-fund-contact-email"
              />
              {fieldErrors.fundContactEmail && (
                <p
                  role="alert"
                  className="text-sm text-destructive"
                  data-testid="error-fund-contact-email"
                >
                  {fieldErrors.fundContactEmail}
                </p>
              )}
            </div>
          </div>

          {showEmptyContactWarning && (
            <Alert data-testid="alert-empty-fund-contact">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                Employers will see 'Use your usual fund contact' with no phone or email.
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2 pt-2">
            <div className="flex justify-end">
              <Button
                onClick={handleSave}
                disabled={!hasChanges || isSaving}
                data-testid="button-save-duplicate-worker-uploads"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="mr-2 h-4 w-4" />
                    Save
                  </>
                )}
              </Button>
            </div>
            <p
              className="text-sm text-muted-foreground text-right"
              data-testid="text-propagation-note"
            >
              Changes reach every server within 30 seconds. Uploads already checked must run Check Workers again after a mode change.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
