import { getStorage } from "../../../server/storage/registry";
import { dispatchJobEventStorage, type DispatchJobEventStorage } from "./storage/dispatch/job-events";

export function createStorage(): { dispatchJobEvents: DispatchJobEventStorage } {
  return {
    get dispatchJobEvents() { return getStorage(dispatchJobEventStorage); },
  };
}
