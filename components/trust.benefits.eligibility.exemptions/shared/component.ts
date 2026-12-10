import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "trust.benefits.eligibility.exemptions",
  name: "Eligibility Exemptions",
  description: "Exempt individual members from specified eligibility plugins",
  dependsOnComponents: ["trust.benefits"],
  enabledByDefault: false,
  category: "trust.benefits.eligibility",
  managesSchema: true,
  schemaManifest: {
    version: 1,
    schemaPath: "./components/trust.benefits.eligibility.exemptions/shared/schema/trust/eligibility-exemptions-schema.ts",
    tables: ["trust_benefit_eligibility_exemptions"],
  },
};
