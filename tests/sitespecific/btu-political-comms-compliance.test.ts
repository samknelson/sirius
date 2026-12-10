import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { alterHooks } from "../../shared/alter";

const { execute, componentEnabled } = vi.hoisted(() => ({
  execute: vi.fn(),
  componentEnabled: vi.fn((_name?: string) => true),
}));
vi.mock("../../server/storage/transaction-context", async () => (await import("../storage/fixtures/storage-mocks")).createTransactionContextMock({ getClient: () => ({ execute }), onAfterCommit: vi.fn(), runOutsideTransaction: (fn: () => unknown) => fn() }));
vi.mock("../../server/services/component/cache", () => ({ isComponentEnabledSync: componentEnabled }));
vi.mock("../../server/services/event-bus", () => ({ eventBus: {}, EventType: {}, registerComponentEvent: (name: string) => name }));
vi.mock("../../server/storage/system/entity-metadata-order", () => ({ provenanceCreatedDate: vi.fn() }));
vi.mock("../../server/logger", () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

import { workerCommsDefinitionSchema } from "../../shared/worker-comms-compliance";
import { buildWorkerPopulationCondition } from "../../server/storage/workers";
import { prepareWorkerCommsPopulation, workerCommsOptionsHook } from "../../server/services/worker-comms-extensions";
import { registerBtuPoliticalCommsCompliance } from "../../server/storage/sitespecific/btu/political/comms-compliance";

registerBtuPoliticalCommsCompliance();
alterHooks.close({
  isKnown: () => true,
  isEnabled: id => componentEnabled(id),
  isEnabledSync: id => componentEnabled(id),
});

const compile = (query: SQL) => new PgDialect().sqlToQuery(query);

describe("BTU political comms-compliance extension", () => {
  beforeEach(() => { vi.clearAllMocks(); componentEnabled.mockReturnValue(true); });

  it("offers representative choices only while BTU political is enabled, without caching component state", async () => {
    execute.mockImplementation(async (query: SQL) => ({
      rows: compile(query).sql.includes("sitespecific_btu_political_officials")
        ? [{ id: "rep", name: "Representative" }] : [],
    }));
    const options = await alterHooks.run(workerCommsOptionsHook, { representatives: [], politicalEnabled: false }, {});
    expect(options).toMatchObject({
      politicalEnabled: true, representatives: [{ id: "rep", name: "Representative" }],
    });
    expect(execute.mock.calls.map(([query]) => compile(query).sql)).toContain(
      "SELECT id,name FROM sitespecific_btu_political_officials ORDER BY name,id",
    );
    componentEnabled.mockImplementation(name => name !== "sitespecific.btu.political");
    execute.mockClear();
    const disabled = await alterHooks.run(workerCommsOptionsHook, { representatives: [], politicalEnabled: false }, {});
    expect(disabled).toMatchObject({ politicalEnabled: false, representatives: [] });
    expect(execute.mock.calls.every(([query]) => !compile(query).sql.includes("sitespecific_btu"))).toBe(true);
  });

  it("translates representativeId into a worker population filter when enabled and refuses when disabled", () => {
    const parsed = workerCommsDefinitionSchema.parse({
      name: "SPD", commTagId: "spd", statuses: ["delivered"], population: { representativeId: "rep" },
    });
    const plan = prepareWorkerCommsPopulation(parsed.population);
    expect(plan.filterExtensions.representativeId).toBe("rep");
    const condition = compile(buildWorkerPopulationCondition({ ...parsed.population, ...plan.filterExtensions }, plan.window));
    expect(condition.sql).toContain("sitespecific_btu_political_worker_reps");
    expect(condition.params).toContain("rep");

    componentEnabled.mockImplementation(name => name !== "sitespecific.btu.political");
    const disabledPlan = prepareWorkerCommsPopulation(parsed.population);
    expect(disabledPlan.filterExtensions.representativeId).toBeUndefined();
  });
});
