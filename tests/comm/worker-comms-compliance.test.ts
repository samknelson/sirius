import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { alterHooks } from "../../shared/alter";

const { execute, componentEnabled } = vi.hoisted(() => ({
  execute: vi.fn(),
  componentEnabled: vi.fn((_name?: string) => true),
}));
vi.mock("../../server/storage/transaction-context", () => ({ getClient: () => ({ execute }), onAfterCommit: vi.fn(), runOutsideTransaction: (fn: () => unknown) => fn() }));
vi.mock("../../server/services/component/cache", () => ({ isComponentEnabledSync: componentEnabled }));
vi.mock("../../server/services/event-bus", () => ({ eventBus: {}, EventType: {}, registerComponentEvent: (name: string) => name }));
vi.mock("../../server/storage/system/entity-metadata-order", () => ({ provenanceCreatedDate: vi.fn() }));
vi.mock("../../server/logger", () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

import { workerCommsDefinitionSchema, type WorkerCommsDefinition } from "../../shared/worker-comms-compliance";
import { compliancePopulationCte, createWorkerCommsComplianceStorage, qualifyingCommPredicate } from "../../server/storage/worker-comms-compliance";
import { registerBtuPoliticalCommsCompliance } from "../../server/storage/sitespecific/btu/political/comms-compliance";
registerBtuPoliticalCommsCompliance();
alterHooks.close({
  isKnown: () => true,
  isEnabled: id => componentEnabled(id),
  isEnabledSync: id => componentEnabled(id),
});

const compile = (query: SQL) => new PgDialect().sqlToQuery(query);
const definition = (overrides: Partial<WorkerCommsDefinition> = {}): WorkerCommsDefinition => ({
  ...workerCommsDefinitionSchema.parse({ name: "SPD", commTagId: "spd", statuses: ["delivered", "offline"], population: {} }),
  id: "definition",
  ...overrides,
});

describe("worker communications compliance", () => {
  beforeEach(() => { vi.clearAllMocks(); componentEnabled.mockReturnValue(true); });

  it("validates real dates, inclusive range ordering and at least one explicit status", () => {
    const valid = definition();
    expect(workerCommsDefinitionSchema.safeParse({ ...valid, id: undefined }).success).toBe(false); // no arbitrary extension keys
    const { id: _id, ...input } = valid;
    expect(workerCommsDefinitionSchema.safeParse({ ...input, sentFrom: "2026-02-29" }).success).toBe(false);
    expect(workerCommsDefinitionSchema.safeParse({ ...input, sentFrom: "2024-02-29" }).success).toBe(true);
    expect(workerCommsDefinitionSchema.safeParse({ ...input, statuses: [] }).success).toBe(false);
    expect(workerCommsDefinitionSchema.safeParse({ ...input, statuses: ["invented"] }).success).toBe(false);
    expect(workerCommsDefinitionSchema.safeParse({ ...input, sentFrom: "2026-10-10", sentThrough: "2026-10-01" }).success).toBe(false);
  });

  it("applies the selected tag, status, medium and date boundaries to the SAME contact's comm", () => {
    const query = compile(qualifyingCommPredicate(definition({
      medium: "postal", sentFrom: "2026-10-01", sentThrough: "2026-10-31",
    })));
    expect(query.sql).toContain("cm.contact_id = c.id");
    expect(query.sql).toContain("ct.comm_id = cm.id");
    expect(query.sql).toContain("cm.status IN");
    expect(query.sql).toContain("cm.medium =");
    expect(query.sql).toMatch(/cm.sent >= \$\d+::date/);
    expect(query.sql).toMatch(/cm.sent < \(\$\d+::date \+ INTERVAL '1 day'\)/);
    expect(query.params).toEqual(["spd", "delivered", "offline", "postal", "2026-10-01", "2026-10-31"]);
    expect(query.params).not.toContain("queued");
    expect(query.params).not.toContain("failed");
  });

  it("leaves date-less comms eligible only when no sent-date restriction was requested", () => {
    const query = compile(qualifyingCommPredicate(definition({ statuses: ["queued"] })));
    expect(query.params).toEqual(["spd", "queued"]);
    expect(query.sql).not.toContain("cm.sent");
  });

  it("uses a single evidence row per worker even with many matching comms or tags", () => {
    const query = compile(compliancePopulationCte(definition()));
    expect(query.sql).toContain("DISTINCT ON (cm.contact_id)");
    expect(query.sql).toMatch(/ORDER BY cm.contact_id, cm.sent DESC NULLS LAST, cm.id/);
    expect(query.sql).toContain("LEFT JOIN evidence ON evidence.contact_id = c.id");
    expect(query.sql).toContain("EXISTS (SELECT 1 FROM comm_tags");
  });

  it.each([
    ["trust.benefits", { benefitIds: ["b"] }],
    ["bargainingunits", { bargainingUnitId: "u" }],
  ])("refuses saved %s restrictions when the component is disabled instead of widening", (component, population) => {
    componentEnabled.mockImplementation((name?: string) => name !== component);
    const value = definition();
    expect(() => compliancePopulationCte({ ...value, population: { ...value.population, ...population } })).toThrow("requires");
  });

  it("offers representative choices only while BTU political is enabled, without caching component state", async () => {
    execute.mockImplementation(async (query: SQL) => ({
      rows: compile(query).sql.includes("sitespecific_btu_political_officials")
        ? [{ id: "rep", name: "Representative" }] : [],
    }));
    const store = createWorkerCommsComplianceStorage();
    expect(await store.options()).toMatchObject({
      politicalEnabled: true, representatives: [{ id: "rep", name: "Representative" }],
    });
    expect(execute.mock.calls.map(([query]) => compile(query).sql)).toContain(
      "SELECT id,name FROM sitespecific_btu_political_officials ORDER BY name,id",
    );
    componentEnabled.mockImplementation(name => name !== "sitespecific.btu.political");
    execute.mockClear();
    expect(await store.options()).toMatchObject({ politicalEnabled: false, representatives: [] });
    expect(execute.mock.calls.every(([query]) => !compile(query).sql.includes("sitespecific_btu"))).toBe(true);
  });

  it("applies the representative restriction equally to report counts, rows and bulk contacts", async () => {
    const value = definition();
    value.population.representativeId = "rep";
    execute.mockResolvedValueOnce({ rows: [{ population: 1, with: 0, without: 1, total: 1, rows: [] }] })
      .mockResolvedValueOnce({ rows: [{ contactId: "contact" }] });
    const store = createWorkerCommsComplianceStorage();
    await store.report(value, "without", 1, 50);
    expect(await store.contacts(value, "without")).toEqual(["contact"]);
    const population = compile(compliancePopulationCte(value));
    expect(population.sql).toContain("sitespecific_btu_political_worker_reps");
    expect(population.params).toContain("rep");
    for (const [query] of execute.mock.calls) {
      expect(compile(query).sql.startsWith(population.sql)).toBe(true);
      expect(compile(query).params).toContain("rep");
    }
  });

  it("keeps saved representative filters readable but refuses execution without their owner", async () => {
    componentEnabled.mockImplementation(name => name !== "sitespecific.btu.political");
    const value = definition();
    value.population.representativeId = "rep";
    const { id: _id, ...saved } = value;
    expect(workerCommsDefinitionSchema.parse(saved).population.representativeId).toBe("rep");
    const store = createWorkerCommsComplianceStorage();
    await expect(store.report(value, "all", 1, 50)).rejects.toMatchObject({ status: 409 });
    await expect(store.contacts(value, "all")).rejects.toMatchObject({ status: 409 });
    expect(execute).not.toHaveBeenCalled();
    expect(compile(compliancePopulationCte(definition())).sql).not.toContain("sitespecific_btu");
  });

  it("retains a latent extension period without turning it into a restriction", () => {
    componentEnabled.mockImplementation((name?: string) => name !== "trust.benefits");
    const value = definition();
    const population = { ...value.population, benefitIds: [], benefitPeriod: { mode: "lookback" as const, months: 12 } };
    expect(compile(compliancePopulationCte({ ...value, population })).sql).not.toContain("trust_wmb");
    const parsed = workerCommsDefinitionSchema.parse({ name: value.name, commTagId: value.commTagId, statuses: value.statuses, population });
    expect(parsed.population.benefitPeriod).toEqual({ mode: "lookback", months: 12 });
  });

  it("computes counts, report rows and select-all from the identical shared population/view predicate", async () => {
    const value = definition();
    const row = { workerId: "w", contactId: "c", name: "Worker", siriusId: 1, commId: null, status: null, medium: null, sent: null };
    execute.mockResolvedValueOnce({ rows: [{ population: 2, with: 1, without: 1, total: 1, rows: [row] }] })
      .mockResolvedValueOnce({ rows: [{ contactId: "c" }] });
    const store = createWorkerCommsComplianceStorage();
    const report = await store.report(value, "without", 2, 50);
    const contacts = await store.contacts(value, "without");
    expect(report.counts).toEqual({ population: 2, with: 1, without: 1 });
    expect(report.rows).toEqual([row]);
    expect(contacts).toEqual(["c"]);
    const queries = execute.mock.calls.map(([query]) => compile(query));
    const populationSql = compile(compliancePopulationCte(value)).sql;
    expect(queries[0].sql.startsWith(populationSql)).toBe(true);
    expect(queries[1].sql.startsWith(populationSql)).toBe(true);
    expect(queries[0].sql).toContain('WHERE "commId" IS NULL');
    expect(queries[1].sql).toContain('WHERE "commId" IS NULL');
    expect(queries[0].params.slice(-2)).toEqual([50, 50]);
    expect(queries[1].sql).toContain('SELECT DISTINCT "contactId"');
  });
});
