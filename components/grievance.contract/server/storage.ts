import { getStorage } from "../../../server/storage/registry";
import { grievanceContractStorage } from "./storage/grievances/grievance-contract-links";

export function createStorage() {
  return {
    get grievanceContracts() { return getStorage(grievanceContractStorage); },
  };
}
