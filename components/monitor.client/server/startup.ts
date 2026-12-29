import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { storage } from "../../../server/storage";
import { alterHooks } from "../../../shared/alter";
import { logHostResolutionHook } from "../../../server/modules/system/log-extensions";
import { eventBus, EventType } from "../../../server/services/event-bus";
import { announceHeartbeats } from "./services/heartbeat";
import "../shared/access-policies/monitor/site/list";
import "../shared/access-policies/monitor/site/view";
import "../shared/access-policies/monitor/site/manage";
import "../shared/access-policies/monitor/incidents/view";
import { registerMonitorSiteRoutes } from "./modules/sites";
import { registerMonitorHostEffects } from "./storage/host-effects";

export function register() {
  registerMonitorHostEffects();
  eventBus.on({
    name: "monitor.client:heartbeats",
    description: "Announce each enabled monitor site's state on the daily tick",
    event: EventType.CRON_TICK_DAY,
    handler: announceHeartbeats,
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
