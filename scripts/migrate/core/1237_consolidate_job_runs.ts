import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { registerMigration } from "../../../server/services/boot/migration-runner";

/**
 * Consolidate long-running job tracking into `job_runs`:
 * 1. Extract cron scheduler watermark into `cron_schedule_state`.
 * 2. Extract one-off preflight/resume state into `oneoff_run_state`.
 * 3. Widen `job_runs` with generic tracking columns and naive timestamps on a
 *    single UTC-mapped basis (converting legacy DB-defaulted `started_at` once).
 * 4. Consolidate `cron-logs` and `async-tasks` data-retention configs into one
 *    30-day `job-runs` config.
 * 5. Drop `async_tasks` (its ephemeral rows are intentionally discarded).
 *
 * Each statement is idempotent so re-runs are safe without an outer transaction.
 */
registerMigration({
  version: 1237,
  name: "consolidate_job_runs",
  description:
    "Consolidate cron, one-off, and async job tracking into job_runs; extract cron_schedule_state and oneoff_run_state; drop async_tasks",
  async up() {
    // 1. Dedicated cron scheduler watermark table.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS cron_schedule_state (
        configuration_id varchar PRIMARY KEY
          CONSTRAINT cron_schedule_state_configuration_id_plugin_configs_id_fk
          REFERENCES plugin_configs(id) ON DELETE CASCADE,
        last_live_success_at timestamp NOT NULL,
        updated_at timestamp NOT NULL
      );
    `);

    // 2. Dedicated one-off preflight/resume state table.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS oneoff_run_state (
        run_id varchar PRIMARY KEY
          CONSTRAINT oneoff_run_state_run_id_job_runs_id_fk
          REFERENCES job_runs(id) ON DELETE CASCADE,
        configuration_id varchar
          CONSTRAINT oneoff_run_state_configuration_id_plugin_configs_id_fk
          REFERENCES plugin_configs(id) ON DELETE SET NULL,
        plugin_id text NOT NULL,
        operation varchar NOT NULL,
        input jsonb,
        progress jsonb,
        checkpoint jsonb,
        confirmation_hash text,
        confirmation_used_at timestamp
      );
      CREATE INDEX IF NOT EXISTS oneoff_run_state_plugin_op_idx
        ON oneoff_run_state (plugin_id, operation);
      CREATE INDEX IF NOT EXISTS oneoff_run_state_confirmation_idx
        ON oneoff_run_state (confirmation_hash);
    `);

    // 3. Widen job_runs with generic tracking columns.
    await db.execute(sql`
      ALTER TABLE job_runs
        ADD COLUMN IF NOT EXISTS process_id uuid
          CONSTRAINT job_runs_process_id_processes_id_fk
          REFERENCES processes(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS kind text,
        ADD COLUMN IF NOT EXISTS title text,
        ADD COLUMN IF NOT EXISTS entity_type text,
        ADD COLUMN IF NOT EXISTS entity_id text,
        ADD COLUMN IF NOT EXISTS status_note text,
        ADD COLUMN IF NOT EXISTS total_count integer,
        ADD COLUMN IF NOT EXISTS complete_count integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS error_count integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS updated_at timestamp;
    `);

    // 4. Backfill kind/title and convert legacy DB-defaulted started_at once
    //    (gated on updated_at IS NULL so re-running never double-shifts).
    await db.execute(sql`
      UPDATE job_runs
      SET
        kind = COALESCE(kind, NULLIF(COALESCE(plugin_kind, '') || '.' || COALESCE(plugin_id, ''), '.'), 'unknown'),
        title = COALESCE(title, plugin_id, 'Job Run'),
        status = CASE WHEN status = 'canceled' THEN 'cancelled' ELSE status END
      WHERE kind IS NULL OR title IS NULL OR status = 'canceled';
    `);

    await db.execute(sql`
      UPDATE job_runs
      SET
        started_at = (started_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'UTC',
        updated_at = COALESCE(
          completed_at,
          (started_at AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'UTC'
        )
      WHERE updated_at IS NULL;
    `);

    // 5. Finalize column constraints on job_runs.
    await db.execute(sql`
      ALTER TABLE job_runs
        ALTER COLUMN kind SET NOT NULL,
        ALTER COLUMN title SET NOT NULL,
        ALTER COLUMN updated_at SET NOT NULL,
        ALTER COLUMN started_at DROP DEFAULT,
        ALTER COLUMN status SET DEFAULT 'running',
        ALTER COLUMN plugin_kind DROP NOT NULL,
        ALTER COLUMN plugin_id DROP NOT NULL,
        ALTER COLUMN operation DROP NOT NULL,
        ALTER COLUMN operation DROP DEFAULT;
    `);

    // 6. Backfill cron_schedule_state from the now-UTC-aligned job_runs rows.
    await db.execute(sql`
      INSERT INTO cron_schedule_state (configuration_id, last_live_success_at, updated_at)
      SELECT
        configuration_id,
        MAX(started_at),
        MAX(COALESCE(completed_at, started_at))
      FROM job_runs
      WHERE plugin_kind = 'cron'
        AND operation = 'execute'
        AND status = 'success'
        AND mode = 'live'
        AND configuration_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM plugin_configs pc WHERE pc.id = job_runs.configuration_id)
      GROUP BY configuration_id
      ON CONFLICT (configuration_id) DO NOTHING;
    `);

    // 7. Backfill oneoff_run_state if legacy one-off columns are still on job_runs.
    await db.execute(sql`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'job_runs'
            AND column_name = 'input'
        ) THEN
          INSERT INTO oneoff_run_state (
            run_id,
            configuration_id,
            plugin_id,
            operation,
            input,
            progress,
            checkpoint,
            confirmation_hash,
            confirmation_used_at
          )
          SELECT
            id,
            configuration_id,
            COALESCE(plugin_id, 'unknown'),
            COALESCE(operation, 'execute'),
            input,
            progress,
            checkpoint,
            confirmation_hash,
            confirmation_used_at
          FROM job_runs
          WHERE plugin_kind = 'oneoff'
          ON CONFLICT (run_id) DO NOTHING;
        END IF;
      END $$;
    `);

    // 8. Drop retired one-off columns from job_runs.
    await db.execute(sql`
      ALTER TABLE job_runs
        DROP COLUMN IF EXISTS input,
        DROP COLUMN IF EXISTS progress,
        DROP COLUMN IF EXISTS checkpoint,
        DROP COLUMN IF EXISTS heartbeat_at,
        DROP COLUMN IF EXISTS confirmation_hash,
        DROP COLUMN IF EXISTS confirmation_used_at;
    `);

    // 9. Create generic tracking indexes on job_runs.
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS job_runs_active_started_idx
        ON job_runs (started_at, id) WHERE completed_at IS NULL;
      CREATE INDEX IF NOT EXISTS job_runs_completed_idx
        ON job_runs (completed_at, id) WHERE completed_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS job_runs_entity_idx
        ON job_runs (entity_type, entity_id, started_at);
      CREATE INDEX IF NOT EXISTS job_runs_process_idx
        ON job_runs (process_id);
    `);

    // 10. Consolidate data-retention plugin_configs (cron-logs + async-tasks -> job-runs @ 30 days).
    await db.execute(sql`
      UPDATE plugin_configs
      SET
        plugin_id = 'job-runs',
        name = CASE
          WHEN name IS NULL OR name = 'Cron Logs' THEN 'Job Runs'
          ELSE name
        END,
        data = CASE
          WHEN data IS NULL OR data = '{}'::jsonb THEN '{"retentionDays": 30}'::jsonb
          ELSE data
        END
      WHERE plugin_kind = 'data-retention'
        AND plugin_id = 'cron-logs'
        AND NOT EXISTS (
          SELECT 1
          FROM plugin_configs existing
          WHERE existing.plugin_kind = 'data-retention'
            AND existing.plugin_id = 'job-runs'
        );
    `);

    await db.execute(sql`
      DELETE FROM plugin_configs
      WHERE plugin_kind = 'data-retention'
        AND plugin_id IN ('async-tasks', 'cron-logs');
    `);

    // 11. Drop async_tasks table.
    await db.execute(sql`
      DROP TABLE IF EXISTS async_tasks;
    `);
  },
});
