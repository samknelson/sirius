import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createWorkerDispatchDncStorageImpl,
  workerDispatchDncLoggingConfig,
  workerDispatchDncReadCacheConfig,
} from "./storage/dispatch/worker-dnc";
export function createStorage(): { workerDispatchDnc: ReturnType<typeof createWorkerDispatchDncStorageImpl> } {
  return {
    workerDispatchDnc: withStorageLogging(
      withStorageReadCache(createWorkerDispatchDncStorageImpl(), workerDispatchDncReadCacheConfig),
      workerDispatchDncLoggingConfig,
    ),
  };
}
