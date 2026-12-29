import { and, desc, eq, isNull } from "drizzle-orm";
import { defineStorage } from "../../../../server/storage/registry";
import { getClient } from "../../../../server/storage/transaction-context";
import type { StorageLoggingConfig } from "../../../../server/storage/middleware/logging";
import {
  monitorIncidents,
  type MonitorIncident,
  type InsertMonitorIncident,
} from "../../shared/schema/monitor/schema";

import { survivingSiteId } from "./sites";

export interface MonitorIncidentStorage {
  /** Newest start first. */
  listBySite(siteId: string, limit: number, offset: number): Promise<MonitorIncident[]>;
  /** The site's open (`active`) or closed incidents, newest start first; no limit returns all. */
  listBySiteAndActive(siteId: string, active: boolean, limit?: number): Promise<MonitorIncident[]>;
  /** Every site's incidents that have no end date, newest start first. */
  listOpen(): Promise<Pick<MonitorIncident, "siteId" | "status" | "startDate">[]>;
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
      const { siteId, status, startDate } = monitorIncidents;
      return getClient().select({ siteId, status, startDate }).from(monitorIncidents)
        .where(isNull(monitorIncidents.endDate))
        .orderBy(desc(startDate), desc(monitorIncidents.id));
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
      const [row] = await getClient().insert(monitorIncidents).values(incident).returning();
      return row;
    },
    async update(id, input) {
      const [row] = await getClient().update(monitorIncidents).set(input).where(eq(monitorIncidents.id, id)).returning();
      return row;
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
