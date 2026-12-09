import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createWorkerTrustElectionsStorage,
  workerTrustElectionsLoggingConfig,
  workerTrustElectionsReadCacheConfig,
  type WorkerTrustElectionsStorage,
} from "./storage/trust/elections";

export function createStorage(): { workerTrustElections: WorkerTrustElectionsStorage } {
  return {
    workerTrustElections: withStorageLogging(
      withStorageReadCache(
        createWorkerTrustElectionsStorage(),
        workerTrustElectionsReadCacheConfig,
      ),
      workerTrustElectionsLoggingConfig,
    ),
  };
}
