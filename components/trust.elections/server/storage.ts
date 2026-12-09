import { getStorage } from "../../../server/storage/registry";
import { workerTrustElectionsStorage, type WorkerTrustElectionsStorage } from "./storage/trust/elections";

export function createStorage(): { workerTrustElections: WorkerTrustElectionsStorage } {
  return {
    get workerTrustElections() { return getStorage(workerTrustElectionsStorage); },
  };
}
