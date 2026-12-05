import { withStorageLogging } from "../../../server/storage/middleware/logging";
import {
  createTrustBenefitEligibilityExemptionsStorage,
  trustBenefitEligibilityExemptionsLoggingConfig,
} from "./storage/trust/eligibility-exemptions";

export function createStorage() {
  return {
    trustBenefitEligibilityExemptions: withStorageLogging(
      createTrustBenefitEligibilityExemptionsStorage(),
      trustBenefitEligibilityExemptionsLoggingConfig,
    ),
  };
}
