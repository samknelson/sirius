import { getStorage } from "../../../server/storage/registry";
import { contractStorage } from "./storage/contract";

export function createStorage() {
  return {
    get contracts() { return getStorage(contractStorage); },
  };
}
