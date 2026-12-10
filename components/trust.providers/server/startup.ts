import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { alterHooks } from "@shared/alter";
import { tabEntityPolicyHook } from "@shared/tab-visibility";
import { storage } from "../../../server/storage";
import { systemHelpEntriesHook } from "../../../server/help/system";
import { composeScopeHook } from "../../../server/services/comm-compose-scope";
import { ledgerEntityNamesHook } from "../../../server/storage/ledger-entity-names";
import { contactLinkCandidatesHook } from "../../../server/services/contact-link-contributions";
import { registerEntityFileContext } from "../../../server/services/entity-files/registry";
import { registerEntityNoteContext } from "../../../server/services/entity-notes/registry";
import { staffOnly as fileStaffOnly } from "../../../server/modules/entity-files-contexts";
import { staffOnly as noteStaffOnly } from "../../../server/modules/entity-notes-contexts";
import { cleanUpFilesForDeletedRecord } from "../../../server/services/entity-files/delete-cleanup";
import { cleanUpNotesForDeletedRecord } from "../../../server/services/entity-notes/delete-cleanup";
import { eventBus } from "../../../server/services/event-bus";
import { trustProviders } from "../shared/schema/trust/providers-schema";
import { trustProvidersHelp } from "./help/system/trust-providers";
import { providerRecordsHelp } from "./help/system/provider-records";
import { providerContactHelpPaths } from "./help/host-paths";
import { TRUST_PROVIDER_DELETE_AFTER } from "./events";
import { registerTrustProvidersRoutes } from "./modules/trust/providers";
import { registerTrustProviderContactRoutes } from "./modules/trust/provider/contact-routes";
import { registerProviderComposeContext } from "./compose-context";
import { providerLedgerNames } from "./storage/ledger-names";
import { providerContactLinks } from "./storage/contact-links";
import { PROVIDER_CONTACT_ENTITY_KIND, PROVIDER_CONTACT_ROOT_NAME } from "./plugins/tokens/plugins/trust-provider";
import "../shared/access-policies/trust/provider/mine";
import "../shared/access-policies/trust/provider/ledger";
import "./options";

const component = "trust.providers";
export function register(): void {
  alterHooks.register(tabEntityPolicyHook, {
    id: `${component}.tab-entity-policy`, component, priority: 0, metadata: {},
    description: "Preserve provider tab-batch base authorization",
    alter: (policy, { entityType }) => entityType === "provider" || entityType === "provider_contact"
      ? "trust.provider.mine" : policy,
  });
  alterHooks.register(contactLinkCandidatesHook, {
    id: `${component}.contact-links`, component, priority: 10, metadata: {},
    description: "Add provider-contact destinations without replacing retained contact links",
    alter: async (links, { contactIds }) => [...links, ...await providerContactLinks(contactIds)],
  });
  alterHooks.registerSync(ledgerEntityNamesHook, {
    id: `${component}.ledger-names`, component, priority: 10, metadata: {},
    description: "Supply provider participant and reference names inside Ledger queries",
    alter: (sources, { purpose }) => [...sources, providerLedgerNames(purpose)],
  });
  const context = {
    id: "trust_provider", table: trustProviders, label: "Trust Providers",
    recordLabel: "Trust Provider", component,
    async entityExists(id: string) { return Boolean(await storage.trustProviders.getTrustProvider(id)); },
  };
  registerEntityFileContext({ ...context, ...fileStaffOnly() });
  registerEntityNoteContext({ ...context, ...noteStaffOnly() });
  eventBus.on({
    name: "entity-files-cleanup-trust_provider",
    description: "Removes a deleted trust_provider record's file attachments, one attachment at a time.",
    event: TRUST_PROVIDER_DELETE_AFTER,
    handler: payload => cleanUpFilesForDeletedRecord("trust_provider", payload.trustProviderId),
  });
  eventBus.on({
    name: "entity-notes-cleanup-trust_provider",
    description: "Removes a deleted trust_provider record's notes, one note at a time.",
    event: TRUST_PROVIDER_DELETE_AFTER,
    handler: payload => cleanUpNotesForDeletedRecord("trust_provider", payload.trustProviderId),
  });
  alterHooks.registerSync(systemHelpEntriesHook, {
    id: `${component}.help`, component, priority: 10, metadata: {},
    description: "Contribute provider listing guidance",
    alter: entries => [...entries.map(providerContactHelpPaths), trustProvidersHelp, providerRecordsHelp],
  });
  registerProviderComposeContext();
  alterHooks.register(composeScopeHook, {
    id: `${component}.compose`, component, priority: 10, metadata: {},
    description: "Resolve messages composed on a provider contact",
    alter: (scope, { name }) => {
      if (name !== "provider_contact") return scope;
      if (scope) throw new Error("Compose scope declared twice");
      return {
        name, kind: PROVIDER_CONTACT_ENTITY_KIND, rootName: PROVIDER_CONTACT_ROOT_NAME,
        contactIdOf: row => typeof row.contactId === "string" && row.contactId ? row.contactId : undefined,
      };
    },
  });
}
export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> =
  (app, auth, permission, access) => {
    registerTrustProvidersRoutes(app, auth, permission, access);
    registerTrustProviderContactRoutes(app, auth, permission);
  };
