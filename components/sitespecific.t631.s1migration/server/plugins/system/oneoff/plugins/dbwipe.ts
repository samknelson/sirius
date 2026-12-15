import { sql } from "drizzle-orm";
import type { PluginConfig } from "@shared/schema";
import type { db } from "../../../../../../../server/storage/db";
import { registerOneoffPlugin } from "../../../../../../../server/plugins/system/oneoff/registry";
import type {
  OneoffAction,
  OneoffContext,
  OneoffExecutionContext,
  OneoffPreflightResult,
} from "../../../../../../../server/plugins/system/oneoff/types";

export const T631_S1_MIGRATION_COMPONENT_ID = "sitespecific.t631.s1migration";
export const DBWIPE_PLUGIN_ID = "dbwipe";

const SAFE_IDENT = /^[a-z_][a-z0-9_]*$/;

type Queryable = Pick<typeof db, "execute">;

export interface ForeignKeyEdge {
  childTable: string;
  parentTable: string;
  deleteAction: string;
}

/**
 * Auth, configuration, lookup, and oneoff-runner tables that must NEVER be
 * wiped, even if discovered via a foreign-key traversal.
 */
export function isProtectedTable(tableName: string): boolean {
  if (tableName.startsWith("options_")) return true;
  if (tableName.startsWith("plugin_configs")) return true;
  if (tableName.startsWith("ws_client")) return true;
  return PROTECTED_TABLES.has(tableName);
}

const PROTECTED_TABLES = new Set([
  "users",
  "roles",
  "role_permissions",
  "user_roles",
  "auth_identities",
  "sessions",
  "variables",
  "configuration_revisions",
  "policies",
  "bargaining_units",
  "business_calendars",
  "business_calendar_manual_byday",
  "business_calendar_manual_open",
  "business_calendar_manual_vacation",
  "letter_templates",
  "help",
  "ledger_accounts",
  "cardcheck_definitions",
  "grievance_timeline_templates",
  "grievance_timeline_template_steps",
  "trust_benefits",
  "trust_providers",
  "open_enrollment_windows",
  "contracts",
  "contract_articles",
  "contract_sections",
  "sftp_client_destinations",
  "job_runs",
  "processes",
  "semaphores",
  "flood",
  "oneoff_test",
]);

/**
 * Core, EDLS, contact/comm, and polymorphic operational tables to wipe.
 * Any additional existing public table that holds a non-SET-NULL foreign key
 * pointing into this set (transitively) is discovered dynamically at runtime
 * from pg_constraint and ordered child-first.
 */
const SEED_WIPE_TABLES = new Set([
  // Requested core entities
  "workers",
  "companies",
  "employers",
  "facilities",
  "winston_logs",
  "dispatches",
  "dispatch_jobs",
  "dispatch_job_group",

  // EDLS operational tables (any `edls_*` table is also matched dynamically)
  "worker_edls",

  // Contacts and communications
  "contacts",
  "contact_postal",
  "contact_phone",
  "comm",
  "comm_email",
  "comm_email_optin",
  "comm_inapp",
  "comm_postal",
  "comm_postal_optin",
  "comm_sms",
  "comm_sms_optin",
  "comm_tags",
  "bulk_messages",
  "bulk_messages_email",
  "bulk_messages_inapp",
  "bulk_messages_postal",
  "bulk_messages_sms",
  "bulk_participants",

  // Polymorphic & linked operational tables
  "entity_notes",
  "entity_files",
  "files",
  "entity_metadata",
  "esigs",
  "bookmarks",
  "ledger",
  "ledger_ea",
  "ledger_payments",
  "ledger_payment_batches",
  "ledger_paymentmethods",
  "ledger_gateway_customers",
  "wizards",
  "wizard_report_data",
  "wizard_employer_monthly",
  "wizard_employment_status_mappings",
  "wizard_feed_mappings",
  "wizard_work_location_mappings",
  "events",
  "event_occurrences",
  "event_participants",
  "denorm",
  "denorm_issue",
  "denorm_span",
  "ebs_denorm",
  "ebs_status",
  "snapshots",
  "coverage_readiness_work",
  "grievances",
  "cardchecks",
  "trust_wmb",
  "trust_wmb_events",
  "trust_wmb_scan_queue",
  "trust_wmb_scan_status",
  "trust_benefit_eligibility_exemptions",
  "worker_trust_elections",
  "worker_benefit_role_history_denorm",
]);

