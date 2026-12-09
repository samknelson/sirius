import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createCardcheckStorage,
  cardcheckLoggingConfig,
  cardcheckReadCacheConfig,
} from "./storage/cardchecks";
import {
  createCardcheckDefinitionStorage,
  cardcheckDefinitionLoggingConfig,
  cardcheckDefinitionReadCacheConfig,
} from "./storage/cardcheck-definitions";
import { createCardcheckTokenStorage } from "./storage/token-entities";

export function createStorage() {
  return {
    cardcheckDirectory: {
      async getMembershipColumnSettings() {
        const { getMembershipColumnSettings } = await import("./plugins/worker-list/settings");
        return getMembershipColumnSettings();
      },
    },
    cardcheckTokens: createCardcheckTokenStorage(),
    cardchecks: withStorageLogging(
      withStorageReadCache(createCardcheckStorage(), cardcheckReadCacheConfig),
      cardcheckLoggingConfig,
    ),
    cardcheckDefinitions: withStorageLogging(
      withStorageReadCache(createCardcheckDefinitionStorage(), cardcheckDefinitionReadCacheConfig),
      cardcheckDefinitionLoggingConfig,
    ),
  };
}
