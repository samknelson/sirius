import { getStorage } from "../../../server/storage/registry";
import { monitorSiteStorage } from "./storage/sites";
import { monitorPollStorage } from "./storage/polls";
import { monitorIncidentStorage } from "./storage/incidents";
import { monitorSubscriptionStorage } from "./storage/subscriptions";
import { monitorConnectionChangeStorage } from "./storage/connection-changes";

export function createStorage() {
  return {
    get monitorSites() { return getStorage(monitorSiteStorage); },
    get monitorPolls() { return getStorage(monitorPollStorage); },
    get monitorIncidents() { return getStorage(monitorIncidentStorage); },
    get monitorSubscriptions() { return getStorage(monitorSubscriptionStorage); },
    get monitorConnectionChanges() { return getStorage(monitorConnectionChangeStorage); },
  };
}
