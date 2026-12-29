import { registerEventNotifier } from "../../../../../../server/plugins/event-notifier/registry";
import type { EventNotifierPlugin } from "../../../../../../server/plugins/event-notifier/types";
import { parseYmdParts } from "../../../../../../shared/utils/date";
import type { MonitorHeartbeatFrequency } from "../../../../shared/schema/monitor/schema";
import { MONITOR_HEARTBEAT_DUE, type MonitorHeartbeatDuePayload } from "../../../events";
import { heartbeatEntity } from "../../tokens/monitor";
import { configSchema, MONITOR_NOTIFIER, siteRoot, subscribers, templates } from "../shared";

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
  configSchema: configSchema([
    '{{monitor_heartbeat.field(name="status")}}',
    '{{monitor_heartbeat.field(name="open_count")}}',
    '{{monitor_heartbeat.field(name="open_incidents")}}',
  ]),
  tokenTemplates: {
    roots: [
      {
        name: "monitor_heartbeat",
        kind: "monitor_heartbeat",
        label: "Heartbeat",
        description: "The site's status and open incidents on the day of the heartbeat",
        async build(ctx) {
          return heartbeatEntity(payloadOf(ctx));
        },
      },
      siteRoot((payload) => (payload as MonitorHeartbeatDuePayload).siteId),
    ],
    defaultTemplates: () => templates(
      "Monitor heartbeat - {{monitor_site}}",
      `{{monitor_site}} status on {{monitor_heartbeat.field(name="date")}}: ` +
        `{{monitor_heartbeat.field(name="status")}}. Open incidents: {{monitor_heartbeat.field(name="open_incidents")}}`,
    ),
  },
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
