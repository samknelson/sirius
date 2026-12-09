import { getStorage } from "../../../server/storage/registry";
import { freemanEdlsMigrateStagingStorage } from "./storage/sitespecific/freeman/edls-migrate-staging";

export function createStorage() {
  return {
    // Staging is not record maintenance; keep the existing no-per-row-audit behavior.
    get freemanEdlsMigrateStaging() { return getStorage(freemanEdlsMigrateStagingStorage); },
  };
}
