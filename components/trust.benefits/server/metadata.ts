import { trustBenefits, optionsColor } from "../shared/schema/trust/benefits-schema";

export const metadataContexts = {
  options_color: {
    table: optionsColor, label: "Benefit Colors",
    hrefTemplate: null, component: "trust.benefits",
  },
  trust_benefits: {
    table: trustBenefits, label: "Trust Benefits",
    hrefTemplate: "/trust-benefits/{id}", component: "trust.benefits",
    recordGo: { kind: "permission", id: "staff", componentId: "trust.benefits" },
  },
} as const;
