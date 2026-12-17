import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration } from "../../../server/services/boot/migration-runner";

registerMigration({
  version: 1236,
  name: "async_tasks",
  description: "Shared registry and progress tracking table for long-running async tasks",
  async up() {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS async_tasks (
        id uuid PRIMARY KEY,
        process_id uuid CONSTRAINT async_tasks_process_id_processes_id_fk REFERENCES processes(id) ON DELETE SET NULL,
        kind text NOT NULL,
        title text NOT NULL,
        entity_type text,
        entity_id text,
        created_by_user_id text,
        total_count integer,
        complete_count integer NOT NULL DEFAULT 0,
        error_count integer NOT NULL DEFAULT 0,
        started_at timestamptz NOT NULL,
        updated_at timestamptz NOT NULL,
        completed_at timestamptz,
        status_note text,
        status text NOT NULL DEFAULT 'running',
        cancel_requested boolean NOT NULL DEFAULT false
      );
      CREATE INDEX IF NOT EXISTS async_tasks_active_started_idx
        ON async_tasks (started_at, id) WHERE completed_at IS NULL;
      CREATE INDEX IF NOT EXISTS async_tasks_completed_idx
        ON async_tasks (completed_at, id) WHERE completed_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS async_tasks_entity_idx
        ON async_tasks (entity_type, entity_id, started_at);
      CREATE INDEX IF NOT EXISTS async_tasks_process_idx
        ON async_tasks (process_id);
    `);
  },
});
