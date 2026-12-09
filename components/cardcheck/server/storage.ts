import { getStorage } from "../../../server/storage/registry";
import { cardcheckStorage } from "./storage/cardchecks";
import { cardcheckDefinitionStorage } from "./storage/cardcheck-definitions";
import { cardcheckTokenStorage } from "./storage/token-entities";

export function createStorage() {
  return {
    cardcheckDirectory: {
      async getMembershipColumnSettings() {
        const { getMembershipColumnSettings } = await import("./plugins/worker-list/settings");
        return getMembershipColumnSettings();
      },
    },
    get cardcheckTokens() { return getStorage(cardcheckTokenStorage); },
    get cardchecks() { return getStorage(cardcheckStorage); },
    get cardcheckDefinitions() { return getStorage(cardcheckDefinitionStorage); },
  };
}
