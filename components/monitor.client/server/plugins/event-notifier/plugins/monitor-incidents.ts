import { registerEventNotifier } from "../../../../../../server/plugins/event-notifier/registry";
import type {
  EventNotifierEventContext, EventNotifierPlugin, NotifierRecordRoot,
} from "../../../../../../server/plugins/event-notifier/types";
import { monitorIncidents, MONITOR_THRESHOLDS } from "../../../../shared/schema/monitor/schema";
import { severity, worstStatus } from "../../../../shared/severity";
import { MONITOR_INCIDENT_SAVED, type MonitorIncidentSavedPayload } from "../../../events";
import { configSchema, MONITOR_NOTIFIER, siteRoot, subscribers, templates } from "../shared";

const payloadOf = (ctx: { payload: unknown }) => ctx.payload as MonitorIncidentSavedPayload;

const incidentRoot: NotifierRecordRoot = {
  name: "monitor_incident",
  kind: "monitor_incident",
  label: "Monitor incident",
  description: "The incident as this save left it",
  async build(ctx) {
    return { kind: "monitor_incident", row: { ...payloadOf(ctx).incident }, table: monitorIncidents };
  },
};

const roots = [incidentRoot, siteRoot((payload) => (payload as MonitorIncidentSavedPayload).incident.siteId)];
const schema = () => configSchema([
  '{{monitor_site.field(name="name")}}',
  '{{monitor_incident.field(name="status")}}',
  '{{monitor_incident.field(name="message")}}',
]);
const STARTED = '{{monitor_incident.field(name="start_date", format="Y-m-d H:i")}}';

/** Once per incident, subscriber and medium, however often the incident is saved. */
const sendKey = (what: string) => (ctx: EventNotifierEventContext) =>
  `monitor.incident.${what}:${payloadOf(ctx).incident.id}`;

export const monitorIncidentOpenedNotifier: EventNotifierPlugin = {
  ...MONITOR_NOTIFIER,
  id: "monitor-incident-opened",
  name: "Monitor incident opened",
  description: "Tells a monitor site's subscribers about an open incident that meets their threshold.",
  subscribedEvents: [MONITOR_INCIDENT_SAVED],
  configSchema: schema(),
  tokenTemplates: {
    roots,
    defaultTemplates: () => templates(
      "Monitor incident opened - {{monitor_site}}",
      `{{monitor_site}} has an open incident with status {{monitor_incident.field(name="status")}}, ` +
        `started ${STARTED}. {{monitor_incident.field(name="message")}}`,
    ),
  },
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
  configSchema: schema(),
  tokenTemplates: {
    roots,
    defaultTemplates: () => templates(
      "Monitor incident closed - {{monitor_site}}",
      `The incident on {{monitor_site}} that started ${STARTED} is closed.`,
    ),
  },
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
