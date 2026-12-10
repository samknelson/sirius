import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "sitespecific.bao.s1migration",
  name: "S1 Migration Dashboard",
  description: "S1 → S2 migration loaders, pre-flight checks and results dashboard.",
  enabledByDefault: false,
  category: "site-specific",
  dependsOnComponents: [
    "sitespecific.bao", "worker.merge", "worker.duplicates", "cardcheck", "trust.benefits",
    "trust.benefits.eligibility.exemptions", "trust.elections", "trust.benefits.scan", "worker.relations",
  ],
};
