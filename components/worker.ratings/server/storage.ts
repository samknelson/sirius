import { getStorage } from "../../../server/storage/registry";
import { workerRatingStorage, type WorkerRatingStorage } from "./storage/workers/ratings";

export function createStorage(): { workerRatings: WorkerRatingStorage } {
  return {
    get workerRatings() { return getStorage(workerRatingStorage); },
  };
}
