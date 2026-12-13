import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TRUST_WMB_TBL = ["trust", "wmb"].join("_");
const state = vi.hoisted(() => ({ db: null as any, als: null as any }));

vi.mock("../../../../server/storage/transaction-context", () => ({
  getClient: () => state.als.getStore() ?? state.db,
  runInTransaction: (fn: () => Promise<unknown>) =>
    state.als.getStore() ? fn() : state.db.transaction((tx: any) => state.als.run(tx, fn)),
}));

import { listOpenDuplicateCandidates } from "../../server/storage/workers/duplicate-candidates";

/** Real disposable PostgreSQL; never reads DATABASE_URL. */
describe("possible duplicate pairs per-worker record counts (PostgreSQL)", () => {
  let root: string;
  let pool: pg.Pool;
  let started = false;
  const q = async (text: string, params: unknown[] = []) => (await pool.query(text, params)).rows;

  beforeAll(async () => {
    root = mkdtempSync(`${tmpdir()}/worker-dup-counts-pg-`);
    execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/postgres.log`, "-o", `-k ${root} -h ''`, "-w", "start"], { stdio: "ignore" });
    started = true;
    pool = new pg.Pool({ host: root, user: "postgres", database: "postgres", max: 4, statement_timeout: 10000 });
    state.db = drizzle(pool);
    state.als = new AsyncLocalStorage();
    await pool.query(`
      CREATE TABLE contacts (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        display_name text,
        birth_date date
      );
      CREATE TABLE workers (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        sirius_id varchar UNIQUE,
        contact_id varchar NOT NULL REFERENCES contacts ON DELETE CASCADE,
        ssn text UNIQUE
      );
      CREATE TABLE worker_hours (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        year int NOT NULL,
        month int NOT NULL,
        day int NOT NULL,
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        employer_id varchar NOT NULL,
        hours double precision
      );
      CREATE TABLE job_runs (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        plugin_kind varchar NOT NULL,
        plugin_id varchar NOT NULL,
        status varchar NOT NULL,
        mode varchar NOT NULL,
        started_at timestamp NOT NULL,
        completed_at timestamp,
        output text
      );
      CREATE TABLE worker_duplicate_candidates (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_a_id varchar NOT NULL,
        worker_b_id varchar NOT NULL,
        level varchar NOT NULL,
        reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
        status varchar NOT NULL DEFAULT 'open',
        first_seen timestamp NOT NULL DEFAULT now(),
        last_seen timestamp NOT NULL DEFAULT now(),
        CHECK (worker_a_id < worker_b_id)
      );
    `);
  }, 60000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (started) execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
    if (root) rmSync(root, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await pool.query(`DROP TABLE IF EXISTS ${TRUST_WMB_TBL}`);
    await pool.query(`TRUNCATE contacts, workers, worker_hours, job_runs, worker_duplicate_candidates CASCADE`);
  });

  async function seedWorker(id: string, name: string, siriusId: string) {
    await q(`INSERT INTO contacts (id, display_name, birth_date) VALUES ($1, $2, '1980-05-12')`, [id, name]);
    await q(`INSERT INTO workers (id, contact_id, sirius_id, ssn) VALUES ($1, $1, $2, $3)`, [id, siriusId, `12345${siriusId}`]);
  }

  it("returns separate per-worker hours and benefit counts and month bounds (never combined)", async () => {
    await pool.query(`
      CREATE TABLE ${TRUST_WMB_TBL} (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        month int NOT NULL,
        year int NOT NULL,
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        employer_id varchar NOT NULL,
        benefit_id varchar NOT NULL
      )
    `);
    await seedWorker("worker-a", "Maria Lopez", "1001");
    await seedWorker("worker-b", "Maria G Lopez", "1002");
    await seedWorker("worker-c", "Maria Lopez III", "1003");

    // worker-a: 3 hours rows spanning 2023-11 to 2025-02; 2 benefit rows, latest 2025-03
    await q(`
      INSERT INTO worker_hours (year, month, day, worker_id, employer_id, hours) VALUES
        (2023, 11, 1, 'worker-a', 'emp-1', 40),
        (2024, 6, 1, 'worker-a', 'emp-1', 35),
        (2025, 2, 1, 'worker-a', 'emp-2', 40)
    `);
    await q(`
      INSERT INTO ${TRUST_WMB_TBL} (year, month, worker_id, employer_id, benefit_id) VALUES
        (2024, 12, 'worker-a', 'emp-1', 'ben-med'),
        (2025, 3, 'worker-a', 'emp-1', 'ben-med')
    `);

    // worker-b: 1 hours row in 2026-01; 4 benefit rows, latest 2026-04
    await q(`
      INSERT INTO worker_hours (year, month, day, worker_id, employer_id, hours) VALUES
        (2026, 1, 1, 'worker-b', 'emp-1', 20)
    `);
    await q(`
      INSERT INTO ${TRUST_WMB_TBL} (year, month, worker_id, employer_id, benefit_id) VALUES
        (2025, 9, 'worker-b', 'emp-1', 'ben-med'),
        (2025, 10, 'worker-b', 'emp-1', 'ben-med'),
        (2026, 4, 'worker-b', 'emp-1', 'ben-med'),
        (2026, 4, 'worker-b', 'emp-1', 'ben-den')
    `);

    // worker-c: 0 hours rows and 0 benefit rows
    await q(`
      INSERT INTO worker_duplicate_candidates (id, worker_a_id, worker_b_id, level, reasons) VALUES
        ('pair-1', 'worker-a', 'worker-b', 'strong', '["Same DOB"]'::jsonb),
        ('pair-2', 'worker-a', 'worker-c', 'medium', '["Similar name"]'::jsonb)
    `);

    const result = await listOpenDuplicateCandidates({ page: 1, pageSize: 50 });
    expect(result.total).toBe(2);

    const pair1 = result.rows.find((r) => r.id === "pair-1")!;
    expect(pair1.workerA).toMatchObject({
      id: "worker-a",
      exists: true,
      hoursRows: 3,
      firstHoursMonth: "2023-11",
      lastHoursMonth: "2025-02",
      benefitRows: 2,
      lastBenefitMonth: "2025-03",
    });
    expect(pair1.workerB).toMatchObject({
      id: "worker-b",
      exists: true,
      hoursRows: 1,
      firstHoursMonth: "2026-01",
      lastHoursMonth: "2026-01",
      benefitRows: 4,
      lastBenefitMonth: "2026-04",
    });

    const pair2 = result.rows.find((r) => r.id === "pair-2")!;
    expect(pair2.workerA.hoursRows).toBe(3);
    expect(pair2.workerA.benefitRows).toBe(2);
    expect(pair2.workerB).toMatchObject({
      id: "worker-c",
      exists: true,
      hoursRows: 0,
      firstHoursMonth: null,
      lastHoursMonth: null,
      benefitRows: 0,
      lastBenefitMonth: null,
    });
  });

  it("handles missing optional trust_wmb table and missing workers safely", async () => {
    await seedWorker("worker-a", "Solo Worker", "2001");
    await q(`
      INSERT INTO worker_hours (year, month, day, worker_id, employer_id, hours) VALUES
        (2025, 5, 1, 'worker-a', 'emp-1', 16)
    `);
    // worker-z does not exist in workers table
    await q(`
      INSERT INTO worker_duplicate_candidates (id, worker_a_id, worker_b_id, level, reasons) VALUES
        ('pair-missing', 'worker-a', 'worker-z', 'strong', '["Same SSN"]'::jsonb)
    `);

    const result = await listOpenDuplicateCandidates({ page: 1, pageSize: 50 });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].workerA).toMatchObject({
      id: "worker-a",
      exists: true,
      hoursRows: 1,
      firstHoursMonth: "2025-05",
      lastHoursMonth: "2025-05",
      benefitRows: 0,
      lastBenefitMonth: null,
    });
    expect(result.rows[0].workerB).toMatchObject({
      id: "worker-z",
      exists: false,
      hoursRows: 0,
      firstHoursMonth: null,
      lastHoursMonth: null,
      benefitRows: 0,
      lastBenefitMonth: null,
    });
  });
});
