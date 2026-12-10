import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "trust.providers.login",
  name: "Trust Provider Login",
  description: "Ability for trust provider contacts to log in",
  enabledByDefault: false,
  dependsOnComponents: ["trust.providers"],
  category: "authentication",
  permissions: [
    { key: "trust.provider", description: "Provider level access" },
    { key: "trust.provider.manage", description: "Manage provider user accounts" },
    { key: "trust.provider.ledger", description: "Access to provider ledger functionality for provider users" },
  ],
};
