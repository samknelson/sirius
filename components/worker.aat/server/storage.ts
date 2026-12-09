import { getStorage } from "../../../server/storage/registry";
import { workerAatStorage, type WorkerAatStorage } from "./storage/workers/aat";

export function createStorage(): { workerAat: WorkerAatStorage } {
  return {
    get workerAat() { return getStorage(workerAatStorage); },
  };
}
