import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * S2 follows S1 worker merges (Part C, C4 cases) against a disposable
 * PostgreSQL cluster with synthetic staging and target rows. Never reads
 * DATABASE_URL.
 */
const state = vi.hoisted(() => ({ db: null as any, als: null as any }));
vi.mock("../../../../server/storage/db", () => ({
  get db() { return state.db; },
  pool: { end: async () => undefined },
}));
vi.mock("../../../../server/storage/transaction-context", () => ({
  getClient: () => state.als.getStore() ?? state.db,
  runInTransaction: (fn: () => Promise<unknown>) => state.als.getStore() ? fn()
    : state.db.transaction((tx: any) => state.als.run(tx, fn)),
  onAfterCommit: vi.fn(),
}));
vi.mock("../../../../server/storage", () => ({ storage: {} }));
vi.mock("../../../../server/storage/middleware/logging", () => ({ setStorageLogSampling: vi.fn() }));
vi.mock("../../../../server/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  storageLogger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("../../../../server/services/event-bus", () => ({
  eventBus: { emit: vi.fn(async () => undefined) },
  EventType: { ENTITY_NOTE_SAVE_AFTER: "entity.note.save.after" },
}));

import { sql } from "drizzle-orm";
import { replayWorkerMerges, parseManualMerges } from "../../scripts/s1-migration/lib/worker-merge-replay";
import { mergedAwaySweepExclusions } from "../../scripts/s1-migration/lib/worker-merge-source";
import { sweepDeletions } from "../../scripts/s1-migration/lib/sync";
import { ensureIdMap } from "../../scripts/s1-migration/lib/idmap";
import { readSiriusIdOwnershipSnapshotWithClient } from "../../server/plugins/system/oneoff/plugins/s1-migration/sirius-id-ownership";
import { planSiriusIdOwnership } from "../../server/plugins/system/oneoff/plugins/s1-migration/sirius-id-ownership-plan";

