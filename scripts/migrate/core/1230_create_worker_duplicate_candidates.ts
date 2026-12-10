import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";

/**
 * Possible Duplicate Workers report (build spec Parts G/H): the table the
 * nightly `worker_duplicate_scan` cron upserts candidate pairs into.
 *
 * Worker ids have no foreign key on purpose: a merged or deleted worker's
 * closed pairs stay as review history instead of cascading away. Status and
 * level are plain varchars (validated by the writers); the pair is stored in
 * canonical order, like worker_not_duplicate.
 *
 * Starts empty; the first scan fills it. Idempotent (IF NOT EXISTS).
 */
const migration: Migration = {
  version: 1230,
  name: "create_worker_duplicate_candidates",
  description:
    "Create worker_duplicate_candidates (ordered unique worker pair, level, reasons, first/last seen, status open|merged|not_duplicate|worker_deleted, closed_at/by, merged_into_worker_id) for the nightly Possible Duplicate Workers scan.",
  async up() {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worker_duplicate_candidates (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_a_id varchar NOT NULL,
        worker_b_id varchar NOT NULL,
        level varchar NOT NULL,
        reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
        first_seen timestamp NOT NULL DEFAULT now(),
        last_seen timestamp NOT NULL DEFAULT now(),
        status varchar NOT NULL DEFAULT 'open',
        closed_at timestamp,
        closed_by varchar,
        merged_into_worker_id varchar,
        CONSTRAINT worker_duplicate_candidates_closed_by_users_id_fk
          FOREIGN KEY (closed_by) REFERENCES users(id) ON DELETE SET NULL,
        CONSTRAINT worker_duplicate_candidates_pair_unique UNIQUE (worker_a_id, worker_b_id),
        CONSTRAINT worker_duplicate_candidates_ordered_check CHECK (worker_a_id < worker_b_id)
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS worker_duplicate_candidates_worker_b_idx
        ON worker_duplicate_candidates (worker_b_id)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS worker_duplicate_candidates_status_idx
        ON worker_duplicate_candidates (status, level, first_seen)
    `);
  },
};

registerMigration(migration);
export default migration;
