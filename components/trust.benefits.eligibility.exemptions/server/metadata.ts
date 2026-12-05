import { trustBenefitEligibilityExemptions } from "../shared/schema/trust/eligibility-exemptions-schema";

export const metadataContexts = {
  trust_benefit_eligibility_exemptions: {
    table: trustBenefitEligibilityExemptions,
    label: "Benefit Eligibility Exemptions",
    hrefTemplate: null,
    component: "trust.benefits.eligibility.exemptions",
  },
};
