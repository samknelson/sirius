import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

const context = vi.hoisted(() => ({ getClient: vi.fn() }));
vi.mock("../../../server/storage/transaction-context", async () => (await import("../../storage/fixtures/storage-mocks")).createTransactionContextMock({
  getClient: context.getClient, onAfterCommit: vi.fn(), runInTransaction: vi.fn(),
}));
vi.mock("../../../server/services/event-bus", () => ({ eventBus: {}, EventType: {} }));
import { getStorage } from "../../../server/storage/registry";
import { ledgerEntryStorage } from "../../../server/storage/ledger";

/** Call inside the opted-in suite; no application database or public fixtures. */
export function balanceHistoryFixture() {
  let root: string;
  let pool: pg.Pool;
  let started = false;
  const entries = getStorage(ledgerEntryStorage, { logging: false, cache: false });
  beforeAll(async () => {
    root = mkdtempSync(path.join(tmpdir(), "balance-history-pg-"));
    execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/log`, "-o", `-k ${root} -h ''`, "-w", "start"], { stdio: "ignore" });
    started = true;
    pool = new pg.Pool({
      host: root, user: "postgres", database: "postgres", statement_timeout: 3000,
      options: "-c search_path=ledger_balance_test",
    });
    context.getClient.mockReturnValue(drizzle(pool));
    await pool.query(`
      CREATE SCHEMA ledger_balance_test;
      CREATE TABLE ledger_ea(id text PRIMARY KEY, entity_type text, entity_id text, account_id text);
      CREATE TABLE ledger(id text PRIMARY KEY, ea_id text, amount numeric, date timestamp,
        statement_ymd date, charge_plugin text, reference_type text);
      INSERT INTO ledger_ea VALUES
        ('a','worker','worker','usd'), ('b','worker','worker','credit'),
        ('c','worker','worker','eur'), ('h','worker','worker','hours'),
        ('other','worker','someone-else','usd'), ('employer','employer','worker','usd');
    `);
  });
  afterAll(async () => {
    await pool?.end();
    if (started) execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
    if (root) rmSync(root, { recursive: true, force: true });
  });
  beforeEach(async () => { await pool.query("TRUNCATE ledger"); });
  async function post(ea: string, amounts: string[], chargePlugin = "fixture-contribution") {
    for (const [i, amount] of amounts.entries()) {
      await pool.query(`INSERT INTO ledger VALUES ($1,$2,$3,'2026-01-01','2026-01-01',$4,null)`,
        [`${ea}-${i}`, ea, amount, chargePlugin]);
    }
  }
  return { entries, post, getClient: context.getClient };
}
