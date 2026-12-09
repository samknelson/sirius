import { getStorage } from "../../../server/storage/registry";
import { workerBadgesDenormStorage, type WorkerBadgesDenormStorage } from "./storage/system/worker-badges-denorm";

export function createStorage(): { workerBadgesDenorm: WorkerBadgesDenormStorage } {
  return {
    get workerBadgesDenorm() { return getStorage(workerBadgesDenormStorage); },
  };
}
