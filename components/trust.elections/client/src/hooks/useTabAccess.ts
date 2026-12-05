import { useTabAccess } from "@/hooks/useTabAccess";

export function useTrustElectionTabAccess(electionId: string | undefined, enabled = true) {
  return useTabAccess({ entityType: "trust_election", entityId: electionId, enabled });
}
