import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "employer.login",
  name: "Employer Login",
  description: "Ability for employers to log in",
  enabledByDefault: false,
  category: "authentication",
  permissions: [
    { key: "employer", description: "Employer level access" },
    { key: "employer.manage", description: "Manage user accounts for employer contacts" },
  ],
};
