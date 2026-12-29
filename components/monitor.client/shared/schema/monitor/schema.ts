import { pgTable, varchar, text, jsonb, boolean, unique } from "drizzle-orm/pg-core";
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
