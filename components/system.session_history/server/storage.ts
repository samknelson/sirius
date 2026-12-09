import { getStorage } from "../../../server/storage/registry";
import { sessionHistoryStorage } from "./storage/system/session-history";

/** Observations must never be wrapped in storage audit or entity metadata. */
export function createStorage() {
  return {
    get sessionHistory() { return getStorage(sessionHistoryStorage); },
  };
}
