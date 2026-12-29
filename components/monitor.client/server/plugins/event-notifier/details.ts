import { storage } from "../../../../../server/storage";
import { wcVendorRegistry } from "../../../../../server/plugins/wc-vendors/registry";
import type { MonitorIncident, MonitorPoll, MonitorPollStatus } from "../../../shared/schema/monitor/schema";
import { worstStatus } from "../../../shared/severity";

/** What the messages say about a saved connection. Never its credentials or other settings. */
export interface ConnectionDetails {
  name: string;
  type: string;
  url?: string;
  path?: string;
}

export interface IncidentDetails {
  incident: MonitorIncident;
  worst: MonitorPollStatus;
  connection: ConnectionDetails | null;
  /** Null when none is recorded or it is gone (entered by hand, or removed). */
  startPoll: MonitorPoll | null;
  /** Looked up for closed incidents only. */
  endPoll: MonitorPoll | null;
}

export interface ConnectionLatestPoll {
  connection: ConnectionDetails;
  enabled: boolean;
  poll: MonitorPoll | null;
}

/** A configured address without any user name, password or query string, any of which may be a secret. */
function address(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const text = value.trim().split(/[?#]/)[0].replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/]*@/i, "$1");
  return text === value.trim() ? text : `${text} (some parts not shown)`;
}

async function connectionDetails(configId: string): Promise<ConnectionDetails | null> {
  const config = await storage.pluginConfigs.get(configId);
  if (!config) return null;
  const data = config.data as { url?: unknown; path?: unknown } | null;
  return {
    name: config.name || "Unnamed connection",
    type: wcVendorRegistry.get(config.pluginId)?.name ?? config.pluginId,
    url: address(data?.url),
    path: address(data?.path),
  };
}

const poll = async (id: string | null) => (id ? (await storage.monitorPolls.get(id)) ?? null : null);

export async function incidentDetails(
  incident: MonitorIncident,
  previousStatus?: MonitorPollStatus,
): Promise<IncidentDetails> {
  const stored = (incident.data as { worstStatus?: MonitorPollStatus } | null)?.worstStatus;
  return {
    incident,
    worst: worstStatus(incident.status, previousStatus, stored),
    connection: incident.configId ? await connectionDetails(incident.configId) : null,
    startPoll: await poll(incident.startPollId),
    endPoll: incident.active ? null : await poll(incident.endPollId),
  };
}

/** Each of the site's connections with its newest poll. */
export async function latestPolls(siteId: string): Promise<ConnectionLatestPoll[]> {
  const latest = new Map((await storage.monitorPolls.latestBySite(siteId)).map((row) => [row.configId, row]));
  const rows: ConnectionLatestPoll[] = [];
  for (const link of await storage.monitorSites.listConnections(siteId)) {
    const connection = await connectionDetails(link.configId);
    if (connection) rows.push({ connection, enabled: link.enabled, poll: latest.get(link.configId) ?? null });
  }
  return rows.sort((a, b) => a.connection.name.localeCompare(b.connection.name));
}
