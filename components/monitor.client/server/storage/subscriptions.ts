import { asc, eq, getTableColumns } from "drizzle-orm";
import { defineStorage } from "../../../../server/storage/registry";
import { getClient } from "../../../../server/storage/transaction-context";
import type { StorageLoggingConfig } from "../../../../server/storage/middleware/logging";
import { contacts } from "../../../../shared/schema";
import {
  monitorSubscriptions,
  type MonitorSubscription,
  type InsertMonitorSubscription,
} from "../../shared/schema/monitor/schema";
import { survivingSiteId } from "./sites";

export type MonitorSubscriptionWithContact = MonitorSubscription & { contactName: string; contactEmail: string | null };

export interface MonitorSubscriptionStorage {
  /** Ordered by contact name. */
  listBySite(siteId: string): Promise<MonitorSubscriptionWithContact[]>;
  get(id: string): Promise<MonitorSubscription | undefined>;
  create(subscription: InsertMonitorSubscription): Promise<MonitorSubscription>;
  update(id: string, input: Partial<InsertMonitorSubscription>): Promise<MonitorSubscription | undefined>;
  delete(id: string): Promise<MonitorSubscription | undefined>;
  /** Records the removal of a row the database already cascaded away with its contact. */
  noteRemovedByContact(subscription: MonitorSubscription): Promise<MonitorSubscription>;
}

function createMonitorSubscriptionStorage(): MonitorSubscriptionStorage {
  return {
    async listBySite(siteId) {
      return getClient()
        .select({ ...getTableColumns(monitorSubscriptions), contactName: contacts.displayName, contactEmail: contacts.email })
        .from(monitorSubscriptions)
        .innerJoin(contacts, eq(contacts.id, monitorSubscriptions.contactId))
        .where(eq(monitorSubscriptions.siteId, siteId))
        .orderBy(asc(contacts.displayName), asc(monitorSubscriptions.id));
    },
    async get(id) {
      const [row] = await getClient().select().from(monitorSubscriptions).where(eq(monitorSubscriptions.id, id));
      return row;
    },
    async create(subscription) {
      const [row] = await getClient().insert(monitorSubscriptions).values(subscription).returning();
      return row;
    },
    async update(id, input) {
      const [row] = await getClient().update(monitorSubscriptions).set(input)
        .where(eq(monitorSubscriptions.id, id)).returning();
      return row;
    },
    async delete(id) {
      const [row] = await getClient().delete(monitorSubscriptions).where(eq(monitorSubscriptions.id, id)).returning();
      return row;
    },
    async noteRemovedByContact(subscription) {
      return subscription;
    },
  };
}

/** Record history (who and when) only; deliberately no audit log entries. */
export const monitorSubscriptionLoggingConfig: StorageLoggingConfig<MonitorSubscriptionStorage> = {
  module: "monitor.subscriptions",
  table: "monitor_subscriptions",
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
    noteRemovedByContact: {
      metadataMode: "deleted",
      getEntityId: (args) => args[0].id,
      getHostEntityId: (args) => survivingSiteId(args[0].siteId),
    },
  },
};

export const monitorSubscriptionStorage = defineStorage({
  name: "monitorSubscriptions",
  logging: monitorSubscriptionLoggingConfig,
  build: () => createMonitorSubscriptionStorage(),
});
