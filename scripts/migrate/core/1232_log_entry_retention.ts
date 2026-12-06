import { sql } from "drizzle-orm";
import { z } from "zod";
import { validate as validSchedule } from "node-cron";
import { db } from "../../../server/db";
import { registerMigration } from "../../../server/services/boot/migration-runner";
import { LOG_RETENTION_VARIABLE, logRetentionKey, logRetentionPolicySchema, type LogRetentionRule } from "../../../shared/log-retention";

const legacySettings = z.object({
  policies: z.array(z.object({
    module: z.string().max(100).nullable().default(null),
    operation: z.string().max(100).nullable().default(null),
    retentionDays: z.number().int().min(1).max(3650),
    enabled: z.boolean().default(false),
  })).default([]),
});

export async function up(): Promise<void> {
  await db.transaction(async tx => {
    // Serialize a repeated upgrade and refuse partial translation/retirement.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(1232, 1)`);
    const existing = await tx.execute(sql`SELECT id FROM variables WHERE name = ${LOG_RETENTION_VARIABLE}`);
    if (!existing.rows.length) {
      const jobs = await tx.execute(sql`
        SELECT p.enabled, p.data, c.schedule FROM plugin_configs p
        JOIN plugin_configs_cron c ON c.id = p.id
        WHERE p.plugin_kind = 'cron' AND p.plugin_id = 'log-cleanup'
        ORDER BY p.ordering, p.id FOR UPDATE OF p
      `);
      const rules = new Map<string, LogRetentionRule>();
      for (const job of jobs.rows) {
        // No enabled source-code defaults existed. A disabled malformed job is
        // safely retired; an enabled malformed job refuses the whole upgrade.
        const parsed = legacySettings.safeParse(job.data ?? {});
        if (!parsed.success) {
          if (job.enabled === true) throw new Error("Cannot translate invalid enabled Log Cleanup settings");
          continue;
        }
        for (const old of parsed.data.policies) {
          const key = logRetentionKey(old);
          const days = job.enabled === true && validSchedule(String(job.schedule)) && old.enabled ? old.retentionDays : null;
          const previous = rules.get(key)?.retentionDays;
          // Old execution ran every enabled rule; the union for duplicate exact
          // pairs is the shortest active period. Disabled rules grant no deletion.
          rules.set(key, { module: old.module, operation: old.operation,
            retentionDays: days === null ? previous ?? null : previous == null ? days : Math.min(days, previous) });
        }
      }
      const policy = logRetentionPolicySchema.parse({ rules: [...rules.values()] });
      await tx.execute(sql`
        INSERT INTO variables (name, value) VALUES (${LOG_RETENTION_VARIABLE}, ${JSON.stringify(policy)}::jsonb)
        ON CONFLICT (name) DO NOTHING
      `);
    }
    // Cron subsidiary rows cascade. job_runs have no config FK; keep all history.
    await tx.execute(sql`DELETE FROM plugin_configs WHERE plugin_kind = 'cron' AND plugin_id = 'log-cleanup'`);
  });
}

registerMigration({
  version: 1232,
  name: "log_entry_retention",
  description: "Translate effective Log Cleanup rules to exact System Log retention policies and retire the legacy cron",
  up,
});
