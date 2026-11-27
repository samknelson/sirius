import { getMigrations } from "../../../server/services/boot/migration-runner";

/**
 * Independent branches once reused core versions 1111–1115. A numeric stamp
 * alone therefore does not prove that these prerequisites ran. Reconcile the
 * core-owned state before its first consumer, regardless of installed optional
 * source. Each repair is idempotent and refuses ambiguous data.
 *
 * Do not identify a lineage by an optional component's table: that table may
 * have been omitted from a build, removed, or created by a schema publisher.
 */
export async function repairCorePrerequisites(): Promise<void> {
  const names = [
    "rename_payment_gateway_kind_to_wc_vendors",
    "delete_legacy_comm_service_configs",
    "retarget_twilio_lookup_usage_alerts",
    "wc_stats_configuration",
    "merge_wc_stats_on_configuration_delete",
  ];
  const migrations = getMigrations();
  for (const name of names) {
    const migration = migrations.find(m => m.name === name);
    if (!migration) throw new Error(`Missing core prerequisite migration: ${name}`);
    await migration.up();
  }
}
