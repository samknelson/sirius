import type { ComponentContributions } from "../../../shared/component-contributions";

export const contributions: ComponentContributions = {
  tabs: [
    { entity: "provider_contact", tab: {
      id: "user", label: "User", hrefTemplate: "/trust-provider-contacts/{id}/user",
      permission: "admin", component: "trust.providers.login",
    } },
    { entity: "user_roles", tab: {
      id: "provider-users", label: "Provider Users", hrefTemplate: "/admin/users/roles/providers",
      permission: "admin", component: "trust.providers.login",
    } },
  ],
};
