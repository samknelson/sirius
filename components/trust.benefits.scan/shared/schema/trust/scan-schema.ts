import { sql } from "drizzle-orm";
import { pgTable, varchar, integer, timestamp, text, jsonb, unique, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { employers, workers } from "../../../../../shared/schema";

// Multiple full/employer runs may coexist for a month; queue identity is per run.
export const trustWmbScanStatus = pgTable("trust_wmb_scan_status", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  scopeType: varchar("scope_type").notNull().default("all"),
  scopeEmployerId: varchar("scope_employer_id").references(() => employers.id, { onDelete: 'cascade' }),
  status: varchar("status").notNull().default("queued"),
  totalQueued: integer("total_queued").notNull().default(0),
  processedSuccess: integer("processed_success").notNull().default(0),
  processedFailed: integer("processed_failed").notNull().default(0),
  benefitsStarted: integer("benefits_started").notNull().default(0),
  benefitsContinued: integer("benefits_continued").notNull().default(0),
  benefitsTerminated: integer("benefits_terminated").notNull().default(0),
  queuedAt: timestamp("queued_at").default(sql`now()`).notNull(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  lastError: text("last_error"),
});

export const trustWmbScanQueue = pgTable("trust_wmb_scan_queue", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  statusId: varchar("status_id").notNull().references(() => trustWmbScanStatus.id, { onDelete: 'cascade' }),
  workerId: varchar("worker_id").notNull().references(() => workers.id, { onDelete: 'cascade' }),
  month: integer("month").notNull(),
  year: integer("year").notNull(),
  status: varchar("status").notNull().default("pending"),
  triggerSource: varchar("trigger_source").notNull().default("monthly_batch"),
  resultSummary: jsonb("result_summary"),
  scheduledFor: timestamp("scheduled_for"),
  pickedAt: timestamp("picked_at"),
  completedAt: timestamp("completed_at"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
}, (table) => ({
  uniqueStatusWorker: unique().on(table.statusId, table.workerId),
  workerIdx: index("trust_wmb_scan_queue_worker_idx").on(table.workerId),
  dependentResultIdx: index("trust_wmb_scan_queue_dependent_result_idx")
    .using("gin", sql`(${table.resultSummary} -> 'people'::text)`),
  pendingClaimIdx: index("trust_wmb_scan_queue_pending_claim_idx")
    .on(table.scheduledFor.asc().nullsLast(), table.id.asc())
    .where(sql`(status)::text = 'pending'::text`),
  activeRunIdx: index("trust_wmb_scan_queue_active_run_idx").on(table.statusId)
    .where(sql`(status)::text = ANY (ARRAY['pending'::text, 'processing'::text])`),
}));

export const insertTrustWmbScanStatusSchema = createInsertSchema(trustWmbScanStatus).omit({ id: true, queuedAt: true });
export const insertTrustWmbScanQueueSchema = createInsertSchema(trustWmbScanQueue).omit({ id: true });
export type InsertTrustWmbScanStatus = z.infer<typeof insertTrustWmbScanStatusSchema>;
export type TrustWmbScanStatus = typeof trustWmbScanStatus.$inferSelect;
export type InsertTrustWmbScanQueue = z.infer<typeof insertTrustWmbScanQueueSchema>;
export type TrustWmbScanQueue = typeof trustWmbScanQueue.$inferSelect;