describe("S2 follows S1 worker merges", () => {
  let root: string;
  let pool: pg.Pool;
  let started = false;
  const q = async (text: string, params: unknown[] = []) => (await pool.query(text, params)).rows;

  beforeAll(async () => {
    root = mkdtempSync(`${tmpdir()}/worker-merge-replay-`);
    execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/postgres.log`,
      "-o", `-k ${root} -h ''`, "-w", "start"], { stdio: "ignore" });
    started = true;
    pool = new pg.Pool({ host: root, user: "postgres", database: "postgres", max: 4, statement_timeout: 10000 });
    state.db = drizzle(pool);
    state.als = new AsyncLocalStorage();
    await pool.query(`
      CREATE TABLE contacts (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), given text, middle text, family text,
        display_name text, email text, birth_date date);
      CREATE TABLE contact_names (id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        contact_id varchar NOT NULL REFERENCES contacts ON DELETE CASCADE,
        given text, middle text, family text);
      CREATE TABLE workers (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), sirius_id varchar UNIQUE,
        contact_id varchar NOT NULL REFERENCES contacts ON DELETE CASCADE, ssn text UNIQUE, data jsonb);
      CREATE TABLE worker_ids (id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        type_id varchar NOT NULL, value text NOT NULL);
      CREATE TABLE employers (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), name text);
      CREATE TABLE worker_hours (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), year int, month int, day int,
        worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE, employer_id varchar NOT NULL,
        employment_status_id varchar, hours double precision, home boolean, job_title text,
        UNIQUE (worker_id, employer_id, year, month, day));
      CREATE TABLE users (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), email varchar, first_name varchar,
        last_name varchar, is_active boolean NOT NULL DEFAULT true, data jsonb);
      CREATE TABLE options_note_type (id varchar PRIMARY KEY, name text, data jsonb);
      INSERT INTO options_note_type VALUES ('nt', 'Comment', '{"contextIds":["worker"]}');
      CREATE TABLE entity_notes (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), context_id varchar, entity_id varchar,
        type_id varchar REFERENCES options_note_type, subject text, body text, data jsonb, user_id varchar);
      CREATE TABLE ledger_accounts (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), name text);
      CREATE TABLE ledger_ea (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), account_id varchar REFERENCES ledger_accounts,
        entity_type varchar, entity_id varchar);
      CREATE TABLE ledger (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), ea_id varchar REFERENCES ledger_ea,
        amount numeric(10,2), reference_id varchar);
      -- Duplicate-worker matching tables (migration 1229): every worker FK
      -- must have a merge rule or the engine refuses all merges.
      CREATE TABLE worker_ssn_keys (worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE, key varchar NOT NULL,
        PRIMARY KEY (worker_id, key));
      CREATE TABLE worker_name_tokens (worker_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE, token varchar NOT NULL,
        PRIMARY KEY (worker_id, token));
      CREATE TABLE worker_match_index_state (worker_id varchar PRIMARY KEY REFERENCES workers ON DELETE CASCADE,
        version integer NOT NULL);
      CREATE TABLE worker_not_duplicate (id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        worker_a_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        worker_b_id varchar NOT NULL REFERENCES workers ON DELETE CASCADE,
        decided_by varchar REFERENCES users ON DELETE SET NULL, note text,
        UNIQUE (worker_a_id, worker_b_id), CHECK (worker_a_id < worker_b_id));
      CREATE SCHEMA s1_staging;
      CREATE TABLE s1_staging.records (bundle text NOT NULL, nid bigint NOT NULL, vid bigint, title text, uid bigint,
        status integer, created bigint, changed bigint, fields jsonb NOT NULL DEFAULT '{}'::jsonb, content_hash text,
        extracted_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (bundle, nid));
    `);
    await ensureIdMap();
  }, 60000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (started) execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
    if (root) rmSync(root, { recursive: true, force: true });
  });

  let employer: string;
  beforeEach(async () => {
    await pool.query(`DROP TABLE IF EXISTS s1_staging.worker_merge_replays`);
    await pool.query(`TRUNCATE worker_ssn_keys, worker_name_tokens, worker_match_index_state, worker_not_duplicate,
      contacts, workers, employers, worker_hours, users, entity_notes,
      ledger_accounts, ledger_ea, ledger, s1_staging.id_map, s1_staging.records CASCADE`);
    [{ id: employer }] = await q(`INSERT INTO employers (name) VALUES ('Acme') RETURNING id`);
  });

  const v = (value: unknown) => [{ value }];
  /** A migrated worker: S2 contact + worker + id_map rows for both S1 nids. */
  async function worker(nid: number, opts: { staged?: boolean; mapped?: boolean } = {}) {
    const [{ id: contact }] = await q(`INSERT INTO contacts (given, family, display_name) VALUES ('W', $1, $2) RETURNING id`,
      [String(nid), `W ${nid}`]);
    const [{ id }] = await q(`INSERT INTO workers (sirius_id, contact_id) VALUES ($1, $2) RETURNING id`, [String(nid), contact]);
    if (opts.mapped !== false) {
      await q(`INSERT INTO s1_staging.id_map (entity, s1_id, s2_id, loader) VALUES
        ('worker', $1, $2, 't3t1-contacts-workers'), ('contact', $3, $4, 't3t1-contacts-workers')`,
        [nid, id, nid + 100000, contact]);
    }
    if (opts.staged !== false) {
      await q(`INSERT INTO s1_staging.records (bundle, nid, fields) VALUES ('sirius_worker', $1, $3), ('sirius_contact', $2, '{}')`,
        [nid, nid + 100000, JSON.stringify({ field_sirius_id: v(String(nid)), field_sirius_contact: [{ target_id: nid + 100000 }] })]);
    }
    // Duplicate-check index rows, as the storage writes maintain them.
    await q(`INSERT INTO worker_match_index_state (worker_id, version) VALUES ($1, 1)`, [id]);
    await q(`INSERT INTO worker_name_tokens (worker_id, token) VALUES ($1, 'w')`, [id]);
    await q(`INSERT INTO worker_ssn_keys (worker_id, key) VALUES ($1, $2)`, [id, `k${nid}`]);
    return id as string;
  }
  async function hours(workerId: string, month: number, h = 8) {
    await q(`INSERT INTO worker_hours (worker_id, employer_id, year, month, day, hours) VALUES ($1, $2, 2026, $3, 1, $4)`,
      [workerId, employer, month, h]);
  }
  async function mergeLog(nid: number, kept: number, removed: number, created: number) {
    await q(`INSERT INTO s1_staging.records (bundle, nid, created, title, fields) VALUES ('sirius_log', $1, $2, 'Merge', $3)`,
      [nid, created, JSON.stringify({
        field_sirius_category: v("sirius_worker"), field_sirius_type: v("merge"),
        field_sirius_log_handler: [{ target_id: kept }],
        field_sirius_summary: v("Same person in S1"),
        field_sirius_json: v(JSON.stringify({ nid: removed, type: "sirius_worker" })),
      })]);
  }
  /** S1 deleted the merged-away worker and its contact. */
  async function deletedInS1(nid: number) {
    await q(`DELETE FROM s1_staging.records WHERE (bundle = 'sirius_worker' AND nid = $1) OR (bundle = 'sirius_contact' AND nid = $2)`,
      [nid, nid + 100000]);
  }
  const sweep = async () => {
    const owned = await mergedAwaySweepExclusions([]);
    const findings = [];
    for (const [entity, bundle] of [["contact", "sirius_contact"], ["worker", "sirius_worker"]] as const) {
      const r = await sweepDeletions({ entity, loaders: ["t3t1-contacts-workers"], excludeIds: owned[entity], dryRun: false,
        sourceSql: sql`SELECT nid AS s1_id FROM s1_staging.records WHERE bundle = ${bundle}`,
        policy: async () => ({ action: "report-only" }) });
      findings.push(...r.findings);
    }
    return findings;
  };
  /** The contacts-workers Sirius ID ownership preflight (hard blockers stop the loader). */
  const ownershipBlockers = async () => {
    const plan = planSiriusIdOwnership(await readSiriusIdOwnershipSnapshotWithClient(state.db));
    return plan.decisions.filter((d) => !["correct", "new_claim_reserved"].includes(d.action))
      .map((d) => [d.sourceNid, d.action]);
  };
  const replays = () => q(`SELECT replay_key, status, reason FROM s1_staging.worker_merge_replays ORDER BY replay_key`);
  const live = () => replayWorkerMerges({ live: true, dryRun: false, manual: [] });

  it("replays a merge onto the kept worker and leaves no deleted_in_s1 finding; a rerun skips it", async () => {
    const kept = await worker(10);
    const removed = await worker(20);
    await hours(kept, 1);
    await hours(removed, 2);
    await mergeLog(900, 10, 20, 1_700_000_000);
    await deletedInS1(20);

    // A worker not-duplicate decision involving the duplicate cascades with it.
    const other = await worker(40);
    await q(`INSERT INTO worker_not_duplicate (worker_a_id, worker_b_id) VALUES (LEAST($1::varchar, $2::varchar), GREATEST($1::varchar, $2::varchar))`,
      [removed, other]);
    expect(await ownershipBlockers()).toEqual([]);

    // Same run, before the replay: the sweep already leaves the merged-away worker to this step.
    expect(await sweep()).toEqual([]);

    const run = await live();
    expect(run.rejects.counts).toEqual({});
    expect((run.detail.counts as any).merged).toBe(1);
    expect(await q(`SELECT id FROM workers WHERE id = $1`, [removed])).toEqual([]);
    expect(await q(`SELECT count(*)::int AS n FROM worker_hours WHERE worker_id = $1`, [kept])).toEqual([{ n: 2 }]);
    expect(await q(`SELECT s2_id FROM s1_staging.id_map WHERE entity = 'worker' AND s1_id = 20`)).toEqual([{ s2_id: kept }]);
    const [note] = await q(`SELECT body, data FROM entity_notes`);
    expect(note.body).toMatch(/Same person in S1 \(followed from S1\)$/);
    expect(note.data.workerMerge).toMatchObject({ source: "s1-follow", s1LogNid: 900 });
    expect(await replays()).toEqual([{ replay_key: "900", status: "done", reason: null }]);
    expect(await q(`SELECT count(*)::int AS n FROM worker_not_duplicate`)).toEqual([{ n: 0 }]);
    expect(await q(`SELECT worker_id FROM worker_match_index_state WHERE worker_id = $1`, [removed])).toEqual([]);

    // The next run's contacts-workers ownership preflight sees the retained
    // mapping as a proven merge alias, not ambiguous ownership.
    expect(await ownershipBlockers()).toEqual([]);

    // No finding afterwards either — even with the merge log gone from staging.
    expect(await sweep()).toEqual([]);
    await q(`DELETE FROM s1_staging.records WHERE bundle = 'sirius_log'`);
    expect(await sweep()).toEqual([]);
    // Other S1 deletions keep today's report-only finding.
    await worker(30);
    await deletedInS1(30);
    expect((await sweep()).map((f) => [f.kind, f.entity, f.s1Id])).toEqual([
      ["deleted_in_s1", "contact", 100030], ["deleted_in_s1", "worker", 30]]);

    await mergeLog(900, 10, 20, 1_700_000_000);
    const rerun = await live();
    expect(rerun.detail.counts).toMatchObject({ skippedDone: 1, merged: 0 });
    expect(await q(`SELECT count(*)::int AS n FROM entity_notes`)).toEqual([{ n: 1 }]);
  });

  it("rejects a merge whose kept worker is not migrated, then replays it once mapped", async () => {
    const removed = await worker(20);
    await mergeLog(901, 10, 20, 1_700_000_000);
    await deletedInS1(20);
    const first = await live();
    expect(first.rejects.counts).toEqual({ merge_kept_unmapped: 1 });
    expect(await replays()).toEqual([{ replay_key: "901", status: "rejected", reason: "merge_kept_unmapped" }]);
    expect(await q(`SELECT id FROM workers WHERE id = $1`, [removed])).toHaveLength(1);

    const kept = await worker(10);
    const second = await live();
    expect(second.rejects.counts).toEqual({});
    expect(await replays()).toEqual([{ replay_key: "901", status: "done", reason: null }]);
    expect(await q(`SELECT s2_id FROM s1_staging.id_map WHERE entity = 'worker' AND s1_id = 20`)).toEqual([{ s2_id: kept }]);
    expect(await q(`SELECT attempts FROM s1_staging.worker_merge_replays`)).toEqual([{ attempts: 2 }]);
  });

  it("follows a chain A→B, B→C in one run so C holds everything", async () => {
    const a = await worker(1);
    const b = await worker(2);
    const c = await worker(3);
    await hours(a, 1);
    await hours(b, 2);
    await hours(c, 3);
    await mergeLog(911, 2, 1, 1_700_000_100); // A merged into B
    await mergeLog(910, 3, 2, 1_700_000_200); // then B into C (lower nid, later date)
    await deletedInS1(1);
    await deletedInS1(2);
    const run = await live();
    expect(run.detail.counts).toMatchObject({ merged: 2 });
    expect(await q(`SELECT id FROM workers`)).toEqual([{ id: c }]);
    expect(await q(`SELECT count(*)::int AS n FROM worker_hours WHERE worker_id = $1`, [c])).toEqual([{ n: 3 }]);
    expect(await q(`SELECT s1_id::int, s2_id FROM s1_staging.id_map WHERE entity = 'worker' ORDER BY s1_id`))
      .toEqual([{ s1_id: 1, s2_id: c }, { s1_id: 2, s2_id: c }, { s1_id: 3, s2_id: c }]);
    expect(await sweep()).toEqual([]);
    expect(await ownershipBlockers()).toEqual([]);
    void b;
  });

  it("keeps the ownership preflight fail-closed while S1 still stages a merged-away worker", async () => {
    await worker(10);
    await worker(20);
    await mergeLog(904, 10, 20, 1_700_000_000);
    await live();
    // S1 still stages worker 20 (not yet deleted there): the retained mapping
    // is not a proven alias, so ownership stays ambiguous and blocks.
    expect(await ownershipBlockers()).toEqual(expect.arrayContaining([[10, "blocked_mapping_ambiguous"]]));
    await deletedInS1(20);
    expect(await ownershipBlockers()).toEqual([]);
  });

  it("records a merge the engine blocks and leaves both workers", async () => {
    const kept = await worker(10);
    const removed = await worker(20);
    await hours(kept, 1, 8);
    await hours(removed, 1, 5); // same day, different hours → engine blocks
    await mergeLog(902, 10, 20, 1_700_000_000);
    const run = await live();
    expect(run.rejects.counts).toEqual({ merge_blocked: 1 });
    expect(await q(`SELECT count(*)::int AS n FROM workers`)).toEqual([{ n: 2 }]);
    expect(await replays()).toEqual([{ replay_key: "902", status: "rejected", reason: "merge_blocked" }]);
  });

  it("report-only previews and lists every pending merge without writing", async () => {
    await worker(10);
    await worker(20);
    await mergeLog(903, 10, 20, 1_700_000_000);
    for (const opts of [{ live: false, dryRun: false }, { live: true, dryRun: true }]) {
      const run = await replayWorkerMerges({ ...opts, manual: [] });
      expect(run.detail).toMatchObject({ mode: "report-only", wouldDo: [{ key: "903", action: "would-merge" }] });
    }
    expect(await q(`SELECT count(*)::int AS n FROM workers`)).toEqual([{ n: 2 }]);
    expect(await q(`SELECT to_regclass('s1_staging.worker_merge_replays') IS NULL AS absent`)).toEqual([{ absent: true }]);
  });

  it("replays manual CSV rows keyed by the removed nid; an empty file is a no-op", async () => {
    expect(parseManualMerges("")).toEqual([]);
    expect(parseManualMerges("kept_s1_nid,removed_s1_nid,merged_on,note\n")).toEqual([]);
    expect(() => parseManualMerges("kept,removed\n1,2")).toThrow(/header/);
    expect(() => parseManualMerges("kept_s1_nid,removed_s1_nid,merged_on,note\n1,1,2025-01-01,x")).toThrow(/malformed/);
    const kept = await worker(10);
    await worker(20);
    await deletedInS1(20);
    const manual = parseManualMerges(`kept_s1_nid,removed_s1_nid,merged_on,note\n10,20,2025-03-01,"Merged by CLI, ticket 7"\n`);
    expect(await sweep()).toHaveLength(2); // manual rows are passed explicitly here, not read from disk
    const owned = await mergedAwaySweepExclusions(manual);
    expect([...owned.worker]).toEqual([20]);
    const run = await replayWorkerMerges({ live: true, dryRun: false, manual });
    expect(run.rejects.counts).toEqual({});
    expect(await replays()).toEqual([{ replay_key: "manual:20", status: "done", reason: null }]);
    expect(await q(`SELECT s2_id FROM s1_staging.id_map WHERE entity = 'worker' AND s1_id = 20`)).toEqual([{ s2_id: kept }]);
    const [note] = await q(`SELECT body, data FROM entity_notes`);
    expect(note.body).toMatch(/Merged by CLI, ticket 7/);
    expect(note.data.workerMerge.s1LogNid).toBeNull();
    expect(await sweep()).toEqual([]);
  });

  it("replays snapshot-format merge logs without leaking snapshot PII and rejects inconsistent snapshot logs", async () => {
    const kept = await worker(10);
    const removed = await worker(20);
    await hours(kept, 1);
    await hours(removed, 2);
    const piiCanary = "CANARY_SNAPSHOT_PII_NAME_999112222";
    await q(`INSERT INTO s1_staging.records (bundle, nid, created, title, fields) VALUES ('sirius_log', 950, 1700000000, 'Merge', $1)`, [
      JSON.stringify({
        field_sirius_category: v("sirius_worker"), field_sirius_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 10 }],
        field_sirius_summary: v("Snapshot merge in S1"),
        field_sirius_json: v(JSON.stringify({
          snapshot: {
            merge: { removed_worker_nid: 20, kept_worker_nid: 10 },
            worker: { nid: 20, title: piiCanary },
            contact: { display_name: piiCanary, ssn: "999-11-2222" },
          },
        })),
      }),
    ]);
    // Inconsistent snapshot log (kept_worker_nid disagrees with handler) must reject as merge_log_invalid.
    await q(`INSERT INTO s1_staging.records (bundle, nid, created, title, fields) VALUES ('sirius_log', 951, 1700000001, 'Bad', $1)`, [
      JSON.stringify({
        field_sirius_category: v("sirius_worker"), field_sirius_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 10 }],
        field_sirius_json: v(JSON.stringify({
          snapshot: {
            merge: { removed_worker_nid: 30, kept_worker_nid: 99 },
            worker: { nid: 30, title: piiCanary },
          },
        })),
      }),
    ]);
    await deletedInS1(20);

    const run = await live();
    expect(run.rejects.counts).toEqual({ merge_log_invalid: 1 });
    expect((run.detail.counts as any).merged).toBe(1);
    expect(await q(`SELECT id FROM workers WHERE id = $1`, [removed])).toEqual([]);
    expect(await q(`SELECT s2_id FROM s1_staging.id_map WHERE entity = 'worker' AND s1_id = 20`)).toEqual([{ s2_id: kept }]);
    const notes = await q(`SELECT body, data FROM entity_notes`);
    expect(JSON.stringify({ notes, detail: run.detail, rejects: run.rejects.samples })).not.toContain(piiCanary);
  });

  it("replays S1 merge wizard logs with from_worker_nid, from_worker_node, and masquerade, and rejects field mismatches", async () => {
    const kept = await worker(10);
    const removedInt = await worker(20);
    const removedStr = await worker(21);
    await hours(kept, 1);
    await hours(removedInt, 2);
    await hours(removedStr, 3);
    const piiCanary = "CANARY_WIZARD_PII_NAME_888223333";

    await q(`INSERT INTO s1_staging.records (bundle, nid, created, title, fields) VALUES ('sirius_log', 960, 1700000000, 'Merge', $1)`, [
      JSON.stringify({
        field_sirius_category: v("sirius_worker"), field_sirius_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 10 }],
        field_sirius_summary: v("Wizard merge int"),
        field_sirius_json: v(JSON.stringify({
          masquerade: { uid: 7, name: piiCanary },
          merge: { from_worker_nid: 20 },
          from_worker_node: { nid: 20, title: piiCanary },
        })),
      }),
    ]);
    await q(`INSERT INTO s1_staging.records (bundle, nid, created, title, fields) VALUES ('sirius_log', 961, 1700000001, 'Merge', $1)`, [
      JSON.stringify({
        field_sirius_category: v("sirius_worker"), field_sirius_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 10 }],
        field_sirius_summary: v("Wizard merge str"),
        field_sirius_json: v(JSON.stringify({
          masquerade: { uid: "7", mail: "staff@example.test" },
          merge: { from_worker_nid: "21" },
          from_worker_node: { nid: "21", title: piiCanary },
        })),
      }),
    ]);
    // Mismatch between merge.from_worker_nid and from_worker_node.nid.
    await q(`INSERT INTO s1_staging.records (bundle, nid, created, title, fields) VALUES ('sirius_log', 962, 1700000002, 'Bad', $1)`, [
      JSON.stringify({
        field_sirius_category: v("sirius_worker"), field_sirius_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 10 }],
        field_sirius_json: v(JSON.stringify({
          merge: { from_worker_nid: 30 },
          from_worker_node: { nid: 31, title: piiCanary },
        })),
      }),
    ]);
    // Mismatch between merge.from_worker_nid and merge.removed_worker_nid.
    await q(`INSERT INTO s1_staging.records (bundle, nid, created, title, fields) VALUES ('sirius_log', 963, 1700000003, 'Bad', $1)`, [
      JSON.stringify({
        field_sirius_category: v("sirius_worker"), field_sirius_type: v("merge"),
        field_sirius_log_handler: [{ target_id: 10 }],
        field_sirius_json: v(JSON.stringify({
          merge: { from_worker_nid: 32, removed_worker_nid: 33 },
          from_worker_node: { nid: 32, title: piiCanary },
        })),
      }),
    ]);
    await deletedInS1(20);
    await deletedInS1(21);

    const run = await live();
    expect(run.rejects.counts).toEqual({ merge_log_invalid: 2 });
    expect((run.detail.counts as any).merged).toBe(2);
    expect(await q(`SELECT id FROM workers WHERE id IN ($1, $2)`, [removedInt, removedStr])).toEqual([]);
    expect(await q(`SELECT s1_id::int, s2_id FROM s1_staging.id_map WHERE entity = 'worker' AND s1_id IN (20, 21) ORDER BY s1_id`))
      .toEqual([{ s1_id: 20, s2_id: kept }, { s1_id: 21, s2_id: kept }]);
    const notes = await q(`SELECT body, data FROM entity_notes`);
    expect(JSON.stringify({ notes, detail: run.detail, rejects: run.rejects.samples })).not.toContain(piiCanary);
  });
});
