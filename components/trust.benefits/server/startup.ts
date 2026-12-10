import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { registerTrustEligibilityKind } from "./plugins/trust/eligibility";
import { registerTrustBenefitsRoutes } from "./modules/trust/benefits";
import { registerWorkerBenefitRoutes } from "./modules/trust/worker-benefits";
import { registerEligibilityPluginRoutes } from "./modules/eligibility-plugins";
import { registerElectionBenefitFacts } from "./election-benefit-facts";
import { registerHostBenefitEffects } from "./storage/host-effects";
import { registerRelationBenefitEffects } from "./relation-effects";
import { registerWmbChargePluginListener } from "./ledger-charge";
import { registerPolicyCloneEffects } from "./policy-clone-effects";
import { registerEarlyRoutes as registerEarlyWorkerBenefitRoutes } from "./modules/trust/worker-benefits";
import { registerBenefitOptionRoutes } from "./modules/benefit-options";
import { registerEmployerBenefitCounts } from "./employer-counts";
import { registerWorkerBenefitQueries } from "./storage/worker-query";
import { registerBenefitCommsCompliance } from "./storage/comms-compliance";
import { registerBenefitOnboarding } from "./employer-onboarding";
import { alterHooks } from "../../../shared/alter";
import { tabEntityPolicyHook } from "../../../shared/tab-visibility";
import { registerBenefitHelp } from "./help";

export const registerEarlyRoutes: NonNullable<ComponentStartup["registerEarlyRoutes"]> =
  (app, auth, permission, access) => {
    registerEarlyWorkerBenefitRoutes(app, auth, permission, access);
    registerBenefitOptionRoutes(app, auth, permission, access);
  };

export function register(): void {
  registerBenefitHelp();
  registerTrustEligibilityKind();
  registerElectionBenefitFacts();
  registerHostBenefitEffects();
  registerRelationBenefitEffects();
  registerWmbChargePluginListener();
  registerPolicyCloneEffects();
  registerEmployerBenefitCounts();
  registerWorkerBenefitQueries();
  registerBenefitCommsCompliance();
  registerBenefitOnboarding();
  alterHooks.register(tabEntityPolicyHook, {
    id: "trust.benefits.tab-policy", component: "trust.benefits", priority: 0,
    description: "Preserve staff access for benefit record tabs", metadata: {},
    alter: (policy, { entityType }) => entityType === "trust_benefit" ? "staff" : policy,
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth, permission, access) => {
    registerTrustBenefitsRoutes(app, auth, permission);
    registerWorkerBenefitRoutes(app, auth, permission, access);
    registerEligibilityPluginRoutes(app, auth, permission);
  };
