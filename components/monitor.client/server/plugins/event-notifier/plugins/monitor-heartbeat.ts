import { registerEventNotifier } from "../../../../../../server/plugins/event-notifier/registry";
import type { EventNotifierPlugin } from "../../../../../../server/plugins/event-notifier/types";
import { storage } from "../../../../../../server/storage";
import { parseYmdParts } from "../../../../../../shared/utils/date";
import type { MonitorHeartbeatFrequency } from "../../../../shared/schema/monitor/schema";
import { MONITOR_HEARTBEAT_DUE, type MonitorHeartbeatDuePayload } from "../../../events";
import { incidentDetails, latestPolls } from "../details";
import { heartbeatMessages } from "../messages";
import { composeWith, MONITOR_NOTIFIER, subscribers } from "../shared";

const payloadOf = (ctx: { payload: unknown }) => ctx.payload as MonitorHeartbeatDuePayload;

/** Daily every day, weekly on Mondays, monthly on the 1st. */
export function heartbeatDue(frequency: MonitorHeartbeatFrequency, date: string): boolean {
  const { year, month, day } = parseYmdParts(date);
  if (frequency === "daily") return true;
  if (frequency === "weekly") return new Date(year, month - 1, day).getDay() === 1;
  return frequency === "monthly" && day === 1;
}

export const monitorHeartbeatNotifier: EventNotifierPlugin = {
  ...MONITOR_NOTIFIER,
  id: "monitor-heartbeat",
  name: "Monitor heartbeat",
  description: "Sends each monitor site's status and open incidents to its subscribers, as often as each asked.",
  subscribedEvents: [MONITOR_HEARTBEAT_DUE],
  getMessage: composeWith(async (ctx) => {
    const { siteId, date, status, openIncidents } = payloadOf(ctx);
    const site = await storage.monitorSites.get(siteId);
    if (!site) return null;
    const open = [];
    for (const incident of openIncidents) open.push(await incidentDetails(incident));
    return heartbeatMessages(site, { date, status, open, connections: await latestPolls(siteId) });
  }),
  getSendKey(ctx) {
    const { siteId, date } = payloadOf(ctx);
    return `monitor.heartbeat:${ctx.configId}:${siteId}:${date}`;
  },
  async getRecipients(ctx) {
    const { siteId, date } = payloadOf(ctx);
    return subscribers(siteId, (s) => heartbeatDue(s.heartbeatFrequency, date));
  },
};

registerEventNotifier(monitorHeartbeatNotifier);
