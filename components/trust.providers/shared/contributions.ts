import type { ComponentContributions } from "../../../shared/component-contributions";
import type { HierarchicalTab } from "../../../shared/tabRegistry";

declare module "@shared/tabRegistry" {
  interface TabEntityTypes {
    provider: true;
    provider_contact: true;
  }
}

function ownedTabs(tabs: HierarchicalTab[]): HierarchicalTab[] {
  return tabs.map(tab => ({
    ...tab, component: "trust.providers",
    ...(tab.children ? { children: ownedTabs(tab.children) } : {}),
  }));
}

export const providerTabTree = ownedTabs([
  { id: "view", label: "View", hrefTemplate: "/trust/provider/{id}", policyId: "trust.provider.mine" },
  { id: "edit", label: "Edit", hrefTemplate: "/trust/provider/{id}/edit", permission: "staff" },
  { id: "contacts", label: "Contacts", hrefTemplate: "/trust/provider/{id}/contacts", policyId: "trust.provider.mine" },
  { id: "notes", label: "Notes", hrefTemplate: "/trust/provider/{id}/notes", permission: "staff", entityContext: { framework: "entity-notes", contextId: "trust_provider" } },
  { id: "files", label: "Files", hrefTemplate: "/trust/provider/{id}/files", permission: "staff", entityContext: { framework: "entity-files", contextId: "trust_provider" } },
  { id: "logs", label: "Logs", hrefTemplate: "/trust/provider/{id}/logs", permission: "staff" },
]);

export const providerContactTabTree = ownedTabs([
  { id: "view", label: "View", hrefTemplate: "/trust-provider-contacts/{id}", permission: "providers.view" },
  { id: "edit", label: "Edit", hrefTemplate: "/trust-provider-contacts/{id}/edit", permission: "providers.edit" },
  { id: "name", label: "Name", hrefTemplate: "/trust-provider-contacts/{id}/name", permission: "providers.edit" },
  { id: "email", label: "Email", hrefTemplate: "/trust-provider-contacts/{id}/email", permission: "providers.edit" },
  { id: "phone-numbers", label: "Phone Numbers", hrefTemplate: "/trust-provider-contacts/{id}/phone-numbers", permission: "providers.edit" },
  { id: "addresses", label: "Addresses", hrefTemplate: "/trust-provider-contacts/{id}/addresses", permission: "providers.edit" },
  { id: "providers", label: "Providers", hrefTemplate: "/trust-provider-contacts/{id}/providers", permission: "staff" },
  {
    id: "comm", label: "Comm", hrefTemplate: "/trust-provider-contacts/{id}/comm/history", permission: "staff",
    children: [
      { id: "comm-history", label: "History", hrefTemplate: "/trust-provider-contacts/{id}/comm/history", permission: "staff" },
      { id: "send-sms", label: "Send SMS", hrefTemplate: "/trust-provider-contacts/{id}/comm/send-sms", permission: "staff" },
      { id: "send-email", label: "Send Email", hrefTemplate: "/trust-provider-contacts/{id}/comm/send-email", permission: "staff" },
      { id: "send-postal", label: "Send Postal", hrefTemplate: "/trust-provider-contacts/{id}/comm/send-postal", permission: "staff" },
      { id: "send-inapp", label: "Send In-App", hrefTemplate: "/trust-provider-contacts/{id}/comm/send-inapp", permission: "staff" },
    ],
  },
]);

export const contributions: ComponentContributions = {
  tabs: [
    ...providerTabTree.map(tab => ({ entity: "provider" as const, tab })),
    ...providerContactTabTree.map(tab => ({ entity: "provider_contact" as const, tab })),
  ],
  menu: [{ parent: "trust", before: "benefit-scan", node: {
    id: "trust-providers", label: "Providers", icon: "Shield", href: "/trust/providers",
    active: { type: "prefix", value: "/trust/provider" }, testId: "menu-trust-providers",
    gate: { allOf: [{ component: "trust.providers" }, { permission: "staff" }] },
  } }],
};
