import { getStorage } from "../../../server/storage/registry";
import { monitorSiteStorage } from "./storage/sites";
import { monitorPollStorage } from "./storage/polls";

export function createStorage() {
  return {
    get monitorSites() { return getStorage(monitorSiteStorage); },
    get monitorPolls() { return getStorage(monitorPollStorage); },
  };
}
