import { dateToYmd } from "../../../../shared/utils/date";
import { eventBus, type CronTickPayload } from "../../../../server/services/event-bus";
import { isComponentEnabledSync } from "../../../../server/services/component/cache";
import { storage } from "../../../../server/storage";
import type { MonitorIncident } from "../../shared/schema/monitor/schema";
import { worstStatus } from "../../shared/severity";
import { MONITOR_HEARTBEAT_DUE, type MonitorHeartbeatDuePayload } from "../events";

export function composeHeartbeat(siteId: string, date: string, open: MonitorIncident[]): MonitorHeartbeatDuePayload {
  return {
    siteId,
    date,
    status: worstStatus("ok", ...open.map((incident) => incident.status)),
    openIncidents: open.map(({ status, startDate, message }) => ({ status, startDate, message })),
  };
}

/**
 * Turns the daily tick into one event per enabled site; the heartbeat notifier
 * decides who is due. Safe to repeat: the messages carry send-once keys.
 */
export async function announceHeartbeats(tick: CronTickPayload): Promise<void> {
  if (!isComponentEnabledSync("monitor.client")) return;
  const date = dateToYmd(new Date(tick.slotStartedAt));
  const failures: string[] = [];
  for (const site of await storage.monitorSites.list()) {
    if (!site.enabled) continue;
    try {
      const open = await storage.monitorIncidents.listBySiteAndActive(site.id, true);
      await eventBus.emit(MONITOR_HEARTBEAT_DUE, composeHeartbeat(site.id, date, open));
    } catch (error) {
      failures.push(`${site.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures.length) throw new Error(`Heartbeat failed for ${failures.length} site(s): ${failures.join("; ")}`);
}
