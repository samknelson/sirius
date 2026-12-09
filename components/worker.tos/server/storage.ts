import { getStorage } from "../../../server/storage/registry";
import { workerTosStorage, type WorkerTosStorage } from "./storage/workers/tos";

export function createStorage(): { workerTos: WorkerTosStorage } {
  return {
    get workerTos() { return getStorage(workerTosStorage); },
  };
}
