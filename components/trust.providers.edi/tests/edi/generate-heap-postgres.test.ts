import "./fixtures/coverage-classification";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getHeapStatistics, setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { appendFileSync } from "node:fs";
import { tmpdir } from "node:os";

// Opt-in (EDI_GENERATE_HEAP_PG=1), on the isolated cluster only:
//   EDI_GENERATE_HEAP_PG=1 NODE_OPTIONS="--max-old-space-size=384 --max-semi-space-size=8" \
//     npx vitest run -c vitest.wizard-isolated.config.ts components/trust.providers.edi/tests/edi/generate-heap-postgres.test.ts
// EDI_GENERATE_HEAP_PEOPLE sets the subscriber count (default 3,000). The whole
// Generate step runs for real — first read, file rows, final validation — on
// fictional people. It measures peak heap/RSS and proves refusals stay whole.
const fixture = vi.hoisted(() => ({ logs: [] as Array<{ message: string; meta: any }> }));
vi.mock("../../../../server/logger", () => {
  const record = (message: string, meta: any) => { if (meta?.service === "edi-coverage") fixture.logs.push({ message, meta }); };
  return {
    storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
    logger: { debug: vi.fn(), info: record, warn: record, error: vi.fn() },
  };
});
vi.mock("../../../../server/services/component/cache", async original => ({
  ...await original<typeof import("../../../../server/services/component/cache")>(),
  isComponentEnabledSync: () => true,
}));
import { storage } from "../../../../server/storage";
import { db, databaseSourceInfo } from "../../../../server/storage/db";
import { COVERAGE_SPAN_PLUGIN } from "../../../trust.benefits/shared/coverage-span";
import "../../server/plugins/trust/provider-edi/plugins/sitespecific-smf-carelon";
import { trustProviderEdiWizardPlugin } from "../../server/plugins/wizards/plugins/trust-provider-edi";
import { CoverageBudgetError, processMemoryLimit, rssLimitBytes } from "../../server/plugins/trust/provider-edi/coverage-budget";

