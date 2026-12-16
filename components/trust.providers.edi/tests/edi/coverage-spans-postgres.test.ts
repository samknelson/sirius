import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import "./fixtures/coverage-classification";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { alterHooks } from "@shared/alter";
import { coverageDecisionEvidenceHook } from "../../../trust.benefits/server/services/coverage-spans/decision-evidence";
import { AsyncLocalStorage } from "node:async_hooks";
import type { DenormPlugin } from "../../../../server/plugins/system/denorm/types";

const state = vi.hoisted(() => ({ db: undefined as any, context: undefined as any }));
vi.mock("../../../../server/services/component/cache", () => ({ isComponentEnabledSync: () => true }));
vi.mock("../../../../server/storage/database", () => ({
  storage: { workerRelations: { readEvidence: (query: TrustRelationshipQuery) => readFixtureRelationships(query) } },
}));
vi.mock("../../../../server/db", () => ({ db: new Proxy({}, {
  get: (_target, key) => {
    const value = state.db[key];
    return typeof value === "function" ? value.bind(state.db) : value;
  },
}) }));
vi.mock("../../../../server/services/boot/migration-runner", () => ({ registerMigration: () => {} }));
vi.mock("../../../../server/storage/db", () => ({ db: new Proxy({}, {
  get: (_target, key) => {
    const value = state.db[key];
    return typeof value === "function" ? value.bind(state.db) : value;
  },
}) }));
vi.mock("../../../../server/storage/transaction-context", () => ({
  getClient: () => state.context.getStore() ?? state.db,
  runWithTransaction: (tx: unknown, fn: () => Promise<unknown>) => state.context.run(tx, fn),
  runInTransaction: (fn: () => Promise<unknown>) => state.context.getStore()
    ? fn() : state.db.transaction((tx: unknown) => state.context.run(tx, fn)),
}));
vi.mock("../../../../server/storage", async () => {
  const { createDenormStorage } = await import("../../../../server/storage/system/denorm");
  return { storage: { denorm: createDenormStorage() } };
});
import { createDenormStorage } from "../../../../server/storage/system/denorm";
import { createDenormSpansStorage } from "../../../../server/storage/system/denorm-spans";
import { applyComputed } from "../../../../server/plugins/system/denorm/apply";
import { maintainedStarts, maintainedConflicts, maintainedTerminations } from "../../server/plugins/trust/provider-edi/maintained-coverage";
import { assertCoverageEventsReady } from "../../server/plugins/trust/provider-edi/coverage-readiness";
import { deriveCoverageSpans } from "../../../trust.benefits/server/services/coverage-spans/derive";
import { getCoverageSourceClassification } from "../../../trust.benefits/shared/coverage-source-classification";
import { COVERAGE_SPAN_PLUGIN, type CoverageSpanPayload } from "../../../trust.benefits/shared/coverage-span";
import migration from "../../../../scripts/migrate/core/1226_reconcile_denorm_spans";
import readinessWorkMigration from "../../../trust.benefits/scripts/migrate/core/1227_coverage_readiness_work";
import { createCoverageSpanSourceStorage } from "../../../trust.benefits/server/storage/trust/coverage-span-source";
import { enqueueCoverageSpanInvalidations } from "../../../trust.benefits/server/storage/trust/coverage-span-invalidation";
import { compareCoverageSpanEvidence } from "../../server/services/coverage-spans/compare";
import { createWorkerStorage } from "../../../../server/storage/workers";
import { createWizardStorage } from "../../../../server/storage/wizards";
import { createTrustWmbEventsStorage } from "../../../trust.benefits/server/storage/trust/wmb-events";
import type { TrustRelationshipQuery } from "../../../trust.benefits/server/relationship-evidence";

async function readFixtureRelationships(query: TrustRelationshipQuery) {
    const client = state.context.getStore() ?? state.db;
    if (!(await client.execute(sql`SELECT to_regclass('worker_relations') IS NOT NULL AS present`)).rows[0].present) return null;
    const rows = (await client.execute(sql`SELECT id,worker_1 AS "worker1",worker_2 AS "worker2",
      '' AS "relationType",NULL AS "relationTypeName",NULL AS "relationSiriusId",
      NULL AS "startYmd",NULL AS "endYmd" FROM worker_relations`)).rows;
    if (query.kind === "ids") return rows.filter((row: any) => query.ids.includes(row.id));
    if (query.kind === "touching") return rows.filter((row: any) => query.workerIds.includes(row.worker1) || query.workerIds.includes(row.worker2));
    if (query.kind === "subscriber") return rows.filter((row: any) => row.worker1 === query.subscriberWorkerId);
    return rows.filter((row: any) => row.worker1 === query.subscriberWorkerId && row.worker2 === query.dependentWorkerId);
}

