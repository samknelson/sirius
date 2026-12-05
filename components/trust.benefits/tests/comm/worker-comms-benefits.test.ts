import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
const mocks = vi.hoisted(() => ({ enabled: vi.fn(() => true) }));
vi.mock("../../../../server/storage/transaction-context", () => ({ getClient: vi.fn(), onAfterCommit: vi.fn(), runOutsideTransaction: (fn: () => unknown) => fn() }));
vi.mock("../../../../server/services/component/cache", () => ({ isCacheInitialized: () => true, isComponentEnabledSync: mocks.enabled }));
vi.mock("../../../../server/services/event-bus", () => ({ eventBus: {}, EventType: {}, registerComponentEvent: (name: string) => name }));
vi.mock("../../../../server/storage/system/entity-metadata-order", () => ({ provenanceCreatedDate: vi.fn() }));
vi.mock("../../../../server/logger", () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
import { workerCommsDefinitionSchema } from "../../../../shared/worker-comms-compliance";
import { buildWorkerPopulationCondition } from "../../../../server/storage/workers";
import { compliancePopulationCte } from "../../../../server/storage/worker-comms-compliance";
import { alterHooks } from "../../../../shared/alter";
import { prepareWorkerCommsPopulation } from "../../../../server/services/worker-comms-extensions";
import { registerWorkerBenefitQueries } from "../../server/storage/worker-query";
import { registerBenefitCommsCompliance } from "../../server/storage/comms-compliance";
import { benefitPeriodSchema, resolveBenefitPeriod } from "../../shared/comms-compliance";
registerWorkerBenefitQueries();
registerBenefitCommsCompliance();
alterHooks.close({ isKnown: () => true, isEnabled: () => mocks.enabled(), isEnabledSync: () => mocks.enabled() });
const compile = (query: SQL) => new PgDialect().sqlToQuery(query);
const definition = () => ({
  ...workerCommsDefinitionSchema.parse({ name: "SPD", commTagId: "spd", statuses: ["delivered", "offline"], population: {} }),
  id: "definition",
});
beforeEach(() => { mocks.enabled.mockReturnValue(true); });
describe("benefit restrictions in communication reports", () => {
  it("keeps old definitions current-month and resolves lookback across year boundaries", () => {
    const p = { ...definition().population, benefitIds: ["legal"] };
    expect(resolveBenefitPeriod(p, "2026-01")).toMatchObject({ mode: "current", fromMonth: "2026-01", throughMonth: "2026-01" });
    expect(resolveBenefitPeriod({ ...p, benefitPeriod: { mode: "lookback", months: 6 } }, "2026-03")).toMatchObject({ fromMonth: "2025-10", throughMonth: "2026-03" });
    expect(resolveBenefitPeriod({ ...p, benefitPeriod: { mode: "lookback", months: 1 } }, "2026-01")).toMatchObject({ fromMonth: "2026-01", throughMonth: "2026-01" });
    expect(resolveBenefitPeriod({ ...p, benefitPeriod: { mode: "ever" } }, "2026-10")).toMatchObject({ fromMonth: null, throughMonth: "2026-10" });
    expect(resolveBenefitPeriod({ ...p, benefitIds: [], benefitPeriod: { mode: "ever" } }, "2026-10")).toMatchObject({ mode: "all", fromMonth: null, throughMonth: null });
  });
  it("validates known period shapes and real ordered dates at monthly granularity", () => {
    for (const invalid of [
      { mode: "typo" }, { mode: "lookback", months: 0 }, { mode: "lookback", months: -1 },
      { mode: "lookback", months: 1.5 }, { mode: "lookback", months: "6" }, { mode: "lookback", months: 1201 },
      { mode: "range", from: "", through: "" }, { mode: "range", from: "2025-02-29", through: "2025-03-01" },
      { mode: "range", from: "2025-12-31", through: "2025-01-01" }, { mode: "current", from: "2025-01-01" },
    ]) expect(benefitPeriodSchema.safeParse(invalid).success).toBe(false);
    const p = { ...definition().population, benefitIds: ["legal"] };
    expect(resolveBenefitPeriod({ ...p, benefitPeriod: { mode: "range", from: "2025-01-01", through: "2025-12-31" } }, "2026-10")).toMatchObject({ fromMonth: "2025-01", throughMonth: "2025-12" });
    expect(resolveBenefitPeriod({ ...p, benefitPeriod: { mode: "range", from: "2024-02-29", through: "2024-03-02" } }, "2026-10")).toMatchObject({ fromMonth: "2024-02", throughMonth: "2024-03" });
    expect(resolveBenefitPeriod({ ...p, benefitPeriod: { mode: "range", from: "2025-01-31", through: "2025-01-31" } }, "2026-10")).toMatchObject({ fromMonth: "2025-01", throughMonth: "2025-01" });
  });
  it.each([
    [{ mode: "ever" }, [2026, 10]],
    [{ mode: "lookback", months: 6 }, [2026, 5, 2026, 10]],
    [{ mode: "range", from: "2025-01-01", through: "2025-12-31" }, [2025, 1, 2025, 12]],
  ] as const)("uses one historical EXISTS and never interprets unrelated opaque filters: %j", (period, bounds) => {
    const value = definition();
    const population = { ...value.population, benefitIds: ["legal", "other"], benefitPeriod: benefitPeriodSchema.parse(period), isSubscriber: "yes" };
    const query = compile(compliancePopulationCte({ ...value, population }, "2026-10"));
    expect(query.sql.match(/FROM trust_wmb/g)).toHaveLength(1);
    expect(query.sql).not.toContain("wmb.month =");
    expect(query.sql).not.toContain("worker_benefit_role_history");
    expect(query.sql).toContain("(wmb.year, wmb.month) <=");
    expect(query.params).toEqual(expect.arrayContaining(["legal", "other"]));
    const offset = query.params.indexOf("other") + 1;
    expect(query.params.slice(offset, offset + bounds.length)).toEqual(bounds);
  });
  it("uses OR within choices and AND across dimensions without interpolating IDs", () => {
    const query = compile(buildWorkerPopulationCondition({ memberStatusIds: ["a", "b", "none"], benefitIds: ["benefit-1", "benefit-2"], employerId: "employer' OR true --" }));
    expect(query.sql).toMatch(/AND \(\s*NOT EXISTS[\s\S]*OR EXISTS[\s\S]*wmd.ms_id IN/);
    expect(query.sql).toMatch(/AND EXISTS[\s\S]*wmb.benefit_id IN/);
    expect(query.params).toEqual(expect.arrayContaining(["a", "b", "benefit-1", "benefit-2", "employer' OR true --"]));
    expect(query.sql).not.toContain("employer' OR true");
    expect(query.sql).toContain("wmb.month =");
    expect(query.sql).toContain("wmb.year =");
  });
  it("preserves singleton filters and omits empty multi-select restrictions", () => {
    expect(compile(buildWorkerPopulationCondition({ memberStatusId: "a", benefitId: "benefit-1" })).params).toEqual(expect.arrayContaining(["a", "benefit-1"]));
    const empty = compile(buildWorkerPopulationCondition({ memberStatusIds: [], benefitIds: [] }));
    expect(empty.sql).not.toContain("worker_msh_denorm");
    expect(empty.sql).not.toContain("trust_wmb");
    expect(compile(buildWorkerPopulationCondition({ memberStatusId: "none" })).sql).toContain("NOT EXISTS");
    const plan = prepareWorkerCommsPopulation({ ...definition().population, benefitIds: ["missing"] }, "2026-10", {
      tags: [], memberStatuses: [], employers: [], employerTypes: [], bargainingUnits: [], representatives: [],
      benefits: [], benefitsEnabled: true, bargainingUnitsEnabled: false, politicalEnabled: false,
    });
    expect(plan.references).toContainEqual({ label: "benefit", selected: ["missing"], available: [] });
  });
});
