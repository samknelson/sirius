import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { createTrustBenefitStorage, trustBenefitLoggingConfig } from "./storage/trust/benefits";
import { createTrustWmbStorageImpl, trustWmbLoggingConfig } from "./storage/trust/wmb";
import { createTrustWmbEventsStorage } from "./storage/trust/wmb-events";
import { createWorkerBenefitRoleHistoryStorage } from "./storage/trust/worker-benefit-role-history";
import { createBenefitEligibilitySubsidiaryStorage } from "./storage/benefit-eligibility-configs";
import { createWorkerCurrentBenefitsStorage } from "./storage/worker-current-benefits";
import type { PluginConfigSubsidiaryDescriptor } from "../../../server/storage/system/plugin-configs-subsidiary";

export const pluginConfigSubsidiaries: readonly PluginConfigSubsidiaryDescriptor[] = [
  { kind: "trust-eligibility", create: createBenefitEligibilitySubsidiaryStorage },
];

export function createStorage() {
  return {
    trustBenefits: withStorageLogging(createTrustBenefitStorage(), trustBenefitLoggingConfig),
    trust: { wmb: withStorageLogging(createTrustWmbStorageImpl(), trustWmbLoggingConfig) },
    trustWmbEvents: createTrustWmbEventsStorage(),
    workerBenefitRoleHistory: createWorkerBenefitRoleHistoryStorage(),
    workerCurrentBenefits: createWorkerCurrentBenefitsStorage(),
  };
}
