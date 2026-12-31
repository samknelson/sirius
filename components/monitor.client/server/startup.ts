import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { storage } from "../../../server/storage";
import { alterHooks } from "../../../shared/alter";
import { logHostResolutionHook } from "../../../server/modules/system/log-extensions";
import { eventBus, EventType } from "../../../server/services/event-bus";
import { wcVendorConfigFieldsHook } from "../../../server/plugins/wc-vendors/config-fields";
import { MONITOR_POLL } from "./plugins/wc-vendors/poll-operation";
import { MONITOR_NAMESPACE, POLL_INTERVAL } from "./services/poll-interval";
import { announceHeartbeats } from "./services/heartbeat";
import "../shared/access-policies/monitor/site/list";
import "../shared/access-policies/monitor/site/view";
import "../shared/access-policies/monitor/site/manage";
import "../shared/access-policies/monitor/incidents/view";
import { registerSiteBookmarks } from "./bookmarks";
import { registerMonitorSiteRoutes } from "./modules/sites";
import { registerMonitorHostEffects } from "./storage/host-effects";

export function register() {
  registerMonitorHostEffects();
  registerSiteBookmarks();
  eventBus.on({
    name: "monitor.client:heartbeats",
    description: "Announce each enabled monitor site's state on the daily tick",
    event: EventType.CRON_TICK_DAY,
    handler: announceHeartbeats,
  });
  alterHooks.registerSync(wcVendorConfigFieldsHook, {
    id: "monitor.client.connection-fields", component: "monitor.client", priority: 0, metadata: {},
    description: "Add monitoring settings to connections that can be polled",
    alter(contributions, { operations }) {
      if (!operations.includes(MONITOR_POLL)) return contributions;
      return [...contributions, {
        namespace: MONITOR_NAMESPACE,
        fields: [{
          name: POLL_INTERVAL, label: "Minutes between polls", type: "number" as const,
          minimum: 1, maximum: 525600, step: 1,
          description: "Limits scheduled polling only. Leave blank to poll on every scheduled run.",
        }],
      }];
    },
  });
  alterHooks.register(logHostResolutionHook, {
    id: "monitor.client.log-hosts", component: "monitor.client", priority: 0, metadata: {},
    description: "Show a monitor site's history to people who can view the site",
    async alter(resolution, { hostEntityId }) {
      if (resolution) return resolution;
      const site = await storage.monitorSites.get(hostEntityId);
      if (!site) return null;
      return { hostEntityIds: [site.id], policy: "monitor.site.view", entityId: site.id };
    },
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (app, auth) =>
  registerMonitorSiteRoutes(app, auth);