const PEOPLE = Number(process.env.EDI_GENERATE_HEAP_PEOPLE ?? 3000);
/** Measurements are appended here (vitest hides passing tests' console output). */
const REPORT = process.env.EDI_GENERATE_HEAP_REPORT ?? `${tmpdir()}/edi-generate-heap.log`;
const MiB = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MiB`;
const runStep = trustProviderEdiWizardPlugin.steps.find(s => s.id === "run")!;
// A full collection for honest baselines (the budget obtains its own the same way).
setFlagsFromString("--expose-gc");
const collect: () => void = runInNewContext("gc");
setFlagsFromString("--no-expose-gc");

describe.skipIf(process.env.EDI_GENERATE_HEAP_PG !== "1" || (databaseSourceInfo as any).source !== "isolated-test")
  ("Carelon Generate on real PostgreSQL within the heap safeguard", () => {
  beforeAll(async () => {
    // Every third subscriber covers a spouse: dependents follow the
    // relationship, and medical coverage is the supplemental evidence.
    const statements = [
      sql`INSERT INTO options_trust_benefit_type (id, name) VALUES ('type-medical', 'Medical'), ('type-eap', 'EAP')`,
      sql`INSERT INTO trust_benefits (id, name, sirius_id, benefit_type) VALUES
        ('carelon', 'Fictional EAP', 'CARELONEAP', 'type-eap'), ('medical', 'Fictional Medical', 'M', 'type-medical')`,
      sql`INSERT INTO employers (id, name, sirius_id) VALUES ('employer', 'Fictional Employer', '100'), ('other-employer', 'Other Fictional Employer', '200')`,
      sql`INSERT INTO options_worker_relation_type (id, sirius_id, name) VALUES ('spouse', 'SP', 'Spouse')`,
      sql`INSERT INTO plugin_configs (id, plugin_kind, plugin_id, name, enabled, data)
        VALUES ('span-config', 'denorm', ${COVERAGE_SPAN_PLUGIN}, 'Coverage spans', true, '{}')`,
      sql`INSERT INTO contacts (id, display_name, given, family, birth_date)
        SELECT p, 'Fictional ' || p, 'Fictional', p, DATE '1980-01-01' + (i % 9000)
        FROM generate_series(1, ${PEOPLE}::int) i, LATERAL (VALUES ('s' || lpad(i::text, 7, '0')), ('d' || lpad(i::text, 7, '0'))) v(p)
        WHERE p LIKE 's%' OR i % 3 = 0`,
      sql`INSERT INTO workers (id, contact_id, ssn) SELECT id, id, '9' || lpad(row_number() OVER (ORDER BY id)::text, 8, '0') FROM contacts`,
      sql`INSERT INTO worker_relations (id, worker_1, worker_2, relation_type)
        SELECT 'r' || substr(id, 2), 's' || substr(id, 2), id, 'spouse' FROM workers WHERE id LIKE 'd%'`,
      sql`INSERT INTO trust_wmb (id, month, year, worker_id, employer_id, benefit_id, source_relation_id)
        SELECT 'wmb-c-' || id, 11, 2026, id, 'employer', 'carelon', CASE WHEN id LIKE 'd%' THEN 'r' || substr(id, 2) END FROM workers
        UNION ALL SELECT 'wmb-m-' || id, 11, 2026, id, 'employer', 'medical', NULL FROM workers WHERE id LIKE 's%'`,
      sql`INSERT INTO denorm (id, entity_id, entity_type, config_id, status)
        SELECT 'denorm-' || id, id, 'worker', 'span-config', 'ok' FROM workers`,
      sql`INSERT INTO denorm_span (denorm_id, subject_id, start_month, last_month, data)
        SELECT 'denorm-' || id, 'carelon', DATE '2026-01-01', DATE '2026-11-01', jsonb_build_object('usable', true,
          'continuityStartMonth', '2026-01-01', 'isCobra', false,
          'sourceRelationId', CASE WHEN id LIKE 'd%' THEN 'r' || substr(id, 2) END) FROM workers`,
    ];
    for (const statement of statements) await db.execute(statement);
    await db.execute(sql`ANALYZE`);
  }, 600_000);
  afterEach(() => { vi.restoreAllMocks(); fixture.logs.length = 0; });

  async function generate(onProgress: (phase: string) => Promise<void> | void = () => {}) {
    const runId = randomUUID();
    const [wizard] = await db.execute(sql`INSERT INTO wizards (type, status, data) VALUES ('trust_provider_edi', 'in_progress', ${JSON.stringify({
      config: { configId: "carelon-config", pluginId: "sitespecific-smf-carelon", data: {} },
      input: { asOfDate: "2026-11-15" },
      terminationPolicy: { explicitSubscriberTerminations: false, explicitDependentTerminations: false, terminationLookbackMonths: 1 },
      progress: { run: { status: "in_progress", runId } },
    })}::jsonb) RETURNING id`).then(r => r.rows as { id: string }[]);
    const record = (await storage.wizards.getById(wizard.id))!;
    // `final*`: from the start of final validation; `liveAtFinal` is what the
    // first read and generation still hold then, after a full collection.
    const peak = { heap: 0, rss: 0, finalHeap: 0, finalRss: 0, liveAtFinal: 0 };
    const sample = () => {
      const m = process.memoryUsage();
      peak.heap = Math.max(peak.heap, m.heapUsed); peak.rss = Math.max(peak.rss, m.rss);
      if (peak.liveAtFinal) { peak.finalHeap = Math.max(peak.finalHeap, m.heapUsed); peak.finalRss = Math.max(peak.finalRss, m.rss); }
    };
    const timer = setInterval(sample, 5);
    collect();
    const baseline = process.memoryUsage().heapUsed;
    const started = performance.now();
    try {
      const result = await runStep.run!({
        wizardId: wizard.id, wizard: record, runId, input: {}, req: {} as never, storage,
        reportProgress: async (_percent, details) => {
          if (!peak.liveAtFinal && details?.phase?.startsWith("Final evidence validation")) {
            collect();
            peak.liveAtFinal = process.memoryUsage().heapUsed;
          }
          sample();
          if (details?.phase) await onProgress(details.phase);
        },
      });
      return { wizardId: wizard.id, result, error: null, peak, baseline, ms: performance.now() - started };
    } catch (error) {
      return { wizardId: wizard.id, result: null, error, peak, baseline, ms: performance.now() - started };
    } finally {
      clearInterval(timer);
      sample();
    }
  }
  const report = (label: string, run: Awaited<ReturnType<typeof generate>>) => {
    const memLimit = processMemoryLimit();
    appendFileSync(REPORT, `[generate-heap] ${label}: ` +
      `people=${PEOPLE} heapLimit=${MiB(getHeapStatistics().heap_size_limit)} ` +
      `memLimit=${MiB(memLimit.bytes)}(${memLimit.source}) rssLimit=${MiB(rssLimitBytes())} ` +
      `baseline=${MiB(run.baseline)} peakHeap=${MiB(run.peak.heap)} peakRss=${MiB(run.peak.rss)} ` +
      `liveAtFinal=${MiB(run.peak.liveAtFinal)} finalPeakHeap=${MiB(run.peak.finalHeap)} finalPeakRss=${MiB(run.peak.finalRss)} ` +
      `ms=${Math.round(run.ms)} confirmations=${fixture.logs.filter(l => l.meta.event === "memory-confirmation").length} ` +
      `slowest=${fixture.logs.filter(l => l.meta.event === "phase-end").sort((a, b) => b.meta.milliseconds - a.meta.milliseconds)
        .slice(0, 3).map(l => `${l.meta.phase}:${l.meta.milliseconds}ms`).join(",")}\n`);
  };

  it("generates the whole file, final validation included", async () => {
    const run = await generate();
    report("success", run);
    if (run.error) throw run.error;
    expect(run.result).toMatchObject({ status: "completed" });
    const rows = await storage.wizards.getReportData(run.wizardId);
    expect(rows.filter(r => !String(r.pk).startsWith("__")).length).toBe(PEOPLE + Math.floor(PEOPLE / 3));
    const passes = new Set(fixture.logs.map(l => l.meta.evidencePass));
    expect(passes).toEqual(new Set(["first-read", "final-validation"]));
  }, 600_000);

  it("replaces the file once with the newer maintained start found during validation", async () => {
    let changed = false;
    const run = await generate(async phase => {
      if (changed || !phase.startsWith("Final evidence validation")) return;
      changed = true;
      await db.execute(sql`UPDATE denorm_span SET data = data || '{"continuityStartMonth":"2026-02-01"}'::jsonb WHERE denorm_id = 'denorm-s0000001'`);
    });
    await db.execute(sql`UPDATE denorm_span SET data = data || '{"continuityStartMonth":"2026-01-01"}'::jsonb WHERE denorm_id = 'denorm-s0000001'`);
    report("changed evidence", run);
    expect(changed).toBe(true);
    if (run.error) throw run.error;
    expect(run.result).toMatchObject({ status: "completed", data: { reportMeta: { coverage: { evidenceRefreshed: true } } } });
    const rows = await storage.wizards.getReportData(run.wizardId);
    expect(rows).toHaveLength(PEOPLE + Math.floor(PEOPLE / 3));
    expect(rows.find(row => row.pk === "wmb-c-s0000001")?.data).toMatchObject({ coverageStart: "20260201" });
  }, 600_000);

  it.each(["first-read", "final-validation"] as const)("refuses live memory that is really too large during the %s, with no output", async pass => {
    let ballast: unknown[] | null = null;
    const run = await generate(phase => {
      const final = phase.startsWith("Final evidence validation");
      if (ballast || !phase.endsWith("Fingerprinting evidence") || final !== (pass === "final-validation")) return;
      // Live, uncollectable memory up to past the safeguard's share.
      collect();
      const target = getHeapStatistics().heap_size_limit * 0.75 - process.memoryUsage().heapUsed + 24 * 1024 * 1024;
      ballast = [];
      for (let held = 0; held < target; held += 1024 * 1024) ballast.push(new Array(128 * 1024).fill(held));
    });
    ballast = null;
    report(`refused (${pass})`, run);
    expect(run.error).toBeInstanceOf(CoverageBudgetError);
    const diagnostics = (run.error as CoverageBudgetError).diagnostics as CoverageBudgetError["diagnostics"] & { evidencePass?: string };
    expect(diagnostics.evidencePass).toBe(pass);
    expect(diagnostics.exceeded).toEqual([expect.objectContaining({ dimension: "heapBytes" })]);
    expect(String(run.error)).toMatch(/heapBytes \d+ > \d+\. Phase: .*\. Reference: /);
    expect(fixture.logs.find(l => l.meta.event === "budget-exceeded")?.meta).toMatchObject({ evidencePass: pass, collected: true });
    const wizard = await storage.wizards.getById(run.wizardId);
    expect((wizard!.data as any).reportMeta).toBeNull();
    if (pass === "first-read") expect(await storage.wizards.getReportData(run.wizardId)).toEqual([]);
  }, 600_000);

  it("refuses persistent RSS above a constrained container limit during first-read, with no output", async () => {
    const tightContainer = 128 * 1024 * 1024;
    vi.spyOn(process, "constrainedMemory").mockReturnValue(tightContainer);
    const run = await generate();
    report("refused (rss-constrained)", run);
    expect(run.error).toBeInstanceOf(CoverageBudgetError);
    const diagnostics = (run.error as CoverageBudgetError).diagnostics as CoverageBudgetError["diagnostics"] & { evidencePass?: string };
    expect(diagnostics.evidencePass).toBe("first-read");
    expect(diagnostics.exceeded).toEqual([expect.objectContaining({
      dimension: "rssBytes",
      limit: Math.floor(tightContainer * 0.75),
    })]);
    expect(String(run.error)).toMatch(/rssBytes \d+ > \d+\. Phase: .*\. Reference: /);
    expect(fixture.logs.find(l => l.meta.event === "budget-exceeded")?.meta).toMatchObject({
      evidencePass: "first-read",
      memoryLimitBytes: tightContainer,
      memoryLimitSource: "cgroup",
      collected: true,
    });
    const wizard = await storage.wizards.getById(run.wizardId);
    expect((wizard!.data as any).reportMeta).toBeNull();
    expect(await storage.wizards.getReportData(run.wizardId)).toEqual([]);
  }, 600_000);
});
