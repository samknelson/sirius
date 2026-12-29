import { db } from "../../../../../../server/db";
import { sql } from "drizzle-orm";
import { registerComponentMigration, type Migration } from "../../../../../../server/services/boot/migration-runner";

/** Idempotent: the enable flow may already have built the table from the schema. */
async function up(): Promise<void> {
  const shared = await db.execute(sql`
    SELECT config_id FROM monitor_site_wcs GROUP BY config_id HAVING count(*) > 1
  `);
  if (shared.rows.length) {
    const ids = shared.rows.map((row) => row.config_id).join(", ");
    throw new Error(
      `Cannot limit each monitoring connection to one site: these connections are used more than once: ${ids}. ` +
        "Remove the extra monitor_site_wcs rows, then restart. Nothing was deleted.",
    );
  }
  await db.execute(sql`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'monitor_site_wcs_config_unique' AND conrelid = 'monitor_site_wcs'::regclass
      ) THEN
        ALTER TABLE monitor_site_wcs ADD CONSTRAINT monitor_site_wcs_config_unique UNIQUE (config_id);
      END IF;
    END $$
  `);
  await db.execute(sql`ALTER TABLE monitor_site_wcs DROP CONSTRAINT IF EXISTS monitor_site_wcs_site_config_unique`);
}

const migration: Migration = {
  version: 2,
  name: "one_site_per_connection",
  description: "Make monitor_site_wcs.config_id unique so a connection belongs to at most one site.",
  up,
};

registerComponentMigration("monitor.client", migration);

export default migration;
