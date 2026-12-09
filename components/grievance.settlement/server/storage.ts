import { getStorage } from "../../../server/storage/registry";
import { grievanceSettlementStorage } from "./storage/grievances/grievance-settlements";

export function createStorage() {
  return {
    get grievanceSettlements() { return getStorage(grievanceSettlementStorage); },
  };
}
