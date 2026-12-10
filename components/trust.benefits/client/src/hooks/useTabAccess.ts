import { useTabAccess } from "@/hooks/useTabAccess";

export function useTrustBenefitTabAccess(benefitId: string | undefined, enabled = true) {
  return useTabAccess({ entityType: "trust_benefit", entityId: benefitId, enabled });
}
