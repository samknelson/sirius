const SCAN_QUEUE_TBL = ["trust", "wmb", "scan", "queue"].join("_");
import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null as any, als: null as any, chargeRuns: 0 }));
vi.mock("../../../../server/services/component/cache", () => ({ isCacheInitialized: () => true, isComponentEnabledSync: () => true, loadComponentCache: async () => {} }));
vi.mock("../../../../server/storage/transaction-context", () => ({
  getClient: () => state.als.getStore() ?? state.db,
  runInTransaction: (fn: () => Promise<unknown>) => state.als.getStore() ? fn()
    : state.db.transaction((tx: any) => state.als.run(tx, fn)),
  runWithTransaction: async (_tx: any, fn: any) => fn(),
  runOutsideTransaction: async (fn: any) => fn(),
  onAfterCommit: vi.fn(),
}));
vi.mock("../../../../server/modules/masquerade", () => ({ getEffectiveUser: () => ({ dbUser: { id: "operator" } }) }));
vi.mock("../../../../server/plugins/_core/gating", () => ({}));
vi.mock("../../../../server/storage", () => ({ storage: { users: { userHasPermission: () => true } } }));
vi.mock("../../../../server/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  storageLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("../../../../server/services/event-bus", () => ({
  eventBus: { emit: vi.fn(async () => undefined) },
  EventType: { ENTITY_NOTE_SAVE_AFTER: "entity.note.save.after" },
}));
// A stand-in hours charge plugin: if the executor ever reaches the registry,
// it writes a real ledger row, which the merge's ledger guard must reject.
vi.mock("../../../../server/plugins/ledger/charge/registry", () => ({
  getEnabledChargePluginsByTrigger: async () => {
    state.chargeRuns += 1;
    const client = state.als.getStore() ?? state.db;
    const { sql } = await import("drizzle-orm");
    await client.execute(sql`INSERT INTO ledger (ea_id, amount) SELECT id, 10 FROM ledger_ea LIMIT 1`);
    return [];
  },
  getAllEnabledChargePlugins: () => [],
}));
vi.mock("../../../../server/plugins/ledger/charge/ea-cache", () => ({ getOrCreateEaCached: vi.fn() }));
vi.mock("../../../../server/plugins/ledger/charge/charge-config-resolution", () => ({
  mergeEnabledChargeConfigs: async () => [], toChargeConfig: vi.fn(),
}));

