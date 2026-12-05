import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "trust.benefits",
  name: "Trust Benefits",
  description: "Management of trust benefits and eligibility",
  enabledByDefault: false,
  category: "core",
  dependsOnComponents: ["trust.providers", "trust.elections", "worker.relations"],
  managesSchema: true,
  schemaManifest: {
    version: 2,
    schemaPath: "./components/trust.benefits/shared/schema/index.ts",
    tables: [
      "options_trust_benefit_type", "options_color", "trust_benefits", "trust_wmb",
      "plugin_configs_benefit_eligibility", "trust_wmb_events", "worker_benefit_role_history_denorm",
      "coverage_readiness_work",
    ],
  },
};
