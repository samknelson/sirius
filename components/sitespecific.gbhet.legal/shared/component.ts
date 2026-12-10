import type { ComponentDefinition } from "../../../shared/components";
export const component: ComponentDefinition = {
    id: "sitespecific.gbhet.legal",
    name: "GBHET Legal Benefit",
    description: "Custom legal benefit functionality for GBHET",
    enabledByDefault: false,
    dependsOnComponents: ["sitespecific.gbhet", "ledger", "trust.benefits", "dispatch"],
    category: "sitespecific.gbhet"
  };