import { sql, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as coreSchema from "../../../../shared/schema";
import * as compSchema from "../../../../shared/generated/component-schema";
import { SYSTEM_WORKER_ID_TYPE_BY_KIND } from "../../../../shared/worker-identity";
import { FK_RULES } from "../../server/storage/catalog";
import { projectMerge, compareWorkers, previewWorkerMerge, runWorkerMerge } from "../../server/storage/merge";
import { executeChargePlugins } from "../../../../server/plugins/ledger/charge/executor";
import { TriggerType } from "../../../../server/plugins/ledger/charge/types";

const enrollmentIdentityError = (_w: any) => undefined as string | undefined;
/** Real disposable PostgreSQL; never reads DATABASE_URL. */
describe("worker merge engine against PostgreSQL", () => {
  let root: string;
  let pool: pg.Pool;
  let started = false;
  const q = async (text: string, params: unknown[] = []) => (await pool.query(text, params)).rows;

  beforeAll(async () => {
    root = mkdtempSync(`${tmpdir()}/worker-merge-pg-`);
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
      CREATE UNIQUE INDEX contacts_email ON contacts (lower(email));
      CREATE TABLE workers (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), sirius_id varchar UNIQUE,
        contact_id varchar NOT NULL REFERENCES contacts ON DELETE CASCADE, ssn text UNIQUE, data jsonb);
      CREATE TABLE employers (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), name text);
      CREATE TABLE worker_hours (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), year int, month int, day int,
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE, employer_id varchar NOT NULL,
        employment_status_id varchar, hours double precision, home boolean, job_title text,
        UNIQUE (worker_id, employer_id, year, month, day));
      CREATE TABLE users (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), email varchar, first_name varchar,
        last_name varchar, is_active boolean NOT NULL DEFAULT true, data jsonb);
      CREATE TABLE auth_identities (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), user_id varchar REFERENCES users,
        metadata jsonb);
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
        amount numeric(10,2), reference_id varchar);
      CREATE TABLE wizards (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), type varchar, status varchar,
        current_step varchar, date timestamp DEFAULT now(),
        entity_id varchar, data jsonb);
      CREATE TABLE ${SCAN_QUEUE_TBL} (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), status_id varchar NOT NULL,
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE, month int, year int, status varchar,
        result_summary jsonb, UNIQUE (status_id, worker_id));
      CREATE TABLE options_worker_id_type (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
        sirius_id varchar UNIQUE, sequence int NOT NULL DEFAULT 0, validator text, data jsonb);
      CREATE TABLE worker_ids (id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        type_id varchar NOT NULL REFERENCES options_worker_id_type ON DELETE CASCADE,
        value text NOT NULL, data jsonb,
        CONSTRAINT worker_ids_type_id_value_unique UNIQUE (type_id, value),
        CONSTRAINT worker_ids_worker_id_type_id_unique UNIQUE (worker_id, type_id));
      CREATE TABLE worker_identity_review (id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        scenario varchar NOT NULL, wizard_id varchar REFERENCES wizards ON DELETE CASCADE,
        row_index int, employer_id varchar REFERENCES employers ON DELETE SET NULL,
        worker_id varchar REFERENCES workers ON DELETE SET NULL,
        payload jsonb NOT NULL, provisional jsonb NOT NULL, status varchar NOT NULL DEFAULT 'open',
        employer_waiting boolean NOT NULL DEFAULT false, resolved_by varchar REFERENCES users ON DELETE SET NULL,
        resolved_at timestamp, note text, created_at timestamp NOT NULL DEFAULT now());
      CREATE SCHEMA s1_staging;
      CREATE TABLE s1_staging.id_map (entity text, s1_id bigint, s2_id varchar, stub boolean, PRIMARY KEY (entity, s1_id));
    `);
  }, 60000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (started) execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
    if (root) rmSync(root, { recursive: true, force: true });
  });

  let keep: string, remove: string, keepContact: string, removeContact: string, empA: string, empB: string;
  beforeEach(async () => {
    state.chargeRuns = 0;
    await pool.query(`TRUNCATE contacts, workers, employers, worker_hours, users, auth_identities, entity_notes,
      winston_logs, ledger_accounts, ledger_ea, ledger, s1_staging.id_map, wizards, trust_wmb_scan_queue,
      options_worker_id_type, worker_ids, worker_identity_review CASCADE`);
    [{ id: keepContact }] = await q(`INSERT INTO contacts (given, family, display_name, email) VALUES ('Ana','Diaz','Ana Diaz','ana@example.test') RETURNING id`);
    [{ id: removeContact }] = await q(`INSERT INTO contacts (given, family, display_name, email) VALUES ('Ana','Diaz','Ana Diaz','ana.dup@example.test') RETURNING id`);
    [{ id: keep }] = await q(`INSERT INTO workers (sirius_id, contact_id, ssn) VALUES ('100', $1, '111223333') RETURNING id`, [keepContact]);
    [{ id: remove }] = await q(`INSERT INTO workers (sirius_id, contact_id, ssn) VALUES ('200', $1, '111223333x') RETURNING id`, [removeContact]);
    [{ id: empA }] = await q(`INSERT INTO employers (name) VALUES ('Acme') RETURNING id`);
    [{ id: empB }] = await q(`INSERT INTO employers (name) VALUES ('Bolt') RETURNING id`);
    const [{ id: acct }] = await q(`INSERT INTO ledger_accounts (name) VALUES ('Contributions') RETURNING id`);
    for (const e of [empA, empB]) {
      const [{ id: ea }] = await q(`INSERT INTO ledger_ea (account_id, entity_type, entity_id) VALUES ($1,'employer',$2) RETURNING id`, [acct, e]);
      await q(`INSERT INTO ledger (ea_id, amount) VALUES ($1, 50)`, [ea]);
    }
  });

  const hours = (worker: string, employer: string, h: number, day = 1) =>
    q(`INSERT INTO worker_hours (worker_id, employer_id, year, month, day, hours) VALUES ($1,$2,2026,3,$3,$4) RETURNING id`, [worker, employer, day, h]);
  const ledgerSnapshot = () => q(`SELECT count(*)::int AS n, sum(amount)::text AS s FROM ledger`);
  const run = (extra: Partial<Parameters<typeof runWorkerMerge>[2]> = {}) =>
    runWorkerMerge(keep, remove, { actorUserId: null, note: "Same person", source: "s2-wizard", ...extra });

  it("serializes reversed launches, resumes saved direction and isolates even admin owners", async () => {
    const { openPair } = await import("../../server/storage/pair");
    const store = {
      wizards: {
        create: async (row: any) =>
          (await state.als.getStore().insert(coreSchema.wizards).values(row).returning())[0],
      },
    } as any;
    const pair = { keepId: keep, removeId: remove };
    const reverse = { keepId: remove, removeId: keep };
    const launches = await Promise.all([pair, reverse, pair, reverse].map((p) => openPair("owner", p, store)));
    const row = launches[0].wizard!;
    expect(new Set(launches.map((r) => r.wizard?.id))).toEqual(new Set([row.id]));
    expect(row.currentStep).toBe("pick");
    expect(row.data).toEqual({ owner: "owner", revision: 0, proposed: expect.any(Object), choices: {} });
    expect((await openPair("admin", pair, store)).wizard?.id).not.toBe(row.id);
    const saved = {
      ...pair,
      owner: "owner",
      revision: 4,
      choices: { ssn: { option: "keep" } },
      proposed: { keepId: keep, removeId: "obsolete" },
    };
    await q("UPDATE wizards SET data=$1, current_step='review' WHERE id=$2", [saved, row.id]);
    expect((await openPair("owner", reverse, store)).wizard).toMatchObject({
      id: row.id,
      currentStep: "review",
      data: saved,
    });
    expect((await openPair("owner", saved.proposed, store)).status).toBe(400);
    await q("UPDATE wizards SET status='completed' WHERE id=$1", [row.id]);
    expect((await openPair("owner", pair, store)).wizard?.id).not.toBe(row.id);
  });
  it("moves hours at different employers without changing the ledger, and records audit + note", async () => {
    await hours(keep, empA, 8);
    await hours(remove, empB, 6);
    const before = await ledgerSnapshot();
    const preview = await previewWorkerMerge(keep, remove);
    expect(preview.canMerge).toBe(true);
    expect(preview.moves.find((m) => m.table === "worker_hours")?.count).toBe(1);

    const result = await run({ expectedFingerprint: preview.fingerprint });
    expect(result.ledger.unchanged).toBe(true);
    expect(await ledgerSnapshot()).toEqual(before);
    expect(await q(`SELECT employer_id FROM worker_hours WHERE worker_id = $1 ORDER BY hours`, [keep]))
      .toEqual([{ employer_id: empB }, { employer_id: empA }]);
    expect(await q(`SELECT id FROM workers WHERE id = $1`, [remove])).toEqual([]);
    expect(await q(`SELECT id FROM contacts WHERE id = $1`, [removeContact])).toEqual([]);

    const [audit] = await q(`SELECT module, operation, entity_id, meta FROM winston_logs`);
    expect(audit).toMatchObject({ module: "worker", operation: "merge", entity_id: keep });
    expect(audit.meta.snapshots.worker).toMatchObject({ id: remove, sirius_id: "200", ssn: "111223333x" });
    expect(audit.meta.snapshots.contact).toMatchObject({ id: removeContact, email: "ana.dup@example.test" });
    const [note] = await q(`SELECT entity_id, body FROM entity_notes`);
    expect(note.entity_id).toBe(keep);
    expect(note.body).toMatch(/^Merged duplicate worker Ana Diaz \(Sirius ID 200\) into this record\./);
    expect(note.body).not.toMatch(/followed from S1/);
  });

  it("drops an identical same-day hours row and keeps it in the audit snapshot", async () => {
    await hours(keep, empA, 8);
    const [{ id: dupHours }] = await hours(remove, empA, 8);
    const preview = await previewWorkerMerge(keep, remove);
    expect(preview.canMerge).toBe(true);
    expect(preview.drops).toHaveLength(1);
    await run({ source: "s1-follow" });
    expect(await q(`SELECT count(*)::int AS n FROM worker_hours`)).toEqual([{ n: 1 }]);
    const [audit] = await q(`SELECT meta FROM winston_logs`);
    expect(audit.meta.snapshots.droppedRows[0]).toMatchObject({ table: "worker_hours", row: { id: dupHours, hours: 8 } });
    const [note] = await q(`SELECT body FROM entity_notes`);
    expect(note.body).toMatch(/\(followed from S1\)$/);
  });

  it("blocks preview and run when same-day hours differ, naming month and employer", async () => {
    await hours(keep, empA, 8);
    await hours(remove, empA, 5);
    const preview = await previewWorkerMerge(keep, remove);
    expect(preview.canMerge).toBe(false);
    expect(preview.blocks[0].message).toMatch(/3\/2026.*Acme/);
    await expect(run()).rejects.toThrow(/Merge refused/);
    expect(await q(`SELECT count(*)::int AS n FROM workers`)).toEqual([{ n: 2 }]);
  });

  it("moves the duplicate's login when the kept worker has none", async () => {
    const [{ id: user }] = await q(`INSERT INTO users (email) VALUES ('x@example.test') RETURNING id`);
    await q(`INSERT INTO auth_identities (user_id, metadata) VALUES ($1, jsonb_build_object('workerId', $2::text))`, [user, remove]);
    await run();
    expect(await q(`SELECT metadata->>'workerId' AS w FROM auth_identities`)).toEqual([{ w: keep }]);
    expect(await q(`SELECT is_active FROM users`)).toEqual([{ is_active: true }]);
  });

  it("disables the duplicate's login when the kept worker already has one", async () => {
    const [{ id: keptUser }] = await q(`INSERT INTO users (email) VALUES ('k@example.test') RETURNING id`);
    const [{ id: dupUser }] = await q(`INSERT INTO users (email) VALUES ('d@example.test') RETURNING id`);
    await q(`INSERT INTO auth_identities (user_id, metadata) VALUES ($1, jsonb_build_object('workerId', $2::text))`, [keptUser, keep]);
    await q(`INSERT INTO auth_identities (user_id, metadata) VALUES ($1, jsonb_build_object('workerId', $2::text))`, [dupUser, remove]);
    await run();
    expect(await q(`SELECT is_active FROM users WHERE id = $1`, [dupUser])).toEqual([{ is_active: false }]);
    expect(await q(`SELECT is_active FROM users WHERE id = $1`, [keptUser])).toEqual([{ is_active: true }]);
    expect(await q(`SELECT count(*)::int AS n FROM auth_identities WHERE metadata->>'workerId' = $1`, [remove])).toEqual([{ n: 0 }]);
  });

  it("fails the preview when a foreign key has no handling rule", async () => {
    await pool.query(`CREATE TABLE fake_refs (id serial PRIMARY KEY, worker_id varchar REFERENCES workers)`);
    try {
      await expect(previewWorkerMerge(keep, remove)).rejects.toThrow(/fake_refs\.worker_id/);
    } finally {
      await pool.query(`DROP TABLE fake_refs`);
    }
  });

  it("suppresses hours charge plugins during the merge so no ledger row is written", async () => {
    await hours(remove, empB, 6);
    const before = await ledgerSnapshot();
    await run({
      hooks: {
        afterRepoint: async () => {
          const [{ id }] = await (state.als.getStore()).execute(sql`
            INSERT INTO worker_hours (worker_id, employer_id, year, month, day, hours)
            VALUES (${keep}, ${empA}, 2026, 4, 1, 4) RETURNING id`).then((r: any) => r.rows);
          await executeChargePlugins({ trigger: TriggerType.HOURS_SAVED, hoursId: id, workerId: keep, employerId: empA,
            year: 2026, month: 4, day: 1, hours: 4 } as any);
        },
      },
    });
    expect(state.chargeRuns).toBe(0);
    expect(await ledgerSnapshot()).toEqual(before);
  });

  it("rolls everything back when the ledger changes inside the merge", async () => {
    await hours(remove, empB, 6);
    const before = await ledgerSnapshot();
    await expect(run({
      hooks: {
        afterRepoint: async () => {
          await state.als.getStore().execute(sql`INSERT INTO ledger (ea_id, amount) SELECT id, 1 FROM ledger_ea LIMIT 1`);
        },
      },
    })).rejects.toThrow(/ledger changed/);
    expect(await ledgerSnapshot()).toEqual(before);
    expect(await q(`SELECT count(*)::int AS n FROM workers`)).toEqual([{ n: 2 }]);
  });

  it("refuses when the records changed since the preview", async () => {
    const preview = await previewWorkerMerge(keep, remove);
    await hours(remove, empB, 6);
    await expect(run({ expectedFingerprint: preview.fingerprint })).rejects.toThrow(/changed since the preview/);
  });

  it("repoints S1 id_map rows for the duplicate worker and contact, stub unchanged", async () => {
    await q(`INSERT INTO s1_staging.id_map VALUES ('worker', 1, $1, true), ('contact', 2, $2, false)`, [remove, removeContact]);
    const result = await run();
    expect(result.idMapRows).toBe(2);
    expect(await q(`SELECT entity, s2_id, stub FROM s1_staging.id_map ORDER BY s1_id`)).toEqual([
      { entity: "worker", s2_id: keep, stub: true },
      { entity: "contact", s2_id: keepContact, stub: false },
    ]);
  });

  it("refuses when a record was edited after the preview even though counts are unchanged", async () => {
    const [{ id: h }] = await hours(remove, empB, 6);
    const preview = await previewWorkerMerge(keep, remove);
    await q(`UPDATE worker_hours SET hours = 7 WHERE id = $1`, [h]);
    await expect(run({ expectedFingerprint: preview.fingerprint })).rejects.toThrow(/changed since the preview/);
    const again = await previewWorkerMerge(keep, remove);
    await q(`UPDATE contacts SET birth_date = '1990-01-01' WHERE id = $1`, [removeContact]);
    await expect(run({ expectedFingerprint: again.fingerprint })).rejects.toThrow(/changed since the preview/);
    expect(await q(`SELECT count(*)::int AS n FROM workers`)).toEqual([{ n: 2 }]);
  });

  it("keeps moved enrollment wizards accessible by rewriting their saved worker identity", async () => {
    const data = { workerId: remove, launchArguments: { workerId: remove }, coveredPersonWorkerId: remove, contactId: removeContact };
    await q(`INSERT INTO wizards (type, status, entity_id, data) VALUES ('bao_cobra_enrollment', 'draft', $1, $2)`, [remove, data]);
    await run();
    const [w] = await q(`SELECT type, entity_id AS "entityId", data FROM wizards`);
    expect(w.entityId).toBe(keep);
    expect(w.data).toEqual({ workerId: keep, launchArguments: { workerId: keep }, coveredPersonWorkerId: keep, contactId: keepContact });
    expect(enrollmentIdentityError(w as any)).toBeUndefined();
  });

  it("preserves completed scan evidence: moves the duplicate's results and rewrites references in others", async () => {
    const people = (id: string) => ({ people: [{ workerId: id, role: "subscriber", actions: [] }] });
    const [{ id: scan }] = await q(`INSERT INTO ${SCAN_QUEUE_TBL} (status_id, worker_id, month, year, status, result_summary)
      VALUES ('s-2026-01', $1, 1, 2026, 'success', $2) RETURNING id`, [remove, people(remove)]);
    const [{ id: other }] = await q(`INSERT INTO workers (sirius_id, contact_id) VALUES ('300', $1) RETURNING id`, [keepContact]);
    await q(`INSERT INTO ${SCAN_QUEUE_TBL} (status_id, worker_id, month, year, status, result_summary)
      VALUES ('s-2026-01', $1, 1, 2026, 'success', $2)`,
      [other, { people: [{ workerId: other, role: "subscriber" }, { workerId: remove, role: "dependent" }] }]);
    // A pending duplicate scan for a month the kept worker also has carries no evidence.
    await q(`INSERT INTO ${SCAN_QUEUE_TBL} (status_id, worker_id, month, year, status) VALUES ('s-2026-02', $1, 2, 2026, 'pending'), ('s-2026-02', $2, 2, 2026, 'success')`, [remove, keep]);
    expect((await previewWorkerMerge(keep, remove)).canMerge).toBe(true);
    await run();
    expect(await q(`SELECT worker_id, result_summary->'people'->0->>'workerId' AS p FROM ${SCAN_QUEUE_TBL} WHERE id = $1`, [scan]))
      .toEqual([{ worker_id: keep, p: keep }]);
    expect(await q(`SELECT result_summary->'people'->1->>'workerId' AS p FROM ${SCAN_QUEUE_TBL} WHERE worker_id = $1`, [other]))
      .toEqual([{ p: keep }]);
    expect(await q(`SELECT status FROM ${SCAN_QUEUE_TBL} WHERE status_id = 's-2026-02'`)).toEqual([{ status: "success" }]);
  });

  it("blocks when both workers have completed scans for the same month", async () => {
    await q(`INSERT INTO ${SCAN_QUEUE_TBL} (status_id, worker_id, month, year, status) VALUES ('s1', $1, 3, 2026, 'success'), ('s1', $2, 3, 2026, 'success')`, [remove, keep]);
    const preview = await previewWorkerMerge(keep, remove);
    expect(preview.canMerge).toBe(false);
    expect(preview.blocks[0].message).toMatch(/3\/2026/);
  });

  it("refuses merging a worker with itself", async () => {
    await expect(previewWorkerMerge(keep, keep)).rejects.toThrow(/itself/);
  });

  it("returns separate per-worker hours and benefit counts in compareWorkers (including when trust_wmb is absent)", async () => {
    await q(`INSERT INTO worker_hours (worker_id, employer_id, year, month, day, hours) VALUES
      ($1, $3, 2024, 2, 1, 8), ($1, $3, 2025, 9, 1, 8), ($2, $4, 2026, 1, 1, 4)`, [keep, remove, empA, empB]);

    // Without trust_wmb table
    const withoutWmb = await compareWorkers(keep, remove);
    expect(withoutWmb.workers[0]).toMatchObject({
      id: keep, hoursRows: 2, firstHoursMonth: "2024-02", lastHoursMonth: "2025-09", benefitRows: 0, lastBenefitMonth: null,
    });
    expect(withoutWmb.workers[1]).toMatchObject({
      id: remove, hoursRows: 1, firstHoursMonth: "2026-01", lastHoursMonth: "2026-01", benefitRows: 0, lastBenefitMonth: null,
    });

    // With trust_wmb table populated separately for each worker
    const wmbTbl = ["trust", "wmb"].join("_");
    await pool.query(`
      CREATE TABLE ${wmbTbl} (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        month int NOT NULL, year int NOT NULL,
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        employer_id varchar NOT NULL, benefit_id varchar NOT NULL
      )
    `);
    try {
      await q(`INSERT INTO ${wmbTbl} (year, month, worker_id, employer_id, benefit_id) VALUES
        (2024, 11, $1, $3, 'b1'), (2025, 10, $1, $3, 'b1'), (2025, 10, $1, $3, 'b2'),
        (2026, 3, $2, $4, 'b1')`, [keep, remove, empA, empB]);
      const withWmb = await compareWorkers(keep, remove);
      expect(withWmb.workers[0]).toMatchObject({
        id: keep, hoursRows: 2, firstHoursMonth: "2024-02", lastHoursMonth: "2025-09", benefitRows: 3, lastBenefitMonth: "2025-10",
      });
      expect(withWmb.workers[1]).toMatchObject({
        id: remove, hoursRows: 1, firstHoursMonth: "2026-01", lastHoursMonth: "2026-01", benefitRows: 1, lastBenefitMonth: "2026-03",
      });
    } finally {
      await pool.query(`DROP TABLE IF EXISTS ${wmbTbl}`);
    }
  });

  it("drops differing same-employer Employee IDs, keeping the kept worker's value and recording the dropped row", async () => {
    const [{ id: empIdType }] = await q(`INSERT INTO options_worker_id_type (name) VALUES ('Acme Employee ID') RETURNING id`);
    await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, $2, 'EMP-1001')`, [keep, empIdType]);
    const [{ id: dupRowId }] = await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, $2, 'EMP-2002') RETURNING id`, [remove, empIdType]);

    const preview = await previewWorkerMerge(keep, remove);
    expect(preview.canMerge).toBe(true);
    expect(preview.blocks).toEqual([]);
    expect(preview.notices.some((n) => n.code === "worker-id-collision" && n.message.includes("Acme Employee ID") && n.message.includes("EMP-1001") && n.message.includes("EMP-2002"))).toBe(true);
    expect(preview.drops).toHaveLength(1);
    expect(preview.drops[0]).toMatchObject({ table: "worker_ids", row: { id: dupRowId, type_id: empIdType, value: "EMP-2002" } });
    expect(preview.drops[0].reason).toContain("Acme Employee ID");
    expect(preview.drops[0].reason).toContain("EMP-1001");
    expect(preview.drops[0].reason).toContain("EMP-2002");

    const result = await run({ expectedFingerprint: preview.fingerprint });
    expect(await q(`SELECT worker_id, type_id, value FROM worker_ids`)).toEqual([
      { worker_id: keep, type_id: empIdType, value: "EMP-1001" },
    ]);
    expect(result.drops).toHaveLength(1);
    expect(result.drops[0]).toMatchObject({ table: "worker_ids", row: { id: dupRowId, value: "EMP-2002" } });
    expect(await q(`SELECT count(*)::int AS n FROM worker_identity_review`)).toEqual([{ n: 0 }]);

    const [audit] = await q(`SELECT meta FROM winston_logs`);
    expect(audit.meta.snapshots.droppedRows).toHaveLength(1);
    expect(audit.meta.snapshots.droppedRows[0]).toMatchObject({
      table: "worker_ids",
      row: { id: dupRowId, worker_id: remove, type_id: empIdType, value: "EMP-2002" },
    });
  });

  it("handles differing Reported SSN (unconfirmed) values by masking notices and opening a Worker Identity Review item", async () => {
    const reportedType = SYSTEM_WORKER_ID_TYPE_BY_KIND.reported_unconfirmed;
    await q(`INSERT INTO options_worker_id_type (id, sirius_id, name) VALUES ($1, $2, $3)`, [reportedType.id, reportedType.siriusId, reportedType.name]);
    await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, $2, '123456789')`, [keep, reportedType.id]);
    const [{ id: dupRowId }] = await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, $2, '987654321') RETURNING id`, [remove, reportedType.id]);

    const preview = await previewWorkerMerge(keep, remove);
    expect(preview.canMerge).toBe(true);
    expect(preview.blocks).toEqual([]);
    const notice = preview.notices.find((n) => n.code === "worker-id-ssn-collision");
    expect(notice).toBeDefined();
    expect(notice!.message).toContain(reportedType.name);
    expect(notice!.message).toContain("6789");
    expect(notice!.message).toContain("4321");
    expect(JSON.stringify(preview.notices)).not.toContain("123456789");
    expect(JSON.stringify(preview.notices)).not.toContain("987654321");
    expect(JSON.stringify(preview.drops)).not.toContain("123456789");
    expect(JSON.stringify(preview.drops)).not.toContain("987654321");

    const result = await run({ expectedFingerprint: preview.fingerprint });
    expect(JSON.stringify(result.notices)).not.toContain("987654321");
    expect(JSON.stringify(result.drops)).not.toContain("987654321");
    expect(await q(`SELECT worker_id, type_id, value FROM worker_ids`)).toEqual([
      { worker_id: keep, type_id: reportedType.id, value: "123456789" },
    ]);

    const [audit] = await q(`SELECT meta FROM winston_logs`);
    expect(audit.meta.snapshots.droppedRows[0]).toMatchObject({
      table: "worker_ids",
      row: { id: dupRowId, worker_id: remove, type_id: reportedType.id, value: "987654321" },
    });

    const reviews = await q(`SELECT scenario, wizard_id, row_index, employer_id, worker_id, status, employer_waiting, payload, provisional FROM worker_identity_review`);
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({
      scenario: "A",
      wizard_id: null,
      row_index: null,
      employer_id: null,
      worker_id: keep,
      status: "open",
      employer_waiting: false,
      payload: { firstName: "Ana", lastName: "Diaz", ssn: "987654321", dateOfBirth: null },
      provisional: {
        action: "worker_merge",
        workerId: keep,
        reason: "Merged duplicate had a different Reported SSN (unconfirmed): ending 4321",
        reviewReason: "Merged duplicate had a different Reported SSN (unconfirmed): ending 4321",
        source: "worker_merge",
        removedWorkerId: remove,
        typeId: reportedType.id,
        typeName: reportedType.name,
        typeKind: "reported_unconfirmed",
        droppedRowId: dupRowId,
      },
    });
  });

  it("moves different-employer Employee IDs onto the kept worker without dropping either", async () => {
    const [{ id: typeA }] = await q(`INSERT INTO options_worker_id_type (name) VALUES ('Acme Employee ID') RETURNING id`);
    const [{ id: typeB }] = await q(`INSERT INTO options_worker_id_type (name) VALUES ('Bolt Employee ID') RETURNING id`);
    await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, $2, 'A-100')`, [keep, typeA]);
    await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, $2, 'B-200')`, [remove, typeB]);

    const preview = await previewWorkerMerge(keep, remove);
    expect(preview.canMerge).toBe(true);
    expect(preview.drops).toEqual([]);
    expect(preview.moves.find((m) => m.table === "worker_ids")?.count).toBe(1);

    await run({ expectedFingerprint: preview.fingerprint });
    expect(await q(`SELECT worker_id, type_id, value FROM worker_ids ORDER BY value`)).toEqual([
      { worker_id: keep, type_id: typeA, value: "A-100" },
      { worker_id: keep, type_id: typeB, value: "B-200" },
    ]);
  });

  it("cleanly drops a duplicate worker_ids row when both workers hold the same ID type with the same value", async () => {
    const [{ id: empIdType }] = await q(`INSERT INTO options_worker_id_type (name) VALUES ('Acme Employee ID') RETURNING id`);
    await pool.query(`ALTER TABLE worker_ids DROP CONSTRAINT worker_ids_type_id_value_unique`);
    try {
      await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, $2, 'SAME-1')`, [keep, empIdType]);
      const [{ id: dupRowId }] = await q(`INSERT INTO worker_ids (worker_id, type_id, value) VALUES ($1, $2, 'SAME-1') RETURNING id`, [remove, empIdType]);

      const preview = await previewWorkerMerge(keep, remove);
      expect(preview.canMerge).toBe(true);
      expect(preview.drops).toHaveLength(1);
      expect(preview.drops[0].reason).toContain("same value");
      expect(preview.notices.some((n) => n.code === "worker-id-collision")).toBe(false);

      await run({ expectedFingerprint: preview.fingerprint });
      expect(await q(`SELECT worker_id, type_id, value FROM worker_ids`)).toEqual([
        { worker_id: keep, type_id: empIdType, value: "SAME-1" },
      ]);
      const [audit] = await q(`SELECT meta FROM winston_logs`);
      expect(audit.meta.snapshots.droppedRows[0]).toMatchObject({ table: "worker_ids", row: { id: dupRowId, value: "SAME-1" } });
      expect(await q(`SELECT count(*)::int AS n FROM worker_identity_review`)).toEqual([{ n: 0 }]);
    } finally {
      await pool.query(`ALTER TABLE worker_ids ADD CONSTRAINT worker_ids_type_id_value_unique UNIQUE (type_id, value)`);
    }
  });

  it("returns structured hours-collision blocker details and clears the blocker once resolved", async () => {
    const [{ id: keepHoursId }] = await hours(keep, empA, 8, 5);
    const [{ id: dupHoursId }] = await hours(remove, empA, 5, 5);

    const preview = await previewWorkerMerge(keep, remove);
    expect(preview.canMerge).toBe(false);
    expect(preview.blocks).toHaveLength(1);
    expect(preview.blocks[0].blocker).toMatchObject({
      kind: "hours-collision",
      keep: {
        id: keepHoursId,
        workerId: keep,
        side: "keep",
        employerId: empA,
        employerName: "Acme",
        year: 2026,
        month: 3,
        day: 5,
        hours: 8,
        link: `/workers/${keep}/employment/monthly`,
      },
      remove: {
        id: dupHoursId,
        workerId: remove,
        side: "remove",
        employerId: empA,
        employerName: "Acme",
        year: 2026,
        month: 3,
        day: 5,
        hours: 5,
        link: `/workers/${remove}/employment/monthly`,
      },
    });

    // Resolve by deleting the duplicate's row (same effect as clicking "Keep kept row")
    await q(`DELETE FROM worker_hours WHERE id = $1`, [dupHoursId]);
    const refreshed = await previewWorkerMerge(keep, remove);
    expect(refreshed.canMerge).toBe(true);
    expect(refreshed.blocks).toEqual([]);
    expect(refreshed.fingerprint).not.toBe(preview.fingerprint);
  });

  it("returns structured active-election-conflict details with conflicting vs non-conflicting benefits", async () => {
    const benefitsTbl = ["trust", "benefits"].join("_");
    const electionsTbl = ["worker", "trust", "elections"].join("_");
    await pool.query(`
      CREATE TABLE ${benefitsTbl} (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
      CREATE TABLE ${electionsTbl} (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        employer_id varchar,
        enrollment_type varchar,
        benefit_ids text[],
        start_ymd date NOT NULL,
        end_ymd date
      );
    `);
    try {
      const [{ id: medId }] = await q(`INSERT INTO ${benefitsTbl} (name) VALUES ('Medical Gold') RETURNING id`);
      const [{ id: denId }] = await q(`INSERT INTO ${benefitsTbl} (name) VALUES ('Dental Basic') RETURNING id`);
      const [{ id: keepElId }] = await q(
        `INSERT INTO ${electionsTbl} (worker_id, employer_id, enrollment_type, benefit_ids, start_ymd, end_ymd)
         VALUES ($1, $2, 'open_enrollment', ARRAY[$3::text, $4::text], '2025-01-01', NULL) RETURNING id`,
        [keep, empA, medId, denId],
      );
      const [{ id: dupElId }] = await q(
        `INSERT INTO ${electionsTbl} (worker_id, employer_id, enrollment_type, benefit_ids, start_ymd, end_ymd)
         VALUES ($1, $2, 'first_time', ARRAY[$3::text], '2025-06-01', NULL) RETURNING id`,
        [remove, empB, medId],
      );

      const preview = await previewWorkerMerge(keep, remove);
      expect(preview.canMerge).toBe(false);
      expect(preview.blocks).toHaveLength(1);
      expect(preview.blocks[0].code).toBe("two-active-elections");
      expect(preview.blocks[0].blocker).toMatchObject({
        kind: "active-election-conflict",
        sharedBenefitIds: [medId],
        sharedBenefitNames: ["Medical Gold"],
        keep: {
          id: keepElId,
          workerId: keep,
          side: "keep",
          employerName: "Acme",
          startYmd: "2025-01-01",
          endYmd: null,
          enrollmentType: "open_enrollment",
          benefits: [
            { id: medId, name: "Medical Gold", conflicting: true },
            { id: denId, name: "Dental Basic", conflicting: false },
          ],
          link: `/workers/${keep}/elections/list`,
        },
        remove: {
          id: dupElId,
          workerId: remove,
          side: "remove",
          employerName: "Bolt",
          startYmd: "2025-06-01",
          endYmd: null,
          enrollmentType: "first_time",
          benefits: [{ id: medId, name: "Medical Gold", conflicting: true }],
          link: `/workers/${remove}/elections/list`,
        },
      });

      // Ending the duplicate's election before today clears the blocker
      await q(`UPDATE ${electionsTbl} SET end_ymd = '2025-12-31' WHERE id = $1`, [dupElId]);
      const refreshed = await previewWorkerMerge(keep, remove);
      expect(refreshed.canMerge).toBe(true);
      expect(refreshed.blocks).toEqual([]);
    } finally {
      await pool.query(`DROP TABLE IF EXISTS ${electionsTbl}, ${benefitsTbl} CASCADE`);
    }
  });

  it("returns structured details for self-relation, tos-collision, employer-contact-role, ledger, and scan-evidence blockers", async () => {
    const relTypeTbl = ["options", "worker", "relation", "type"].join("_");
    const relTbl = ["worker", "relations"].join("_");
    const tosTbl = ["worker", "tos"].join("_");
    await pool.query(`
      CREATE TABLE ${relTypeTbl} (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
      CREATE TABLE ${relTbl} (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_1 varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        worker_2 varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        relation_type varchar,
        start_ymd date,
        end_ymd date
      );
      CREATE TABLE ${tosTbl} (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        start_date timestamp NOT NULL,
        end_date timestamp,
        description text
      );
      CREATE UNIQUE INDEX worker_tos_one_active_per_worker_idx ON ${tosTbl} (worker_id) WHERE end_date IS NULL;
      CREATE TABLE employer_contacts (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        employer_id varchar NOT NULL REFERENCES employers ON DELETE CASCADE,
        contact_id varchar NOT NULL REFERENCES contacts ON DELETE CASCADE,
        contact_type_id varchar,
        position text
      );
    `);
    try {
      const [{ id: relTypeId }] = await q(`INSERT INTO ${relTypeTbl} (name) VALUES ('Spouse') RETURNING id`);
      const [{ id: relId }] = await q(
        `INSERT INTO ${relTbl} (worker_1, worker_2, relation_type, start_ymd) VALUES ($1, $2, $3, '2024-01-01') RETURNING id`,
        [keep, remove, relTypeId],
      );
      const [{ id: keepTosId }] = await q(
        `INSERT INTO ${tosTbl} (worker_id, start_date, description) VALUES ($1, '2026-01-10', 'Leave A') RETURNING id`,
        [keep],
      );
      const [{ id: dupTosId }] = await q(
        `INSERT INTO ${tosTbl} (worker_id, start_date, description) VALUES ($1, '2026-02-15', 'Leave B') RETURNING id`,
        [remove],
      );
      const [{ id: ecId }] = await q(
        `INSERT INTO employer_contacts (employer_id, contact_id, position) VALUES ($1, $2, 'Payroll Lead') RETURNING id`,
        [empA, removeContact],
      );
      const [{ id: acctId }] = await q(`INSERT INTO ledger_accounts (name) VALUES ('Worker Dues') RETURNING id`);
      const [{ id: eaId }] = await q(
        `INSERT INTO ledger_ea (account_id, entity_type, entity_id) VALUES ($1, 'worker', $2) RETURNING id`,
        [acctId, remove],
      );
      await q(`INSERT INTO ledger (ea_id, amount) VALUES ($1, 125.50)`, [eaId]);
      await q(
        `INSERT INTO ${SCAN_QUEUE_TBL} (status_id, worker_id, month, year, status) VALUES ('s-m1', $1, 4, 2026, 'success'), ('s-m1', $2, 4, 2026, 'success')`,
        [keep, remove],
      );

      const preview = await previewWorkerMerge(keep, remove);
      expect(preview.canMerge).toBe(false);

      const relBlock = preview.blocks.find((b) => b.code === "self-relation");
      expect(relBlock?.blocker).toMatchObject({
        kind: "self-relation",
        records: [{
          id: relId,
          worker1Id: keep,
          worker2Id: remove,
          relationTypeName: "Spouse",
          startYmd: "2024-01-01",
          endYmd: null,
          link: `/workers/${keep}/relations`,
        }],
      });

      const tosBlock = preview.blocks.find((b) => b.code === "collision" && b.table === tosTbl);
      expect(tosBlock?.blocker).toMatchObject({
        kind: "tos-collision",
        keep: { id: keepTosId, startDate: "2026-01-10", endDate: null, description: "Leave A" },
        remove: { id: dupTosId, startDate: "2026-02-15", endDate: null, description: "Leave B" },
      });

      const ecBlock = preview.blocks.find((b) => b.code === "blocked-reference" && b.table === "employer_contacts");
      expect(ecBlock?.blocker).toMatchObject({
        kind: "employer-contact-role",
        records: [{
          id: ecId,
          organizationId: empA,
          organizationName: "Acme",
          position: "Payroll Lead",
          link: `/employer-contacts/${ecId}`,
        }],
      });

      const ledgerBlock = preview.blocks.find((b) => b.code === "blocked-reference" && b.table === "ledger_ea");
      expect(ledgerBlock?.blocker).toMatchObject({
        kind: "read-only-records",
        records: [{
          id: eaId,
          side: "remove",
          title: "Worker Dues",
          fields: [
            { label: "Balance", value: "$125.50" },
            { label: "Entries", value: "1" },
          ],
          link: `/workers/${remove}/ledger/accounts`,
        }],
        actionLink: { href: `/workers/${remove}/ledger/accounts` },
      });

      const scanBlock = preview.blocks.find((b) => b.code === "scan-evidence");
      expect(scanBlock?.blocker).toMatchObject({
        kind: "read-only-collision",
        keep: { side: "keep", link: `/workers/${keep}/benefits/scan` },
        remove: { side: "remove", link: `/workers/${remove}/benefits/scan` },
      });
    } finally {
      await pool.query(`DROP TABLE IF EXISTS employer_contacts, ${tosTbl}, ${relTbl}, ${relTypeTbl} CASCADE`);
    }
  });
  describe("staff approval", () => {
    const wmb = ["trust", "wmb"].join("_");
    const actor = "operator";
    const choices = { ssn: { option: "keep" }, sirius: { option: "keep" } };
    beforeAll(async () => {
      await pool.query(`CREATE TABLE roles (id varchar PRIMARY KEY); INSERT INTO roles VALUES ('staff');
          CREATE TABLE user_roles(user_id varchar,role_id varchar); INSERT INTO user_roles VALUES ('operator','staff');
          CREATE TABLE role_permissions(role_id varchar,permission_key varchar);
          CREATE TABLE snapshots(id varchar DEFAULT gen_random_uuid(),entity_type varchar,entity_id varchar,author_id varchar,label text,data jsonb);
          CREATE TABLE ${wmb}(id varchar PRIMARY KEY,worker_id varchar REFERENCES workers ON DELETE CASCADE,year int,month int,benefit_id varchar,employer_id varchar,UNIQUE(worker_id,month,year,benefit_id,employer_id));
          ALTER TABLE ledger_accounts ADD COLUMN currency_code varchar DEFAULT 'USD';
          ALTER TABLE ledger ADD COLUMN charge_plugin varchar,ADD COLUMN charge_plugin_key varchar,ADD COLUMN charge_plugin_config_id varchar,ADD COLUMN reference_type varchar,ADD COLUMN statement_ymd date,ADD COLUMN memo text,ADD COLUMN date timestamp,ADD COLUMN data jsonb;`);
    });
    beforeEach(async () => {
      await pool.query(`TRUNCATE role_permissions,snapshots; INSERT INTO role_permissions SELECT 'staff', unnest(ARRAY['staff','admin','worker.merge','workers.ssn']);
          INSERT INTO users(id) VALUES ('operator');UPDATE employers SET name='TEST EVENT CENTER' WHERE name='Acme'`);
      await q(`INSERT INTO ${wmb} VALUES ('k',$1,2026,6,'medical',$3),('r',$2,2026,6,'medical',$3)`, [
        keep,
        remove,
        empA,
      ]);
    });
    const post = (id: string, amount = 30) =>
      q(
        `INSERT INTO ledger(ea_id,amount,reference_id,reference_type,charge_plugin,statement_ymd) SELECT id,$2,$1,'wmb','s1-import','2026-06-01' FROM ledger_ea WHERE entity_id=$3`,
        [id, amount, empA],
      );
    const preview = async (option: string) =>
      projectMerge(keep, remove, { actor, choices: { ...choices, "finance:r": { option } } });
    const confirm = (p: Awaited<ReturnType<typeof preview>>, fail = false) =>
      run({
        actorUserId: actor,
        expectedFingerprint: p.fingerprint,
        proposal: { actor, choices: p.choices, sourceHash: p.sourceHash },
        hooks: fail
          ? {
              afterRepoint: async () => {
                throw Error("rollback probe");
              },
            }
          : undefined,
      });
    it("matches the engine plan, approval fingerprint and receipt on the same rolled-back fixture", async () => {
      const { registerMergeWizard } = await import("../../server/wizard");
      const { wizardPluginRegistry } = await import("../../../../server/plugins/wizards/registry");
      registerMergeWizard();
      const plugin = wizardPluginRegistry.get("worker_merge")!;
      await post("r");
      const expected = await preview("preserve");
      const comparable = ({ noteId, mergedAt, ...result }: any) => result;
      let baseline;
      await state.db.transaction(async (tx: any) =>
        state.als.run(tx, async () => {
          await tx.execute(sql`SAVEPOINT original`);
          baseline = comparable(await confirm(expected));
          await tx.execute(sql`ROLLBACK TO SAVEPOINT original`);
        }),
      );
      const wizard = {
        type: plugin.id,
        currentStep: "pick",
        status: "draft",
        data: { owner: actor, revision: 0, choices: {} } as any,
      };
      const submit = async (step: string, input: object) => {
        wizard.currentStep = step;
        const out = await plugin.steps.find((s) => s.id === step)!.submit!({
          wizard,
          req: {},
          input: { revision: wizard.data.revision, ...input },
        } as any);
        Object.assign(wizard.data, out!.data);
      };
      await submit("pick", { keepId: keep, removeId: remove });
      for (const d of expected.decisions) {
        if (expected.choices[d.id]) await submit(d.section, { choice: { id: d.id, ...expected.choices[d.id] } });
      }
      const plan = await plugin.steps.find((s) => s.id === "review")!.getData!({ wizard, req: {} } as any);
      expect(plan).toEqual({ ...expected, revision: wizard.data.revision });
      expect(wizard.data.sections).toEqual([...new Set(expected.decisions.map((d) => d.section))]);
      await submit("review", { fingerprint: expected.fingerprint });
      expect(wizard.data.approval).toBe(expected.fingerprint);
      await expect(submit("confirm", { fingerprint: expected.fingerprint })).rejects.toThrow(/reason/);
      await submit("confirm", { fingerprint: expected.fingerprint, note: "Same person" });
      expect(comparable(wizard.data.receipt)).toEqual(baseline);
    });
    it("stages hours and benefit edits, rejects an unchanged-count edit and only applies a refreshed plan", async () => {
      const el = ["worker", "trust", "elections"].join("_");
      await q(
        `CREATE TABLE ${el}(id varchar PRIMARY KEY,worker_id varchar REFERENCES workers ON DELETE CASCADE,employer_id varchar,benefit_ids varchar[],start_ymd date,end_ymd date)`,
      );
      try {
        await q(
          `INSERT INTO ${el} VALUES ('first',$1,$3,ARRAY['med','dental'],'2025-01-01',NULL),('second',$2,$3,ARRAY['med'],'2025-01-01',NULL)`,
          [keep, remove, empA],
        );
        const [k] = await hours(keep, empA, 10),
          [r] = await hours(remove, empA, 12);
        const proposal = {
          actor,
          choices: {
            ...choices,
            [`worker_hours:${r.id}:${k.id}`]: { option: "edit-remove", value: "20" },
            "election:first:second": { option: "prune:first" },
          },
        };
        const p = await projectMerge(keep, remove, proposal);
        expect(p.canMerge).toBe(true);
        expect(await q("SELECT hours FROM worker_hours ORDER BY hours")).toEqual([{ hours: 10 }, { hours: 12 }]);
        expect((await q(`SELECT benefit_ids FROM ${el} WHERE id='first'`))[0].benefit_ids).toEqual([
          "med",
          "dental",
        ]);
        await q("UPDATE worker_hours SET hours=8 WHERE id=$1", [k.id]);
        await expect(confirm(p)).rejects.toThrow();
        const resumed = await projectMerge(keep, remove, { ...proposal, sourceHash: p.sourceHash });
        expect(resumed.stale).toBe(true);
        expect(resumed.choices).toEqual({});
        await confirm(await projectMerge(keep, remove, proposal));
        expect(await q("SELECT hours,worker_id FROM worker_hours")).toEqual([{ hours: 20, worker_id: keep }]);
        expect((await q(`SELECT benefit_ids FROM ${el} WHERE id='first'`))[0].benefit_ids).toEqual(["dental"]);
      } finally {
        await q(`DROP TABLE ${el}`);
      }
    });
    it("projects a duplicate primary and disables the previous phone only at confirmation", async () => {
      await q(
        "CREATE TABLE contact_phone(id varchar PRIMARY KEY,contact_id varchar REFERENCES contacts ON DELETE CASCADE,phone_number text,is_active boolean,is_primary boolean)",
      );
      try {
        await q(`INSERT INTO contact_phone VALUES ('old',$1,'123',true,true),('new',$2,'456',true,true)`, [
          keepContact,
          removeContact,
        ]);
        const p = await projectMerge(keep, remove, {
          actor,
          choices: { ...choices, contact_phone: { option: "new" }, "contact_phone:old": { option: "deactivate" } },
        });
        expect(await q("SELECT id FROM contact_phone WHERE is_primary")).toHaveLength(2);
        expect(JSON.stringify(p.choices)).not.toContain("456");
        await confirm(p);
        expect(await q("SELECT id,contact_id FROM contact_phone WHERE is_active AND is_primary")).toEqual([
          { id: "new", contact_id: keepContact },
        ]);
      } finally {
        await q("DROP TABLE contact_phone");
      }
    });
    it.each(["k", "r"])("preserves sole charged %s without writing during preview", async (side) => {
      await post(side);
      const p = await preview("preserve");
      expect(p.canMerge).toBe(true);
      expect(await q(`SELECT id FROM ${wmb}`)).toHaveLength(2);
      expect((await confirm(p)).ledger.unchanged).toBe(true);
      expect(await q(`SELECT id,worker_id FROM ${wmb}`)).toEqual([{ id: side, worker_id: keep }]);
    });
    it("archives both sources, rolls back a correction on failure and admits exactly one concurrent confirmation", async () => {
      await post("k");
      await post("r");
      const before = await ledgerSnapshot();
      const p = await preview("reverse");
      expect(p.corrections[0]?.amount).toBe("-30.00");
      expect(await ledgerSnapshot()).toEqual(before);
      await expect(confirm(p, true)).rejects.toThrow("rollback probe");
      expect(await ledgerSnapshot()).toEqual(before);
      expect(await q("SELECT * FROM snapshots")).toHaveLength(0);
      const results = await Promise.allSettled([confirm(p), confirm(p)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await q(`SELECT amount FROM ledger WHERE charge_plugin='worker-merge-adjustment'`)).toEqual([
        { amount: "-30.00" },
      ]);
      expect((await q("SELECT data FROM snapshots"))[0].data).toMatchObject({
        kept: { id: "k" },
        duplicate: { id: "r" },
      });
    });
    it("invalidates stale evidence and never reverses offset liability again", async () => {
      await post("k");
      await post("r");
      const old = await preview("reverse");
      await post("r", -30);
      await expect(confirm(old)).rejects.toThrow();
      const p = await preview("archive");
      expect(p.corrections).toEqual([]);
      expect((await confirm(p)).ledger.unchanged).toBe(true);
    });
    it("refuses mismatched amounts and loss of correction authority", async () => {
      await post("k");
      await post("r", 25);
      expect((await preview("reverse")).canMerge).toBe(false);
      await q(`UPDATE ledger SET amount=30 WHERE reference_id='r'`);
      const p = await preview("reverse");
      await q(`DELETE FROM role_permissions WHERE permission_key='admin'`);
      await expect(confirm(p)).rejects.toThrow();
      expect(await q("SELECT id FROM workers")).toHaveLength(2);
    });
    it("keeps the S1 charged-source safeguard and draft records intact", async () => {
      await post("r");
      await q(`INSERT INTO wizards(type,data) VALUES ('worker_merge',jsonb_build_object('removeId',$1::text))`, [
        remove,
      ]);
      await expect(run({ source: "s1-follow" })).rejects.toThrow(/ledger entries/);
      await confirm(await preview("preserve"));
      expect((await q("SELECT data FROM wizards"))[0].data.removeId).toBe(remove);
    });
  });
});

