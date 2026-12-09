import { getStorage } from "../../../server/storage/registry";
import { workerDispatchDncStorage, type WorkerDispatchDncStorage } from "./storage/dispatch/worker-dnc";

export function createStorage(): { workerDispatchDnc: WorkerDispatchDncStorage } {
  return {
    get workerDispatchDnc() { return getStorage(workerDispatchDncStorage); },
  };
}
