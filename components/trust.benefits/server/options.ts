import { registerOptionsContribution } from "../../../server/modules/options-contributions";
import { storage } from "../../../server/storage";
import { optionsColor, optionsTrustBenefitType } from "../shared/schema/trust/benefits-schema";

declare module "../../../server/storage/unified-options" {
  interface OptionsTypeNames {
    "trust-benefit-type": true;
    color: true;
  }
}

registerOptionsContribution({
  id: "trust.benefits.types", type: "trust-benefit-type", component: "trust.benefits",
  definition: {
    table: optionsTrustBenefitType,
    displayName: "Trust Benefit Type",
    description: "Manage types of trust benefits",
    singularName: "Trust Benefit Type",
    pluralName: "Trust Benefit Types",
    orderByColumn: "sequence",
    loggingModule: "options.trustBenefitTypes",
    requiredComponent: "trust.benefits",
    requiredFields: ["name"],
    optionalFields: ["siriusId", "description", "sequence", "data"],
    supportsSequencing: true,
    fields: [
      { name: "icon", label: "Icon", inputType: "icon", required: false, placeholder: "Select an icon", showInTable: true, columnHeader: "Icon", columnWidth: "80px", dataField: true },
      { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Benefit type name", showInTable: true, columnHeader: "Name" },
      { name: "siriusId", label: "Sirius ID", inputType: "text", required: false, placeholder: "Optional Sirius ID", showInTable: true, columnHeader: "Sirius ID" },
      { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" },
      { name: "showOnEnrollmentWizards", label: "Show on enrollment wizards", inputType: "checkbox", required: false, default: true, helperText: "When off, benefits of this type are not offered for selection in the enrollment wizards", showInTable: true, columnHeader: "On wizards", dataField: true },
      { name: "onlyOne", label: "Only one of this type", inputType: "checkbox", required: false, default: false, helperText: "When on, a worker can select at most one benefit of this type in the enrollment wizards", showInTable: true, columnHeader: "One only", dataField: true },
    ],
  },
});

registerOptionsContribution({
  id: "trust.benefits.colors", type: "color", component: "trust.benefits",
  definition: {
    table: optionsColor,
    displayName: "Benefit Colors",
    description: "Manage named colors used to tint trust benefit icons",
    singularName: "Benefit Color",
    pluralName: "Benefit Colors",
    orderByColumn: "sequence",
    loggingModule: "options.colors",
    requiredComponent: "trust.benefits",
    requiredFields: ["name", "color"],
    optionalFields: ["description", "sequence", "data"],
    supportsSequencing: true,
    fields: [
      { name: "name", label: "Name", inputType: "text", required: true, placeholder: "Color name", showInTable: true, columnHeader: "Name" },
      { name: "color", label: "Color", inputType: "color", required: true, helperText: "Choose a six-digit hex color", showInTable: true, columnHeader: "Color" },
      { name: "description", label: "Description", inputType: "textarea", required: false, placeholder: "Optional description", showInTable: true, columnHeader: "Description" },
    ],
  },
  deleteGuard: async (id) => await storage.trustBenefits.isColorOptionReferenced(id) ? {
    status: 409,
    message: "This benefit color is in use and cannot be deleted. Choose another color or No color on each benefit that uses it.",
  } : null,
});