// EDI consumes the Benefits evidence contract, not a mandatory Scan install.
// Queue mutation/replay cases live in Scan's existing PostgreSQL suite.
alterHooks.register(coverageDecisionEvidenceHook, {
  id: "test.edi.decision-evidence", component: "test.edi", priority: 0, metadata: {},
  description: "Supply independent persisted decision fixtures to the EDI reader",
  async alter(_previous, context) {
    const result = await (state.context.getStore() ?? state.db).execute(sql`
      SELECT id,worker_id AS "workerId",year,month,result_summary AS "resultSummary"
      FROM fixture_coverage_decisions ORDER BY completed_at DESC,id DESC
    `);
    return result.rows.filter((row: any) => {
      const period = row.year * 12 + row.month - 1;
      return (context.firstPeriod === undefined || period >= context.firstPeriod) &&
        (context.lastPeriod === undefined || period <= context.lastPeriod) &&
        (context.workerIds.includes(row.workerId) ||
          row.resultSummary?.people?.some((person: any) => context.workerIds.includes(person.workerId)));
    }).slice(0, context.maxRows);
  },
});

// Always isolated: no application URL, credentials or production records.
describe("maintained coverage on isolated PostgreSQL", () => {
  let root: string, pool: pg.Pool;
  const status = createDenormStorage(), payload = createDenormSpansStorage();
  const plugin: DenormPlugin<CoverageSpanPayload> = {
    metadata: { id: COVERAGE_SPAN_PLUGIN, name: "Fixture", description: "Isolated coverage fixture" }, entityType: "worker",
    reads: [], writes: [],
    compute: async () => ({ spans: [], issues: [] }),
    write: async (_id, data, denormId) => payload.replace(denormId,
      data.spans.map(s => ({ subjectId: s.benefitId, startMonth: s.startMonth, lastMonth: s.lastCoveredMonth,
        terminationMonth: s.ending?.month ?? null, data: s })),
      data.issues.map(i => ({ subjectId: i.benefitId, month: i.month, reason: i.reason, data: i }))),
  };
  const seed = { entityId: "worker", entityType: "worker", configId: "config" };
  const facts = deriveCoverageSpans("worker", [1, 2, 3].map(month => ({
    id: `w-${month}`, workerId: "worker", benefitId: "benefit", year: 2026, month,
    employerId: "employer", employerSiriusId: "ordinary", sourceRelationId: null,
  })), [], []);
  const ctx = () => ({
    storage: {
      pluginConfigs: { getByKindAndPlugin: async (_kind: string, pluginId: string) =>
        (await pool.query("SELECT id,enabled FROM plugin_configs WHERE plugin_kind='denorm' AND plugin_id=$1", [pluginId])).rows },
      readOnly: { query: (fn: (db: any) => unknown) => fn(state.db) },
    },
  } as any);
  beforeAll(async () => {
    root = mkdtempSync(path.join(tmpdir(), "coverage-spans-"));
    execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/postgres.log`,
      "-o", `-k ${root} -h ''`, "-w", "start"], { stdio: "ignore" });
    pool = new pg.Pool({ host: root, user: "postgres", database: "postgres", max: 4 });
    state.db = drizzle(pool);
    state.context = new AsyncLocalStorage();
    await pool.query(`
      CREATE TABLE plugin_configs (id varchar PRIMARY KEY, plugin_kind varchar, plugin_id varchar, enabled boolean);
      INSERT INTO plugin_configs VALUES ('config', 'denorm', '${COVERAGE_SPAN_PLUGIN}', true);
      INSERT INTO plugin_configs VALUES ('terminate-config', 'denorm', 'trust-wmb-terminate', true);
      CREATE TABLE workers (id varchar PRIMARY KEY, data jsonb);
      INSERT INTO workers (id) VALUES ('worker');
      CREATE TYPE denorm_status AS ENUM ('ok', 'stale', 'error');
      CREATE TABLE denorm (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), entity_id varchar NOT NULL,
        entity_type varchar NOT NULL, config_id varchar REFERENCES plugin_configs(id) ON DELETE CASCADE,
        status denorm_status NOT NULL, computed_at timestamp, stale_at timestamp, message varchar,
        generation integer NOT NULL DEFAULT 1, claim_token varchar, claim_at timestamp,
        UNIQUE(entity_id, config_id));
      CREATE TABLE employers (id varchar PRIMARY KEY, sirius_id varchar);
      INSERT INTO employers VALUES ('employer', 'ordinary'), ('cobra-emp', 'fixture-continuation');
      CREATE TABLE trust_wmb(id varchar PRIMARY KEY, worker_id varchar, benefit_id varchar,
        year int, month int, source_relation_id varchar, employer_id varchar DEFAULT 'employer');
      INSERT INTO trust_wmb VALUES ('w-3','worker','benefit',2026,3,NULL,'employer');
    `);
    await migration.up();
    await migration.up(); // Idempotent upgrade; no optional benefit tables needed.
    await readinessWorkMigration.up();
    await readinessWorkMigration.up(); // Aggregate attribution schema is idempotent too.
  }, 30_000);
  afterAll(async () => {
    await pool?.end();
    if (root) {
      execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("distinguishes initial, stale, failed, ready and computed-empty populations", async () => {
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, false)).rejects.toThrow("1 awaiting initial backfill");
    await status.insertStaleBatch([seed]);
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, false)).resolves.toMatchObject({
      population: 1,
      staleMaintenance: { coverageSpans: 1, terminationEvents: 0, total: 1 },
    });
    // A never-computed stale worker has no retained span and fails closed for included anchors.
    expect(await maintainedStarts(state.db, ["w-3"])).toEqual([]);
    const claim = (await status.claimStaleForEntity(seed, "failure"))!;
    await status.markErrorIfGeneration(seed, claim.generation, claim.claimToken, "fixture failure");
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, false)).rejects.toThrow("1 failed");
    await status.insertStaleBatch([seed]);
    const ready = (await status.claimStaleForEntity(seed, "ready"))!;
    expect(await applyComputed(plugin, "config", "worker", facts, ready.generation, ready.claimToken)).toBe(true);
    expect(await assertCoverageEventsReady(ctx(), [], 0, 0, false)).toMatchObject({
      population: 1,
      staleMaintenance: { coverageSpans: 0, terminationEvents: 0, total: 0 },
    });
    expect(await maintainedStarts(state.db, ["w-3"])).toMatchObject([{ coverageStartYmd: "2026-01-01" }]);
    // Conflicting COBRA vs non-COBRA spans: usable=false is refused unless explicitly allowed,
    // and matching joins on both sourceRelationId and COBRA classification.
    const conflictFacts = deriveCoverageSpans("worker", [
      { id: "w-1", workerId: "worker", benefitId: "benefit", year: 2026, month: 1, employerId: "employer", employerSiriusId: "ordinary", sourceRelationId: null },
      { id: "w-2", workerId: "worker", benefitId: "benefit", year: 2026, month: 2, employerId: "employer", employerSiriusId: "ordinary", sourceRelationId: null },
      { id: "w-3", workerId: "worker", benefitId: "benefit", year: 2026, month: 3, employerId: "employer", employerSiriusId: "ordinary", sourceRelationId: null },
      { id: "w-3-cobra", workerId: "worker", benefitId: "benefit", year: 2026, month: 3, employerId: "cobra-emp", employerSiriusId: "fixture-continuation", sourceRelationId: null },
    ], [], [], getCoverageSourceClassification());
    await pool.query("INSERT INTO trust_wmb VALUES ('w-3-cobra','worker','benefit',2026,3,NULL,'cobra-emp')");
    await status.insertStaleBatch([seed]);
    const conflictClaim = (await status.claimStaleForEntity(seed, "conflict"))!;
    expect(await applyComputed(plugin, "config", "worker", conflictFacts, conflictClaim.generation, conflictClaim.claimToken)).toBe(true);
    expect(await maintainedStarts(state.db, ["w-3", "w-3-cobra"])).toEqual([]);
    expect(await maintainedStarts(state.db, ["w-3", "w-3-cobra"], new Set(["w-3"]))).toMatchObject([
      { id: "w-3", isCobra: false, coverageStartYmd: "2026-01-01" },
    ]);
    expect(await maintainedStarts(state.db, ["w-3", "w-3-cobra"], new Set(["w-3-cobra"]))).toMatchObject([
      { id: "w-3-cobra", isCobra: true, coverageStartYmd: "2026-03-01" },
    ]);
    // Restore clean non-conflicting fixture for subsequent tests.
    await pool.query("DELETE FROM trust_wmb WHERE id = 'w-3-cobra'");
    await status.insertStaleBatch([seed]);
    const restoreClaim = (await status.claimStaleForEntity(seed, "restore"))!;
    expect(await applyComputed(plugin, "config", "worker", facts, restoreClaim.generation, restoreClaim.claimToken)).toBe(true);
  });
  it("rejects an intervening invalidation and competing claims without erasing fresh work", async () => {
    await status.insertStaleBatch([seed]);
    const claim = (await status.claimStaleForEntity(seed, "old"))!;
    expect(await status.claimStaleForEntity(seed, "competitor")).toBeUndefined();
    await status.insertStaleBatch([seed]);
    expect(await applyComputed(plugin, "config", "worker", { spans: [], issues: [] },
      claim.generation, claim.claimToken)).toBe(false);
    expect((await status.get("worker", "config"))?.status).toBe("stale");
    // A stale row still serves its last computed span while background maintenance catches up.
    expect(await maintainedStarts(state.db, ["w-3"])).toMatchObject([{ coverageStartYmd: "2026-01-01" }]);
    expect((await pool.query("SELECT count(*) FROM denorm_span")).rows[0].count).toBe("1");
  });
  it("rolls back failed replacement and publishes spans and issues together", async () => {
    await pool.query(`INSERT INTO denorm_issue(denorm_id,subject_id,month,reason,data)
      SELECT id,'benefit','2026-02-01','fixture-issue','{}' FROM denorm WHERE entity_id='worker'`);
    const claim = (await status.claimStaleForEntity(seed, "replace"))!;
    const failing = { ...plugin, write: async (...args: Parameters<typeof plugin.write>) => {
      await plugin.write(...args);
      throw new Error("forced failure after writes");
    } };
    await expect(applyComputed(failing, "config", "worker", { spans: [], issues: [] },
      claim.generation, claim.claimToken)).rejects.toThrow("forced failure");
    expect((await status.get("worker", "config"))?.status).toBe("stale");
    expect((await pool.query("SELECT count(*) FROM denorm_span")).rows[0].count).toBe("1");
    expect((await pool.query("SELECT count(*) FROM denorm_issue")).rows[0].count).toBe("1");
    expect(await applyComputed(plugin, "config", "worker", { spans: [], issues: [] },
      claim.generation, claim.claimToken)).toBe(true);
    expect(await assertCoverageEventsReady(ctx(), [], 0, 0, false)).toMatchObject({ population: 1 });
    expect((await pool.query("SELECT count(*) FROM denorm_span")).rows[0].count).toBe("0");
    expect((await pool.query("SELECT count(*) FROM denorm_issue")).rows[0].count).toBe("0");
  });
  it("refuses disabled or ambiguous producer configurations and invalid month boundaries", async () => {
    for (const configs of [[], [{ id: "config", enabled: false }],
      [{ id: "config", enabled: true }, { id: "other", enabled: true }]]) {
      const context = ctx();
      context.storage.pluginConfigs.getByKindAndPlugin = async () => configs;
      await expect(assertCoverageEventsReady(context, [], 0, 0, false)).rejects.toThrow("exactly one enabled");
    }
    await expect(pool.query(`INSERT INTO denorm_span(denorm_id,subject_id,start_month,last_month,data)
      SELECT id,'benefit','2026-02-02','2026-03-01','{}' FROM denorm`)).rejects.toThrow("denorm_span_months_check");
    await expect(pool.query(`INSERT INTO denorm_issue(denorm_id,subject_id,month,reason,data)
      SELECT id,'benefit','2026-02-02','invalid','{}' FROM denorm`)).rejects.toThrow("denorm_issue_month_check");
  });
  it("cascades both stores and uses the ending index on a representative local population", async () => {
    await pool.query(`INSERT INTO denorm_span(denorm_id,subject_id,start_month,last_month,termination_month,data)
      SELECT d.id,'benefit-' || (n % 100), date '2025-01-01', date '2025-12-01',
        date '2026-01-01' + make_interval(months => (n / 100) % 12),'{}'
      FROM denorm d CROSS JOIN generate_series(1,100000) n;
      ANALYZE denorm_span`);
    const plan = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT data FROM denorm_span WHERE subject_id='benefit-12' AND termination_month=date '2026-01-01'`);
    const text = JSON.stringify(plan.rows);
    expect(text).toContain("denorm_span_subject_termination_idx");
    process.stdout.write(`LOCAL SYNTHETIC ending lookup ${JSON.stringify(plan.rows[0]["QUERY PLAN"][0])}\n`);
    await status.clearForConfig("config");
    expect((await pool.query("SELECT count(*) FROM denorm_span")).rows[0].count).toBe("0");
    expect((await pool.query("SELECT count(*) FROM denorm_issue")).rows[0].count).toBe("0");
  });
  it("reads bounded source facts and transactionally invalidates receiving families", async () => {
    await pool.query(`
      CREATE TABLE worker_relations(id varchar PRIMARY KEY, worker_1 varchar, worker_2 varchar);
      INSERT INTO worker_relations VALUES ('family','worker','dependent');
      CREATE TABLE trust_wmb_events(id varchar PRIMARY KEY,worker_id varchar,benefit_id varchar,
        year int, month int,event_type varchar,data jsonb);
      INSERT INTO trust_wmb_events VALUES ('event','worker','benefit',2026,4,'terminate','{}');
      INSERT INTO trust_wmb_events VALUES ('restart','worker','benefit',2026,3,'restart','{}');
      CREATE TABLE fixture_coverage_decisions(id varchar PRIMARY KEY,worker_id varchar,year int,month int,
        status varchar,completed_at timestamp,result_summary jsonb);
      INSERT INTO fixture_coverage_decisions VALUES ('scan','worker',2026,4,'success',now(),
        '{"actions":[{"benefitId":"benefit","scanType":"continue","eligible":false}]}');
    `);
    const source = await createCoverageSpanSourceStorage().read("worker");
    expect(source.events).toMatchObject([{ decision: "confirmed", scanId: "scan" }]);
    expect(deriveCoverageSpans("worker", source.coverage, source.families, source.events).spans[0].ending)
      .toMatchObject({ reason: "confirmed-continuation-failure", scanId: "scan" });
    await enqueueCoverageSpanInvalidations(["worker"], "role_history_source_change");
    expect((await status.get("dependent", "config"))?.status).toBe("stale");
    const initial = (await status.claimStaleForEntity(seed, "comparison"))!;
    await applyComputed(plugin, "config", "worker",
      deriveCoverageSpans("worker", source.coverage, source.families, source.events),
      initial.generation, initial.claimToken);
    const comparisonContext = ctx();
    await status.upsertStatus({ entityId: "worker", entityType: "worker", configId: "terminate-config", status: "ok" });
    comparisonContext.input = { asOfDate: "2026-04-01" };
    comparisonContext.configData = {};
    comparisonContext.terminationPolicy = { subscribers: true, dependents: true, months: 1 };
    let transactions = 0;
    comparisonContext.storage.readOnly.query = (fn: (db: any) => unknown) => { transactions++; return fn(state.db); };
    const comparison = await compareCoverageSpanEvidence(comparisonContext, ["w-3"], ["benefit"]);
    expect(comparison.startDifferences).toEqual([]);
    expect(comparison.endingDifference).toBeNull();
    process.stdout.write(`LOCAL SYNTHETIC source comparison ${JSON.stringify({ ...comparison, transactions })}\n`);
    await enqueueCoverageSpanInvalidations(["worker"], "role_history_source_change");
    const claim = (await status.claimStaleForEntity(seed, "source-edit"))!;
    await state.db.transaction((tx: any) => state.context.run(tx, async () => {
      await tx.execute((await import("drizzle-orm")).sql`UPDATE trust_wmb SET month = 4 WHERE id = 'w-3'`);
      await enqueueCoverageSpanInvalidations(["worker"], "role_history_source_change");
    }));
    expect(await applyComputed(plugin, "config", "worker", facts, claim.generation, claim.claimToken)).toBe(false);
    const corrected = await createCoverageSpanSourceStorage().read("worker");
    expect(deriveCoverageSpans("worker", corrected.coverage, corrected.families, corrected.events).spans[0].ending).toBeNull();
    // A newer scan by another owner that only mentions this person does not
    // contradict the ending the producer emitted from their own scan.
    await pool.query(`INSERT INTO fixture_coverage_decisions VALUES ('subscriber-scan','subscriber',2026,4,'success',
      now() + interval '1 minute',
      '{"people":[{"workerId":"worker"}],"actions":[{"workerId":"worker","benefitId":"benefit","scanType":"start","eligible":false}]}')`);
    expect((await createCoverageSpanSourceStorage().read("worker")).events)
      .toMatchObject([{ decision: "confirmed", scanId: "scan" }]);
    await pool.query(`UPDATE fixture_coverage_decisions SET result_summary =
      '{"actions":[{"benefitId":"benefit","scanType":"continue","eligible":true}]}' WHERE id = 'scan'`);
    expect((await createCoverageSpanSourceStorage().read("worker")).events)
      .toMatchObject([{ decision: "contradicted", scanId: "subscriber-scan" }]);
  });
  it("refuses apparently ready empty spans until upstream endings are complete and enabled", async () => {
    await status.insertStaleBatch([seed]);
    const claim = (await status.claimStaleForEntity(seed, "ahead-of-upstream"))!;
    await applyComputed(plugin, "config", "worker", { spans: [], issues: [] }, claim.generation, claim.claimToken);
    await status.clearForConfig("terminate-config");
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, true)).rejects.toThrow("trust-wmb-terminate");
    await status.upsertStatus({ entityId: "worker", entityType: "worker", configId: "terminate-config", status: "stale" });
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, true)).resolves.toMatchObject({
      population: 1,
      staleMaintenance: { coverageSpans: 0, terminationEvents: 1, total: 1 },
    });
    await status.upsertStatus({ entityId: "worker", entityType: "worker", configId: "terminate-config", status: "error" });
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, true)).rejects.toThrow("trust-wmb-terminate");
    await status.upsertStatus({ entityId: "worker", entityType: "worker", configId: "terminate-config", status: "ok" });
    await pool.query("UPDATE plugin_configs SET enabled=false WHERE id='terminate-config'");
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, true)).rejects.toThrow("exactly one enabled");
    await pool.query("UPDATE plugin_configs SET enabled=true WHERE id='terminate-config'");
    const readyBefore = await assertCoverageEventsReady(ctx(), [], 0, 0, true);
    expect(readyBefore).toMatchObject({ population: 1, staleMaintenance: { coverageSpans: 0, terminationEvents: 0, total: 0 } });
    await pool.query(`ALTER TABLE trust_wmb_events ALTER COLUMN id SET DEFAULT gen_random_uuid();
      CREATE UNIQUE INDEX fixture_event_key ON trust_wmb_events(worker_id,year,month,benefit_id,event_type)`);
    await createTrustWmbEventsStorage().replaceForWorkerAndType("worker", "terminate", [
      { benefitId: "benefit", year: 2026, month: 5, data: { failedPlugins: [] } },
    ]);
    // Completion of upstream maintenance invalidates an already-ready empty
    // downstream answer in the SAME transaction as the newly retained event.
    const staleAfter = await assertCoverageEventsReady(ctx(), [], 0, 0, true);
    expect(staleAfter).toMatchObject({ population: 1, staleMaintenance: { coverageSpans: 1, terminationEvents: 0, total: 1 } });
    expect(staleAfter.revision).not.toBe(readyBefore.revision);
  });
  it("converges upstream catch-up without re-invalidating identical termination evidence", async () => {
    const events = createTrustWmbEventsStorage();
    const markReady = async () => {
      for (const entityId of ["worker", "dependent"]) {
        const claim = await status.claimStaleForEntity({ ...seed, entityId }, `ready-${entityId}`);
        if (claim) await applyComputed(plugin, "config", entityId, facts, claim.generation, claim.claimToken);
      }
    };
    await markReady();
    const before = await status.get("worker", "config");
    const familyBefore = await status.get("dependent", "config");
    const desired = [{ benefitId: "benefit", year: 2026, month: 5, data: { failedPlugins: [] } }];
    // Repeated upstream computation, including reordered JSON object keys,
    // must not change generation, timestamps, claims or status.
    for (let i = 0; i < 3; i++) await events.replaceForWorkerAndType("worker", "terminate", desired);
    expect(await status.get("worker", "config")).toEqual(before);
    expect(await status.get("dependent", "config")).toEqual(familyBefore);
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, true)).resolves.toMatchObject({ population: 1 });
    expect(await status.countByStatusForConfig("config")).toMatchObject({ stale: 0, error: 0 });

    // A finite second upstream batch genuinely changes evidence after zero.
    await events.replaceForWorkerAndType("worker", "terminate", [
      { ...desired[0], data: { failedPlugins: [], provenance: "coverage_inferred" } },
    ]);
    for (const entityId of ["worker", "dependent"])
      expect(await status.get(entityId, "config")).toMatchObject({ status: "stale" });
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, true)).resolves.toMatchObject({
      population: 1,
      staleMaintenance: { coverageSpans: 1, terminationEvents: 0, total: 1 },
    });
    await markReady();
    const inferred = await status.get("worker", "config");
    await events.replaceForWorkerAndType("worker", "terminate", [
      { ...desired[0], data: { provenance: "coverage_inferred", failedPlugins: [] } },
    ]);
    expect(await status.get("worker", "config")).toEqual(inferred);
    // Scan replacement cannot erase inferred evidence when no scan confirms it.
    await events.replaceForWorkerAndType("worker", "terminate", []);
    expect(await status.get("worker", "config")).toEqual(inferred);
    // But a confirmed scan at that key changes authority and must invalidate.
    await events.replaceForWorkerAndType("worker", "terminate", desired);
    expect(await status.get("worker", "config")).toMatchObject({ status: "stale", generation: inferred!.generation + 1 });
    await markReady();
    // Removing confirmed evidence invalidates both receivers, atomically.
    await expect(state.db.transaction((tx: unknown) => state.context.run(tx, async () => {
      await events.replaceForWorkerAndType("worker", "terminate", []);
      expect(await status.get("dependent", "config")).toMatchObject({ status: "stale" });
      throw new Error("rollback fixture");
    }))).rejects.toThrow("rollback fixture");
    expect(await status.get("worker", "config")).toMatchObject({ status: "ok" });
    await events.replaceForWorkerAndType("worker", "terminate", []);
    expect(await status.get("dependent", "config")).toMatchObject({ status: "stale" });
    await markReady();
    const empty = await status.get("worker", "config");
    await events.replaceForWorkerAndType("worker", "terminate", []);
    expect(await status.get("worker", "config")).toEqual(empty);
    await expect(assertCoverageEventsReady(ctx(), [], 0, 0, true)).resolves.toMatchObject({ population: 1 });
    // Preserve the confirmed-event fixture used by the later scan-reset test.
    await events.replaceForWorkerAndType("worker", "terminate", desired);
    await markReady();
  });
  it("admits an explicit failed-check retry and reads completed recomputation instead of replaying failure", async () => {
    await pool.query(`CREATE TABLE wizards(id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      date timestamp NOT NULL DEFAULT now(),type varchar NOT NULL,status varchar NOT NULL,
      current_step varchar,entity_id varchar,data jsonb)`);
    const wizards = createWizardStorage();
    const wizard = await wizards.create({ type: "trust_provider_edi", status: "draft", data: {} });
    const admit = async (runId: string) => {
      const fresh = (await wizards.getById(wizard.id))!;
      return wizards.writeStepProgress(wizard.id, "coverage", runId,
        { status: "in_progress", error: null, failedAt: null, startedAt: new Date().toISOString() },
        true, {}, undefined, undefined, wizard.type, "safe-retry", fresh.data);
    };
    await enqueueCoverageSpanInvalidations(["worker"], "role_history_source_change");
    const failedClaim = (await status.claimStaleForEntity(seed, "blocking-failure"))!;
    await status.markErrorIfGeneration(seed, failedClaim.generation, failedClaim.claimToken, "fixture failure");
    expect(await admit("failed-check")).toBeDefined();
    let failure = "";
    try { await assertCoverageEventsReady(ctx(), [], 0, 0, true); }
    catch (error) { failure = (error as Error).message; }
    expect(failure).toContain("1 failed");
    await wizards.writeStepProgress(wizard.id, "coverage", "failed-check",
      { status: "failed", error: failure, failedAt: new Date().toISOString() });
    await status.insertStaleBatch([seed]);
    for (const entityId of ["worker", "dependent"]) {
      const claim = (await status.claimStaleForEntity({ ...seed, entityId }, `retry-${entityId}`))!;
      await applyComputed(plugin, "config", entityId, facts, claim.generation, claim.claimToken);
    }
    // Completing maintenance doesn't rewrite the old wizard's observation.
    expect((await wizards.getById(wizard.id))?.data).toMatchObject({
      progress: { coverage: { status: "failed", error: failure } },
    });
    const started = await admit("fresh-check");
    expect(started?.data).toMatchObject({ progress: { coverage: {
      status: "in_progress", runId: "fresh-check", error: null, failedAt: null,
      attempts: [expect.objectContaining({ status: "failed", error: failure })],
    } } });
    expect(await admit("duplicate")).toBeUndefined();
    const ready = await assertCoverageEventsReady(ctx(), [], 0, 0, true);
    expect(await status.countByStatusForConfig("config")).toMatchObject({ ok: 2, stale: 0, error: 0 });
    await wizards.writeStepProgress(wizard.id, "coverage", "fresh-check", { status: "completed" },
      false, { coverageSnapshot: { population: ready.population, checkedAt: new Date().toISOString() } });
    expect(await wizards.writeStepProgress(wizard.id, "coverage", "failed-check",
      { status: "failed", error: failure })).toBeUndefined();
    expect((await wizards.getById(wizard.id))?.data).toMatchObject({
      progress: { coverage: { status: "completed", runId: "fresh-check", error: null } },
      coverageSnapshot: { population: 1 },
    });
  });
  it("scopes unsupported ending issues to enabled roles and refuses unknown roles", async () => {
    const context = ctx();
    context.input = { asOfDate: "2026-04-01" };
    context.configData = {};
    const d = (await status.get("worker", "config"))!;
    for (const sourceRelationId of [null, "family"]) for (const reason of ["unsupported-termination", "contradicted-inference"]) {
      const issue = { workerId: "worker", benefitId: "benefit", month: "2026-04-01",
        reason, eventId: "event", relatedRecords: [],
        records: [{ sourceRelationId }] };
      await payload.replace(d.id, [], [{ subjectId: "benefit", month: issue.month, reason: issue.reason, data: issue }]);
      context.terminationPolicy = { subscribers: sourceRelationId !== null, dependents: sourceRelationId === null, months: 1 };
      await expect(maintainedTerminations(context, ["benefit"])).resolves.toMatchObject({ selected: [] });
      context.terminationPolicy = { subscribers: sourceRelationId === null, dependents: sourceRelationId !== null, months: 1 };
      await expect(maintainedTerminations(context, ["benefit"])).rejects.toThrow(reason);
    }
    await payload.replace(d.id, [], [{ subjectId: "benefit", month: "2026-04-01",
      reason: "termination-coverage-missing", data: { records: [], workerId: "worker" } }]);
    await expect(maintainedTerminations(context, ["benefit"])).rejects.toThrow("needs correction");
    await payload.replace(d.id, [], []);
  });
  it("resumes bounded backfill and drains representative synthetic worker spans", async () => {
    await pool.query(`INSERT INTO workers (id) SELECT 'population-' || n FROM generate_series(1,1000) n`);
    const workers = createWorkerStorage({} as never);
    const started = performance.now(), before = process.memoryUsage();
    let enqueued = 0, batches = 0, applied = 0;
    for (;;) {
      const ids = await workers.findIdsMissingDenorm("config", 200);
      if (!ids.length) break;
      expect(ids.length).toBeLessThanOrEqual(200);
      enqueued += await status.insertStaleBatch(ids.map(entityId => ({ ...seed, entityId })));
      batches++;
      // A repeated source enumeration must advance, not requeue old work.
    }
    expect(enqueued).toBe(1000);
    expect(batches).toBe(5);
    for (;;) {
      const claims = await status.claimStaleBatchForConfig("config", 200, `batch-${applied}`);
      if (!claims.length) break;
      for (const claim of claims) {
        const coverage = Array.from({ length: 24 }, (_, i) => ({
          id: `${claim.entityId}-${i}`, workerId: claim.entityId, benefitId: "benefit",
          year: 2025 + Math.floor(i / 12), month: i % 12 + 1,
          employerId: `ordinary-${i}`, employerSiriusId: "ordinary", sourceRelationId: null,
        }));
        const data = deriveCoverageSpans(claim.entityId, coverage, [], []);
        expect(data.spans).toHaveLength(1);
        if (await applyComputed(plugin, "config", claim.entityId, data, claim.generation, claim.claimToken)) applied++;
      }
    }
    expect(applied).toBeGreaterThanOrEqual(1000);
    const readinessStarted = performance.now();
    expect(await assertCoverageEventsReady(ctx(), [], 0, 0, false)).toMatchObject({ population: 1001 });
    process.stdout.write(`LOCAL SYNTHETIC bounded backfill ${JSON.stringify({
      population: 1000, coverageMonthsPerWorker: 24, enqueued, enqueueBatches: batches, applied,
      elapsedMs: Math.round(performance.now() - started),
      readinessMs: Math.round(performance.now() - readinessStarted),
      before, after: process.memoryUsage(),
    })}\n`);
  }, 60_000);

});
