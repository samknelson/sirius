import { db } from "../../../server/db";
import { sql } from "drizzle-orm";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";
import { logger } from "../../../server/logger";

/**
 * Convert plugin_configs_dashboard.role (single varchar with an FK to roles)
 * into a non-null `roles` varchar[] so one dashboard config can target
 * multiple roles. Existing single-role values become one-element arrays.
 * Copy legacy values even when Publish has already created the roles array,
 * then drop the old column (and its RESTRICT FK) — the equivalent protection
 * lives in storage.users.deleteRole.
 */
async function up(): Promise<void> {
  const columnCheck = await db.execute(sql`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'plugin_configs_dashboard'
        AND column_name = 'roles'
    ) AS exists
  `);
  const exists = columnCheck.rows[0]?.exists === true || columnCheck.rows[0]?.exists === 't';
  if (!exists) {
    await db.execute(sql`
      ALTER TABLE plugin_configs_dashboard ADD COLUMN roles varchar[]
    `);
  }

  const legacyColumnCheck = await db.execute(sql`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'plugin_configs_dashboard'
        AND column_name = 'role'
    ) AS exists
  `);
  const legacyExists = legacyColumnCheck.rows[0]?.exists === true || legacyColumnCheck.rows[0]?.exists === 't';
  if (legacyExists) {
    await db.execute(sql`
      UPDATE plugin_configs_dashboard SET roles = ARRAY[role]::varchar[]
      WHERE role IS NOT NULL AND (roles IS NULL OR cardinality(roles) = 0)
    `);
  }
  // Publish already enforces NOT NULL. Keep the original DDL only for the
  // original pre-array schema; an already-published shape needs only the copy.
  if (!exists) {
    await db.execute(sql`
      ALTER TABLE plugin_configs_dashboard
        ALTER COLUMN roles SET NOT NULL
    `);
  }
  // Mainline's schema no longer carries the legacy column. Dropping it also
  // drops its RESTRICT FK; the role-deletion guard lives in storage.
  if (legacyExists) {
    await db.execute(sql`
      ALTER TABLE plugin_configs_dashboard DROP COLUMN role
    `);
  }

  logger.info("Converted plugin_configs_dashboard.role to roles varchar[] (one-element arrays)", {
    service: "migration-1051",
  });
}

const migration: Migration = {
  version: 1051,
  name: "dashboard_roles_array",
  description:
    "Copy legacy dashboard role values into non-null roles arrays, including when Publish already added roles; then drop the legacy role column and its FK.",
  up,
};

registerMigration(migration);
