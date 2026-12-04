import {
  PluginRegistry,
  init_registry
} from "./chunk-ZCCRDS4B.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/wizards/registry.ts
function pluginToMetadata(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    requiredPolicy: p.requiredPolicy,
    hidden: p.hidden,
    needsReadOnlyDb: p.needsReadOnlyDb
  };
}
function pluginToManifestEntry(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    requiredPolicy: p.requiredPolicy,
    needsReadOnlyDb: p.needsReadOnlyDb,
    entityType: p.entityType,
    category: p.category,
    isReport: p.isReport ?? false,
    steps: p.steps.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      kind: s.kind
    }))
  };
}
function registerWizardPlugin(plugin) {
  wizardPluginRegistry.register(plugin);
}
var WizardPluginRegistry, wizardPluginRegistry;
var init_registry2 = __esm({
  "server/plugins/wizards/registry.ts"() {
    init_registry();
    WizardPluginRegistry = class extends PluginRegistry {
      constructor() {
        super({
          kind: "wizard",
          getMetadata: pluginToMetadata,
          toManifestEntry: pluginToManifestEntry
        });
      }
      getStep(plugin, stepId) {
        return plugin.steps.find((s) => s.id === stepId);
      }
      firstStepId(plugin) {
        return plugin.steps[0]?.id;
      }
      /**
       * Resolve the plugin's up-front launch schema (inputs collected before
       * any step runs). `getLaunchSchema` wins over the static `launchSchema`.
       * Returns `undefined` when the wizard collects no launch inputs.
       */
      resolveLaunchSchema(plugin) {
        const schema = plugin.getLaunchSchema ? plugin.getLaunchSchema() : plugin.launchSchema;
        if (!schema) return void 0;
        return { schema, uiSchema: plugin.launchUiSchema };
      }
      /**
       * Server-computed completion state for a single step. A step's own
       * `getState` wins; otherwise we derive a sensible default from the
       * persisted progress and the current step.
       */
      stepState(plugin, step, wizard) {
        if (step.getState) return step.getState(wizard);
        const data = wizard.data || {};
        const p = data.progress?.[step.id];
        if (p?.status === "completed") return "completed";
        if (p?.status === "failed") return "failed";
        if (wizard.currentStep === step.id) return "in_progress";
        return "pending";
      }
      /** Build the per-instance manifest attached to the wizard load route. */
      computeManifest(plugin, wizard) {
        const data = wizard.data || {};
        const currentStep = wizard.currentStep || this.firstStepId(plugin) || "";
        const steps = plugin.steps.map((step) => {
          const progress = data.progress?.[step.id];
          return {
            id: step.id,
            name: step.name,
            description: step.description,
            kind: step.kind,
            schema: step.getSchema ? step.getSchema(wizard) : step.schema,
            uiSchema: step.uiSchema,
            component: step.component ? `${plugin.id}:${step.component}` : void 0,
            state: this.stepState(plugin, step, wizard),
            requiredComponent: step.requiredComponent,
            requiredPolicy: step.requiredPolicy,
            progress: progress ? {
              status: progress.status,
              percentComplete: progress.percentComplete,
              error: progress.error
            } : void 0
          };
        });
        return {
          wizardType: plugin.id,
          displayName: plugin.name,
          description: plugin.description,
          isReport: plugin.isReport ?? false,
          currentStep,
          steps
        };
      }
    };
    wizardPluginRegistry = new WizardPluginRegistry();
  }
});

export {
  WizardPluginRegistry,
  wizardPluginRegistry,
  registerWizardPlugin,
  init_registry2 as init_registry
};