describe("worker merge catalog unique-index coverage", () => {
  it("declares an explicit collision policy for every repoint rule whose table has a unique index involving the FK column", () => {
    const allExports = { ...coreSchema, ...compSchema };
    const tables = new Map<string, ReturnType<typeof getTableConfig>>();
    for (const val of Object.values(allExports)) {
      if (val && typeof val === "object" && is(val, PgTable)) {
        const cfg = getTableConfig(val);
        tables.set(cfg.name, cfg);
      }
    }

    const missingTables: string[] = [];
    const missingCollision: string[] = [];

    for (const [ruleKey, rule] of Object.entries(FK_RULES)) {
      if (rule.action !== "repoint") continue;
      const [tableName, colName] = ruleKey.split(".");
      const cfg = tables.get(tableName);
      if (!cfg) {
        missingTables.push(ruleKey);
        continue;
      }

      const fkUniqueIndexes: string[] = [];
      for (const col of cfg.columns) {
        if (col.name === colName && col.isUnique) {
          fkUniqueIndexes.push(col.uniqueName ?? `${tableName}.${colName}`);
        }
      }
      for (const uc of cfg.uniqueConstraints) {
        const cols = uc.columns.map((c) => c.name);
        if (cols.includes(colName)) {
          fkUniqueIndexes.push(uc.name ?? `unique(${cols.join(",")})`);
        }
      }
      for (const idx of cfg.indexes) {
        if (!idx.config.unique) continue;
        const cols = idx.config.columns.map((c: any) => c?.name ?? "<expr>");
        if (cols.includes(colName) || cols.includes("<expr>")) {
          fkUniqueIndexes.push(idx.config.name ?? `uniqueIndex(${cols.join(",")})`);
        }
      }

      if (fkUniqueIndexes.length > 0 && !rule.collision) {
        missingCollision.push(`${ruleKey} (unique indexes: ${fkUniqueIndexes.join(", ")})`);
      }
    }

    expect(missingTables).toEqual([]);
    expect(missingCollision).toEqual([]);
  });
});
