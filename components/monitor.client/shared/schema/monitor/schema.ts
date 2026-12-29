import { pgTable, varchar, text, jsonb, boolean, unique, integer, numeric, timestamp, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { pluginConfigs } from "../../../../../shared/schema";

export const monitorSites = pgTable("monitor_sites", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  siriusId: text("sirius_id").unique(),
  enabled: boolean("enabled").notNull().default(true),
  /** Extension space for code; the admin forms neither show nor change it. */
  data: jsonb("data"),
});

export const monitorSiteWcs = pgTable("monitor_site_wcs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").notNull().references(() => monitorSites.id, { onDelete: "cascade" }),
  /** A saved webclient connection (plugin_configs row of a monitoring vendor). */
  configId: varchar("config_id").notNull().references(() => pluginConfigs.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(true),
}, (table) => ({
  /** A saved connection belongs to at most one site. */
  configUnique: unique("monitor_site_wcs_config_unique").on(table.configId),
}));

export const MONITOR_POLL_STATUSES = ["pending", "ok", "notice", "warning", "error"] as const;
export type MonitorPollStatus = (typeof MONITOR_POLL_STATUSES)[number];
export const MONITOR_POLL_MESSAGE_MAX = 500;

export const monitorPolls = pgTable("monitor_polls", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  configId: varchar("config_id").notNull().references(() => pluginConfigs.id, { onDelete: "cascade" }),
  /**
   * Wall clock in the server's configured time zone. "string" mode keeps it
   * out of JavaScript Date on the way in and out, so no offset is ever applied.
   */
  timestamp: timestamp("timestamp", { mode: "string" }).notNull(),
  /** Milliseconds. Empty while the poll is pending. */
  duration: integer("duration"),
  status: varchar("status").$type<MonitorPollStatus>().notNull(),
  message: varchar("message", { length: MONITOR_POLL_MESSAGE_MAX }),
  metric: numeric("metric"),
  data: jsonb("data"),
}, (table) => ({
  configTimestampIdx: index("monitor_polls_config_timestamp_idx").on(table.configId, table.timestamp),
  timestampIdx: index("monitor_polls_timestamp_idx").on(table.timestamp),
}));

export type MonitorPoll = typeof monitorPolls.$inferSelect;
export type InsertMonitorPoll = typeof monitorPolls.$inferInsert;

export const insertMonitorSiteSchema = createInsertSchema(monitorSites).omit({ id: true }).extend({
  name: z.string().trim().min(1, "Name is required"),
  // Blank is saved as NULL so several sites can have no Sirius ID. The outer
  // optional keeps a partial update from clearing it.
  siriusId: z.string().trim().nullable().transform((v) => v || null).optional(),
});

export type MonitorSite = typeof monitorSites.$inferSelect;
export type InsertMonitorSite = z.infer<typeof insertMonitorSiteSchema>;
export type MonitorSiteWc = typeof monitorSiteWcs.$inferSelect;
export type InsertMonitorSiteWc = typeof monitorSiteWcs.$inferInsert;
