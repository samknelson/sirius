import { storage } from "../../../../../server/storage";
import type { ElectionEvidenceStorage } from "../../../server/election-storage";

/** Actual producer namespace for spies; this fixture never supplies authority. */
export function electionStorage(): ElectionEvidenceStorage {
  const value: unknown = Reflect.get(storage, "workerTrustElections");
  function accepts(candidate: unknown): candidate is ElectionEvidenceStorage {
    return candidate !== null && typeof candidate === "object"
      && ["listByWorker", "getActiveByWorker", "getActiveByWorkerAsOf", "getViewById",
        "getActiveViewByWorker", "searchViews", "hasActiveMedicalOrDentalElection",
        "checkDualCoverage", "create"].every(key => typeof Reflect.get(candidate, key) === "function");
  }
  if (!accepts(value)) throw new Error("Enrollment integration fixtures require installed Elections");
  return value;
}
