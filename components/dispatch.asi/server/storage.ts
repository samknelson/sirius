import { getStorage } from "../../../server/storage/registry";
import { workerDispatchAsiStorage, type WorkerDispatchAsiStorage } from "./storage/dispatch/worker-asi";

export function createStorage(): { workerDispatchAsi: WorkerDispatchAsiStorage } {
  return {
    get workerDispatchAsi() { return getStorage(workerDispatchAsiStorage); },
  };
}
