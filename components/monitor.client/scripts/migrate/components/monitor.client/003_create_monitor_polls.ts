import { db } from "../../../../../../server/db";
import { sql } from "drizzle-orm";
import { registerComponentMigration, type Migration } from "../../../../../../server/services/boot/migration-runner";

/** Idempotent: the enable flow may already have created the table. */
async function up(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS monitor_polls (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      config_id varchar NOT NULL CONSTRAINT monitor_polls_config_id_plugin_configs_id_fk
        REFERENCES plugin_configs(id) ON DELETE CASCADE,
      "timestamp" timestamp NOT NULL,
      duration integer,
      status varchar NOT NULL,
      message varchar(500),
      metric numeric,
      data jsonb
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS monitor_polls_config_timestamp_idx ON monitor_polls (config_id, "timestamp")`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS monitor_polls_timestamp_idx ON monitor_polls ("timestamp")`);
}

const migration: Migration = {
  version: 3,
  name: "create_monitor_polls",
  description: "Create the monitor_polls table.",
  up,
};

registerComponentMigration("monitor.client", migration);

export default migration;
