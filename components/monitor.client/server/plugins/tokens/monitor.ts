import { registerTokenPlugin } from "../../../../../server/plugins/tokens/registry";
import type { TokenEntity } from "../../../../../server/plugins/tokens/types";
import { getTodayYmd } from "../../../../../shared/utils/date";
import { monitorIncidents, monitorSites } from "../../../shared/schema/monitor/schema";
import type { MonitorHeartbeatDuePayload } from "../../events";
import { composeHeartbeat } from "../../services/heartbeat";

/** Descriptors for the records the monitor notifiers write about. */
const descriptor = { inputTypes: [], hiddenFromPicker: true, requiredComponent: "monitor.client" };
/** Previewing a real record is for whoever may configure notifiers. */
const gate = { scope: "route", policy: "admin" } as const;
const samples = (values: Record<string, string>) => [{ id: "martian", label: "Martian", values }];

registerTokenPlugin({
  metadata: {
    ...descriptor,
    id: "token.monitor_site",
    name: "Monitor site",
    description: "A monitored site",
    segmentName: "__monitor_site",
    outputType: "monitor_site",
    entityTable: monitorSites,
    defaultLeaf: "name",
    sampleSets: samples({ name: "Olympus Mons Local", siriusId: "mars-1" }),
    entityLocation: { tabEntity: "monitor_site", idField: "id", defaultTab: "details" },
    previewEntity: {
      gate,
      async load(storage, id) {
        const site = await storage.monitorSites.get(id);
        return site ? { entity: { kind: "monitor_site", row: { ...site }, table: monitorSites }, label: site.name } : null;
      },
    },
  },
  async resolve() {
    return null;
  },
});

registerTokenPlugin({
  metadata: {
    ...descriptor,
    id: "token.monitor_incident",
    name: "Monitor incident",
    description: "An incident on a monitored site",
    segmentName: "__monitor_incident",
    outputType: "monitor_incident",
    entityTable: monitorIncidents,
    defaultLeaf: "message",
    sampleSets: samples({ status: "error", message: "Dome pressure is falling", start_date: "2026-04-17 09:30" }),
    // No page of its own: it is listed on its site's Incidents tab.
    entityLocation: { tabEntity: "monitor_site", idField: "siteId", defaultTab: "incidents" },
    previewEntity: {
      gate,
      async load(storage, id) {
        const incident = await storage.monitorIncidents.get(id);
        return incident ? {
          entity: { kind: "monitor_incident", row: { ...incident }, table: monitorIncidents },
          label: `${incident.status} incident, ${incident.startDate}`,
        } : null;
      },
    },
  },
  async resolve() {
    return null;
  },
});

/** A heartbeat is not a stored record: its id is the site's. */
export function heartbeatEntity({ siteId, date, status, openIncidents }: MonitorHeartbeatDuePayload): TokenEntity {
  const listed = openIncidents.map((incident) =>
    `${incident.status} since ${incident.startDate.slice(0, 16)}${incident.message ? ` (${incident.message})` : ""}`);
  return {
    kind: "monitor_heartbeat",
    row: {
      id: siteId,
      date,
      status,
      open_count: String(openIncidents.length),
      open_incidents: listed.join("; ") || "none",
    },
  };
}

registerTokenPlugin({
  metadata: {
    ...descriptor,
    id: "token.monitor_heartbeat",
    name: "Monitor heartbeat",
    description: "A site's status and open incidents on one day",
    segmentName: "__monitor_heartbeat",
    outputType: "monitor_heartbeat",
    entityFields: ["date", "status", "open_count", "open_incidents"],
    defaultLeaf: "status",
    sampleSets: samples({
      date: "2026-04-17", status: "error", open_count: "1",
      open_incidents: "error since 2026-04-17 09:30 (Dome pressure is falling)",
    }),
    previewEntity: {
      gate,
      async load(storage, id) {
        const site = await storage.monitorSites.get(id);
        if (!site) return null;
        const open = await storage.monitorIncidents.listBySiteAndActive(id, true);
        return { entity: heartbeatEntity(composeHeartbeat(id, getTodayYmd(), open)), label: site.name };
      },
    },
  },
  async resolve() {
    return null;
  },
});
