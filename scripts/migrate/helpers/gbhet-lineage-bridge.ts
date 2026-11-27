import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { getMigrations } from "../../../server/services/boot/migration-runner";
import { logger } from "../../../server/logger";

/**
 * Reconcile the two core migration lineages that both used versions 1111–1115.
 *
 * Mainline used 1111–1115 for the wc-vendors rename, legacy communication
 * settings cleanup, Twilio usage-alert retargeting and WC stats attribution.
 * The GBHET Legal branch independently used the same numbers for its own work,
 * which now lives at 1131–1135. A database stamped 1115 by the GBHET lineage
 * would otherwise skip mainline's 1111–1115 entirely (the runner only applies
 * versions above the stored stamp), and 1116 onward assumes their results.
 *
 * Marker: `wizard_work_location_mappings` is created only by the GBHET
 * lineage's 1111. On mainline it is created by 1131, which always runs AFTER
 * 1116, so its presence while 1116 runs identifies a GBHET-stamped database.
 * Mainline databases (including ones climbing from below 1111) never replay.
 *
 * Every replayed migration is idempotent on its own: 1111 is guarded by the
 * tables it renames, 1112 deletes only rows whose canonical replacement is
 * proven, 1113 rewrites only matching rules, 1114 drops/re-adds its own
 * constraints, and 1115 uses CREATE OR REPLACE / DROP TRIGGER IF EXISTS.
 */
const MAINLINE_1111_TO_1115 = [
  "rename_payment_gateway_kind_to_wc_vendors",
  "delete_legacy_comm_service_configs",
  "retarget_twilio_lookup_usage_alerts",
  "wc_stats_configuration",
  "merge_wc_stats_on_configuration_delete",
];

export async function replayMainlineMigrationsOnGbhetLineage(): Promise<void> {
  const marker = await db.execute(sql`
    SELECT to_regclass('public.wizard_work_location_mappings') IS NOT NULL AS gbhet_lineage
  `);
  const isGbhetLineage = marker.rows[0]?.gbhet_lineage === true || marker.rows[0]?.gbhet_lineage === "t";
  if (!isGbhetLineage) return;

  logger.warn("Database carries the GBHET 1111–1115 lineage; replaying mainline 1111–1115 before 1116", {
    service: "migration-1116",
  });
  const migrations = getMigrations();
  for (const name of MAINLINE_1111_TO_1115) {
    const migration = migrations.find((m) => m.name === name);
    if (!migration) throw new Error(`Missing mainline prerequisite migration: ${name}`);
    await migration.up();
  }
}
