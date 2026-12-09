import { getStorage } from "../../../server/storage/registry";
import { trustBenefitEligibilityExemptionsStorage } from "./storage/trust/eligibility-exemptions";

export function createStorage() {
  return {
    get trustBenefitEligibilityExemptions() { return getStorage(trustBenefitEligibilityExemptionsStorage); },
  };
}
