import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createWorkerDispatchDncStorage,
  workerDispatchDncLoggingConfig,
  workerDispatchDncReadCacheConfig,
} from "./storage/dispatch/worker-dnc";
export function createStorage(): { workerDispatchDnc: ReturnType<typeof createWorkerDispatchDncStorage> } {
  return {
    workerDispatchDnc: withStorageLogging(
      withStorageReadCache(createWorkerDispatchDncStorage(), workerDispatchDncReadCacheConfig),
      workerDispatchDncLoggingConfig,
    ),
  };
}
