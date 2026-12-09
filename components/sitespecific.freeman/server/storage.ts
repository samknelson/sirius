import { getStorage } from "../../../server/storage/registry";
import { freemanCrewleadsStorage } from "./storage/sitespecific/freeman/crewleads";
import { freemanWorkerIdentityStorage } from "./storage/worker-identities";

export function createStorage() {
  return {
    get freemanWorkerIdentities() { return getStorage(freemanWorkerIdentityStorage); },
    get freemanCrewleads() { return getStorage(freemanCrewleadsStorage); },
  };
}
