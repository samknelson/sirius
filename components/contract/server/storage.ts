import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createContractStorage,
  contractLoggingConfig,
  contractReadCacheConfig,
} from "./storage/contract";

export function createStorage() {
  return {
    contracts: withStorageLogging(
      withStorageReadCache(createContractStorage(), contractReadCacheConfig),
      contractLoggingConfig,
    ),
  };
}
