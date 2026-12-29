import { db } from "../../../../../../server/db";
import { sql } from "drizzle-orm";
import { registerComponentMigration, type Migration } from "../../../../../../server/services/boot/migration-runner";

/** Idempotent: the enable flow may already have created the tables. */
async function up(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS monitor_sites (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      sirius_id text CONSTRAINT monitor_sites_sirius_id_unique UNIQUE,
      enabled boolean NOT NULL DEFAULT true,
      data jsonb
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS monitor_site_wcs (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id varchar NOT NULL CONSTRAINT monitor_site_wcs_site_id_monitor_sites_id_fk
        REFERENCES monitor_sites(id) ON DELETE CASCADE,
      config_id varchar NOT NULL CONSTRAINT monitor_site_wcs_config_id_plugin_configs_id_fk
        REFERENCES plugin_configs(id) ON DELETE CASCADE,
      enabled boolean NOT NULL DEFAULT true,
      CONSTRAINT monitor_site_wcs_site_config_unique UNIQUE (site_id, config_id)
    )
  `);
}

const migration: Migration = {
  version: 1,
  name: "create_monitor_sites",
  description: "Create the monitor.client tables monitor_sites and monitor_site_wcs.",
  up,
};

registerComponentMigration("monitor.client", migration);

export default migration;
