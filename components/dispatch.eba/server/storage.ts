import { withStorageLogging } from "../../../server/storage/middleware/logging";
import {
  createWorkerDispatchEbaStorageImpl,
  workerDispatchEbaLoggingConfig,
} from "./storage/dispatch/worker-eba";

export function createStorage(): {
  workerDispatchEba: ReturnType<typeof createWorkerDispatchEbaStorageImpl>;
} {
  return {
    workerDispatchEba: withStorageLogging(
      createWorkerDispatchEbaStorageImpl(),
      workerDispatchEbaLoggingConfig,
    ),
  };
}
