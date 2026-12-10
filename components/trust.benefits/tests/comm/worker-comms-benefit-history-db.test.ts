import { describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { getEnvironmentVariable } from "../../../../server/config/env-registry";

const mocks = vi.hoisted(() => ({ execute: vi.fn(), components: null as Record<string, boolean> | null }));
vi.mock("../../../../server/storage/transaction-context", async () => (await import("../../../../tests/storage/fixtures/storage-mocks")).createTransactionContextMock({ getClient: () => ({ execute: mocks.execute }), onAfterCommit: vi.fn(), runOutsideTransaction: (fn: () => unknown) => fn() }));
vi.mock("../../../../server/services/component/cache", () => ({ isCacheInitialized: () => true, isComponentEnabledSync: (id: string) => mocks.components?.[id] ?? (mocks.components === null) }));
vi.mock("../../../../server/services/event-bus", () => ({ eventBus: {}, EventType: {}, registerComponentEvent: (name: string) => name }));
vi.mock("../../../../server/storage/system/entity-metadata-order", () => ({ provenanceCreatedDate: vi.fn() }));
vi.mock("../../../../server/logger", () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

import { workerCommsDefinitionSchema, type WorkerCommsDefinition } from "../../../../shared/worker-comms-compliance";
import type { BenefitPeriod } from "../../shared/comms-compliance";
import { buildWorkerPopulationCondition } from "../../../../server/storage/workers";
import { prepareWorkerCommsPopulation, workerCommsOptionsHook } from "../../../../server/services/worker-comms-extensions";
import { alterHooks } from "../../../../shared/alter";
import { registerWorkerBenefitQueries } from "../../server/storage/worker-query";
import { registerBenefitCommsCompliance } from "../../server/storage/comms-compliance";

registerWorkerBenefitQueries();
registerBenefitCommsCompliance();
alterHooks.close({
  isKnown: () => true,
  isEnabled: id => mocks.components?.[id] ?? mocks.components === null,
  isEnabledSync: id => mocks.components?.[id] ?? mocks.components === null,
});

const databaseUrl = getEnvironmentVariable("DATABASE_URL");
const localDevDatabase = databaseUrl && ["helium", "localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname);
describe.skipIf(!localDevDatabase || getEnvironmentVariable("NODE_ENV") === "production")("benefit-history SQL integration", () => {
  it("runs options and population SQL against the real development schema without writing data", async () => {
    const { db } = await import("../../../../server/storage/db");
    await db.transaction(async tx => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      await tx.execute(sql`SET LOCAL statement_timeout = '20s'`);
      const result = await tx.execute(sql`SELECT value FROM variables WHERE name = 'components'`);
      mocks.components = (result.rows[0]?.value ?? {}) as Record<string, boolean>;
      mocks.execute.mockImplementation(query => tx.execute(query));
      const options = await alterHooks.run(workerCommsOptionsHook, { representatives: [], politicalEnabled: false }, {});
      if (mocks.components?.["trust.benefits"]) {
        expect(options.benefitsEnabled).toBe(true);
        expect(options.benefits).toBeInstanceOf(Array);
      } else {
        expect(options.benefitsEnabled).toBeUndefined();
      }
      const definition = { ...workerCommsDefinitionSchema.parse({
        name: "Compatibility probe", population: {}, commTagId: "__nonexistent_compatibility_tag__", statuses: ["delivered"],
      }), id: "compatibility" };
      const plan = prepareWorkerCommsPopulation(definition.population);
      const condition = buildWorkerPopulationCondition({ ...definition.population, ...plan.filterExtensions }, plan.window);
      const countRes = await tx.execute(sql`SELECT count(*)::integer AS total FROM workers w INNER JOIN contacts c ON c.id = w.contact_id WHERE 1=1 ${condition}`);
      expect(Number(countRes.rows[0]?.total)).toBeGreaterThanOrEqual(0);
    });
    mocks.components = null;
  });
  it("matches real month rows across all benefit history modes", async () => {
    const { db, pool } = await import("../../../../server/storage/db");
    const rollback = new Error("rollback isolated fixture");
    try {
      await db.transaction(async tx => {
        // Temporary tables shadow app tables only on this transaction's own
        // connection; no fixtures, logs or provenance reach persistent data.
        for (const ddl of [
          "contacts(id text, display_name text)",
          "workers(id text, contact_id text, sirius_id int)",
          "trust_wmb(worker_id text, benefit_id text, year int, month int)",
        ]) await tx.execute(sql.raw(`CREATE TEMP TABLE ${ddl} ON COMMIT DROP`));
        await tx.execute(sql`INSERT INTO workers VALUES
          ('old','c-old',1),('range','c-range',2),('future','c-future',3),('recent','c-recent',4),
          ('wrong','c-wrong',5),('boundary','c-boundary',6),('outside','c-outside',7),('current','c-current',8)`);
        await tx.execute(sql`INSERT INTO contacts SELECT contact_id,id FROM workers`);
        await tx.execute(sql`INSERT INTO trust_wmb VALUES
          ('old','legal',2024,1),('range','legal',2025,1),('range','legal',2025,12),
          ('future','legal',2027,1),('recent','legal',2026,9),('wrong','other',2025,8),
          ('boundary','legal',2026,5),('outside','legal',2026,4),('current','legal',2026,10)`);
        mocks.execute.mockImplementation(query => tx.execute(query));
        const queryMatching = async (benefitPeriod?: BenefitPeriod, benefitIds = ["legal"]) => {
          const definition: WorkerCommsDefinition = {
            ...workerCommsDefinitionSchema.parse({ name: "SPD", population: { benefitIds, benefitPeriod },
              commTagId: "spd", statuses: ["offline"], sentFrom: "2026-10-01", sentThrough: "2026-10-31" }), id: "test",
          };
          const plan = prepareWorkerCommsPopulation(definition.population, "2026-10");
          const condition = buildWorkerPopulationCondition({ ...definition.population, ...plan.filterExtensions }, plan.window);
          const rows = (await tx.execute(sql`SELECT w.id AS "workerId" FROM workers w INNER JOIN contacts c ON c.id = w.contact_id WHERE 1=1 ${condition}`)).rows;
          return { workerIds: rows.map(r => String(r.workerId)).sort(), plan };
        };
        for (const [period, expected] of [
          [undefined, ["current"]],
          [{ mode: "ever" }, ["old", "range", "recent", "boundary", "outside", "current"]],
          [{ mode: "lookback", months: 6 }, ["recent", "boundary", "current"]],
          [{ mode: "lookback", months: 1 }, ["current"]],
          [{ mode: "range", from: "2025-01-01", through: "2025-12-31" }, ["range"]],
          [{ mode: "range", from: "2025-01-15", through: "2025-01-31" }, ["range"]],
        ] as [BenefitPeriod | undefined, string[]][]) {
          const { workerIds } = await queryMatching(period);
          expect(workerIds).toEqual([...expected].sort());
        }
        const multiple = await queryMatching({ mode: "range", from: "2025-01-01", through: "2025-12-31" }, ["legal", "other"]);
        expect(multiple.workerIds).toEqual(["range", "wrong"]);
        const unrestricted = await queryMatching({ mode: "lookback", months: 1 }, []);
        expect(unrestricted.workerIds).toHaveLength(8);
        expect(unrestricted.plan.reportExtensions.benefitPeriod?.mode).toBe("all");
        throw rollback;
      }).catch(error => { if (error !== rollback) throw error; });
    } finally {
      await pool.end();
    }
  });
});
