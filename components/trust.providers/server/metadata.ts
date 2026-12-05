import { trustProviders, trustProviderContacts } from "../shared/schema/trust/providers-schema";

export const metadataContexts = {
  trust_providers: {
    table: trustProviders, label: "Trust Providers",
    hrefTemplate: "/trust/provider/{id}", component: "trust.providers",
    recordGo: { kind: "permission", id: "staff", componentId: "trust.providers" },
  },
  trust_provider_contacts: {
    table: trustProviderContacts, label: "Trust Provider Contacts",
    hrefTemplate: "/trust-provider-contacts/{id}", component: "trust.providers",
    recordGo: { kind: "policy", id: "staff", componentId: "trust.providers" },
  },
} as const;
