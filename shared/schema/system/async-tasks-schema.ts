import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { processes } from "./processes-schema";

export const ASYNC_TASK_STATUSES = ["running", "complete", "error", "canceled"] as const;
export type AsyncTaskStatus = (typeof ASYNC_TASK_STATUSES)[number];

export const asyncTasks = pgTable("async_tasks", {
  id: uuid("id").primaryKey(),
  processId: uuid("process_id").references(() => processes.id, { onDelete: "set null" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  createdByUserId: text("created_by_user_id"),
  totalCount: integer("total_count"),
  completeCount: integer("complete_count").notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  statusNote: text("status_note"),
  status: text("status").$type<AsyncTaskStatus>().notNull().default("running"),
  cancelRequested: boolean("cancel_requested").notNull().default(false),
}, (t) => [
  index("async_tasks_active_started_idx").on(t.startedAt, t.id).where(sql`${t.completedAt} IS NULL`),
  index("async_tasks_completed_idx").on(t.completedAt, t.id).where(sql`${t.completedAt} IS NOT NULL`),
  index("async_tasks_entity_idx").on(t.entityType, t.entityId, t.startedAt),
  index("async_tasks_process_idx").on(t.processId),
]);

export type AsyncTaskRecord = typeof asyncTasks.$inferSelect;
export type InsertAsyncTask = typeof asyncTasks.$inferInsert;
