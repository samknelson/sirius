import { db } from "../../../../../../server/db";
import { sql } from "drizzle-orm";
import { registerComponentMigration, type Migration } from "../../../../../../server/services/boot/migration-runner";

/** Idempotent: the enable flow may already have created the table. */
async function up(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS monitor_subscriptions (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id varchar NOT NULL CONSTRAINT monitor_subscriptions_site_id_monitor_sites_id_fk
        REFERENCES monitor_sites(id) ON DELETE CASCADE,
      contact_id varchar NOT NULL CONSTRAINT monitor_subscriptions_contact_id_contacts_id_fk
        REFERENCES contacts(id) ON DELETE CASCADE,
      media text[] NOT NULL,
      threshold varchar NOT NULL,
      heartbeat_frequency varchar NOT NULL,
      enabled boolean NOT NULL DEFAULT true,
      CONSTRAINT monitor_subscriptions_site_contact_unique UNIQUE (site_id, contact_id)
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS monitor_subscriptions_contact_idx ON monitor_subscriptions (contact_id)`);
}

const migration: Migration = {
  version: 5,
  name: "create_monitor_subscriptions",
  description: "Create the monitor_subscriptions table.",
  up,
};

registerComponentMigration("monitor.client", migration);

export default migration;
