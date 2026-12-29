import { and, desc, eq, or } from "drizzle-orm";
import { defineStorage } from "../../../../server/storage/registry";
import { getClient, onAfterCommit, runInTransaction } from "../../../../server/storage/transaction-context";
import { eventBus } from "../../../../server/services/event-bus";
import type { StorageLoggingConfig } from "../../../../server/storage/middleware/logging";
import {
  monitorIncidents,
  type MonitorIncident,
  type InsertMonitorIncident,
} from "../../shared/schema/monitor/schema";

import { severity } from "../../shared/severity";
import { MONITOR_INCIDENT_SAVED, type MonitorIncidentSavedPayload } from "../events";
import { survivingSiteId } from "./sites";

/** Every incident write passes through here, so hand and automatic saves are announced alike. */
function announceSaved(payload: MonitorIncidentSavedPayload): void {
  onAfterCommit(() => void eventBus.emit(MONITOR_INCIDENT_SAVED, payload));
}

export interface MonitorIncidentStorage {
  /** Newest start first. */
  listBySite(siteId: string, limit: number, offset: number): Promise<MonitorIncident[]>;
  /** The site's open (`active`) or closed incidents, newest start first; no limit returns all. */
  listBySiteAndActive(siteId: string, active: boolean, limit?: number): Promise<MonitorIncident[]>;
  /** Every site's open (`active`) incidents, newest start first. */
  listOpen(): Promise<Pick<MonitorIncident, "id" | "siteId" | "configId" | "status" | "startDate" | "startPollId" | "message">[]>;
  /** Whether any of the site's incidents started or ended with this poll. */
  referencesPoll(siteId: string, pollId: string): Promise<boolean>;
  get(id: string): Promise<MonitorIncident | undefined>;
  /** Reads the incident and holds it until the transaction ends. */
  lock(id: string): Promise<MonitorIncident | undefined>;
  create(incident: InsertMonitorIncident): Promise<MonitorIncident>;
  update(id: string, input: Partial<InsertMonitorIncident>): Promise<MonitorIncident | undefined>;
  delete(id: string): Promise<MonitorIncident | undefined>;
}

function createMonitorIncidentStorage(): MonitorIncidentStorage {
  return {
    async listBySite(siteId, limit, offset) {
      return getClient().select().from(monitorIncidents)
        .where(eq(monitorIncidents.siteId, siteId))
        .orderBy(desc(monitorIncidents.startDate), desc(monitorIncidents.id))
        .limit(limit).offset(offset);
    },
    async listBySiteAndActive(siteId, active, limit) {
      const query = getClient().select().from(monitorIncidents)
        .where(and(eq(monitorIncidents.siteId, siteId), eq(monitorIncidents.active, active)))
        .orderBy(desc(monitorIncidents.startDate), desc(monitorIncidents.id));
      return limit === undefined ? query : query.limit(limit);
    },
    async listOpen() {
      const { id, siteId, configId, status, startDate, startPollId, message } = monitorIncidents;
      return getClient().select({ id, siteId, configId, status, startDate, startPollId, message }).from(monitorIncidents)
        .where(eq(monitorIncidents.active, true))
        .orderBy(desc(startDate), desc(id));
    },
    async referencesPoll(siteId, pollId) {
      const rows = await getClient().select({ id: monitorIncidents.id }).from(monitorIncidents)
        .where(and(eq(monitorIncidents.siteId, siteId),
          or(eq(monitorIncidents.startPollId, pollId), eq(monitorIncidents.endPollId, pollId))))
        .limit(1);
      return rows.length > 0;
    },
    async get(id) {
      const [row] = await getClient().select().from(monitorIncidents).where(eq(monitorIncidents.id, id));
      return row;
    },
    async lock(id) {
      const [row] = await getClient().select().from(monitorIncidents).where(eq(monitorIncidents.id, id)).for("update");
      return row;
    },
    async create(incident) {
      return runInTransaction(async () => {
        const [row] = await getClient().insert(monitorIncidents).values(incident).returning();
        announceSaved({ incident: row, previous: null });
        return row;
      });
    },
    async update(id, input) {
      return runInTransaction(async () => {
        const [previous] = await getClient().select().from(monitorIncidents)
          .where(eq(monitorIncidents.id, id)).for("update");
        if (!previous) return undefined;
        // An open incident whose status is lowered remembers how bad it was, for the closing notice.
        const data = previous.data as { worstStatus?: MonitorIncident["status"] } | null;
        const lowered = previous.active && input.status !== undefined &&
          severity(input.status) < severity(previous.status) &&
          severity(previous.status) > severity(data?.worstStatus ?? "pending");
        const [row] = await getClient().update(monitorIncidents)
          .set(lowered ? { ...input, data: { ...data, worstStatus: previous.status } } : input)
          .where(eq(monitorIncidents.id, id)).returning();
        announceSaved({ incident: row, previous: { active: previous.active, status: previous.status } });
        return row;
      });
    },
    async delete(id) {
      const [row] = await getClient().delete(monitorIncidents).where(eq(monitorIncidents.id, id)).returning();
      return row;
    },
  };
}

/** Record history (who and when) only; deliberately no audit log entries. */
export const monitorIncidentLoggingConfig: StorageLoggingConfig<MonitorIncidentStorage> = {
  module: "monitor.incidents",
  table: "monitor_incidents",
  hostTable: "monitor_sites",
  audit: false,
  methods: {
    create: {
      getEntityId: (_args, result) => result?.id,
      getHostEntityId: (_args, result) => result?.siteId,
    },
    update: {
      getEntityId: (args) => args[0],
      getHostEntityId: (_args, result) => result?.siteId,
    },
    delete: {
      getEntityId: (args) => args[0],
      getHostEntityId: (_args, result) => survivingSiteId(result?.siteId),
    },
  },
};

export const monitorIncidentStorage = defineStorage({
  name: "monitorIncidents",
  logging: monitorIncidentLoggingConfig,
  build: () => createMonitorIncidentStorage(),
});
