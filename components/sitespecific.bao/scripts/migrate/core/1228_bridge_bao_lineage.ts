import { sql } from "drizzle-orm";
import { db } from "../../../../../server/db";
import { logger } from "../../../../../server/logger";
import { getMigrations, registerMigration, type Migration } from "../../../../../server/services/boot/migration-runner";

/**
 * One-time bridge for databases that grew up on the BAO branch.
 *
 * Main and BAO numbered core migrations differently before they were merged.
 * BAO databases are stamped up to 1227 but never ran main's 1121–1136 (BAO
 * used those numbers for its own, different work, which the merge moved to
 * 1137–1152). The runner only runs versions above the stored stamp, so
 * without this bridge a BAO database would silently skip main's 1121–1136.
 *
 * Detection: main's 1121–1136 leave markers behind (`processes`,
 * `semaphores`, `users.session_version`). Main-lineage databases have all
 * of them, so this is a no-op there. If any is missing, every main migration
 * in 1121–1136 is replayed in order. They are all idempotent, so a replay
 * interrupted part-way is safely retried on the next boot (the bridge is not
 * stamped until it finishes).
 *
 * BAO's own case-insensitive contacts email index (`contacts_email_lower_unique`,
 * BAO's former 1125) is dropped: main's 1124 installs the normalized index that
 * replaces it, and the drift gate would reject the extra index.
 *
 * Never replays BAO-only migrations; several of those are not re-runnable.
 */

const SERVICE = "migration-1228";
const FIRST = 1121;
const LAST = 1136;

async function exists(query: ReturnType<typeof sql>): Promise<boolean> {
  const result = await db.execute(query);
  const value = result.rows[0]?.exists;
  return value === true || value === "t";
}

async function up(): Promise<void> {
  const markers = {
    processes: await exists(sql`
      SELECT EXISTS (SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'processes') AS exists`),
    semaphores: await exists(sql`
      SELECT EXISTS (SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'semaphores') AS exists`),
    sessionVersion: await exists(sql`
      SELECT EXISTS (SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'session_version') AS exists`),
  };

  if (Object.values(markers).every(Boolean)) {
    logger.info("Main-lineage database; nothing to bridge", { service: SERVICE });
    return;
  }

  const replay = getMigrations()
    .filter((m) => !m.baseline && m.version >= FIRST && m.version <= LAST)
    .sort((a, b) => a.version - b.version);

  logger.info("BAO-lineage database; replaying main migrations", {
    service: SERVICE,
    markers,
    versions: replay.map((m) => m.version),
  });

  await db.execute(sql`DROP INDEX IF EXISTS contacts_email_lower_unique`);

  for (const migration of replay) {
    logger.info(`Replaying ${migration.version}_${migration.name}`, { service: SERVICE });
    await migration.up();
  }
}

const migration: Migration = {
  version: 1228,
  name: "bridge_bao_lineage",
  description: "Replay main's 1121–1136 on databases that grew up on the BAO branch",
  up,
};

registerMigration(migration);
export default migration;
