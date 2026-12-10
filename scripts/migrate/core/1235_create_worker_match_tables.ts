import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";

/**
 * Duplicate-worker matching (build spec Part A): the candidate side tables,
 * the "not a duplicate" decisions table, and an index on contacts.birth_date
 * for the same-date-of-birth candidate block.
 *
 * The side tables start empty. They are filled by the batched, resumable
 * `worker_match_index_sync` cron (it indexes every worker with no
 * `worker_match_index_state` row, a few thousand per run), and kept current
 * afterwards by the worker/contact storage writes — not by triggers. Doing
 * the initial fill here would hold the boot for the whole worker table.
 *
 * Idempotent: every statement is IF NOT EXISTS.
 */
const migration: Migration = {
  version: 1235,
  name: "create_worker_match_tables",
  description:
    "Create worker_ssn_keys, worker_name_tokens and worker_match_index_state (duplicate-worker candidate side tables, cascade with the worker), worker_not_duplicate (ordered pair, unique, cascade with either worker, decided_by/at/note), and index contacts.birth_date.",
  async up() {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worker_ssn_keys (
        worker_id varchar NOT NULL,
        key varchar NOT NULL,
        CONSTRAINT worker_ssn_keys_worker_id_key_pk PRIMARY KEY (worker_id, key),
        CONSTRAINT worker_ssn_keys_worker_id_workers_id_fk
          FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE CASCADE
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS worker_ssn_keys_key_idx ON worker_ssn_keys (key)`);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worker_name_tokens (
        worker_id varchar NOT NULL,
        token varchar NOT NULL,
        CONSTRAINT worker_name_tokens_worker_id_token_pk PRIMARY KEY (worker_id, token),
        CONSTRAINT worker_name_tokens_worker_id_workers_id_fk
          FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE CASCADE
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS worker_name_tokens_token_idx ON worker_name_tokens (token)`);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worker_match_index_state (
        worker_id varchar PRIMARY KEY,
        version integer NOT NULL,
        CONSTRAINT worker_match_index_state_worker_id_workers_id_fk
          FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE CASCADE
      )
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worker_not_duplicate (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_a_id varchar NOT NULL,
        worker_b_id varchar NOT NULL,
        decided_by varchar,
        decided_at timestamp NOT NULL DEFAULT now(),
        note text,
        CONSTRAINT worker_not_duplicate_worker_a_id_workers_id_fk
          FOREIGN KEY (worker_a_id) REFERENCES workers(id) ON DELETE CASCADE,
        CONSTRAINT worker_not_duplicate_worker_b_id_workers_id_fk
          FOREIGN KEY (worker_b_id) REFERENCES workers(id) ON DELETE CASCADE,
        CONSTRAINT worker_not_duplicate_decided_by_users_id_fk
          FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
        CONSTRAINT worker_not_duplicate_pair_unique UNIQUE (worker_a_id, worker_b_id),
        CONSTRAINT worker_not_duplicate_ordered_check CHECK (worker_a_id < worker_b_id)
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS worker_not_duplicate_worker_b_idx ON worker_not_duplicate (worker_b_id)
    `);

    await db.execute(sql`CREATE INDEX IF NOT EXISTS contacts_birth_date_idx ON contacts (birth_date)`);
  },
};

registerMigration(migration);
export default migration;
