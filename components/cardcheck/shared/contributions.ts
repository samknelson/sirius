import type { ComponentContributions } from "../../../shared/component-contributions";
export const contributions: ComponentContributions = {
  tabs: [{
    entity: "worker", parent: "union", before: "bargaining-unit",
    tab: { id: "cardchecks", label: "Cardchecks", hrefTemplate: "/workers/{id}/union/cardchecks", policyId: "worker.view", component: "cardcheck" },
  }],
  menu: [
    ...[
      { id: "btu-cardcheck-import", label: "Card Check Import", suffix: "cardcheck-import" },
      { id: "btu-sig-import", label: "Signature Import", suffix: "cardcheck-sig-import" },
      { id: "btu-scrape-import", label: "Scraper Import", suffix: "cardcheck-scrape-import" },
    ].map(item => ({
      parent: "workers", before: "btu-building-rep-import",
      node: { id: item.id, label: item.label, icon: "FileCheck",
        href: `/sitespecific/btu/${item.suffix}`,
        active: { type: "prefix" as const, value: `/sitespecific/btu/${item.suffix}` },
        testId: `menu-${item.id}`,
        gate: { allOf: [{ component: "sitespecific.btu" }, { component: "cardcheck" }, { permission: "admin" }] } },
    })),
  {
    parent: "workers", before: "bargaining-units",
    node: { id: "cardcheck-definitions", label: "Cardchecks", icon: "ClipboardCheck",
      href: "/cardcheck-definitions", active: { type: "prefix", value: "/cardcheck" },
      testId: "menu-cardcheck-definitions", gate: { allOf: [{ policy: "staff" }, { component: "cardcheck" }] } },
  }, {
    parent: "reports", before: "employer-compliance",
    node: { id: "cardcheck-report", label: "Card Check Report", icon: "FileCheck",
      href: "/reports/cardchecks", testId: "menu-cardcheck-report",
      gate: { allOf: [{ component: "cardcheck" }, { permission: "staff" }] } },
  }],
};
