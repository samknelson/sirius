import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

const state = vi.hoisted(() => ({
  db: null as any, pool: null as any, storage: {} as any,
  emit: vi.fn(async () => undefined),
  scan: vi.fn(async () => undefined),
  charges: vi.fn(async (_context?: unknown) => ({ executed: [], notifications: [] })),
  handlers: new Map<string, (payload: any) => Promise<void>>(),
  enqueue: vi.fn(async () => ({ job: { id: "fixture-scan" }, deduplicated: false })),
}));
vi.mock("../../../../server/storage/db", () => ({ get db() { return state.db; }, get pool() { return state.pool; } }));
vi.mock("../../server/storage", () => ({ storage: state.storage }));
vi.mock("../../../../server/storage/database", () => ({ storage: state.storage }));
vi.mock("../../../../server/storage/unified-options", () => ({
  createUnifiedOptionsStorage: () => ({ list: async () => [{ id: "echp", code: "ECHP" }] }),
}));
vi.mock("../../../../server/plugins/ledger/charge/registry", () => ({ registerChargePlugin: vi.fn() }));
vi.mock("../../server/plugins/trust/eligibility/plugins/sitespecific-bao-buildup", () => ({ fetchBuildupStatus: vi.fn() }));
vi.mock("../../../../server/services/policy-resolution", () => ({ resolveEmployerPolicyAsOf: vi.fn() }));
vi.mock("../../server/services/sitespecific/bao/dc-grant", () => ({ isDcFundEmployer: async () => false }));
vi.mock("../../../../server/services/component/cache", () => ({
  isComponentEnabledSync: () => true, isCacheInitialized: () => true,
}));
vi.mock("../../../../server/plugins/trust/eligibility/registry", () => ({ eligibilityPluginRegistry: { get: () => undefined } }));
vi.mock("../../../../server/services/wmb-scan-queue", () => ({
  enqueueMonthScan: state.enqueue, processNextQueueJob: async () => ({ processed: false }),
  tryImmediateScan: async () => false, PER_WORKER_AUTO_TRIGGER_SOURCES: [],
}));
vi.mock("../../../../server/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  storageLogger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock("../../../../server/services/event-bus", () => ({
  eventBus: {
    emit: state.emit,
    on: (spec: any) => { state.handlers.set(spec.event, spec.handler); return spec.event; },
    off: (event: string) => state.handlers.delete(event),
  },
  EventType: { HOURS_SAVED: "hours_saved", WORKER_EMPLOYMENT_SAVED: "employment_saved" },
}));
vi.mock("../../../../server/plugins/ledger/charge", () => ({
  executeChargePlugins: state.charges, TriggerType: { HOURS_SAVED: "hours_saved" },
}));

