import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";

interface ElectionPolicy {
  hasActiveElection: boolean;
  policyName: string | null;
}
interface MembershipEvidenceState {
  participating: boolean;
  loading: boolean;
  error: boolean;
  policies: Record<string, ElectionPolicy>;
}
const MembershipEvidence = createContext<MembershipEvidenceState | null>(null);

export function ElectionMembershipEvidenceProvider({ workerIds, membershipAuthorizationEnabled, children }: {
  workerIds: string[];
  membershipAuthorizationEnabled: boolean;
  children: ReactNode;
}) {
  const { hasPermission } = useAuth();
  const participating = membershipAuthorizationEnabled && hasPermission("staff");
  const { data = {}, isLoading, isError } = useQuery<Record<string, ElectionPolicy>>({
    queryKey: ["/api/workers/election-policies", workerIds],
    enabled: participating && workerIds.length > 0,
    queryFn: async () => {
      const response = await fetch("/api/workers/election-policies", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workerIds }), credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch election membership information");
      return response.json();
    },
  });
  return <MembershipEvidence.Provider value={{
    participating, loading: isLoading, error: isError, policies: data,
  }}>{children}</MembershipEvidence.Provider>;
}

export function ElectionMembershipEvidence({ workerId, variant }: {
  workerId: string;
  variant: "compact" | "details";
}) {
  const evidence = useContext(MembershipEvidence);
  if (!evidence?.participating) return null;
  if (evidence.loading) return <span className="text-xs text-muted-foreground">Loading election information…</span>;
  if (evidence.error) return <span className="text-xs text-destructive" role="alert">Election information unavailable</span>;
  const election = evidence.policies[workerId];
  const active = election?.hasActiveElection === true;
  const policyName = election?.policyName ?? null;
  if (variant === "details") return <p className="text-sm font-semibold text-foreground">
    {active ? (policyName ? `Covered by ${policyName}` : "Current election") : "No current election"}
  </p>;
  return active
    ? <span className="text-sm font-medium text-foreground" data-testid={`membership-policy-${workerId}`}>
      {policyName ?? "Active election"}
    </span>
    : <span className="text-sm text-muted-foreground italic" data-testid={`membership-no-election-${workerId}`}>-</span>;
}
