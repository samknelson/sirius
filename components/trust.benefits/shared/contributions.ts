import type { ComponentContributions } from "../../../shared/component-contributions";
import type { HierarchicalTab } from "../../../shared/tabRegistry";

declare module "@shared/tabRegistry" {
  interface TabEntityTypes { trust_benefit: true }
}

export const trustBenefitTabTree: HierarchicalTab[] = [
  { id: "details", label: "Details", hrefTemplate: "/trust-benefits/{id}", permission: "staff", component: "trust.benefits" },
  { id: "edit", label: "Edit", hrefTemplate: "/trust-benefits/{id}/edit", permission: "staff", component: "trust.benefits" },
];

export const contributions: ComponentContributions = {
  tabs: [
    ...trustBenefitTabTree.map(tab => ({ entity: "trust_benefit" as const, tab })),
    { entity: "worker", before: "union", tab: {
      id: "benefits", label: "Benefits", hrefTemplate: "/workers/{id}/benefits/current", policyId: "worker.view", component: "trust.benefits",
      children: [
        { id: "benefits-current", label: "Current", hrefTemplate: "/workers/{id}/benefits/current", policyId: "worker.view", component: "trust.benefits" },
        { id: "benefits-history", label: "History", hrefTemplate: "/workers/{id}/benefits/history", policyId: "worker.view", component: "trust.benefits" },
        { id: "benefits-eligibility", label: "Eligibility", hrefTemplate: "/workers/{id}/benefits/eligibility", policyId: "worker.view", component: "trust.benefits" },
      ],
    } },
    { entity: "policy", tab: { id: "benefits", label: "Benefits", hrefTemplate: "/policies/{id}/benefits", permission: "staff", component: "trust.benefits" } },
    { entity: "policy", tab: { id: "eligibility", label: "Eligibility", hrefTemplate: "/policies/{id}/eligibility", permission: "admin", component: "trust.benefits" } },
  ],
};
