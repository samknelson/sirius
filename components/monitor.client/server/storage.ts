import { getStorage } from "../../../server/storage/registry";
import { monitorSiteStorage } from "./storage/sites";

export function createStorage() {
  return {
    get monitorSites() { return getStorage(monitorSiteStorage); },
  };
}
