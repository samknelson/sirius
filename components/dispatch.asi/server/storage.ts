import { withStorageLogging } from "../../../server/storage/middleware/logging";
import {
  createWorkerDispatchAsiStorageImpl,
  workerDispatchAsiLoggingConfig,
} from "./storage/dispatch/worker-asi";

export function createStorage(): {
  workerDispatchAsi: ReturnType<typeof createWorkerDispatchAsiStorageImpl>;
} {
  return {
    workerDispatchAsi: withStorageLogging(
      createWorkerDispatchAsiStorageImpl(),
      workerDispatchAsiLoggingConfig,
    ),
  };
}
