import { z } from "zod";
import { alterHooks } from "@shared/alter";
import { employerOnboardingExtensionsHook } from "../../../server/plugins/wizards/employer-onboarding-extensions";
export function registerBenefitOnboarding() {
  alterHooks.registerSync(employerOnboardingExtensionsHook, {
    id: "trust.benefits.employer-onboarding", component: "trust.benefits", priority: 0,
    description: "Preserve the employer-onboarding benefit-fund attribute", metadata: {},
    alter: (plan, { stage, input }) => {
      if (stage === "process") return {
        ...plan, valid: plan.valid && z.array(z.string().uuid()).safeParse(input.benefitIds || []).success,
      };
      if (!Object.prototype.hasOwnProperty.call(input, "benefitIds")) return plan;
      return { ...plan, data: { ...plan.data, benefitIds: input.benefitIds ?? [] } };
    },
  });
}
