import { getStorage } from "../../../server/storage/registry";
import { workerDispatchHfeStorage, type WorkerDispatchHfeStorage } from "./storage/dispatch/worker-hfe";

export function createStorage(): { workerDispatchHfe: WorkerDispatchHfeStorage } {
  return {
    get workerDispatchHfe() { return getStorage(workerDispatchHfeStorage); },
  };
}