// Explicit operational verification only. It creates a private PostgreSQL
// cluster and NEVER reads DATABASE_URL or touches application records.
describe.skipIf(process.env.BAO_STALE_EMPLOYMENT_PG !== "1")("stale employment mutation safety (disposable PostgreSQL)", () => {
  let root: string;
  let started = false;
  let hours: import("../../../../server/storage/worker-hours").WorkerHoursStorage;
  let stale: import("../../server/storage/stale-employment").BaoStaleEmploymentStorage;
  let service: typeof import("../../server/services/bao-stale-employment-termination").terminateStaleBaoEmployment;
  const asOf = new Date(2025, 1, 1);
  const query = async (sql: string, values: unknown[] = []) => (await state.pool.query(sql, values)).rows;
  const report = (worker = "a", employer = "e1", year = 2024, month = 1, status = "active", count = 0, day = 1) =>
    query(`INSERT INTO worker_hours (worker_id,employer_id,year,month,day,employment_status_id,hours,home,job_title)
      VALUES ($1,$2,$3,$4,$5,$6,$7,true,'Cook') RETURNING *`, [worker, employer, year, month, day, status, count]);

  beforeAll(async () => {
    root = mkdtempSync(`${tmpdir()}/bao-stale-employment-`);
    execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], { stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/log`, "-o", `-k ${root} -h ''`, "-w", "start"], { stdio: "ignore" });
    started = true;
    state.pool = new pg.Pool({ host: root, user: "postgres", database: "postgres", max: 8, statement_timeout: 10000 });
    state.db = drizzle(state.pool);
    await query(`
      CREATE TABLE options_employment_status (id varchar PRIMARY KEY, name text, code text, employed boolean, description text);
      CREATE TABLE employers (id varchar PRIMARY KEY, sirius_id varchar, name text, is_active boolean);
      INSERT INTO employers VALUES ('e1','1','Fixture Employer One',true),('e2','2','Fixture Employer Two',true);
      INSERT INTO options_employment_status VALUES ('active','Active','active',true,null),
        ('term','Terminated','terminated',false,null),('unknown','Unknown','unknown',null,null);
      CREATE TABLE worker_hours (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), worker_id varchar NOT NULL,
        employer_id varchar NOT NULL, year integer NOT NULL, month integer NOT NULL, day integer NOT NULL,
        employment_status_id varchar, hours double precision, home boolean NOT NULL DEFAULT false, job_title text,
        UNIQUE (worker_id,employer_id,year,month,day));
    `);
    const { createWorkerHoursStorage } = await import("../../../../server/storage/worker-hours");
    hours = createWorkerHoursStorage(state.scan);
    const { createAdvisoryLockStorage } = await import("../../../../server/storage/advisory-lock");
    const { createBaoStaleEmploymentStorage } = await import("../../server/storage/stale-employment");
    stale = createBaoStaleEmploymentStorage();
    Object.assign(state.storage, { workerHours: hours, baoStaleEmployment: stale, advisoryLock: createAdvisoryLockStorage(state.pool) });
    service = (await import("../../server/services/bao-stale-employment-termination")).terminateStaleBaoEmployment;
  });
  beforeEach(async () => {
    await query("TRUNCATE worker_hours");
    await query("UPDATE options_employment_status SET employed=false WHERE id='term'");
    state.emit.mockClear(); state.scan.mockClear(); state.charges.mockClear();
  });
  afterAll(async () => {
    await state.pool?.end();
    if (started) execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
    if (root) rmSync(root, { recursive: true, force: true });
  });

  it("counts zero-hour reports, respects full months, catches up on day one and preserves home/job title", async () => {
    await report();
    expect(await stale.getStaleEmploymentCandidates(new Date(2025, 0, 31))).toHaveLength(0);
    expect((await service("test", "term", asOf)).prospective).toBe(1);
    expect(await query("SELECT * FROM worker_hours")).toHaveLength(1);
    expect(state.charges).not.toHaveBeenCalled();
    expect(state.emit).not.toHaveBeenCalled();
    expect(state.scan).not.toHaveBeenCalled();
    expect((await service("live", "term", new Date(2026, 11, 1))).created).toBe(1);
    expect(await query("SELECT * FROM worker_hours WHERE employment_status_id='term'")).toEqual([
      expect.objectContaining({ year: 2025, month: 2, day: 1, hours: 0, home: true, job_title: "Cook" }),
    ]);
    expect(await hours.getCurrentEmployment("a")).toEqual([{ employerId: "e1", home: true, jobTitle: "Cook" }]);
    expect((await hours.getWorkerHoursCurrent("a"))[0].employmentStatus.employed).toBe(false);
    expect(state.emit).toHaveBeenCalledTimes(1);
    expect(state.scan).toHaveBeenCalledTimes(1);
    expect(state.charges).toHaveBeenCalledTimes(1);
    expect((await service("live", "term", new Date(2026, 11, 1))).created).toBe(0);
    expect(state.emit).toHaveBeenCalledTimes(1);
  });

  it("selects each employer independently, latest day wins, and future/unknown/non-employed reports exclude older history", async () => {
    await report("a", "e1");
    await report("a", "e2", 2024, 12);
    await report("b", "e1"); await report("b", "e1", 2027, 1);
    await report("c", "e1", 2024, 1, "term", 0, 2); await report("c", "e1");
    await report("d", "e1", 2024, 1, "unknown");
    await report("f", "e1", 2024, 1, "missing");
    expect((await stale.getStaleEmploymentCandidates(asOf)).map(row => [row.workerId, row.employerId])).toEqual([["a", "e1"]]);
    expect(await stale.getStaleEmploymentCandidates(asOf, { workerId: "a", employerId: "e1" }, 1)).toEqual([]);
    expect((await service("live", "term", asOf)).created).toBe(1);
    expect((await hours.getWorkerHoursCurrent("a")).find(row => row.employerId === "e2").employmentStatus.employed).toBe(true);
  });

  it("rechecks a later report and refuses occupied target identities without writes or events", async () => {
    await report();
    const [candidate] = await stale.getStaleEmploymentCandidates(asOf);
    await report("a", "e1", 2024, 2);
    const insert = vi.fn();
    expect(await stale.withStaleEmploymentRecheck(candidate, "term", asOf, insert)).toBe("skipped");
    await report("a", "e1", 2025, 2, "active", 80);
    expect(await stale.withStaleEmploymentRecheck(candidate, "term", asOf, insert)).toBe("conflicted");
    expect(insert).not.toHaveBeenCalled();
    expect((await query("SELECT hours FROM worker_hours WHERE year=2025"))[0].hours).toBe(80);
    expect(state.emit).not.toHaveBeenCalled();
  });

  it("rejects missing, employed, unknown, deleted, and reclassified target status in test, live and transactional recheck", async () => {
    await report();
    const [candidate] = await stale.getStaleEmploymentCandidates(asOf);
    for (const status of [undefined, "", "absent", "active", "unknown"]) {
      for (const mode of ["test", "live"] as const) await expect(service(mode, status, asOf)).rejects.toThrow("Employed=false");
    }
    await query("UPDATE options_employment_status SET employed=true WHERE id='term'");
    await expect(stale.withStaleEmploymentRecheck(candidate, "term", asOf, vi.fn())).rejects.toThrow("Employed=false");
    expect(await query("SELECT * FROM worker_hours")).toHaveLength(1);
    expect(state.charges).not.toHaveBeenCalled();
  });

  it("rolls back interrupted/failed lifecycle work, emits nothing on rollback, and safely retries", async () => {
    await report();
    state.charges.mockRejectedValueOnce(new Error("simulated interruption"));
    expect(await service("live", "term", asOf)).toMatchObject({ failed: 1, created: 0 });
    expect(await query("SELECT * FROM worker_hours")).toHaveLength(1);
    expect(state.emit).not.toHaveBeenCalled();
    expect(state.scan).not.toHaveBeenCalled();
    expect(await service("live", "term", asOf)).toMatchObject({ failed: 0, created: 1 });
    expect(state.emit).toHaveBeenCalledTimes(1);
  });

  it("serializes overlapping runs and skips busy upload/correction employers", async () => {
    await report();
    const lease = await state.storage.advisoryLock.tryAcquireSession("bao-employer-hours:e1", { timeoutMs: 0 });
    try {
      expect(await service("live", "term", asOf)).toMatchObject({ conflicted: 1, created: 0 });
    } finally { await lease.release(); }
    const results = await Promise.all([service("live", "term", asOf), service("live", "term", asOf)]);
    expect(results.reduce((sum, result) => sum + result.created, 0)).toBe(1);
    expect(await query("SELECT * FROM worker_hours WHERE employment_status_id='term'")).toHaveLength(1);
    expect(state.emit).toHaveBeenCalledTimes(1);
  });

  it("waits for a competing real hours transaction before rechecking its latest report", async () => {
    await report();
    const [candidate] = await stale.getStaleEmploymentCandidates(asOf);
    const writer = await state.pool.connect();
    try {
      await writer.query("BEGIN");
      await writer.query(`INSERT INTO worker_hours(worker_id,employer_id,year,month,day,employment_status_id,hours)
        VALUES ('a','e1',2024,12,1,'active',40)`);
      const insert = vi.fn();
      const attempt = stale.withStaleEmploymentRecheck(candidate, "term", asOf, insert);
      await writer.query("COMMIT");
      expect(await attempt).toBe("skipped");
      expect(insert).not.toHaveBeenCalled();
    } finally { await writer.query("ROLLBACK"); writer.release(); }
  });

  it("passes the committed zero-hour change through real BAO hourly/ECHP reconciliation without touching unrelated money", async () => {
    await report("a", "e1", 2024, 1, "active", 100);
    await service("live", "term", asOf);
    const context = state.charges.mock.calls[0][0] as any;
    const unrelated = { id: "old-charge", amount: "150.00", referenceId: "old-hours", chargePluginKey: "old-key" };
    const entries = [unrelated];
    const remove = vi.fn();
    Object.assign(state.storage, {
      ledger: {
        ea: { getOrCreate: async () => ({ id: "fixture-ea" }) },
        entries: {
          getByChargePluginKey: async (_plugin: string, key: string) => entries.find(row => row.chargePluginKey === key),
          getByReference: async (_kind: string, id: string) => entries.filter(row => row.referenceId === id),
          getByReferenceAndConfig: async (id: string) => entries.filter(row => row.referenceId === id),
          delete: remove,
        },
      },
      baoEmployerRates: { getEffectiveRate: async () => ({ id: "rate", rate: "12.50" }) },
    });
    const { baoHourlyChargePlugin } = await import("../../server/plugins/ledger/charge/plugins/sitespecific-bao-hourly");
    const { BaoEchpChargePlugin } = await import("../../server/plugins/ledger/charge/plugins/sitespecific-bao-echp");
    const config = { id: "fixture-config", account: "fixture-account", settings: {} } as any;
    const hourly = await baoHourlyChargePlugin.execute(context, config);
    const echp = await new BaoEchpChargePlugin().execute(context, {
      ...config, settings: { breakpoints: [{ maxHoursWorked: 100, price: 40 }] },
    });
    expect(hourly.success).toBe(true); expect(hourly.transactions).toEqual([]);
    expect(echp.success).toBe(true); expect(echp.transactions).toEqual([]);
    expect(remove).not.toHaveBeenCalled();
    expect(entries).toEqual([unrelated]);
  });

  it("queues the effective historical month through the real coverage-rescan listener", async () => {
    // Real handler/buffer/horizon logic; only the queue execution boundary is
    // stubbed, so verification cannot run a real benefits scan.
    state.storage.pluginConfigs = { search: async () => [] };
    const enqueueWorker = vi.fn(async () => ({ id: "worker-scan" }));
    state.storage.wmbScanQueue = {
      getWorkerQueueEntry: async () => null, enqueueWorker,
    };
    state.emit.mockImplementation(async (event?: any, payload?: any) => { await state.handlers.get(event)?.(payload); });
    const { initWmbAutoRescan, shutdownWmbAutoRescan } = await import("../../../trust.benefits.scan/server/services/wmb-auto-rescan");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      initWmbAutoRescan();
      await report();
      expect((await service("live", "term", asOf)).created).toBe(1);
      await vi.advanceTimersByTimeAsync(5001);
      expect(enqueueWorker).toHaveBeenCalledWith("a", 2, 2025, expect.any(String));
    } finally {
      shutdownWmbAutoRescan();
      vi.useRealTimers();
      state.emit.mockImplementation(async () => undefined);
    }
  });
});
