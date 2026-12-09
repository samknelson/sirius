import { getStorage } from "../../../server/storage/registry";
import { gbhetPensionStorage } from "./storage/sitespecific/gbhet/pension";

export function createStorage() {
  return {
    get gbhetPension() { return getStorage(gbhetPensionStorage); },
  };
}
