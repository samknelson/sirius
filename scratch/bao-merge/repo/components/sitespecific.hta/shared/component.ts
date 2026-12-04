import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "sitespecific.hta",
  name: "HTA Customization",
  description: "Custom functionality for Hospitality Training Academy",
  enabledByDefault: false,
  category: "site-specific",
  dependsOnComponents: ["dispatch", "employer.company"],
};
