import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null as any, als: null as any, afterCommit: [] as Array<() => void>, chargeRuns: 0 }));
vi.mock("../../../../server/storage/transaction-context", () => ({
  getClient: () => state.als.getStore() ?? state.db,
  runInTransaction: (fn: () => Promise<unknown>) => state.als.getStore() ? fn()
    : state.db.transaction((tx: any) => state.als.run(tx, fn)),
  onAfterCommit: (fn: () => void) => { state.afterCommit.push(fn); },
}));
vi.mock("../../server/storage", () => ({ storage: {} }));
vi.mock("../../../../server/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  storageLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("../../../../server/services/event-bus", () => ({
  eventBus: { emit: vi.fn(async () => undefined) },
  EventType: { ENTITY_NOTE_SAVE_AFTER: "entity.note.save.after", WORKER_EMPLOYMENT_SAVED: "worker.employment.saved" },
}));
vi.mock("../../../../server/plugins/ledger/charge/registry", () => ({
  getEnabledChargePluginsByTrigger: async () => { state.chargeRuns += 1; return []; },
  getAllEnabledChargePlugins: () => [],
}));
const rescan = vi.hoisted(() => ({ enqueued: [] as Array<{ workerId: string; months: unknown[] }> }));
vi.mock("../../../trust.benefits.scan/server/services/wmb-auto-rescan", () => ({
  affectedMonthsForHours: async (m: unknown) => [m],
  enqueueWorkerMonths: async (workerId: string, months: unknown[]) => { rescan.enqueued.push({ workerId, months }); },
}));

import { sql } from "drizzle-orm";
import { previewUploadHoursMove, runUploadHoursMove } from "../../server/storage/move-upload-hours";
import type { UploadHoursMoveRequest } from "../../../worker.merge/shared/worker-merge";

