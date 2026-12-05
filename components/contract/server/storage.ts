import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { createContractStorage, contractLoggingConfig } from "./storage/contract";

export function createStorage() {
  return { contracts: withStorageLogging(createContractStorage(), contractLoggingConfig) };
}
