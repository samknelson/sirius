import { db } from "../../../../../../server/db";
import { sql } from "drizzle-orm";
import { registerComponentMigration, type Migration } from "../../../../../../server/services/boot/migration-runner";

/** Idempotent: the enable flow may already have created the table. */
async function up(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS monitor_incidents (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id varchar NOT NULL CONSTRAINT monitor_incidents_site_id_monitor_sites_id_fk
        REFERENCES monitor_sites(id) ON DELETE CASCADE,
      config_id varchar CONSTRAINT monitor_incidents_config_id_plugin_configs_id_fk
        REFERENCES plugin_configs(id) ON DELETE SET NULL,
      start_poll_id varchar CONSTRAINT monitor_incidents_start_poll_id_monitor_polls_id_fk
        REFERENCES monitor_polls(id) ON DELETE SET NULL,
      end_poll_id varchar CONSTRAINT monitor_incidents_end_poll_id_monitor_polls_id_fk
        REFERENCES monitor_polls(id) ON DELETE SET NULL,
      start_date timestamp NOT NULL,
      end_date timestamp,
      status varchar NOT NULL,
      message varchar(500),
      active boolean NOT NULL DEFAULT true,
      data jsonb
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS monitor_incidents_site_start_idx ON monitor_incidents (site_id, start_date)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS monitor_incidents_config_idx ON monitor_incidents (config_id)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS monitor_incidents_start_poll_idx ON monitor_incidents (start_poll_id)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS monitor_incidents_end_poll_idx ON monitor_incidents (end_poll_id)`);
}

const migration: Migration = {
  version: 4,
  name: "create_monitor_incidents",
  description: "Create the monitor_incidents table.",
  up,
};

registerComponentMigration("monitor.client", migration);

export default migration;
