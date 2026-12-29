import { asc, eq } from "drizzle-orm";
import { defineStorage, getStorage } from "../../../../server/storage/registry";
import { getClient } from "../../../../server/storage/transaction-context";
import type { StorageLoggingConfig } from "../../../../server/storage/middleware/logging";
import {
  monitorSites,
  monitorSiteWcs,
  type MonitorSite,
  type InsertMonitorSite,
  type MonitorSiteWc,
  type InsertMonitorSiteWc,
} from "../../shared/schema/monitor/schema";

export interface MonitorSiteStorage {
  list(): Promise<MonitorSite[]>;
  get(id: string): Promise<MonitorSite | undefined>;
  create(site: InsertMonitorSite): Promise<MonitorSite>;
  update(id: string, input: Partial<InsertMonitorSite>): Promise<MonitorSite | undefined>;
  /** Reads the site and holds it until the transaction ends, so no connection can be added meanwhile. */
  lock(id: string): Promise<MonitorSite | undefined>;
  delete(id: string): Promise<MonitorSite | undefined>;
  /** Every site's connections. */
  listAllConnections(): Promise<MonitorSiteWc[]>;
  listConnections(siteId: string): Promise<MonitorSiteWc[]>;
  getConnection(id: string): Promise<MonitorSiteWc | undefined>;
  getConnectionByConfig(configId: string): Promise<MonitorSiteWc | undefined>;
  createConnection(connection: InsertMonitorSiteWc): Promise<MonitorSiteWc>;
  updateConnection(id: string, input: { enabled: boolean }): Promise<MonitorSiteWc | undefined>;
}

function createMonitorSiteStorage(): MonitorSiteStorage {
  return {
    async list() {
      return getClient().select().from(monitorSites).orderBy(asc(monitorSites.name));
    },
    async get(id) {
      const [row] = await getClient().select().from(monitorSites).where(eq(monitorSites.id, id));
      return row;
    },
    async create(site) {
      const [row] = await getClient().insert(monitorSites).values(site).returning();
      return row;
    },
    async update(id, input) {
      const [row] = await getClient().update(monitorSites).set(input).where(eq(monitorSites.id, id)).returning();
      return row;
    },
    async lock(id) {
      const [row] = await getClient().select().from(monitorSites).where(eq(monitorSites.id, id)).for("update");
      return row;
    },
    async delete(id) {
      const [row] = await getClient().delete(monitorSites).where(eq(monitorSites.id, id)).returning();
      return row;
    },
    async listAllConnections() {
      return getClient().select().from(monitorSiteWcs);
    },
    async listConnections(siteId) {
      return getClient().select().from(monitorSiteWcs).where(eq(monitorSiteWcs.siteId, siteId)).orderBy(asc(monitorSiteWcs.id));
    },
    async getConnection(id) {
      const [row] = await getClient().select().from(monitorSiteWcs).where(eq(monitorSiteWcs.id, id));
      return row;
    },
    async getConnectionByConfig(configId) {
      const [row] = await getClient().select().from(monitorSiteWcs).where(eq(monitorSiteWcs.configId, configId));
      return row;
    },
    async createConnection(connection) {
      const [row] = await getClient().insert(monitorSiteWcs).values(connection).returning();
      return row;
    },
    async updateConnection(id, input) {
      const [row] = await getClient().update(monitorSiteWcs).set({ enabled: input.enabled })
        .where(eq(monitorSiteWcs.id, id)).returning();
      return row;
    },
  };
}

const connectionTable = "monitor_site_wcs";

export const monitorSiteLoggingConfig: StorageLoggingConfig<MonitorSiteStorage> = {
  module: "monitor.sites",
  table: "monitor_sites",
  hostTable: "monitor_sites",
  methods: {
    create: {
      enabled: true,
      getEntityId: (_args, result) => result?.id || "new monitor site",
      getHostEntityId: (_args, result) => result?.id,
      after: async (_args, result) => result,
      getDescription: async (args, result) => `Created monitor site "${result?.name || args[0]?.name}"`,
    },
    update: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => storage.get(args[0]),
      after: async (_args, result) => result,
      getDescription: async (_args, result) => `Updated monitor site "${result?.name || "Unknown"}"`,
    },
    delete: {
      enabled: true,
      getEntityId: (args) => args[0],
      getHostEntityId: (args) => args[0],
      before: async (args, storage) => storage.get(args[0]),
      getDescription: async (args, result) => `Deleted monitor site "${result?.name || args[0]}"`,
    },
    createConnection: {
      enabled: true,
      table: connectionTable,
      getEntityId: (_args, result) => result?.id || "new connection",
      getHostEntityId: (args, result) => result?.siteId ?? args[0]?.siteId,
      after: async (_args, result) => result,
      getDescription: async () => "Added a connection to the monitor site",
    },
    updateConnection: {
      enabled: true,
      table: connectionTable,
      getEntityId: (args) => args[0],
      getHostEntityId: (_args, result, before) => result?.siteId ?? before?.siteId,
      before: async (args, storage) => storage.getConnection(args[0]),
      after: async (_args, result) => result,
      getDescription: async (_args, result) => `${result?.enabled ? "Enabled" : "Disabled"} a monitor site connection`,
    },
  },
};

export const monitorSiteStorage = defineStorage({
  name: "monitorSites",
  logging: monitorSiteLoggingConfig,
  build: () => createMonitorSiteStorage(),
});

/**
 * The host to stamp after a sub-record is removed: none if the site itself has
 * gone, so deferred stamping cannot bring back a deleted site's metadata.
 */
export async function survivingSiteId(siteId: string | undefined): Promise<string | undefined> {
  return siteId && (await getStorage(monitorSiteStorage).get(siteId)) ? siteId : undefined;
}
