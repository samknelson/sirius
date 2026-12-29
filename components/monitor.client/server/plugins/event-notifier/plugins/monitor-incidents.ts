import { registerEventNotifier } from "../../../../../../server/plugins/event-notifier/registry";
import type { EventNotifierEventContext, EventNotifierPlugin } from "../../../../../../server/plugins/event-notifier/types";
import { storage } from "../../../../../../server/storage";
import { MONITOR_THRESHOLDS } from "../../../../shared/schema/monitor/schema";
import { severity, worstStatus } from "../../../../shared/severity";
import { MONITOR_INCIDENT_SAVED, type MonitorIncidentSavedPayload } from "../../../events";
import { incidentDetails } from "../details";
import { incidentMessages } from "../messages";
import { composeWith, MONITOR_NOTIFIER, subscribers } from "../shared";

const payloadOf = (ctx: { payload: unknown }) => ctx.payload as MonitorIncidentSavedPayload;

/** Once per incident, subscriber and medium, however often the incident is saved. */
const sendKey = (what: string) => (ctx: EventNotifierEventContext) =>
  `monitor.incident.${what}:${payloadOf(ctx).incident.id}`;

/** The incident as this save left it. */
const message = (event: "opened" | "closed") => composeWith(async (ctx) => {
  const { incident, previous } = payloadOf(ctx);
  const site = await storage.monitorSites.get(incident.siteId);
  return site ? incidentMessages(event, site, await incidentDetails(incident, previous?.status)) : null;
});

export const monitorIncidentOpenedNotifier: EventNotifierPlugin = {
  ...MONITOR_NOTIFIER,
  id: "monitor-incident-opened",
  name: "Monitor incident opened",
  description: "Tells a monitor site's subscribers about an open incident that meets their threshold.",
  subscribedEvents: [MONITOR_INCIDENT_SAVED],
  getMessage: message("opened"),
  getSendKey: sendKey("opened"),
  shouldDispatch(ctx) {
    const { incident } = payloadOf(ctx);
    return incident.active && severity(incident.status) >= severity(MONITOR_THRESHOLDS[0]);
  },
  async getRecipients(ctx) {
    const { incident } = payloadOf(ctx);
    return subscribers(incident.siteId, (s) => severity(incident.status) >= severity(s.threshold));
  },
};

export const monitorIncidentClosedNotifier: EventNotifierPlugin = {
  ...MONITOR_NOTIFIER,
  id: "monitor-incident-closed",
  name: "Monitor incident closed",
  description: "Tells a monitor site's subscribers that an incident which met their threshold is closed.",
  subscribedEvents: [MONITOR_INCIDENT_SAVED],
  getMessage: message("closed"),
  getSendKey: sendKey("closed"),
  shouldDispatch(ctx) {
    const { incident, previous } = payloadOf(ctx);
    return previous?.active === true && !incident.active;
  },
  async getRecipients(ctx) {
    const { incident, previous } = payloadOf(ctx);
    // The worst it ever was: the closing save, or an earlier one, may have lowered the status.
    const met = worstStatus(incident.status, previous?.status,
      (incident.data as { worstStatus?: typeof incident.status } | null)?.worstStatus);
    return subscribers(incident.siteId, (s) => severity(met) >= severity(s.threshold));
  },
};

registerEventNotifier(monitorIncidentOpenedNotifier);
registerEventNotifier(monitorIncidentClosedNotifier);