const STATUS_PRIMARY_TABLES = [
  "workers",
  "companies",
  "employers",
  "facilities",
  "dispatches",
  "dispatch_jobs",
  "edls_sheets",
  "edls_crews",
  "edls_assignments",
  "worker_edls",
  "contacts",
  "winston_logs",
];

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows: unknown }).rows)
  ) {
    return (result as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

function rowCountOf(result: unknown): number {
  if (
    result &&
    typeof result === "object" &&
    "rowCount" in result &&
    typeof (result as { rowCount: unknown }).rowCount === "number"
  ) {
    return (result as { rowCount: number }).rowCount;
  }
  return 0;
}

function requireDb(context: OneoffContext): typeof db {
  if (!context.db) {
    throw new Error("dbwipe action requires a database connection.");
  }
  return context.db;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error("Oneoff action was aborted.");
  }
}

/**
 * Pure planner: expands the seed set across all non-SET-NULL foreign-key
 * dependents (excluding protected auth/config/option tables) and returns a
 * child-first deletion order so RESTRICT foreign keys never block a DELETE.
 */
export function buildWipeOrder(
  existingTables: readonly string[],
  fkEdges: readonly ForeignKeyEdge[],
): string[] {
  const existing = new Set(existingTables.filter((t) => SAFE_IDENT.test(t)));
  const targeted = new Set<string>();

  for (const table of existing) {
    if (isProtectedTable(table)) continue;
    if (SEED_WIPE_TABLES.has(table) || table.startsWith("edls_")) {
      targeted.add(table);
    }
  }

  // Expand transitively to every child table that references a targeted table
  // (skipping SET NULL / SET DEFAULT FKs, which PostgreSQL nulls automatically,
  // and skipping protected config/auth tables).
  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of fkEdges) {
      if (edge.deleteAction === "n" || edge.deleteAction === "d") continue;
      if (!targeted.has(edge.parentTable)) continue;
      if (!existing.has(edge.childTable) || isProtectedTable(edge.childTable)) continue;
      if (!targeted.has(edge.childTable)) {
        targeted.add(edge.childTable);
        changed = true;
      }
    }
  }

  // Topological sort: child before parent (edge: child -> parent).
  const inDegree = new Map<string, number>();
  const parentsOf = new Map<string, Set<string>>();
  for (const t of targeted) {
    inDegree.set(t, 0);
    parentsOf.set(t, new Set());
  }

  for (const edge of fkEdges) {
    if (edge.childTable === edge.parentTable) continue;
    if (!targeted.has(edge.childTable) || !targeted.has(edge.parentTable)) continue;
    const parents = parentsOf.get(edge.childTable)!;
    if (!parents.has(edge.parentTable)) {
      parents.add(edge.parentTable);
      inDegree.set(edge.parentTable, (inDegree.get(edge.parentTable) ?? 0) + 1);
    }
  }

  const ready = [...targeted].filter((t) => (inDegree.get(t) ?? 0) === 0).sort();
  const ordered: string[] = [];

  while (ready.length > 0) {
    const current = ready.shift()!;
    ordered.push(current);
    for (const parent of parentsOf.get(current) ?? []) {
      const next = (inDegree.get(parent) ?? 0) - 1;
      inDegree.set(parent, next);
      if (next === 0) {
        ready.push(parent);
        ready.sort();
      }
    }
  }

  // Append any remaining tables involved in a cycle deterministically.
  if (ordered.length < targeted.size) {
    const placed = new Set(ordered);
    for (const t of [...targeted].sort()) {
      if (!placed.has(t)) ordered.push(t);
    }
  }

  return ordered;
}

async function listPublicTables(database: Queryable): Promise<string[]> {
  const result = await database.execute(sql`
    SELECT c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
    ORDER BY c.relname
  `);
  return rowsOf(result)
    .map((row) => String(row.table_name ?? ""))
    .filter((name) => SAFE_IDENT.test(name));
}

async function listPublicForeignKeys(database: Queryable): Promise<ForeignKeyEdge[]> {
  const result = await database.execute(sql`
    SELECT
      child.relname AS child_table,
      parent.relname AS parent_table,
      c.confdeltype::text AS delete_action
    FROM pg_constraint c
    JOIN pg_class child ON child.oid = c.conrelid
    JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
    JOIN pg_class parent ON parent.oid = c.confrelid
    JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
    WHERE c.contype = 'f'
      AND child_ns.nspname = 'public'
      AND parent_ns.nspname = 'public'
  `);
  return rowsOf(result).map((row) => ({
    childTable: String(row.child_table ?? ""),
    parentTable: String(row.parent_table ?? ""),
    deleteAction: String(row.delete_action ?? ""),
  }));
}

