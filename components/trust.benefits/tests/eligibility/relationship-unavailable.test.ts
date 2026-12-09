import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { alterHooks } from "@shared/alter";
import type { Worker } from "@shared/schema";
import type { EligibilityRule, ScanType } from "../../server/plugins/trust/eligibility/types";
import { evaluateBenefitEligibility } from "../../server/plugins/trust/eligibility/executor";

// This suite exercises the consumer's availability/delegation contract.
// Relationship algorithms are tested by their producer, not imported here.
class RequiredProducer {
  readonly metadata: { id: string; name: string; requiredComponent?: string; unavailableBehavior?: "refuse" } = {
    id: "relationship-type", name: "Required producer", requiredComponent: "worker.relations", unavailableBehavior: "refuse",
  };
  evaluate = vi.fn(async () => ({ eligible: true }));
}
const state = vi.hoisted(() => ({
  enabled: [] as string[],
  plugins: new Map<string, RequiredProducer>(),
  relations: vi.fn(),
}));

vi.mock("../../server/plugins/trust/eligibility/registry", () => ({
  registerEligibilityPlugin: vi.fn(),
  eligibilityPluginRegistry: {
    get: (id: string) => state.plugins.get(id),
    isPluginEnabled: (id: string, enabled: string[]) => {
      const plugin = state.plugins.get(id);
      return !!plugin && (!plugin.metadata.requiredComponent || enabled.includes(plugin.metadata.requiredComponent));
    },
  },
}));
vi.mock("../../../../server/modules/components", () => ({
  getEnabledComponentIds: async () => state.enabled,
}));
vi.mock("../../../../server/services/component/cache", () => ({
  isComponentEnabledSync: (id: string) => state.enabled.includes(id),
}));
vi.mock("../../../../server/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("../../../../server/storage/database", () => ({
  storage: {
    contacts: { getContact: async () => undefined },
    workerTrustElections: { getActiveByWorkerAsOf: async () => undefined },
    workerRelations: { findActiveBetween: state.relations },
  },
}));
vi.mock("../../../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} },
  createUnifiedOptionsStorage: () => ({ get: vi.fn() }),
  createUnifiedOptionsStorageImpl: () => ({ get: vi.fn() }),
}));
vi.mock("../../server/relationship-evidence", () => ({
  readTrustRelationships: state.relations,
  TrustRelationshipsUnavailableError: class extends Error {},
}));

const worker: Worker = {
  id: "subscriber",
  contactId: "contact",
  siriusId: "1",
  ssn: null,
  bargainingUnitId: null,
};
const rule: EligibilityRule = {
  pluginKey: "relationship-type",
  appliesTo: ["start", "continue"],
  config: { appliesTo: ["start", "continue"], allowedRelationTypeIds: [], allowSelf: false },
};
const input = (scanType: ScanType = "start") => ({
  workerId: worker.id,
  worker,
  scanType,
  asOfMonth: 11,
  asOfYear: 2026,
});

describe("production benefit evaluation with unavailable relationship authority", () => {
  beforeAll(() => {
    // Production closes component registration before evaluating eligibility.
    // This isolated subject has no exemption owner or other waiver callback.
    alterHooks.close({
      isKnown: () => true,
      isEnabled: component => state.enabled.includes(component),
      isEnabledSync: component => state.enabled.includes(component),
    });
  });
  beforeEach(() => {
    state.enabled = [];
    state.plugins.clear();
    state.plugins.set("relationship-type", new RequiredProducer());
  });

  it.each(["start", "continue"] as const)("refuses subscriber/self evaluation during a %s scan", async scanType => {
    const plugin = state.plugins.get("relationship-type")!;
    const evaluate = vi.spyOn(plugin, "evaluate");
    const result = await evaluateBenefitEligibility("benefit", [rule], input(scanType));
    expect(result).toMatchObject({
      eligible: false,
      results: [{ pluginKey: "relationship-type", eligible: false, reason: "Component not enabled: worker.relations" }],
    });
    expect(evaluate).not.toHaveBeenCalled();
    expect(state.relations).not.toHaveBeenCalled();
  });

  it.each([true, false])("keeps refusal authoritative with stopAfterIneligible=%s", async stopAfterIneligible => {
    const next = new RequiredProducer();
    Object.assign(next.metadata, { id: "next", requiredComponent: undefined, unavailableBehavior: undefined });
    next.evaluate = vi.fn(async () => ({ eligible: true }));
    state.plugins.set("next", next);
    const result = await evaluateBenefitEligibility(
      "benefit",
      [rule, { ...rule, pluginKey: "next" }],
      { ...input(), stopAfterIneligible },
    );
    expect(result.eligible).toBe(false);
    expect(result.results[0].eligible).toBe(false);
    expect(next.evaluate).toHaveBeenCalledTimes(stopAfterIneligible ? 0 : 1);
  });

  it.each([true, false])("delegates an enabled producer's eligible=%s decision", async eligible => {
    state.enabled = ["worker.relations"];
    state.plugins.get("relationship-type")!.evaluate.mockResolvedValue({ eligible });
    const result = await evaluateBenefitEligibility(
      "benefit", [rule], input(),
    );
    expect(result.eligible).toBe(eligible);
    expect(result.results[0].eligible).toBe(eligible);
    expect(state.relations).not.toHaveBeenCalled();
  });

  it("preserves the default skip contract for other disabled rules", async () => {
    const plugin = state.plugins.get("relationship-type")!;
    delete plugin.metadata.unavailableBehavior;
    const result = await evaluateBenefitEligibility("benefit", [rule], input());
    expect(result.eligible).toBe(true);
    expect(result.results[0].eligible).toBe(true);
    expect(state.relations).not.toHaveBeenCalled();
  });

  it("also refuses a configured rule whose source is absent", async () => {
    state.plugins.clear();
    const result = await evaluateBenefitEligibility("benefit", [rule], input());
    expect(result).toMatchObject({
      eligible: false,
      results: [{ pluginKey: "relationship-type", eligible: false, reason: "Plugin not found: relationship-type" }],
    });
  });
});
