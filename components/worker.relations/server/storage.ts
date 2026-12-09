import { getStorage } from "../../../server/storage/registry";
import { workerRelationsStorage, type WorkerRelationsStorage } from "./storage/workers/relations";

export function createStorage(): { workerRelations: WorkerRelationsStorage } {
  return {
    get workerRelations() { return getStorage(workerRelationsStorage); },
  };
}
