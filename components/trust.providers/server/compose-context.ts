import { COMPOSE_CHANNELS } from "@shared/comm-compose";
import { composeTokenContextId } from "@shared/token-contexts";
import { registerTokenContextRoot } from "../../../server/plugins/tokens/context-roots";
import { registerTokenContext } from "../../../server/plugins/tokens/contexts";
import { CONTACT_ROOT_NAME } from "../../../server/plugins/tokens/plugins/contact";
import { SYSTEM_ROOT_NAME } from "../../../server/plugins/tokens/plugins/system";
import {
  PROVIDER_CONTACT_ENTITY_KIND, PROVIDER_CONTACT_ROOT_NAME,
} from "./plugins/tokens/plugins/trust-provider";

export function registerProviderComposeContext(): void {
  registerTokenContextRoot({
    name: PROVIDER_CONTACT_ROOT_NAME, kind: PROVIDER_CONTACT_ENTITY_KIND,
    label: "Provider contact",
    description: "The provider contact this message is being written to",
    requiredComponent: "trust.providers",
  });
  registerTokenContext({
    id: composeTokenContextId("provider_contact"),
    name: "Compose to a provider contact",
    description: "A one-off message written on a trust provider contact's Communications tab, about that provider link.",
    rootNames: [PROVIDER_CONTACT_ROOT_NAME, CONTACT_ROOT_NAME, SYSTEM_ROOT_NAME],
    media: [...COMPOSE_CHANNELS], access: "staff", component: "trust.providers",
  });
}
