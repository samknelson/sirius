import { getStorage } from "../../../server/storage/registry";
import { dispatchJobForeStorage, type DispatchJobForeStorage } from "./storage/dispatch/fore";

export function createStorage(): { dispatchJobFore: DispatchJobForeStorage } {
  return {
    get dispatchJobFore() { return getStorage(dispatchJobForeStorage); },
  };
}
