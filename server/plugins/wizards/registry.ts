// Import the base class + metadata type from the defining submodules, NOT the
// `../_core` barrel. The barrel re-exports the singleton seeder, which imports
// `../../storage`; because `server/storage/wizards.ts` imports this registry,
// going through the barrel closes a storage→plugins→_core→storage cycle. In the
// esbuild production bundle that cycle leaves `PluginRegistry` undefined at
// class-evaluation time ("Class extends value undefined"). Direct submodule
// imports make the base class an ordered, cycle-free dependency.
import { PluginRegistry } from "../_core/registry";
import type { BasePluginMetadata } from "../_core/types";
import type { Wizard } from "@shared/schema";
import type { JsonSchema } from "@shared/json-schema-form";
import type {
  WizardPlugin,
  WizardStepHandler,
  WizardStepManifestEntry,
  WizardStepState,
  WizardManifest,
} from "./types";

/**
 * Manifest entry for the unified `/api/plugins/:kind/manifest` listing.
 * The dispatcher and the wizard-creation flow use `computeManifest`
 * (the per-instance view) instead; this flat shape is only the "what
 * wizard kinds exist" listing.
 */
export interface WizardManifestEntry extends BasePluginMetadata {
  entityType?: string;
  category?: string;
  isReport: boolean;
  steps: Array<{
    id: string;
    name: string;
    description?: string;
    kind: string;
  }>;
}

function pluginToMetadata(p: WizardPlugin): BasePluginMetadata {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    requiredComponents: p.requiredComponents,
    requiredPolicy: p.requiredPolicy,
    hidden: p.hidden,
    needsReadOnlyDb: p.needsReadOnlyDb,
  };
}

function pluginToManifestEntry(p: WizardPlugin): WizardManifestEntry {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    requiredComponents: p.requiredComponents,
    requiredPolicy: p.requiredPolicy,
    needsReadOnlyDb: p.needsReadOnlyDb,
    entityType: p.entityType,
    category: p.category,
    isReport: p.isReport ?? false,
    steps: p.steps.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      kind: s.kind,
    })),
  };
}

/**
 * Registry for the sixth plugin kind: wizards. Reuses the shared
 * `PluginRegistry` scaffolding (registration, lookup, component /
 * access-policy gating, manifest listing) and adds the per-instance
 * manifest computation the fixed dispatcher route set relies on.
 */
export class WizardPluginRegistry extends PluginRegistry<
  WizardPlugin,
  WizardManifestEntry
> {
  constructor() {
    super({
      kind: "wizard",
      getMetadata: pluginToMetadata,
      toManifestEntry: pluginToManifestEntry,
    });
  }

  getStep(plugin: WizardPlugin, stepId: string): WizardStepHandler | undefined {
    return plugin.steps.find((s) => s.id === stepId);
  }

  firstStepId(plugin: WizardPlugin): string | undefined {
    return plugin.steps[0]?.id;
  }

  /**
   * Resolve the plugin's up-front launch schema (inputs collected before
   * any step runs). `getLaunchSchema` wins over the static `launchSchema`.
   * Returns `undefined` when the wizard collects no launch inputs.
   */
  resolveLaunchSchema(
    plugin: WizardPlugin,
  ): { schema: JsonSchema; uiSchema?: Record<string, unknown> } | undefined {
    const schema = plugin.getLaunchSchema
      ? plugin.getLaunchSchema()
      : plugin.launchSchema;
    if (!schema) return undefined;
    return { schema, uiSchema: plugin.launchUiSchema };
  }

  /**
   * Server-computed completion state for a single step. A step's own
   * `getState` wins; otherwise we derive a sensible default from the
   * persisted progress and the current step.
   */
  async stepState(
    plugin: WizardPlugin,
    step: WizardStepHandler,
    wizard: Wizard,
  ): Promise<WizardStepState> {
    if (step.getState) return step.getState(wizard);
    const data = (wizard.data as any) || {};
    const p = data.progress?.[step.id];
    if (p?.status === "completed") return "completed";
    if (p?.status === "failed") return "failed";
    if (wizard.currentStep === step.id) return "in_progress";
    return "pending";
  }

  navigation(plugin: WizardPlugin, wizard: Wizard) {
    const currentStep = plugin.getCurrentStep?.(wizard) || wizard.currentStep || this.firstStepId(plugin) || "";
    const steps = plugin.steps.filter(step => step.id === currentStep || step.isVisible?.(wizard) !== false);
    return { currentStep, steps, readOnly: plugin.isReadOnly?.(wizard) === true };
  }

  /** Build the per-instance manifest attached to the wizard load route. */
  async computeManifest(plugin: WizardPlugin, wizard: Wizard): Promise<WizardManifest> {
    const data = (wizard.data as any) || {};
    const { currentStep, steps: visible, readOnly } = this.navigation(plugin, wizard);
    const steps: WizardStepManifestEntry[] = await Promise.all(visible.map(async (step) => {
      const progress = data.progress?.[step.id];
      return {
        id: step.id,
        name: step.name,
        description: step.description,
        kind: step.kind,
        schema: step.getSchema ? step.getSchema(wizard) : step.schema,
        formData: step.getFormData?.(wizard),
        runBlocker: step.getRunBlocker?.(wizard),
        uiSchema: step.uiSchema,
        submitOnNext: step.submitOnNext,
        ...(step.suppressIncompleteAlert ? { suppressIncompleteAlert: true } : {}),
        component: step.component
          ? `${plugin.id}:${step.component}`
          : undefined,
        state: await this.stepState(plugin, step, wizard),
        requiredComponent: step.requiredComponent,
        requiredPolicy: step.requiredPolicy,
        retrySafe: !!step.run && step.retrySafe === true,
        managedProcess: plugin.managedProcess?.stepId === step.id,
        progress: progress
          ? {
              status: progress.status,
              percentComplete: progress.percentComplete,
              error: progress.error,
              heartbeatAt: progress.heartbeatAt,
              runId: progress.runId,
              protocol: progress.protocol,
              phase: progress.phase,
              processed: progress.processed,
              rowIssues: progress.rowIssues,
              partialPostingRisk: progress.partialPostingRisk,
              total: progress.total,
              attempts: Array.isArray(progress.attempts)
                ? progress.attempts.map((attempt: any) => ({
                    runId: attempt.runId,
                    status: attempt.status,
                    error: attempt.error,
                    startedAt: attempt.startedAt,
                    completedAt: attempt.completedAt,
                  }))
                : undefined,
            }
          : undefined,
      };
    }));
    return {
      wizardType: plugin.id,
      displayName: plugin.name,
      description: plugin.description,
      isReport: plugin.isReport ?? false,
      isEnrollment: plugin.isEnrollment ?? false,
      currentStep,
      ...(plugin.allowStepReturn ? { allowStepReturn: true } : {}),
      ...(readOnly ? { readOnly: true } : {}),
      steps,
    };
  }
}

export const wizardPluginRegistry = new WizardPluginRegistry();

/** Convenience helper for plugin files to self-register at module load. */
export function registerWizardPlugin(plugin: WizardPlugin): void {
  wizardPluginRegistry.register(plugin);
}
