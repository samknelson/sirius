import { getStorage } from "../../../server/storage/registry";
import { trustBenefitStorage } from "./storage/trust/benefits";
import { trustWmbStorage } from "./storage/trust/wmb";
import { trustWmbEventsStorage } from "./storage/trust/wmb-events";
import { workerBenefitRoleHistoryStorage } from "./storage/trust/worker-benefit-role-history";
import { createBenefitEligibilitySubsidiaryStorage } from "./storage/benefit-eligibility-configs";
import { workerCurrentBenefitsStorage } from "./storage/worker-current-benefits";
import type { PluginConfigSubsidiaryDescriptor } from "../../../server/storage/system/plugin-configs-subsidiary";

export const pluginConfigSubsidiaries: readonly PluginConfigSubsidiaryDescriptor[] = [
  { kind: "trust-eligibility", create: createBenefitEligibilitySubsidiaryStorage },
];

export function createStorage() {
  return {
    get trustBenefits() { return getStorage(trustBenefitStorage); },
    trust: {
      get wmb() { return getStorage(trustWmbStorage); },
    },
    get trustWmbEvents() { return getStorage(trustWmbEventsStorage); },
    get workerBenefitRoleHistory() { return getStorage(workerBenefitRoleHistoryStorage); },
    get workerCurrentBenefits() { return getStorage(workerCurrentBenefitsStorage); },
  };
}