/** Real disposable PostgreSQL; never reads DATABASE_URL. */
describe("moving one upload row's hours between workers against PostgreSQL", () => {
  let root: string;
  let pool: pg.Pool;
  let started = false;
  const q = async (text: string, params: unknown[] = []) => (await pool.query(text, params)).rows;

  beforeAll(async () => {
    root = mkdtempSync(`${tmpdir()}/upload-hours-move-pg-`);
    execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/postgres.log`,
      "-o", `-k ${root} -h ''`, "-w", "start"], { stdio: "ignore" });
    started = true;
    pool = new pg.Pool({ host: root, user: "postgres", database: "postgres", max: 4, statement_timeout: 10000 });
    state.db = drizzle(pool);
    state.als = new AsyncLocalStorage();
    await pool.query(`
      CREATE TABLE contacts (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), given text, family text,
        display_name text, email text, birth_date date);
      CREATE TABLE workers (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), sirius_id varchar UNIQUE,
        contact_id varchar NOT NULL REFERENCES contacts ON DELETE CASCADE, ssn text UNIQUE, data jsonb);
      CREATE TABLE employers (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), name text);
      CREATE TABLE worker_hours (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), year int, month int, day int,
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE, employer_id varchar NOT NULL,
        employment_status_id varchar, hours double precision, home boolean, job_title text,
        UNIQUE (worker_id, employer_id, year, month, day));
      CREATE TABLE users (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), email varchar, first_name varchar, last_name varchar);
      CREATE TABLE options_note_type (id varchar PRIMARY KEY, name text, data jsonb);
      INSERT INTO options_note_type VALUES ('nt', 'Comment', '{"contextIds":["worker"]}');
      CREATE TABLE entity_notes (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), context_id varchar, entity_id varchar,
        type_id varchar REFERENCES options_note_type, subject text, body text, data jsonb, user_id varchar);
      CREATE TABLE winston_logs (id serial PRIMARY KEY, level text, source text, module text, operation text,
        entity_id varchar, host_entity_id varchar, message text, description text, user_id varchar,
        user_email varchar, ip_address varchar, meta jsonb);
      CREATE TABLE ledger_accounts (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), name text);
      CREATE TABLE ledger_ea (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), account_id varchar REFERENCES ledger_accounts,
        entity_type varchar, entity_id varchar);
      CREATE TABLE ledger (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), ea_id varchar REFERENCES ledger_ea,
        amount numeric(10,2), charge_plugin varchar, reference_type varchar, reference_id varchar);
      CREATE TABLE wizards (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), type varchar, status varchar,
        entity_id varchar, data jsonb);
      CREATE TABLE sitespecific_bao_withholding_allocations (id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        wizard_id varchar NOT NULL, employer_id varchar NOT NULL, year int, month int,
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE, worker_ea_id varchar NOT NULL,
        amount numeric(10,2) NOT NULL, consumed_by_payment_id varchar, data jsonb, UNIQUE (wizard_id, worker_id));
    `);
  }, 60000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (started) execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
    if (root) rmSync(root, { recursive: true, force: true });
  });

  let a: string, b: string, employer: string, wizardId: string, employerEa: string, withholdingAccount: string;
  const uploadRows = [
    { ssn: "111-22-3333", firstName: "Ana", lastName: "Diaz", numberOfHours: "60", employmentStatus: "FMLA" },
    { ssn: "999-88-7777", firstName: "Bo", lastName: "Lee", numberOfHours: "100", employmentStatus: "Active" },
  ];
  const loadUploadRows = async () => uploadRows;

  beforeEach(async () => {
    state.afterCommit = [];
    state.chargeRuns = 0;
    rescan.enqueued = [];
    await pool.query(`TRUNCATE contacts, workers, employers, worker_hours, users, entity_notes, winston_logs,
      ledger_accounts, ledger_ea, ledger, wizards, sitespecific_bao_withholding_allocations CASCADE`);
    const [{ id: ca }] = await q(`INSERT INTO contacts (given, family, display_name) VALUES ('Ana','Diaz','Ana Diaz') RETURNING id`);
    const [{ id: cb }] = await q(`INSERT INTO contacts (given, family, display_name) VALUES ('Ana','Dias','Ana Dias') RETURNING id`);
    [{ id: a }] = await q(`INSERT INTO workers (sirius_id, contact_id, ssn) VALUES ('100', $1, '111223333') RETURNING id`, [ca]);
    [{ id: b }] = await q(`INSERT INTO workers (sirius_id, contact_id, ssn) VALUES ('200', $1, '444556666') RETURNING id`, [cb]);
    [{ id: employer }] = await q(`INSERT INTO employers (name) VALUES ('Acme') RETURNING id`);
    const [{ id: acct }] = await q(`INSERT INTO ledger_accounts (name) VALUES ('Contributions') RETURNING id`);
    [{ id: withholdingAccount }] = await q(`INSERT INTO ledger_accounts (name) VALUES ('Withholding') RETURNING id`);
    [{ id: employerEa }] = await q(`INSERT INTO ledger_ea (account_id, entity_type, entity_id) VALUES ($1,'employer',$2) RETURNING id`, [acct, employer]);
    [{ id: wizardId }] = await q(`INSERT INTO wizards (type, status, entity_id, data) VALUES ('bao_monthly_hours','completed',$1,$2) RETURNING id`, [employer, {
      launchArguments: { year: 2026, month: 3 },
      processResults: { completedAt: "2026-04-02T10:00:00Z", rowResults: [
        { rowIndex: 0, status: "success", message: "Created worker" },
        { rowIndex: 1, status: "success", message: "Updated worker" },
      ] },
    }]);
  });

  /** The FMLA split the upload wrote for row 1 (60 reported, topped up to 120). */
  const seedRowHours = async () => {
    const [{ id: d1 }] = await q(`INSERT INTO worker_hours (worker_id, employer_id, year, month, day, hours) VALUES ($1,$2,2026,3,1,60) RETURNING id`, [a, employer]);
    const [{ id: d15 }] = await q(`INSERT INTO worker_hours (worker_id, employer_id, year, month, day, hours) VALUES ($1,$2,2026,3,15,60) RETURNING id`, [a, employer]);
    // Employer billing posted for the hours: stays exactly as posted.
    await q(`INSERT INTO ledger (ea_id, amount, charge_plugin, reference_type, reference_id) VALUES ($1, 300, 'bao-hourly', 'hour', $2)`, [employerEa, d1]);
    return [d1, d15];
  };
  const ledgerSnapshot = () => q(`SELECT count(*)::int AS n, sum(amount)::text AS s FROM ledger`);
  const request = (to: UploadHoursMoveRequest["to"] = { workerId: b }): UploadHoursMoveRequest =>
    ({ wizardId, rowIndex: 0, fromWorkerId: a, to });

  it("moves the row's hours (incl. FMLA top-up) to another worker; both survive and the ledger is untouched", async () => {
    const [d1, d15] = await seedRowHours();
    const [{ id: wea }] = await q(`INSERT INTO ledger_ea (account_id, entity_type, entity_id) VALUES ($1,'worker',$2) RETURNING id`, [withholdingAccount, a]);
    await q(`INSERT INTO sitespecific_bao_withholding_allocations (wizard_id, employer_id, year, month, worker_id, worker_ea_id, amount)
      VALUES ($1,$2,2026,3,$3,$4,25)`, [wizardId, employer, a, wea]);
    const before = await ledgerSnapshot();

    const preview = await previewUploadHoursMove(request(), { loadUploadRows });
    expect(preview.canMove).toBe(true);
    expect(preview.rows.map((r) => [r.day, r.hours, r.fmlaTopUp])).toEqual([[1, 60, false], [15, 60, true]]);
    expect(preview.totalHours).toBe(120);
    expect(preview.charges).toHaveLength(1);
    expect(preview.charges[0].kind).toBe("employer");
    expect(preview.withholding?.moves).toBe(true);
    expect(preview.balancesMatch).toBe(true);
    expect(preview.balancesBefore.find((x) => x.eaId === employerEa)?.balance).toBe("300.00");

    const result = await runUploadHoursMove(request(), { actorUserId: null, note: "Wrong person", expectedFingerprint: preview.fingerprint, loadUploadRows });
    expect(result.ledger.unchanged).toBe(true);
    expect(result.movedHoursIds.sort()).toEqual([d1, d15].sort());
    expect(result.withholdingMoved).toBe(true);
    expect(await ledgerSnapshot()).toEqual(before);
    expect(state.chargeRuns).toBe(0);

    expect(await q(`SELECT count(*)::int AS n FROM workers WHERE id IN ($1,$2)`, [a, b])).toEqual([{ n: 2 }]);
    expect(await q(`SELECT worker_id, day FROM worker_hours ORDER BY day`)).toEqual([{ worker_id: b, day: 1 }, { worker_id: b, day: 15 }]);
    const [alloc] = await q(`SELECT worker_id, worker_ea_id FROM sitespecific_bao_withholding_allocations`);
    expect(alloc.worker_id).toBe(b);
    const [ea] = await q(`SELECT account_id, entity_id FROM ledger_ea WHERE id = $1`, [alloc.worker_ea_id]);
    expect(ea).toEqual({ account_id: withholdingAccount, entity_id: b });

    const notes = await q(`SELECT entity_id, body FROM entity_notes ORDER BY entity_id`);
    expect(notes.map((n) => n.entity_id).sort()).toEqual([a, b].sort());
    expect(notes.every((n) => n.body.includes("Reason: Wrong person"))).toBe(true);
    expect(await q(`SELECT count(*)::int AS n FROM winston_logs WHERE operation = 'move-upload-hours'`)).toEqual([{ n: 2 }]);

    state.afterCommit.forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 0));
    expect(rescan.enqueued.map((e) => e.workerId).sort()).toEqual([a, b].sort());
    expect(rescan.enqueued[0].months).toEqual([{ year: 2026, month: 3 }]);
  });

  it("blocks when the destination already has hours for that employer and month, naming the month", async () => {
    await seedRowHours();
    await q(`INSERT INTO worker_hours (worker_id, employer_id, year, month, day, hours) VALUES ($1,$2,2026,3,1,40)`, [b, employer]);
    const preview = await previewUploadHoursMove(request(), { loadUploadRows });
    expect(preview.canMove).toBe(false);
    expect(preview.blocks.find((x) => x.code === "collision")?.message).toContain("3/2026");
    await expect(runUploadHoursMove(request(), { actorUserId: null, note: "x", loadUploadRows })).rejects.toThrow(/3\/2026/);
    expect(await q(`SELECT count(*)::int AS n FROM worker_hours WHERE worker_id = $1`, [a])).toEqual([{ n: 2 }]);
    expect(await q(`SELECT count(*)::int AS n FROM entity_notes`)).toEqual([{ n: 0 }]);
  });

  it("creates the destination worker in the same transaction", async () => {
    await seedRowHours();
    const before = await ledgerSnapshot();
    // Writes through the move's own transaction, like worker storage does.
    const createWorker = async (name: { given: string | null; family: string | null; displayName: string }) => {
      const tx = state.als.getStore();
      const [c] = (await tx.execute(sql`INSERT INTO contacts (given, family, display_name)
        VALUES (${name.given}, ${name.family}, ${name.displayName}) RETURNING id`)).rows;
      const [w] = (await tx.execute(sql`INSERT INTO workers (contact_id) VALUES (${c.id}) RETURNING id`)).rows;
      return { id: w.id as string };
    };
    const to = { newWorker: { given: "Ana", family: "Diaz-Ruiz" } };
    const preview = await previewUploadHoursMove(request(to), { loadUploadRows });
    expect(preview.to.created).toBe(true);
    const result = await runUploadHoursMove(request(to), { actorUserId: null, note: "Different Ana", expectedFingerprint: preview.fingerprint, loadUploadRows, createWorker });
    expect(result.toWorkerCreated).toBe(true);
    expect(result.toName).toBe("Ana Diaz-Ruiz");
    expect(await q(`SELECT count(*)::int AS n FROM worker_hours WHERE worker_id = $1`, [result.toWorkerId])).toEqual([{ n: 2 }]);
    expect(await ledgerSnapshot()).toEqual(before);
  });

  it("refuses worker-dependent charges and consumed withholding", async () => {
    const [d1] = await seedRowHours();
    const [{ id: wea }] = await q(`INSERT INTO ledger_ea (account_id, entity_type, entity_id) VALUES ($1,'worker',$2) RETURNING id`, [withholdingAccount, a]);
    await q(`INSERT INTO ledger (ea_id, amount, charge_plugin, reference_type, reference_id) VALUES ($1, 80, 'sitespecific-bao-echp', 'hour', $2)`, [employerEa, d1]);
    await q(`INSERT INTO sitespecific_bao_withholding_allocations (wizard_id, employer_id, year, month, worker_id, worker_ea_id, amount, consumed_by_payment_id)
      VALUES ($1,$2,2026,3,$3,$4,25,'pay-1')`, [wizardId, employer, a, wea]);
    const preview = await previewUploadHoursMove(request(), { loadUploadRows });
    expect(preview.canMove).toBe(false);
    expect(preview.charges.find((c) => c.chargePlugin === "sitespecific-bao-echp")?.kind).toBe("worker-dependent");
    expect(preview.blocks.map((x) => x.code).sort()).toEqual(["withholding-consumed", "worker-dependent-charge"]);
    await expect(runUploadHoursMove(request(), { actorUserId: null, note: "x", loadUploadRows })).rejects.toThrow(/consumed by a payment/);
  });

  const unchanged = async (before: unknown) => {
    expect(await q(`SELECT count(*)::int AS n FROM worker_hours WHERE worker_id = $1`, [a])).toEqual([{ n: 2 }]);
    expect(await q(`SELECT count(*)::int AS n FROM entity_notes`)).toEqual([{ n: 0 }]);
    expect(await ledgerSnapshot()).toEqual(before);
  };

  it("refuses when another row was assigned to the same worker in Verify Workers while this row matched by SSN", async () => {
    await seedRowHours();
    const before = await ledgerSnapshot();
    // Row 2 (a different SSN) was explicitly assigned to worker A, so both
    // rows wrote A's single month of hours; row 1 matched A's own SSN.
    await q(`UPDATE wizards SET data = data || $2::jsonb WHERE id = $1`, [wizardId, {
      verifyNewWorkers: { version: 3, mode: "post_and_flag", checkedRows: 2, workMonthYmd: null, completedAt: "2026-04-01T00:00:00Z",
        rows: [{ rowIndex: 1, rowKey: "k1", ssnMasked: "***-**-7777", firstName: "Bo", lastName: "Lee",
          dateOfBirth: null, scenario: "new_worker", flagged: true, level: "strong", openReview: true, reviewReason: null,
          stops: false, stopReason: null, candidateIds: [a], reportedWorkerIds: [],
          provisional: { action: "create", workerId: null, recordAlias: false, recordSystemId: null, replaceSsn: false, createWithoutSsn: false },
          impact: { hours: 0, billed: null, statusName: null, workerDependentCharges: [], benefitMonthYmd: null } }] },
      newWorkerDecisions: { "1": { kind: "attach", scenario: "new_worker", openReview: false, reviewReason: null, byStaff: true,
        result: { action: "attach", workerId: a, recordAlias: true, recordSystemId: null, replaceSsn: false, createWithoutSsn: false },
        rowKey: "k1", decidedBy: null, decidedAt: "2026-04-01T00:00:00Z" } },
    }]);
    const sameHours = [uploadRows[0], { ...uploadRows[1], numberOfHours: "60" }];
    await expect(previewUploadHoursMove(request(), { loadUploadRows: async () => sameHours })).rejects.toThrow(/Row 2 of this upload was also posted/);
    await expect(runUploadHoursMove(request(), { actorUserId: null, note: "x", loadUploadRows: async () => sameHours }))
      .rejects.toThrow(/Row 2 of this upload was also posted/);
    // And the reverse: moving the explicitly assigned row while row 1
    // resolved to the same worker through the ordinary SSN match.
    await expect(previewUploadHoursMove({ ...request(), rowIndex: 1 }, { loadUploadRows: async () => sameHours }))
      .rejects.toThrow(/Row 1 of this upload was also posted/);
    await unchanged(before);
  });

  it("does not accept another worker identifier as proof of the row's SSN", async () => {
    await seedRowHours();
    const before = await ledgerSnapshot();
    await q(`CREATE TABLE IF NOT EXISTS worker_ids (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), worker_id varchar, type_id varchar, value text)`);
    try {
      // A's canonical SSN differs from the row; an unrelated identifier on A
      // happens to carry the uploaded digits.
      await q(`UPDATE workers SET ssn = '123456789' WHERE id = $1`, [a]);
      await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, 'badge', '111-22-3333')`, [a]);
      await expect(previewUploadHoursMove(request(), { loadUploadRows })).rejects.toThrow(/was not posted to/);
      await expect(runUploadHoursMove(request(), { actorUserId: null, note: "x", loadUploadRows })).rejects.toThrow(/was not posted to/);
      await unchanged(before);
    } finally {
      await q(`DROP TABLE worker_ids`);
    }
  });

  it("refuses when the row's hours cannot be attributed to it alone, or changed since the preview", async () => {
    await seedRowHours();
    const dupRows = [uploadRows[0], { ...uploadRows[1], ssn: "111223333" }];
    await expect(previewUploadHoursMove(request(), { loadUploadRows: async () => dupRows })).rejects.toThrow(/same SSN appears on row 2/);

    const preview = await previewUploadHoursMove(request(), { loadUploadRows });
    await q(`UPDATE worker_hours SET hours = 61 WHERE day = 15`);
    await expect(runUploadHoursMove(request(), { actorUserId: null, note: "x", expectedFingerprint: preview.fingerprint, loadUploadRows }))
      .rejects.toThrow(/changed since the preview/);
    expect(await q(`SELECT count(*)::int AS n FROM worker_hours WHERE worker_id = $1`, [a])).toEqual([{ n: 2 }]);
  });
});
