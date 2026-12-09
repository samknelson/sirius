import { getStorage } from "../../../server/storage/registry";
import { workerDispatchEbaStorage, type WorkerDispatchEbaStorage } from "./storage/dispatch/worker-eba";

export function createStorage(): { workerDispatchEba: WorkerDispatchEbaStorage } {
  return {
    get workerDispatchEba() { return getStorage(workerDispatchEbaStorage); },
  };
}
