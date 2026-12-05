import type { ComponentContributions } from "../../../shared/component-contributions";
import type { HierarchicalTab } from "../../../shared/tabRegistry";

declare module "@shared/tabRegistry" {
  interface TabEntityTypes { trust_election: true }
}

export const trustElectionTabTree: HierarchicalTab[] = [
  { id: "details", label: "Details", hrefTemplate: "/trust/election/{id}", permission: "staff", component: "trust.elections" },
  { id: "edit", label: "Edit", hrefTemplate: "/trust/election/{id}/edit", permission: "staff", component: "trust.elections" },
];

export const contributions: ComponentContributions = {
  tabs: [
    ...trustElectionTabTree.map(tab => ({ entity: "trust_election" as const, tab })),
    { entity: "worker", before: "union", tab: {
      id: "elections", label: "Elections", hrefTemplate: "/workers/{id}/elections/current", policyId: "worker.view", component: "trust.elections",
      children: [
        { id: "elections-current", label: "Current", hrefTemplate: "/workers/{id}/elections/current", policyId: "worker.view", component: "trust.elections" },
        { id: "elections-list", label: "List", hrefTemplate: "/workers/{id}/elections/list", permission: "staff", component: "trust.elections" },
      ],
    } },
  ],
};
