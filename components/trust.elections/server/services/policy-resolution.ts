import {
  createPolicyResolutionCache,
  resolveEmployerPolicyAsOf,
  type PolicyResolutionCache,
  type PolicyResolutionStorage,
  type ResolvedEmployerPolicy,
} from "../../../../server/services/policy-resolution";

/**
 * The authoritative employer/policy source for coverage granted to a
 * subscriber. The materialized coverage result can outlive a corrected
 * election, so it must not supply the policy employer. Legacy election
 * policy fields remain deliberately ignored.
 */
export interface GrantingPolicyResolutionStorage extends PolicyResolutionStorage {
  workers: {
    getWorker(id: string): Promise<{
      denormHomeEmployerId?: string | null;
    } | undefined>;
  };
  workerTrustElections: {
    listByWorker(
      workerId: string,
    ): Promise<Array<{
      employerId?: string | null;
      startYmd: string;
      endYmd?: string | null;
    }>>;
  };
}

export interface ResolvedGrantingWorkerPolicy extends ResolvedEmployerPolicy {
  /** Employer selected from the historical granting election/home assignment. */
  employerId: string | null;
  resolutionStatus: "resolved" | "missing" | "ambiguous";
}

/**
 * Resolve the policy associated with an election from the employer's policy
 * history as of the election start date. The stored election policy is
 * intentionally absent because it is legacy/audit data, not eligibility
 * authority.
 */
export function resolveElectionPolicyAsOf(
  storage: PolicyResolutionStorage,
  election: { employerId: string | null; startYmd: string },
  cache: PolicyResolutionCache = createPolicyResolutionCache(),
): Promise<ResolvedEmployerPolicy> {
  return resolveEmployerPolicyAsOf(
    storage,
    election.employerId,
    election.startYmd,
    cache,
  );
}

/**
 * Select the historical granting election/home employer, then apply the
 * employer policy history/current/default fallback. A dependent coverage row
 * is not the authority; missing or conflicting results remain explicit.
 */
export async function resolveGrantingWorkerPolicyAsOf(
  storage: GrantingPolicyResolutionStorage,
  workerId: string,
  asOfYmd: string,
  cache: PolicyResolutionCache = createPolicyResolutionCache(),
): Promise<ResolvedGrantingWorkerPolicy> {
  // Grant selection uses the last day, while policy/rate effective dating
  // remains anchored to the first day of the coverage month.
  const [year, month] = asOfYmd.slice(0, 7).split("-").map(Number);
  const electionAsOfYmd =
    Number.isInteger(year) && Number.isInteger(month)
      ? `${year}-${String(month).padStart(2, "0")}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}`
      : asOfYmd;
  const [elections, worker] = await Promise.all([
    storage.workerTrustElections.listByWorker(workerId),
    storage.workers.getWorker(workerId),
  ]);
  const electionEmployerIds = Array.from(
    new Set(
      elections
        .filter(
          (election) =>
            election.startYmd <= electionAsOfYmd &&
            (!election.endYmd || election.endYmd >= electionAsOfYmd),
        )
        .flatMap((election) =>
          election.employerId ? [election.employerId] : [],
        ),
    ),
  );
  const employerIds =
    electionEmployerIds.length > 0
      ? electionEmployerIds
      : [worker?.denormHomeEmployerId ?? null];
  const resolved = await Promise.all(
    employerIds.map((employerId) =>
      resolveEmployerPolicyAsOf(storage, employerId, asOfYmd, cache),
    ),
  );

  // One resolvable employer must not conceal another that is unresolvable.
  if (resolved.some((result) => !result.policy)) {
    return {
      policy: null,
      policySource: "Unresolved granting policy",
      employerId: employerIds.length === 1 ? employerIds[0] : null,
      resolutionStatus: "missing",
    };
  }
  const policyIds = Array.from(new Set(resolved.map((result) => result.policy!.id)));
  if (policyIds.length !== 1) {
    return {
      policy: null,
      policySource: `Ambiguous granting policy (${policyIds.join(", ")})`,
      employerId: employerIds.length === 1 ? employerIds[0] : null,
      resolutionStatus: "ambiguous",
    };
  }
  const first = resolved[0];
  return {
    policy: first.policy,
    policySource: first.policySource,
    employerId: employerIds.length === 1 ? employerIds[0] : null,
    resolutionStatus: "resolved",
  };
}
