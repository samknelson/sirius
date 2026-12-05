import type { ComponentContributions } from "../../../shared/component-contributions";

export const contributions: ComponentContributions = {
  tabs: [{
    entity: "worker",
    parent: "benefits",
    before: "benefits-scan",
    tab: {
      id: "benefits-exemptions",
      label: "Exemptions",
      hrefTemplate: "/workers/{id}/benefits/exemptions",
      permission: "staff",
      component: "trust.benefits.eligibility.exemptions",
    },
  }],
};
