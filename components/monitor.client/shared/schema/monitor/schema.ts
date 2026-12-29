import { pgTable, varchar, text, jsonb, boolean, unique, integer, numeric, timestamp, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { contacts, pluginConfigs } from "../../../../../shared/schema";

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
/** The problem levels: what an incident can be, and what a subscription can ask to hear about. */
export const MONITOR_INCIDENT_STATUSES = ["warning", "error"] as const;
export type MonitorIncidentStatus = (typeof MONITOR_INCIDENT_STATUSES)[number];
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

export const monitorIncidents = pgTable("monitor_incidents", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").notNull().references(() => monitorSites.id, { onDelete: "cascade" }),
  /** The saved webclient connection concerned, if any. */
  configId: varchar("config_id").references(() => pluginConfigs.id, { onDelete: "set null" }),
  startPollId: varchar("start_poll_id").references(() => monitorPolls.id, { onDelete: "set null" }),
  endPollId: varchar("end_poll_id").references(() => monitorPolls.id, { onDelete: "set null" }),
  /** Server wall clock, like monitor_polls.timestamp. Empty end = ongoing. */
  startDate: timestamp("start_date", { mode: "string" }).notNull(),
  endDate: timestamp("end_date", { mode: "string" }),
  status: varchar("status").$type<MonitorIncidentStatus>().notNull(),
  message: varchar("message", { length: MONITOR_POLL_MESSAGE_MAX }),
  active: boolean("active").notNull().default(true),
  /** Extension space for code; the admin forms neither show nor change it. */
  data: jsonb("data"),
}, (table) => ({
  siteStartIdx: index("monitor_incidents_site_start_idx").on(table.siteId, table.startDate),
  configIdx: index("monitor_incidents_config_idx").on(table.configId),
  startPollIdx: index("monitor_incidents_start_poll_idx").on(table.startPollId),
  endPollIdx: index("monitor_incidents_end_poll_idx").on(table.endPollId),
}));

export type MonitorIncident = typeof monitorIncidents.$inferSelect;
export type InsertMonitorIncident = typeof monitorIncidents.$inferInsert;

/** Stored as the app's medium names; postal is deliberately not among them. */
export const MONITOR_SUBSCRIPTION_MEDIA = ["sms", "email", "inapp"] as const;
export type MonitorSubscriptionMedium = (typeof MONITOR_SUBSCRIPTION_MEDIA)[number];
export const MONITOR_THRESHOLDS = MONITOR_INCIDENT_STATUSES;
export type MonitorThreshold = MonitorIncidentStatus;
export const MONITOR_HEARTBEAT_FREQUENCIES = ["daily", "weekly", "monthly", "never"] as const;
export type MonitorHeartbeatFrequency = (typeof MONITOR_HEARTBEAT_FREQUENCIES)[number];

export const monitorSubscriptions = pgTable("monitor_subscriptions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  siteId: varchar("site_id").notNull().references(() => monitorSites.id, { onDelete: "cascade" }),
  contactId: varchar("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  media: text("media").array().$type<MonitorSubscriptionMedium[]>().notNull(),
  threshold: varchar("threshold").$type<MonitorThreshold>().notNull(),
  heartbeatFrequency: varchar("heartbeat_frequency").$type<MonitorHeartbeatFrequency>().notNull(),
  enabled: boolean("enabled").notNull().default(true),
}, (table) => ({
  siteContactUnique: unique("monitor_subscriptions_site_contact_unique").on(table.siteId, table.contactId),
  contactIdx: index("monitor_subscriptions_contact_idx").on(table.contactId),
}));

export type MonitorSubscription = typeof monitorSubscriptions.$inferSelect;
export type InsertMonitorSubscription = typeof monitorSubscriptions.$inferInsert;

/** The fields that can be changed; the contact and site are fixed at creation. */
export const monitorSubscriptionFieldsSchema = z.object({
  media: z.array(z.enum(MONITOR_SUBSCRIPTION_MEDIA, { errorMap: () => ({ message: "Choose SMS, email or in-app" }) }),
    { errorMap: () => ({ message: "Choose at least one medium" }) })
    .min(1, "Choose at least one medium")
    .transform((media) => MONITOR_SUBSCRIPTION_MEDIA.filter((m) => media.includes(m))),
  threshold: z.enum(MONITOR_THRESHOLDS, { errorMap: () => ({ message: "Choose a threshold" }) }),
  heartbeatFrequency: z.enum(MONITOR_HEARTBEAT_FREQUENCIES, { errorMap: () => ({ message: "Choose a heartbeat frequency" }) }),
  enabled: z.boolean(),
}).strict();

/**
 * A wall-clock date and time, normalized to "yyyy-MM-dd HH:mm:ss[.ffffff]".
 * Checked as text so no time zone is ever applied.
 */
const wallClock = (label: string) => z.string().transform((value, ctx) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,6})?)?$/.exec(value);
  if (match) {
    const [, y, mo, d, h, mi, s = "00", fraction = ""] = match;
    const [year, month, day] = [Number(y), Number(mo), Number(d)];
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
    if (year >= 1 && days && day >= 1 && day <= days && Number(h) < 24 && Number(mi) < 60 && Number(s) < 60) {
      return `${y}-${mo}-${d} ${h}:${mi}:${s}${fraction}`;
    }
  }
  ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${label} is not a valid date and time` });
  return z.NEVER;
});

/** Whether `end` is before `start`, for normalized wall-clock values. */
export const endsBeforeStart = (start: string, end: string | null): boolean => {
  const key = (value: string) => (value.includes(".") ? value : `${value}.`).padEnd(26, "0");
  return end !== null && key(end) < key(start);
};

const optionalReference = z.string().nullable().transform((v) => v || null);

/** The fields a person may set; `id`, `siteId` and `data` are not among them. */
export const monitorIncidentFieldsSchema = z.object({
  configId: optionalReference.optional(),
  startPollId: optionalReference.optional(),
  endPollId: optionalReference.optional(),
  startDate: wallClock("Start date"),
  endDate: z.preprocess((v) => (v === "" ? null : v), wallClock("End date").nullable()).optional(),
  status: z.enum(MONITOR_INCIDENT_STATUSES, { errorMap: () => ({ message: "Choose a status" }) }),
  message: z.string().trim()
    .refine((v) => Array.from(v).length <= MONITOR_POLL_MESSAGE_MAX, `Message is limited to ${MONITOR_POLL_MESSAGE_MAX} characters`)
    .nullable().transform((v) => v || null).optional(),
  active: z.boolean(),
}).strict();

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
