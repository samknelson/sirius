import { optionalComponentStorage } from "../../../server/services/component/optional-storage";
import type { BenefitElectionEvidence, BenefitElectionView } from "../shared/election-evidence";

/** Consumer contract, not an Elections implementation or replacement authority. */
export interface ElectionEvidenceStorage {
  listByWorker(workerId: string): Promise<BenefitElectionEvidence[]>;
  getActiveByWorker(workerId: string): Promise<BenefitElectionEvidence | undefined>;
  getActiveByWorkerAsOf(workerId: string, asOfYmd: string): Promise<BenefitElectionEvidence | undefined>;
  getViewById(id: string): Promise<BenefitElectionView | undefined>;
  getActiveViewByWorker(workerId: string): Promise<BenefitElectionView | undefined>;
  searchViews(params: Record<string, unknown>): Promise<BenefitElectionView[]>;
  hasActiveMedicalOrDentalElection(workerId: string): Promise<boolean>;
  checkDualCoverage(input: {
    subscriberId: string; relationshipIds: string[]; startYmd: string; endYmd: string | null;
  }): Promise<{ field: "workerId" | "relationshipIds"; workerId: string; relationshipId: string | null; message: string }[]>;
  create(workerId: string, input: unknown): Promise<BenefitElectionEvidence>;
}

function producer<Key extends keyof ElectionEvidenceStorage>(storage: object, method: Key) {
  const accepts = (value: unknown): value is Pick<ElectionEvidenceStorage, Key> =>
    value !== null && typeof value === "object" && typeof Reflect.get(value, method) === "function";
  const result = optionalComponentStorage(storage, "trust.elections", "workerTrustElections", accepts);
  if (!result) throw new Error("This workflow requires the trust.elections component");
  return result;
}

/** Optional evidence may be absent; it must never fabricate an election. */
export function optionalElectionEvidence(storage: object) {
  const namespace = optionalComponentStorage(storage, "trust.elections", "workerTrustElections",
    (value): value is object => value !== null && typeof value === "object");
  if (!namespace) return undefined;
  // Validate each requested operation, and retain its receiver. Consumers of
  // optional read evidence do not require the producer's write operations.
  const evidence: ElectionEvidenceStorage = {
    listByWorker: workerId => producer(storage, "listByWorker").listByWorker(workerId),
    getActiveByWorker: workerId => producer(storage, "getActiveByWorker").getActiveByWorker(workerId),
    getActiveByWorkerAsOf: (workerId, day) => producer(storage, "getActiveByWorkerAsOf").getActiveByWorkerAsOf(workerId, day),
    getViewById: id => producer(storage, "getViewById").getViewById(id),
    getActiveViewByWorker: workerId => producer(storage, "getActiveViewByWorker").getActiveViewByWorker(workerId),
    searchViews: params => producer(storage, "searchViews").searchViews(params),
    hasActiveMedicalOrDentalElection: workerId => producer(storage, "hasActiveMedicalOrDentalElection").hasActiveMedicalOrDentalElection(workerId),
    checkDualCoverage: input => producer(storage, "checkDualCoverage").checkDualCoverage(input),
    create: (workerId, input) => producer(storage, "create").create(workerId, input),
  };
  return evidence;
}

/**
 * Enrollment/report plugins declare Elections in requiredComponents. This
 * accessor refuses an absent producer even if called outside that dispatcher.
 */
export function requireEnrollmentElections(storage: object): ElectionEvidenceStorage {
  const elections = optionalElectionEvidence(storage);
  if (!elections) throw new Error("This workflow requires the trust.elections component");
  return elections;
}
