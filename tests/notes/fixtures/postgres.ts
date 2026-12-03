import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";

const database = vi.hoisted(() => ({ transaction: vi.fn(), execute: vi.fn() }));
vi.mock("../../../server/db", () => ({ db: database, pool: {} }));
vi.mock("../../../server/storage/db", () => ({ db: database, pool: {} }));
vi.mock("../../../server/logger", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
export let pool: pg.Pool;

/** Private cluster and schema: never opens the application's database. */
export function installNotePgFixture(): void {
  let root: string | undefined;
  let started = false;
  beforeAll(async () => {
    root = mkdtempSync(path.join(tmpdir(), "note-delete-pg-"));
    execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/log`, "-o", `-k ${root} -h ''`, "-w", "start"], { stdio: "ignore" });
    started = true;
    pool = new pg.Pool({
      host: root, user: "postgres", database: "postgres",
      options: "-c search_path=notes_test", statement_timeout: 5000,
    });
    const client = drizzle(pool);
    database.transaction.mockImplementation(client.transaction.bind(client));
    database.execute.mockImplementation(client.execute.bind(client));
    await pool.query(`
      CREATE SCHEMA notes_test;
      CREATE TABLE entity_notes(
        id varchar PRIMARY KEY, context_id varchar NOT NULL, entity_id varchar NOT NULL,
        type_id varchar NOT NULL, subject text NOT NULL, body text, data jsonb,
        timestamp timestamp NOT NULL DEFAULT now(), user_id varchar
      );
      CREATE TABLE protected_records(id text PRIMARY KEY);
      CREATE TABLE note_links(
        id text PRIMARY KEY, record_id text REFERENCES protected_records(id),
        note_id varchar REFERENCES entity_notes(id) ON DELETE CASCADE
      );
    `);
  }, 20000);
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE entity_notes, protected_records CASCADE;
      INSERT INTO entity_notes(id, context_id, entity_id, type_id, subject)
        VALUES ('note', 'worker', 'worker', 'type', 'Subject');
      INSERT INTO protected_records VALUES ('record');
    `);
  });
  afterAll(async () => {
    await pool?.end();
    if (started) execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
    if (root) rmSync(root, { recursive: true, force: true });
  });
}

export async function waitForBlockedQuery(fragment: string): Promise<void> {
  for (let attempt = 0; attempt < 150; attempt++) {
    const result = await pool.query(
      "SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE $1",
      [`%${fragment}%`],
    );
    if (result.rowCount) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error(`No blocked query observed for ${fragment}`);
}
