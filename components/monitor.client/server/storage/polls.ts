import { and, desc, eq, getTableColumns, gt, inArray, lt, ne, count } from "drizzle-orm";
import { defineStorage } from "../../../../server/storage/registry";
import { getClient } from "../../../../server/storage/transaction-context";
import {
  monitorPolls,
  monitorSiteWcs,
  type MonitorPoll,
  type InsertMonitorPoll,
} from "../../shared/schema/monitor/schema";

type PollOutcome = Pick<InsertMonitorPoll, "status" | "duration" | "message" | "metric" | "data">;

export interface MonitorPollStorage {
  create(poll: InsertMonitorPoll): Promise<MonitorPoll>;
  finish(id: string, outcome: PollOutcome): Promise<MonitorPoll | undefined>;
  get(id: string): Promise<MonitorPoll | undefined>;
  /** The status of each of these polls that still exists. */
  listStatuses(ids: string[]): Promise<Pick<MonitorPoll, "id" | "status">[]>;
  /** Whether a poll of this connection started after `timestamp` and has finished. */
  hasLaterFinished(configId: string, timestamp: string): Promise<boolean>;
  /** Newest first, across every connection the site currently has. */
  listBySite(siteId: string, limit: number, offset: number): Promise<MonitorPoll[]>;
  /** The newest entry for each connection the site currently has. */
  latestBySite(siteId: string): Promise<MonitorPoll[]>;
  /** Whether the connection has any poll, finished or not, newer than `since`. */
  hasPollSince(configId: string, since: string): Promise<boolean>;
  countBefore(cutoff: string): Promise<number>;
  deleteBefore(cutoff: string): Promise<number>;
}

/** Deliberately neither logged nor in the metadata framework: high-volume machine records. */
function createMonitorPollStorage(): MonitorPollStorage {
  return {
    async create(poll) {
      const [row] = await getClient().insert(monitorPolls).values(poll).returning();
      return row;
    },
    async finish(id, outcome) {
      const [row] = await getClient().update(monitorPolls).set(outcome).where(eq(monitorPolls.id, id)).returning();
      return row;
    },
    async get(id) {
      const [row] = await getClient().select().from(monitorPolls).where(eq(monitorPolls.id, id));
      return row;
    },
    async listStatuses(ids) {
      if (!ids.length) return [];
      return getClient().select({ id: monitorPolls.id, status: monitorPolls.status }).from(monitorPolls)
        .where(inArray(monitorPolls.id, ids));
    },
    async hasLaterFinished(configId, timestamp) {
      const rows = await getClient().select({ id: monitorPolls.id }).from(monitorPolls)
        .where(and(eq(monitorPolls.configId, configId), gt(monitorPolls.timestamp, timestamp), ne(monitorPolls.status, "pending")))
        .limit(1);
      return rows.length > 0;
    },
    async listBySite(siteId, limit, offset) {
      return getClient().select(getTableColumns(monitorPolls)).from(monitorPolls)
        .innerJoin(monitorSiteWcs, eq(monitorSiteWcs.configId, monitorPolls.configId))
        .where(eq(monitorSiteWcs.siteId, siteId))
        .orderBy(desc(monitorPolls.timestamp), desc(monitorPolls.id))
        .limit(limit).offset(offset);
    },
    async latestBySite(siteId) {
      return getClient().selectDistinctOn([monitorPolls.configId], getTableColumns(monitorPolls)).from(monitorPolls)
        .innerJoin(monitorSiteWcs, eq(monitorSiteWcs.configId, monitorPolls.configId))
        .where(eq(monitorSiteWcs.siteId, siteId))
        .orderBy(monitorPolls.configId, desc(monitorPolls.timestamp), desc(monitorPolls.id));
    },
    async hasPollSince(configId, since) {
      const [row] = await getClient().select({ id: monitorPolls.id }).from(monitorPolls)
        .where(and(eq(monitorPolls.configId, configId), gt(monitorPolls.timestamp, since))).limit(1);
      return !!row;
    },
    async countBefore(cutoff) {
      const [row] = await getClient().select({ total: count() }).from(monitorPolls).where(lt(monitorPolls.timestamp, cutoff));
      return row.total;
    },
    async deleteBefore(cutoff) {
      const result = await getClient().delete(monitorPolls).where(lt(monitorPolls.timestamp, cutoff));
      return result.rowCount ?? 0;
    },
  };
}

export const monitorPollStorage = defineStorage({
  name: "monitorPolls",
  build: () => createMonitorPollStorage(),
});