async function countTableRows(database: Queryable, tableName: string): Promise<number> {
  if (!SAFE_IDENT.test(tableName)) {
    throw new Error(`Refusing to query unsafe table identifier: ${tableName}`);
  }
  const result = await database.execute(
    sql`SELECT count(*)::bigint AS count FROM ${sql.raw(`"public"."${tableName}"`)}`,
  );
  const raw = rowsOf(result)[0]?.count;
  const count = typeof raw === "number" ? raw : Number(raw ?? 0);
  return Number.isFinite(count) && count >= 0 ? count : 0;
}

async function discoverWipePlan(database: Queryable): Promise<string[]> {
  const [tables, fks] = await Promise.all([
    listPublicTables(database),
    listPublicForeignKeys(database),
  ]);
  return buildWipeOrder(tables, fks);
}

const wipeAction: OneoffAction = {
  id: "wipe",
  label: "Wipe database",
  description:
    "Permanently deletes all workers, companies, employers, facilities, dispatches, EDLS data, contacts, communications, logs, and linked operational tables while keeping auth and configuration.",
  destructive: true,
  preflightDatabaseAccess: "read-write",
  executeDatabaseAccess: "read-write",
  async preflight(context: OneoffContext): Promise<OneoffPreflightResult> {
    const database = requireDb(context);
    const plan = await discoverWipePlan(database);
    let totalRows = 0;
    const nonEmpty: string[] = [];

    for (const table of plan) {
      const count = await countTableRows(database, table);
      totalRows += count;
      if (count > 0) nonEmpty.push(`${table} (${count})`);
    }

    const preview =
      nonEmpty.length === 0
        ? "All targeted tables are already empty."
        : `Non-empty tables (${nonEmpty.length}/${plan.length}): ${nonEmpty.slice(0, 15).join(", ")}${
            nonEmpty.length > 15 ? `, and ${nonEmpty.length - 15} more` : ""
          }.`;

    return {
      message: `Ready to permanently delete ${totalRows} row(s) across ${plan.length} table(s) in a single transaction (auth, options, and configuration tables are preserved). ${preview}`,
      rowCount: totalRows,
    };
  },
  async execute(context: OneoffExecutionContext): Promise<{
    totalDeleted: number;
    tablesWiped: number;
    perTable: Record<string, number>;
  }> {
    const database = requireDb(context);
    throwIfAborted(context.signal);

    const plan = await discoverWipePlan(database);
    const perTable: Record<string, number> = {};
    let totalDeleted = 0;

    await database.transaction(async (tx) => {
      for (let index = 0; index < plan.length; index += 1) {
        throwIfAborted(context.signal);
        const table = plan[index];
        if (!SAFE_IDENT.test(table)) {
          throw new Error(`Refusing to delete from unsafe table identifier: ${table}`);
        }
        const res = await tx.execute(
          sql`DELETE FROM ${sql.raw(`"public"."${table}"`)}`,
        );
        const deleted = rowCountOf(res);
        perTable[table] = deleted;
        totalDeleted += deleted;
        await context.reportProgress({
          phase: `delete:${table}`,
          completed: index + 1,
          total: plan.length,
          rowCount: totalDeleted,
          checkpoint: { table, deleted },
        });
      }
    });

    return {
      totalDeleted,
      tablesWiped: plan.length,
      perTable,
    };
  },
};

registerOneoffPlugin({
  metadata: {
    id: DBWIPE_PLUGIN_ID,
    name: "Database Wipe",
    description:
      "One-time destructive cleanup of workers, companies, employers, facilities, dispatches, EDLS data, contacts, communications, logs, and linked operational tables.",
    singleton: true,
    requiredPolicy: "admin",
    requiredComponent: T631_S1_MIGRATION_COMPONENT_ID,
  },
  actions: [wipeAction],
  async status({ db: database }: { config: PluginConfig; db: typeof db }) {
    const existing = new Set(await listPublicTables(database));
    let rowCount = 0;
    for (const table of STATUS_PRIMARY_TABLES) {
      if (existing.has(table)) {
        rowCount += await countTableRows(database, table);
      }
    }
    return { tableExists: true, rowCount };
  },
});
