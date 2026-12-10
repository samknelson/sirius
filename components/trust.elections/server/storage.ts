import { withStorageLogging } from "../../../server/storage/middleware/logging";
import {
  createWorkerTrustElectionsStorage,
  workerTrustElectionsLoggingConfig,
  type WorkerTrustElectionsStorage,
} from "./storage/trust/elections";

export function createStorage(): { workerTrustElections: WorkerTrustElectionsStorage } {
  return {
    workerTrustElections: withStorageLogging(
      createWorkerTrustElectionsStorage(), workerTrustElectionsLoggingConfig,
    ),
  };
}
