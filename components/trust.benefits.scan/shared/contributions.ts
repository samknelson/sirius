import type { ComponentContributions } from "../../../shared/component-contributions";
export const contributions: ComponentContributions = {
  tabs: [{
    entity: "worker", parent: "benefits",
    tab: { id: "benefits-scan", label: "Scan", hrefTemplate: "/workers/{id}/benefits/scan",
      permission: "staff", component: "trust.benefits.scan" },
  }],
  menu: [{ parent: "trust", node: {
    id: "benefit-scan", label: "Benefit Scan", icon: "ScanLine",
    href: "/admin/wmb-scan-queue", testId: "menu-benefit-scan",
    gate: { allOf: [{ permission: "admin" }, { component: "trust.benefits.scan" }] },
  } }],
};
