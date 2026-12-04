import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, LockKeyhole } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useNextSubmission } from "@/components/wizards/framework/NextSubmission";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

interface Choice {
  id: string;
  name: string;
}

interface BenefitSelection {
  benefitId: string;
  eligibilityPlugins: string[];
}

interface ExemptionConfig {
  workerIdentifierKind: string;
  startYmd: string;
  endYmd: string;
  description: string;
  benefits: BenefitSelection[];
}

interface ConfigureData {
  config: (Partial<ExemptionConfig> & { benefits?: BenefitSelection[] }) | null;
  identifierChoices: Choice[];
  benefitChoices: Choice[];
  pluginChoices: Choice[];
  locked: boolean;
}

const emptyConfig = (): ExemptionConfig => ({
  workerIdentifierKind: "",
  startYmd: "",
  endYmd: "",
  description: "",
  benefits: [],
});

function normalizeConfig(config: ConfigureData["config"]): ExemptionConfig {
  return {
    workerIdentifierKind: config?.workerIdentifierKind ?? "",
    startYmd: config?.startYmd ?? "",
    endYmd: config?.endYmd ?? "",
    description: config?.description ?? "",
    benefits: (config?.benefits ?? []).map((benefit) => ({
      benefitId: benefit.benefitId,
      eligibilityPlugins: [...(benefit.eligibilityPlugins ?? [])],
    })),
  };
}

