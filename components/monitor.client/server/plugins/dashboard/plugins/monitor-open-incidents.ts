import { registerDashboardPlugin } from "../../../../../../server/plugins/dashboard/registry";
import type { DashboardPlugin } from "../../../../../../server/plugins/dashboard/types";
import { monitorConnections } from "../../../modules/sites";

export const monitorOpenIncidentsPlugin: DashboardPlugin = {
  id: "monitor-open-incidents",
  name: "Open Incidents",
  description: "Every open incident across all monitor sites",
  requiredComponent: "monitor.client",
  requiredPolicy: "monitor.incidents.view",

  initialRoleIds: async ({ storage }) => {
    const roles = await Promise.all(
      ["admin", "monitor.site.view", "monitor.site.manage"].map((key) => storage.users.getRolesWithPermission(key)),
    );
    return roles.flat().map((role) => role.id);
  },

  async content(ctx) {
    const [incidents, sites, connections] = await Promise.all([
      ctx.storage.monitorIncidents.listOpen(), ctx.storage.monitorSites.list(), monitorConnections(),
    ]);
    const siteNames = new Map(sites.map((s) => [s.id, s.name]));
    const connectionNames = new Map(connections.map((c) => [c.id, c.name]));
    return {
      incidents: incidents.map(({ id, siteId, configId, status, startDate, message }) => ({
        id, siteId, status, startDate, message,
        siteName: siteNames.get(siteId) ?? "Unknown site",
        connection: configId ? connectionNames.get(configId) ?? "Unknown connection" : null,
      })),
    };
  },

  client: {
    component: "monitor-open-incidents:OpenIncidents",
    order: 5,
    fullWidth: true,
  },
};

registerDashboardPlugin(monitorOpenIncidentsPlugin);
