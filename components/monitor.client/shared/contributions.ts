import type { ComponentContributions } from "../../../shared/component-contributions";
import type { HierarchicalTab } from "../../../shared/tabRegistry";

declare module "../../../shared/tabRegistry" {
  interface TabEntityTypes { monitor_site: true }
}

const component = "monitor.client";
const tabs: HierarchicalTab[] = [
  { id: "details", label: "Details", hrefTemplate: "/monitor/site/{id}", policyId: "monitor.site.view", component },
  { id: "edit", label: "Edit", hrefTemplate: "/monitor/site/{id}/edit", policyId: "monitor.site.manage", component },
  { id: "polls", label: "Polls", hrefTemplate: "/monitor/site/{id}/polls", policyId: "monitor.site.view", component },
  { id: "incidents", label: "Incidents", hrefTemplate: "/monitor/site/{id}/incidents", policyId: "monitor.site.view", component },
  { id: "subscriptions", label: "Subscriptions", hrefTemplate: "/monitor/site/{id}/subscriptions", policyId: "monitor.site.manage", component },
  { id: "logs", label: "Logs", hrefTemplate: "/monitor/site/{id}/logs", policyId: "monitor.site.view", component },
];

export const contributions: ComponentContributions = {
  tabs: tabs.map((tab) => ({ entity: "monitor_site", tab })),
  menu: [{ node: {
    id: "monitor", label: "Monitor", icon: "List", href: "/monitor/sites",
    active: { type: "prefix", value: "/monitor" }, testId: "nav-monitor",
    gate: { allOf: [{ component }, { policy: "monitor.site.list" }] },
  } }],
};