function sameConfig(left: ExemptionConfig, right: ExemptionConfig) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function ExemptionsConfigure({ wizardId, step }: WizardStepComponentProps) {
  const { toast } = useToast();
  const queryKey = ["/api/wizards", wizardId, "dispatch", step.id, "data"];
  const { data, isLoading, isError, error, refetch } = useQuery<ConfigureData>({
    queryKey,
  });
  const [config, setConfig] = useState<ExemptionConfig>(emptyConfig);
  const [hydrated, setHydrated] = useState(false);
  const savedConfig = useRef<ExemptionConfig | null>(null);

  useEffect(() => {
    if (!data || hydrated) return;
    const initial = normalizeConfig(data.config);
    setConfig(initial);
    savedConfig.current = initial;
    setHydrated(true);
  }, [data, hydrated]);

  const isDirty = hydrated && (!savedConfig.current || !sameConfig(config, savedConfig.current));
  const dateOrderValid = !config.endYmd || !config.startYmd || config.endYmd > config.startYmd;
  const isValid =
    Boolean(config.workerIdentifierKind) &&
    Boolean(config.startYmd) &&
    dateOrderValid &&
    config.benefits.length > 0 && config.benefits.every(b => b.eligibilityPlugins.length > 0);
  const locked = Boolean(data?.locked);

  const saveMutation = useMutation({
    mutationFn: async (input: ExemptionConfig) =>
      apiRequest("POST", `/api/wizards/${wizardId}/dispatch/${step.id}/submit`, { input }),
    onSuccess: (_result, input) => {
      savedConfig.current = input;
      setConfig({ ...input, benefits: input.benefits.map((item) => ({ ...item, eligibilityPlugins: [...item.eligibilityPlugins] })) });
      queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
      queryClient.invalidateQueries({ queryKey });
      toast({
        title: "Configuration saved",
        description: "The exemption scope is saved and ready for the next step.",
      });
    },
    onError: (saveError: Error) => {
      toast({
        title: "Could not save configuration",
        description: saveError.message,
        variant: "destructive",
      });
    },
  });

  const proceedSubmission = useMemo(
    () => ({
      ready: isValid && !isDirty && !saveMutation.isPending,
      busy: saveMutation.isPending,
      guidance: isDirty
        ? "Save your current exemption settings before continuing."
        : "Configuration is saved.",
      submit: async () => {
        if (!isValid || isDirty) throw new Error("Save a valid configuration before continuing.");
      },
    }),
    [isDirty, isValid, saveMutation.isPending],
  );
  useNextSubmission(proceedSubmission, Boolean(step.submitOnNext));

  const updateConfig = (updates: Partial<ExemptionConfig>) => {
    setConfig((current) => ({ ...current, ...updates }));
  };

  const toggleBenefit = (benefitId: string, checked: boolean) => {
    setConfig((current) => ({
      ...current,
      benefits: checked
        ? [...current.benefits, { benefitId, eligibilityPlugins: [] }]
        : current.benefits.filter((benefit) => benefit.benefitId !== benefitId),
    }));
  };

  const togglePlugin = (benefitId: string, pluginId: string, checked: boolean) => {
    setConfig((current) => ({
      ...current,
      benefits: current.benefits.map((benefit) =>
        benefit.benefitId !== benefitId
          ? benefit
          : {
              ...benefit,
              eligibilityPlugins: checked
                ? [...benefit.eligibilityPlugins, pluginId]
                : benefit.eligibilityPlugins.filter((id) => id !== pluginId),
            },
      ),
    }));
  };

  if (isLoading || (!data && !isError) || (Boolean(data) && !hydrated)) {
    return (
      <Card>
        <CardHeader>
          <div className="h-5 w-48 animate-pulse rounded bg-muted" />
          <div className="h-4 w-72 animate-pulse rounded bg-muted" />
        </CardHeader>
        <CardContent className="space-y-5">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-16 animate-pulse rounded-md bg-muted/70" />
          ))}
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Configuration unavailable</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>{error instanceof Error ? error.message : "The exemption options could not be loaded."}</span>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  const selectedBenefits = new Set(config.benefits.map((benefit) => benefit.benefitId));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{step.name}</CardTitle>
        <CardDescription>
          Define who is in scope and which benefit eligibility rules are exempt. Review the proposed matches before confirming.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-7">
        {locked && (
          <Alert>
            <LockKeyhole className="h-4 w-4" />
            <AlertTitle>Configuration is locked</AlertTitle>
            <AlertDescription>This exemption run can no longer be changed.</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="exemption-identifier">Worker identifier <span className="text-destructive">*</span></Label>
            <Select
              value={config.workerIdentifierKind}
              onValueChange={(value) => updateConfig({ workerIdentifierKind: value })}
              disabled={locked || saveMutation.isPending}
            >
              <SelectTrigger id="exemption-identifier">
                <SelectValue placeholder="Choose an identifier" />
              </SelectTrigger>
              <SelectContent>
                {data.identifierChoices.map((choice) => (
                  <SelectItem key={choice.id} value={choice.id}>{choice.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!config.workerIdentifierKind && (
              <p className="text-sm text-muted-foreground">Choose the identifier used to match each worker.</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="exemption-start">Start date <span className="text-destructive">*</span></Label>
            <Input
              id="exemption-start"
              type="date"
              value={config.startYmd}
              onChange={(event) => updateConfig({ startYmd: event.target.value })}
              disabled={locked || saveMutation.isPending}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="exemption-end">End date <span className="text-muted-foreground">(optional)</span></Label>
            <Input
              id="exemption-end"
              type="date"
              min={config.startYmd || undefined}
              value={config.endYmd}
              onChange={(event) => updateConfig({ endYmd: event.target.value })}
              disabled={locked || saveMutation.isPending}
            />
            {!dateOrderValid && <p className="text-sm text-destructive">End date must be strictly after the start date.</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="exemption-description">Description <span className="text-muted-foreground">(optional)</span></Label>
            <Textarea
              id="exemption-description"
              value={config.description}
              onChange={(event) => updateConfig({ description: event.target.value })}
              placeholder="Add context for administrators reviewing this exemption."
              rows={3}
              disabled={locked || saveMutation.isPending}
            />
          </div>
        </div>

        <section className="space-y-3" aria-labelledby="exemption-benefits-title">
          <div>
            <h3 id="exemption-benefits-title" className="font-medium">Benefits and eligibility rules <span className="text-destructive">*</span></h3>
            <p className="text-sm text-muted-foreground">Select at least one benefit. Choose the specific eligibility rules to exempt for each selected benefit.</p>
          </div>
          {data.benefitChoices.length === 0 ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>No benefits available</AlertTitle>
              <AlertDescription>There are no benefits available to include in this exemption run.</AlertDescription>
            </Alert>
          ) : (
            <div className="divide-y rounded-md border">
              {data.benefitChoices.map((benefit) => {
                const chosen = config.benefits.find((item) => item.benefitId === benefit.id);
                return (
                  <div key={benefit.id} className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        id={`benefit-${benefit.id}`}
                        checked={selectedBenefits.has(benefit.id)}
                        onCheckedChange={(checked) => toggleBenefit(benefit.id, checked === true)}
                        disabled={locked || saveMutation.isPending}
                      />
                      <Label htmlFor={`benefit-${benefit.id}`} className="cursor-pointer font-medium">{benefit.name}</Label>
                    </div>
                    {chosen && (
                      <div className="ml-7 grid gap-2 sm:grid-cols-2">
                        {data.pluginChoices.length ? data.pluginChoices.map((plugin) => (
                          <label key={plugin.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Checkbox
                              checked={chosen.eligibilityPlugins.includes(plugin.id)}
                              onCheckedChange={(checked) => togglePlugin(benefit.id, plugin.id, checked === true)}
                              disabled={locked || saveMutation.isPending}
                            />
                            <span>{plugin.name}</span>
                          </label>
                        )) : (
                          <p className="text-sm text-muted-foreground">No eligibility rules are available.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {!isValid && !locked && (
          <p className="text-sm text-muted-foreground">Complete the required identifier, start date, and at least one benefit to save.</p>
        )}
        {isDirty && savedConfig.current && (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Unsaved changes</AlertTitle>
            <AlertDescription>Save the updated settings before moving to the next step.</AlertDescription>
          </Alert>
        )}
        {!isDirty && isValid && savedConfig.current && (
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>Configuration saved</AlertTitle>
            <AlertDescription>Your current settings are saved. You can continue to review the matched workers.</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {isDirty ? "Save changes before continuing." : "Only the displayed benefits and rules are included."}
          </p>
          <Button
            onClick={() => saveMutation.mutate(config)}
            disabled={locked || !isValid || !isDirty || saveMutation.isPending}
            data-testid="button-save-exemptions-configure"
          >
            {saveMutation.isPending ? "Saving…" : isDirty ? "Save configuration" : "Saved"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
