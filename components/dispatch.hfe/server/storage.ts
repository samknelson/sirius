import { withStorageLogging } from "../../../server/storage/middleware/logging";
import {
  createWorkerDispatchHfeStorageImpl,
  workerDispatchHfeLoggingConfig,
} from "./storage/dispatch/worker-hfe";

export function createStorage(): {
  workerDispatchHfe: ReturnType<typeof createWorkerDispatchHfeStorageImpl>;
} {
  return {
    workerDispatchHfe: withStorageLogging(
      createWorkerDispatchHfeStorageImpl(),
      workerDispatchHfeLoggingConfig,
    ),
  };
}
