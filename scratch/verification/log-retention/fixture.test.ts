// One-time verification against a disposable, explicitly addressed PostgreSQL.
// Never connects to workspace data. Not part of the permanent test suite.
import { beforeAll, afterAll, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { writeFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { LOG_RETENTION_VARIABLE, type LogRetentionPolicy } from "../../../shared/log-retention";
const f = vi.hoisted(() => ({ db: undefined as any, plugin: undefined as any, storage: undefined as any }));
vi.mock("../../../server/db", () => ({ db: { transaction: (fn: any) => f.db.transaction(fn) } }));
vi.mock("../../../server/storage/transaction-context", () => ({ getClient: () => f.db }));
vi.mock("../../../server/services/boot/migration-runner", () => ({ registerMigration: vi.fn() }));
vi.mock("../../../server/services/event-bus", () => ({ eventBus: { emit: vi.fn() }, EventType: { LOG: "log" } }));
vi.mock("../../../server/storage", () => ({ get storage() { return f.storage; } }));
vi.mock("../../../server/plugins/system/data-retention/registry", () => ({
  registerDataRetentionPlugin: (plugin: any) => { f.plugin = plugin; },
}));
import { createLogsStorage } from "../../../server/storage/system/logs";
import { up } from "../../../scripts/migrate/core/1232_log_entry_retention";

const pool = new Pool({
  host: "127.0.0.1", port: 5544, user: "runner", database: "postgres", ssl: false,
  options: "-c search_path=retention_fixture,pg_catalog -c timezone=America/Los_Angeles",
});
async function query(text: string, args: any[] = []) { return pool.query(text, args); }
const policy: LogRetentionPolicy = { rules: [
  { module: "fixture", operation: null, retentionDays: 1 },
  { module: null, operation: "delete", retentionDays: 1 },
  { module: "keep", operation: "always", retentionDays: null },
] };
async function setPolicy(value: unknown) {
  await query("INSERT INTO variables(name,value) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET value=excluded.value",
    [LOG_RETENTION_VARIABLE, JSON.stringify(value)]);
}
beforeAll(async () => {
  const identity = (await query("SELECT current_database() db, inet_server_port() port")).rows[0];
  expect(identity).toEqual({ db: "postgres", port: 5544 });
  await query("CREATE SCHEMA retention_fixture");
  await query(`CREATE TABLE variables(id text DEFAULT gen_random_uuid(),name text UNIQUE,value jsonb NOT NULL);
    CREATE TABLE plugin_configs(id text PRIMARY KEY,plugin_kind text,plugin_id text,enabled boolean,data jsonb,ordering integer);
    CREATE TABLE plugin_configs_cron(id text REFERENCES plugin_configs(id) ON DELETE CASCADE,schedule text);
    CREATE TABLE job_runs(id text,plugin_kind text,plugin_id text);
    INSERT INTO job_runs VALUES('history','cron','log-cleanup');
    CREATE TABLE winston_logs(id serial PRIMARY KEY,module varchar(100),operation varchar(100),timestamp timestamp);
    CREATE INDEX idx_winston_logs_module ON winston_logs(module);
    CREATE INDEX idx_winston_logs_operation ON winston_logs(operation);`);
  f.db = drizzle(pool);
  f.storage = { logs: createLogsStorage(), variables: {
    getByName: async (name: string) => (await query("SELECT * FROM variables WHERE name=$1", [name])).rows[0],
  } };
  await import("../../../server/plugins/system/data-retention/plugins/logEntries");
});
afterAll(async () => {
  await query("DROP SCHEMA retention_fixture CASCADE");
  await pool.end();
});
it("preserves exact/null/Keep always and non-UTC expiration with shared dry/live predicates", async () => {
  await setPolicy(policy);
  await query(`INSERT INTO winston_logs(module,operation,timestamp) VALUES
    ('fixture',null,'2026-11-01 03:59:59'),('fixture',null,'2026-11-01 04:00:00'),
    ('fixture','other','2020-01-01'),(null,'delete','2020-01-01'),
    ('keep','always','2020-01-01'),('fixture',null,null),('',null,'2020-01-01')`);
  const now = new Date("2026-11-02T12:00:00Z");
  const ids = await f.storage.logs.getRetentionCandidates(policy, now);
  expect(ids).toEqual([1, 4]);
  for (const id of ids) expect(await f.storage.logs.deleteExpiredEntry(id, policy, now)).toBe(true);
  expect((await query("SELECT id FROM winston_logs ORDER BY id")).rows.map(row => row.id)).toEqual([2,3,5,6,7]);
  // A policy changed after candidate selection must stop that stale batch.
  await setPolicy({ rules: [] });
  expect(await f.storage.logs.deleteExpiredEntry(2, policy, new Date("2026-12-01Z"))).toBe(false);
});
it("never mutates in test mode, refuses malformed persisted policy, and bounds/report live counts", async () => {
  await query("TRUNCATE winston_logs RESTART IDENTITY");
  await query("INSERT INTO winston_logs(module,operation,timestamp) SELECT 'fixture',null,'2020-01-01' FROM generate_series(1,507)");
  await setPolicy(policy);
  const dry = await f.plugin.cleanup("test", { ignored: "generic settings are not the policy" });
  expect(dry).toMatchObject({ count: 500, metadata: { hasMore: true, batchLimit: 500 } });
  expect(Number((await query("SELECT count(*) FROM winston_logs")).rows[0].count)).toBe(507);
  const live = await f.plugin.cleanup("live");
  expect(live).toMatchObject({ count: 500, metadata: { hasMore: true } });
  expect(Number((await query("SELECT count(*) FROM winston_logs")).rows[0].count)).toBe(7);
  expect(await f.storage.logs.deleteExpiredEntry(1, policy, new Date())).toBe(false);
  await setPolicy({ rules: [{ module: null, operation: null, retentionDays: 0 }] });
  await expect(f.plugin.cleanup("live")).rejects.toThrow();
  expect(Number((await query("SELECT count(*) FROM winston_logs")).rows[0].count)).toBe(7);
  await query("DELETE FROM variables WHERE name=$1", [LOG_RETENTION_VARIABLE]);
  expect(await f.plugin.cleanup("live")).toMatchObject({ count: 0 });
  await setPolicy(policy);
  const originalDelete = f.storage.logs.deleteExpiredEntry;
  let attempts = 0;
  f.storage.logs.deleteExpiredEntry = async (...args: any[]) => {
    if (++attempts > 1) throw new Error("Fixture deletion failure");
    return originalDelete(...args);
  };
  try {
    expect(await f.plugin.cleanup("live")).toMatchObject({ count: 1, error: "Fixture deletion failure" });
    expect(Number((await query("SELECT count(*) FROM winston_logs")).rows[0].count)).toBe(6);
  } finally { f.storage.logs.deleteExpiredEntry = originalDelete; }
});
it("translates effective legacy policy once, preserves disabled jobs, invalid schedules, duplicates and cron history", async () => {
  async function seed(enabled: boolean, policies: unknown[], schedule = "0 3 * * *") {
    await query("DELETE FROM variables; DELETE FROM plugin_configs");
    await query("INSERT INTO plugin_configs VALUES('legacy','cron','log-cleanup',$1,$2,0)", [enabled, JSON.stringify({ policies })]);
    await query("INSERT INTO plugin_configs_cron VALUES('legacy',$1)", [schedule]);
  }
  const old = { module: null, operation: "delete", retentionDays: 7, enabled: true };
  await seed(false, [old]);
  await up();
  expect((await f.storage.variables.getByName(LOG_RETENTION_VARIABLE)).value).toEqual({ rules: [{ ...policy.rules[1], retentionDays: null }] });
  expect((await query("SELECT * FROM plugin_configs")).rowCount).toBe(0);
  expect((await query("SELECT * FROM plugin_configs_cron")).rowCount).toBe(0);
  expect((await query("SELECT * FROM job_runs")).rowCount).toBe(1);
  await up();
  expect((await f.storage.variables.getByName(LOG_RETENTION_VARIABLE)).value.rules[0].retentionDays).toBeNull();
  await seed(true, [old, { ...old, retentionDays: 3 }, { ...old, enabled: false, retentionDays: 1 }]);
  await up();
  expect((await f.storage.variables.getByName(LOG_RETENTION_VARIABLE)).value).toEqual({ rules: [{ ...policy.rules[1], retentionDays: 3 }] });
  await seed(true, [old], "not a schedule");
  await up();
  expect((await f.storage.variables.getByName(LOG_RETENTION_VARIABLE)).value.rules[0].retentionDays).toBeNull();
  await seed(true, [old]);
  await setPolicy({ rules: [] });
  await up();
  expect((await f.storage.variables.getByName(LOG_RETENTION_VARIABLE)).value).toEqual({ rules: [] });
  await seed(true, [{ ...old, retentionDays: 0 }]);
  await expect(up()).rejects.toThrow("Cannot translate");
  expect((await query("SELECT * FROM plugin_configs")).rowCount).toBe(1);
  expect(await f.storage.variables.getByName(LOG_RETENTION_VARIABLE)).toBeUndefined();
});
it("measures bounded selection plans on 100,000 retained log entries", async () => {
  await query("TRUNCATE winston_logs");
  await query(`INSERT INTO winston_logs(module,operation,timestamp)
    SELECT 'module-'||(n%10),'op-'||(n%5),timestamp '2020-01-01' + n * interval '1 minute'
    FROM generate_series(1,100000) n; ANALYZE winston_logs`);
  const statement = `SELECT id FROM winston_logs WHERE module='module-1' AND operation='op-1'
    AND timestamp < ('2026-01-01Z'::timestamptz AT TIME ZONE current_setting('TimeZone'))
    ORDER BY timestamp,id LIMIT 501`;
  const before = (await query("EXPLAIN (ANALYZE,BUFFERS) " + statement)).rows.map(row => row["QUERY PLAN"]).join("\n");
  await query("CREATE INDEX idx_winston_logs_retention ON winston_logs(module,operation,timestamp,id)");
  const after = (await query("EXPLAIN (ANALYZE,BUFFERS) " + statement)).rows.map(row => row["QUERY PLAN"]).join("\n");
  writeFileSync("scratch/verification/log-retention/query-plans.txt", `BEFORE INDEX\n${before}\n\nAFTER INDEX\n${after}\n`);
});
