import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";

/**
 * Duplicate-worker matching (build spec Parts D3/E): the fund review queue
 * for upload rows held because they match a worker the employer does not
 * report. Created by the upload Verify step; the staff queue screen comes
 * later.
 *
 * Idempotent: every statement is IF NOT EXISTS.
 */
const migration: Migration = {
  version: 1237,
  name: "create_worker_match_review",
  description:
    "Create worker_match_review (upload rows held for fund review: wizard/row, employer, uploaded payload, matched candidate ids, open/resolved/withdrawn status, decision, resolved_by/at) with one open item per wizard row.",
  async up() {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worker_match_review (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        wizard_id varchar NOT NULL,
        row_index integer NOT NULL,
        employer_id varchar,
        payload jsonb NOT NULL,
        candidates jsonb NOT NULL,
        status varchar NOT NULL DEFAULT 'open',
        decision varchar,
        resolved_by varchar,
        resolved_at timestamp,
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT worker_match_review_wizard_id_wizards_id_fk
          FOREIGN KEY (wizard_id) REFERENCES wizards(id) ON DELETE CASCADE,
        CONSTRAINT worker_match_review_employer_id_employers_id_fk
          FOREIGN KEY (employer_id) REFERENCES employers(id) ON DELETE SET NULL,
        CONSTRAINT worker_match_review_resolved_by_users_id_fk
          FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS worker_match_review_open_row_uniq
        ON worker_match_review (wizard_id, row_index) WHERE status = 'open'
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS worker_match_review_status_created_idx
        ON worker_match_review (status, created_at)
    `);
  },
};

registerMigration(migration);
export default migration;
