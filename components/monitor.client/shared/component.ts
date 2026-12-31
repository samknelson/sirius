import type { ComponentDefinition } from "../../../shared/components";

export const component: ComponentDefinition = {
  id: "monitor.client",
  name: "Monitor Client",
  description: "Monitors other Sirius sites",
  enabledByDefault: false,
  category: "system",
  managesSchema: true,
  optionalReferences: ["bookmark"],
  schemaManifest: {
    version: 3,
    schemaPath: "./components/monitor.client/shared/schema/monitor/schema.ts",
    tables: ["monitor_sites", "monitor_site_wcs", "monitor_polls", "monitor_incidents", "monitor_subscriptions"],
  },
  permissions: [
    { key: "monitor.site.list", description: "List monitor sites" },
    { key: "monitor.site.manage", description: "Create, edit and delete monitor sites" },
    { key: "monitor.site.view", description: "View monitor sites and their logs" },
  ],
};
