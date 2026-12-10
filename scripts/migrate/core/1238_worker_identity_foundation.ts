import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration, type Migration } from "../../../server/services/boot/migration-runner";
import { SSN_DOCUMENT_FILE_TYPE, SYSTEM_WORKER_ID_TYPES } from "../../../shared/worker-identity";

/**
 * Worker identity foundation (duplicate-workers v2, sections 3, 4, 6, 7):
 *
 * - `worker_ids.data` for the facts carried by system id rows (alternate
 *   tax ID subtype, reporting employer/upload row).
 * - The four system worker ID types and the staff-only "SSN document" file
 *   type, seeded with fixed ids (never renamed or replaced when present).
 * - `contact_names` (aliases / preferred name), `worker_ssn_history` and
 *   `worker_identity_review`.
 * - Retires `worker_match_review` (v1 held rows): any rows are copied into
 *   `worker_identity_review` (scenario `new_worker`, the v1 candidates and
 *   decision kept under `provisional`), then the old table is dropped.
 *
 * Alias tokens join the duplicate-worker name index through the index
 * version bump (WORKER_MATCH_CONFIG.indexVersion); the sync cron re-indexes
 * in batches, so nothing is backfilled here.
 *
 * Idempotent: IF NOT EXISTS / ON CONFLICT DO NOTHING / guarded copy.
 */
const migration: Migration = {
  version: 1238,
  name: "worker_identity_foundation",
  description:
    "Add worker_ids.data; seed system worker ID types (Reported SSN (unconfirmed), Incorrectly reported SSN, Previous SSN, Alternate Tax ID) and the SSN document file type; create contact_names, worker_ssn_history and worker_identity_review; copy worker_match_review into worker_identity_review and drop it.",
  async up() {
    await db.execute(sql`ALTER TABLE worker_ids ADD COLUMN IF NOT EXISTS data jsonb`);

    for (const t of SYSTEM_WORKER_ID_TYPES) {
      await db.execute(sql`
        INSERT INTO options_worker_id_type (id, name, sirius_id, sequence, data)
        VALUES (${t.id}, ${t.name}, ${t.siriusId}, ${t.sequence},
                jsonb_build_object('system', true, 'systemKind', ${t.kind}::text, 'showOnLists', false))
        ON CONFLICT DO NOTHING
      `);
    }
    await db.execute(sql`
      INSERT INTO options_file_type (id, name, description, sirius_id, data)
      VALUES (${SSN_DOCUMENT_FILE_TYPE.id}, ${SSN_DOCUMENT_FILE_TYPE.name}, ${SSN_DOCUMENT_FILE_TYPE.description},
              ${SSN_DOCUMENT_FILE_TYPE.siriusId},
              jsonb_build_object('system', true, 'contextIds', jsonb_build_array('worker')))
      ON CONFLICT DO NOTHING
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS contact_names (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        contact_id varchar NOT NULL,
        given text,
        middle text,
        family text,
        kind varchar NOT NULL,
        source varchar,
        employer_id varchar,
        first_seen timestamp NOT NULL DEFAULT now(),
        last_seen timestamp NOT NULL DEFAULT now(),
        CONSTRAINT contact_names_contact_id_contacts_id_fk
          FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
        CONSTRAINT contact_names_employer_id_employers_id_fk
          FOREIGN KEY (employer_id) REFERENCES employers(id) ON DELETE SET NULL
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS contact_names_contact_id_idx ON contact_names (contact_id)`);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worker_ssn_history (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_id varchar NOT NULL,
        old_ssn text,
        new_ssn text,
        changed_by varchar,
        changed_at timestamp NOT NULL DEFAULT now(),
        employer_id varchar,
        document_file_id varchar,
        reason varchar NOT NULL,
        note text,
        checked_by varchar,
        checked_at timestamp,
        CONSTRAINT worker_ssn_history_worker_id_workers_id_fk
          FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE CASCADE,
        CONSTRAINT worker_ssn_history_changed_by_users_id_fk
          FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL,
        CONSTRAINT worker_ssn_history_employer_id_employers_id_fk
          FOREIGN KEY (employer_id) REFERENCES employers(id) ON DELETE SET NULL,
        CONSTRAINT worker_ssn_history_document_file_id_entity_files_id_fk
          FOREIGN KEY (document_file_id) REFERENCES entity_files(id) ON DELETE SET NULL,
        CONSTRAINT worker_ssn_history_checked_by_users_id_fk
          FOREIGN KEY (checked_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS worker_ssn_history_worker_idx ON worker_ssn_history (worker_id, changed_at)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS worker_ssn_history_changed_at_idx ON worker_ssn_history (changed_at)`);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS worker_identity_review (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        scenario varchar NOT NULL,
        wizard_id varchar,
        row_index integer,
        employer_id varchar,
        worker_id varchar,
        payload jsonb NOT NULL,
        provisional jsonb NOT NULL,
        status varchar NOT NULL DEFAULT 'open',
        employer_waiting boolean NOT NULL DEFAULT false,
        resolved_by varchar,
        resolved_at timestamp,
        note text,
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT worker_identity_review_wizard_id_wizards_id_fk
          FOREIGN KEY (wizard_id) REFERENCES wizards(id) ON DELETE CASCADE,
        CONSTRAINT worker_identity_review_employer_id_employers_id_fk
          FOREIGN KEY (employer_id) REFERENCES employers(id) ON DELETE SET NULL,
        CONSTRAINT worker_identity_review_worker_id_workers_id_fk
          FOREIGN KEY (worker_id) REFERENCES workers(id) ON DELETE SET NULL,
        CONSTRAINT worker_identity_review_resolved_by_users_id_fk
          FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS worker_identity_review_open_row_uniq
        ON worker_identity_review (wizard_id, row_index) WHERE status = 'open'
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS worker_identity_review_status_created_idx
        ON worker_identity_review (status, created_at)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS worker_identity_review_worker_idx ON worker_identity_review (worker_id)
    `);

    // Retire the v1 held-row queue: copy, then drop.
    const legacy = await db.execute(sql`SELECT to_regclass('public.worker_match_review') IS NOT NULL AS present`);
    if ((legacy.rows[0] as { present: boolean } | undefined)?.present) {
      await db.execute(sql`
        INSERT INTO worker_identity_review
          (id, scenario, wizard_id, row_index, employer_id, worker_id, payload, provisional,
           status, resolved_by, resolved_at, note, created_at)
        SELECT r.id, 'new_worker', r.wizard_id, r.row_index, r.employer_id, NULL, r.payload,
               jsonb_build_object('legacyHeldRow', true, 'candidates', r.candidates, 'decision', r.decision),
               CASE r.status WHEN 'open' THEN 'open' WHEN 'withdrawn' THEN 'withdrawn'
                             ELSE CASE WHEN r.decision = 'use_existing' THEN 'confirmed' ELSE 'changed' END END,
               r.resolved_by, r.resolved_at, 'Moved from the v1 held-row queue', r.created_at
        FROM worker_match_review r
        ON CONFLICT DO NOTHING
      `);
      await db.execute(sql`DROP TABLE worker_match_review`);
    }
  },
};

registerMigration(migration);
export default migration;
