import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createWorkerStewardAssignmentStorage,
  workerStewardAssignmentLoggingConfig,
  workerStewardAssignmentReadCacheConfig,
  type WorkerStewardAssignmentStorage,
} from "./storage/worker-steward-assignments";
export function createStorage(): { workerStewardAssignments: WorkerStewardAssignmentStorage } {
  return {
    workerStewardAssignments: withStorageLogging(
      withStorageReadCache(
        createWorkerStewardAssignmentStorage(),
        workerStewardAssignmentReadCacheConfig,
      ),
      workerStewardAssignmentLoggingConfig,
    ),
  };
}
