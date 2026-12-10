import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { createCardcheckStorage, cardcheckLoggingConfig } from "./storage/cardchecks";
import { createCardcheckDefinitionStorage, cardcheckDefinitionLoggingConfig } from "./storage/cardcheck-definitions";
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
    cardchecks: withStorageLogging(createCardcheckStorage(), cardcheckLoggingConfig),
    cardcheckDefinitions: withStorageLogging(createCardcheckDefinitionStorage(), cardcheckDefinitionLoggingConfig),
  };
}
