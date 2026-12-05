import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "sitespecific.t631",
  name: "Teamsters 631",
  description: "Teamsters 631 customization, including the T631 main menu layout.",
  enabledByDefault: false,
  category: "site-specific",
  optionalReferences: ["contract.chat", "dispatch", "employer.company", "facility", "grievance"],
};
