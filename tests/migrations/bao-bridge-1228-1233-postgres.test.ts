/**
 * Isolated PostgreSQL proof for Phase 2 core migration bridging (`1234_bridge_bao_main_1228_1233`):
 *
 * Proves that BOTH BAO-lineage upgrade states boot cleanly to a schema with
 * zero drift against the current core schema:
 *   1. A database stamped `1228` with BAO's withholding flag (before BAO 1229–1232)
 *   2. A database stamped `1232` with BAO's withholding flag AND BAO's 1229–1232 worker tables
 *
 * Uses a disposable local PostgreSQL cluster (`initdb` / `pg_ctl`). Never reads
 * or touches DATABASE_URL.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

function hasInitdb(): boolean {
  try {
    execFileSync("which", ["initdb"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!hasInitdb())("BAO → main 1228–1233 migration bridge on isolated PostgreSQL", () => {
  let root: string;
  let pgData: string;
  let port: number;
  let started = false;

  beforeAll(async () => {
    root = mkdtempSync(path.join(tmpdir(), "bao-bridge-1228-1233-"));
    pgData = path.join(root, "pgdata");
    port = await findFreePort();
    execFileSync("initdb", ["-D", pgData, "-A", "trust", "-U", "postgres", "--no-locale", "-E", "UTF8"], {
      stdio: "ignore",
    });
    execFileSync(
      "pg_ctl",
      ["-D", pgData, "-l", path.join(root, "pg.log"), "-o", `-p ${port} -k ${root} -c listen_addresses=127.0.0.1`, "start"],
      { stdio: "ignore" },
    );
    started = true;
    execFileSync("createdb", ["-h", "127.0.0.1", "-p", String(port), "-U", "postgres", "bao_1228"], { stdio: "ignore" });
    execFileSync("createdb", ["-h", "127.0.0.1", "-p", String(port), "-U", "postgres", "bao_1232"], { stdio: "ignore" });
  }, 60_000);

  afterAll(() => {
    if (started) {
      try {
        execFileSync("pg_ctl", ["-D", pgData, "-m", "immediate", "stop"], { stdio: "ignore" });
      } catch {
        // ignore stop errors on cleanup
      }
    }
    if (root) rmSync(root, { recursive: true, force: true });
  });

  function runScenario(dbName: "bao_1228" | "bao_1232") {
    const dbUrl = `postgresql://postgres@127.0.0.1:${port}/${dbName}?sslmode=disable`;
    const script = `
      import { sql } from "drizzle-orm";
      import { db, pool } from "./server/db";
      import { ensureEmptyDatabaseBootstrap } from "./server/services/boot/empty-db-bootstrap";
      import { runMigrations } from "./scripts/migrate";
      import { loadComponentCache } from "./server/services/component/cache";
      import { checkAggregateSchemaDrift } from "./server/services/boot/schema-drift-check";
      import { drainStorageSideEffects } from "./server/storage/drain-storage-side-effects";
      import baoWithholding1150 from "./components/sitespecific.bao/scripts/migrate/components/sitespecific.bao/1150_bao_monthly_withholding_flag";
      import bridge1234 from "./scripts/migrate/core/1234_bridge_bao_main_1228_1233";

      const scenario = ${JSON.stringify(dbName)};
      const stamp = scenario === "bao_1228" ? 1228 : 1232;

      // 1. Bootstrap a full core schema so we can rewind it to the exact BAO state.
      await ensureEmptyDatabaseBootstrap();

      // 2. Rewind origin/main 1121-1136 (1228 bridge markers) & 1229-1233.
      await db.execute(sql\`DROP TABLE IF EXISTS processes CASCADE\`);
      await db.execute(sql\`DROP TABLE IF EXISTS semaphores CASCADE\`);
      await db.execute(sql\`ALTER TABLE users DROP COLUMN IF EXISTS session_version\`);
      await db.execute(sql\`CREATE UNIQUE INDEX IF NOT EXISTS contacts_email_lower_unique ON contacts (lower(email))\`);

      // Legacy postal template row (marker for 1229)
      await db.execute(sql\`
        INSERT INTO letter_templates (id, name, medium, context_ids, content)
        VALUES ('legacy-postal', 'Legacy Postal', 'postal', ARRAY['worker'], '{"body":"<p>Legacy letter</p>"}'::jsonb)
        ON CONFLICT (id) DO UPDATE SET content = '{"body":"<p>Legacy letter</p>"}'::jsonb
      \`);

      // Rewind 1231 (file_inline_trust)
      await db.execute(sql\`ALTER TABLE files DROP COLUMN IF EXISTS trusted\`);
      await db.execute(sql\`ALTER TABLE files DROP COLUMN IF EXISTS trusted_content_hash\`);

      // Rewind 1232 (log_entry_retention)
      await db.execute(sql\`DELETE FROM variables WHERE name = 'log_entry_retention'\`);
      await db.execute(sql\`
        INSERT INTO plugin_configs (id, plugin_kind, plugin_id, enabled, ordering, data)
        VALUES ('legacy-log-cleanup', 'cron', 'log-cleanup', false, 0, '{"policies":[]}'::jsonb)
        ON CONFLICT (id) DO NOTHING
      \`);
      await db.execute(sql\`
        INSERT INTO plugin_configs_cron (id, schedule)
        VALUES ('legacy-log-cleanup', '0 3 * * *')
        ON CONFLICT (id) DO NOTHING
      \`);

      // Rewind 1233 (log_retention_index)
      await db.execute(sql\`DROP INDEX IF EXISTS idx_winston_logs_retention\`);

      // Native BAO monthly-hours wizard rows to test 1150 idempotency
      await db.execute(sql\`
        INSERT INTO wizards (id, type, status, data)
        VALUES
          ('bao-already-flagged', 'bao_monthly_hours', 'completed', '{"withholdingEnabled":true}'::jsonb),
          ('bao-unflagged', 'bao_monthly_hours', 'draft', '{}'::jsonb)
        ON CONFLICT (id) DO NOTHING
      \`);

      if (scenario === "bao_1228") {
        // Rewind BAO's 1229-1232 worker tables so 1235-1238 must create them fresh
        await db.execute(sql\`DROP TABLE IF EXISTS worker_identity_review CASCADE\`);
        await db.execute(sql\`DROP TABLE IF EXISTS worker_ssn_history CASCADE\`);
        await db.execute(sql\`DROP TABLE IF EXISTS contact_names CASCADE\`);
        await db.execute(sql\`DROP TABLE IF EXISTS worker_duplicate_candidates CASCADE\`);
        await db.execute(sql\`DROP TABLE IF EXISTS worker_not_duplicate CASCADE\`);
        await db.execute(sql\`DROP TABLE IF EXISTS worker_match_index_state CASCADE\`);
        await db.execute(sql\`DROP TABLE IF EXISTS worker_name_tokens CASCADE\`);
        await db.execute(sql\`DROP TABLE IF EXISTS worker_ssn_keys CASCADE\`);
        await db.execute(sql\`ALTER TABLE worker_ids DROP COLUMN IF EXISTS data\`);
      }

      // Stamp migrations_version to simulate bao-stg/bao-prd pre-merge stamp
      await db.execute(sql\`
        INSERT INTO variables (name, value)
        VALUES ('migrations_version', to_jsonb(\${stamp}::int))
        ON CONFLICT (name) DO UPDATE SET value = to_jsonb(\${stamp}::int)
      \`);

      // 3. Run the core migration runner + BAO component migration 1150
      const migResult = await runMigrations();
      await baoWithholding1150.up();

      // 4. Verify idempotency by running bridge 1234 a second time
      await bridge1234.up();

      // 5. Run the real startup schema drift check
      await loadComponentCache();
      const drift = await checkAggregateSchemaDrift();

      // 6. Inspect post-migration markers
      const versionRow = (await db.execute(sql\`SELECT value FROM variables WHERE name = 'migrations_version'\`)).rows[0];
      const postalRow = (await db.execute(sql\`SELECT content FROM letter_templates WHERE id = 'legacy-postal'\`)).rows[0];
      const retentionVar = (await db.execute(sql\`SELECT value FROM variables WHERE name = 'log_entry_retention'\`)).rows[0];
      const legacyCronCount = Number((await db.execute(sql\`SELECT count(*)::int AS c FROM plugin_configs WHERE plugin_kind = 'cron' AND plugin_id = 'log-cleanup'\`)).rows[0]?.c ?? 0);
      const legacyEmailIdx = Number((await db.execute(sql\`SELECT count(*)::int AS c FROM pg_indexes WHERE indexname = 'contacts_email_lower_unique'\`)).rows[0]?.c ?? 0);
      const unflaggedWizard = (await db.execute(sql\`SELECT data FROM wizards WHERE id = 'bao-unflagged'\`)).rows[0];

      console.log(JSON.stringify({
        errors: migResult.errors,
        failed: migResult.failed ?? null,
        storedVersion: Number(versionRow?.value),
        postalContent: postalRow?.content,
        hasRetentionVar: Boolean(retentionVar),
        legacyCronCount,
        legacyEmailIdx,
        unflaggedWithholding: (unflaggedWizard?.data as any)?.withholdingEnabled,
        coreHasDrift: drift.hasDrift,
        coreDriftSummary: drift.hasDrift ? {
          missingTables: drift.missingTables,
          extraTables: drift.extraTables,
          tableDiffs: drift.perTable,
        } : null,
      }));
      await drainStorageSideEffects();
      await pool.end();
    `;

    const res = spawnSync("npx", ["tsx", "--input-type=module", "-e", script], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: dbUrl,
        ALLOW_EMPTY_DB_BOOTSTRAP: "1",
        NODE_ENV: "test",
      },
      encoding: "utf8",
      timeout: 120_000,
    });

    if (res.status !== 0) {
      throw new Error(`Scenario ${dbName} failed (status ${res.status}):\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`);
    }
    const lastLine = res.stdout.trim().split("\n").filter((l) => l.startsWith("{")).pop();
    if (!lastLine) {
      throw new Error(`Scenario ${dbName} produced no JSON output:\n${res.stdout}\n${res.stderr}`);
    }
    return JSON.parse(lastLine);
  }

  it("upgrades a DB stamped 1228 (with BAO withholding flag) to zero core schema drift", () => {
    const out = runScenario("bao_1228");
    expect(out.errors).toEqual([]);
    expect(out.failed).toBeNull();
    expect(out.storedVersion).toBe(1238);
    expect(out.postalContent).toEqual({ bodyHtml: "<p>Legacy letter</p>" });
    expect(out.hasRetentionVar).toBe(true);
    expect(out.legacyCronCount).toBe(0);
    expect(out.legacyEmailIdx).toBe(0);
    expect(out.unflaggedWithholding).toBe(true);
    expect(out.coreHasDrift, JSON.stringify(out.coreDriftSummary, null, 2)).toBe(false);
  }, 120_000);

  it("upgrades a DB stamped 1232 (with BAO worker tables) to zero core schema drift", () => {
    const out = runScenario("bao_1232");
    expect(out.errors).toEqual([]);
    expect(out.failed).toBeNull();
    expect(out.storedVersion).toBe(1238);
    expect(out.postalContent).toEqual({ bodyHtml: "<p>Legacy letter</p>" });
    expect(out.hasRetentionVar).toBe(true);
    expect(out.legacyCronCount).toBe(0);
    expect(out.legacyEmailIdx).toBe(0);
    expect(out.unflaggedWithholding).toBe(true);
    expect(out.coreHasDrift, JSON.stringify(out.coreDriftSummary, null, 2)).toBe(false);
  }, 120_000);
});
