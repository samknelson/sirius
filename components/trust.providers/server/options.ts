import { registerOptionsContribution } from "../../../server/modules/options-contributions";
import { optionsTrustProviderType } from "../shared/schema/trust/providers-schema";

declare module "../../../server/storage/unified-options" {
  interface OptionsTypeNames { "trust-provider-type": true }
}

registerOptionsContribution({
  id: "trust.providers.types", type: "trust-provider-type", component: "trust.providers",
  definition: {
    table: optionsTrustProviderType,
    displayName: "Trust Provider Type",
    description: "Manage types of trust providers",
    singularName: "Trust Provider Type",
    pluralName: "Trust Provider Types",
    orderByColumn: "name",
    loggingModule: "options.trustProviderTypes",
    requiredComponent: "trust.providers",
    requiredFields: ["name"],
    optionalFields: ["description"],
    supportsSequencing: false,
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Provider type name", showInTable: true, columnHeader: "Name" },
      { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" },
    ],
  },
});
