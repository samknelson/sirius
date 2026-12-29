import { registerMenuPlugin } from "../../../../../../server/plugins/menu/registry";
import { buildConfigMenuItem, buildUsersMenuItem } from "../../../../../../server/plugins/menu/plugins/default";

registerMenuPlugin({
  metadata: {
    id: "monitor",
    name: "Monitor",
    description: "Navigation for a monitoring site: Home, Sites, Users and Configuration.",
    requiredComponent: "monitor.client",
  },
  buildTree: () => [
    { id: "home", label: "Home", icon: "Home", href: "/dashboard", testId: "nav-home" },
    {
      id: "monitor-sites",
      label: "Sites",
      icon: "List",
      href: "/monitor/sites",
      active: { type: "prefix", value: "/monitor" },
      testId: "nav-monitor-sites",
      gate: { policy: "monitor.site.list" },
    },
    buildUsersMenuItem(),
    buildConfigMenuItem(),
  ],
});
