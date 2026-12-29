import { registerComponentEvent } from "../../../server/services/event-bus";
import type { MonitorIncident, MonitorPollStatus } from "../shared/schema/monitor/schema";

/** A committed incident create or update. Deleting an incident announces nothing. */
export interface MonitorIncidentSavedPayload {
  /** The row as this save left it. */
  incident: MonitorIncident;
  /** Null when this save created the incident. */
  previous: Pick<MonitorIncident, "active" | "status"> | null;
}

/** One enabled site's state on one day, as a heartbeat reports it. */
export interface MonitorHeartbeatDuePayload {
  siteId: string;
  /** The server's local calendar day of the daily tick. */
  date: string;
  /** The worst status among the open incidents; "ok" when there are none. */
  status: MonitorPollStatus;
  openIncidents: Pick<MonitorIncident, "status" | "startDate" | "message">[];
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "monitor.incident.saved": MonitorIncidentSavedPayload;
    "monitor.heartbeat.due": MonitorHeartbeatDuePayload;
  }
}

export const MONITOR_INCIDENT_SAVED = registerComponentEvent("monitor.incident.saved");
export const MONITOR_HEARTBEAT_DUE = registerComponentEvent("monitor.heartbeat.due");
