import { sql } from "drizzle-orm";
import { bigint, check, integer, pgTable, primaryKey, timestamp, varchar } from "drizzle-orm/pg-core";
import { pluginConfigs } from "../../../../../shared/schema";

// Privacy-safe, bounded attribution for coverage readiness work. Rows are
// aggregated by plugin configuration and a fixed operation category; no
// worker IDs, source payloads, or per-operation history are retained.
export const coverageReadinessWork = pgTable("coverage_readiness_work", {
  configId: varchar("config_id")
    .notNull()
    .references(() => pluginConfigs.id, { onDelete: "cascade" }),
  operation: varchar("operation").notNull(),
  callCount: bigint("call_count", { mode: "number" }).notNull().default(0),
  affectedCount: bigint("affected_count", { mode: "number" }).notNull().default(0),
  lastAffectedCount: integer("last_affected_count").notNull().default(0),
  lastAt: timestamp("last_at").notNull().defaultNow(),
}, (table) => [
  primaryKey({ name: "coverage_readiness_work_pk", columns: [table.configId, table.operation] }),
  check("coverage_readiness_work_operation_check", sql`${table.operation} IN (
    'role_history_source_change',
    'termination_evidence_change',
    'scan_month_reset',
    'scan_worker_requeue',
    'scan_worker_reset',
    'scan_worker_bulk_reset',
    'scan_completion_inferred_evidence',
    'wmb_scan_completion_handoff',
    'migration_termination_reconciliation',
    'employer_classification_change'
  )`),
]);
