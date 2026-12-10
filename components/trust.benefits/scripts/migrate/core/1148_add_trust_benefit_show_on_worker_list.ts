import { db } from "../../../../../server/db";
import { sql } from "drizzle-orm";
import { registerMigration, type Migration } from "../../../../../server/services/boot/migration-runner";
import { logger } from "../../../../../server/logger";

/**
 * Add a per-benefit `show_on_worker_list` flag to `trust_benefits`.
 *
 * Some benefits (e.g. supplemental ones) do not need to clutter the benefit
 * column of the worker list. This boolean lets an admin hide an individual
 * benefit from that column while keeping it everywhere else. Defaults to true
 * so existing benefits keep showing exactly as before.
 *
 * Idempotent via ADD COLUMN IF NOT EXISTS (migrations are not wrapped in a
 * single transaction, so this self-heals on a partial re-run).
 *
 * Renumbered 1103 → 1131 (above the max existing core version) so the runner
 * actually replays it — a version <= the stored counter would be silently
 * skipped.
 */
async function up(): Promise<void> {
  const table = await db.execute(sql`SELECT to_regclass('public.trust_benefits') IS NOT NULL AS present`);
  if (table.rows[0]?.present !== true && table.rows[0]?.present !== "t") return;
  await db.execute(
    sql`ALTER TABLE trust_benefits ADD COLUMN IF NOT EXISTS show_on_worker_list boolean NOT NULL DEFAULT true`,
  );
  logger.info("Ensured trust_benefits.show_on_worker_list column", {
    service: "migration-1148",
  });
}

const migration: Migration = {
  version: 1148, // Formerly 1131; renumbered above occupied canonical versions 1121–1136.
  name: "add_trust_benefit_show_on_worker_list",
  description:
    "Add a per-benefit `show_on_worker_list` boolean column to trust_benefits (default true) so admins can hide individual benefits from the worker list benefit column.",
  up,
};

registerMigration(migration);

export default migration;
