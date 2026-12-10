import { sql } from "drizzle-orm";
import { db } from "../../../server/db";
import { logger } from "../../../server/logger";
import { getMigrations, registerMigration, type Migration } from "../../../server/services/boot/migration-runner";
import { LOG_RETENTION_VARIABLE } from "../../../shared/log-retention";

/**
 * One-time bridge for BAO-lineage databases stamped 1228–1232 before merging
 * origin/main.
 *
 * Both branches used core versions 1228–1232 for different work:
 *   - 1228: main's bridge_bao_lineage (replays main 1121–1136) vs BAO's withholding flag
 *   - 1229: main's postal_template_body_html vs BAO's worker match tables
 *   - 1230: main's bao_note_delete_policy vs BAO's worker duplicate candidates
 *   - 1231: main's file_inline_trust vs BAO's worker match review
 *   - 1232: main's log_entry_retention vs BAO's worker identity foundation
 *   - 1233: main's log_retention_index
 *
 * Because the runner only runs versions strictly greater than the stored
 * `migrations_version` stamp, a BAO database stamped 1228 silently skipped
 * main's 1228 bridge, and a BAO database stamped 1232 silently skipped main's
 * 1228–1232.
 *
 * For each version in 1228–1233, this migration checks a concrete database
 * marker that the main migration leaves behind and replays that migration only
 * if its marker is missing. Main-lineage databases already satisfy every
 * marker, so this is a no-op there. Never replays BAO-only migrations.
 */

const SERVICE = "migration-1234";

async function exists(query: ReturnType<typeof sql>): Promise<boolean> {
  const result = await db.execute(query);
  const value = result.rows[0]?.exists;
  return value === true || value === "t";
}

async function needs1228(): Promise<boolean> {
  const hasProcesses = await exists(sql`
    SELECT EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'processes') AS exists`);
  const hasSemaphores = await exists(sql`
    SELECT EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'semaphores') AS exists`);
  const hasSessionVersion = await exists(sql`
    SELECT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'session_version') AS exists`);
  return !(hasProcesses && hasSemaphores && hasSessionVersion);
}

async function needs1229(): Promise<boolean> {
  const hasTable = await exists(sql`
    SELECT EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'letter_templates') AS exists`);
  if (!hasTable) return false;
  return exists(sql`
    SELECT EXISTS (
      SELECT 1 FROM letter_templates WHERE medium = 'postal' AND content ? 'body'
    ) AS exists`);
}

async function needs1230(): Promise<boolean> {
  const hasTable = await exists(sql`
    SELECT EXISTS (SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'sitespecific_bao_case_notes') AS exists`);
  if (!hasTable) return false;
  return exists(sql`
    SELECT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'sitespecific_bao_case_notes_note_id_fkey'
        AND confdeltype <> 'c'
    ) AS exists`);
}

async function needs1231(): Promise<boolean> {
  const hasTrusted = await exists(sql`
    SELECT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'files' AND column_name = 'trusted') AS exists`);
  const hasHash = await exists(sql`
    SELECT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'files' AND column_name = 'trusted_content_hash') AS exists`);
  return !(hasTrusted && hasHash);
}

async function needs1232(): Promise<boolean> {
  const hasPolicyVar = await exists(sql`
    SELECT EXISTS (SELECT 1 FROM variables WHERE name = ${LOG_RETENTION_VARIABLE}) AS exists`);
  const hasLegacyCron = await exists(sql`
    SELECT EXISTS (
      SELECT 1 FROM plugin_configs
      WHERE plugin_kind = 'cron' AND plugin_id = 'log-cleanup'
    ) AS exists`);
  return !hasPolicyVar || hasLegacyCron;
}

async function needs1233(): Promise<boolean> {
  const hasIndex = await exists(sql`
    SELECT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'winston_logs'
        AND indexname = 'idx_winston_logs_retention'
    ) AS exists`);
  return !hasIndex;
}

export async function up(): Promise<void> {
  const checks: Array<{ version: number; check: () => Promise<boolean> }> = [
    { version: 1228, check: needs1228 },
    { version: 1229, check: needs1229 },
    { version: 1230, check: needs1230 },
    { version: 1231, check: needs1231 },
    { version: 1232, check: needs1232 },
    { version: 1233, check: needs1233 },
  ];

  const byVersion = new Map(
    getMigrations()
      .filter((m) => !m.baseline)
      .map((m) => [m.version, m]),
  );

  const replayed: number[] = [];
  for (const { version, check } of checks) {
    if (!(await check())) continue;
    const target = byVersion.get(version);
    if (!target) {
      // Optional component coreMigration (e.g. 1228 or 1230 when sitespecific.bao
      // is absent from the build) — nothing registered to replay.
      logger.info(`Skipping missing bridge target ${version} (not registered in this build)`, { service: SERVICE });
      continue;
    }
    logger.info(`Replaying main migration ${target.version}_${target.name}`, { service: SERVICE });
    await target.up();
    replayed.push(version);
  }

  if (replayed.length === 0) {
    logger.info("All main 1228–1233 markers present; nothing to bridge", { service: SERVICE });
  } else {
    logger.info("Bridged missing main 1228–1233 migrations", { service: SERVICE, replayed });
  }
}

const migration: Migration = {
  version: 1234,
  name: "bridge_bao_main_1228_1233",
  description: "Replay any missing origin/main 1228–1233 migrations on BAO-lineage databases stamped 1228–1232",
  up,
};

registerMigration(migration);
export default migration;
