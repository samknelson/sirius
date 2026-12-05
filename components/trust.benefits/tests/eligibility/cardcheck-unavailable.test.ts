import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  enabled: false, storage: {} as Record<string, unknown>,
}));
vi.mock("../../../../server/services/component/cache", () => ({
  isComponentEnabledSync: () => state.enabled,
}));
vi.mock("../../../../server/storage/database", () => ({ storage: state.storage }));
vi.mock("../../server/plugins/trust/eligibility/registry", () => ({ registerEligibilityPlugin: vi.fn() }));
import { CardcheckPlugin } from "../../server/plugins/trust/eligibility/plugins/cardcheck";
const plugin = new CardcheckPlugin();
const context = { subscriberWorker: { id: "worker" } } as Parameters<typeof plugin.evaluate>[0];
const config = { appliesTo: ["start"], cardcheckDefinitionId: "definition" } as Parameters<typeof plugin.evaluate>[1];

beforeEach(() => { state.enabled = false; for (const key of Object.keys(state.storage)) delete state.storage[key]; });
describe("configured Card Check eligibility", () => {
  it("refuses unavailable producers in both framework execution paths", async () => {
    expect(plugin.metadata.unavailableBehavior).toBe("refuse");
    expect((await plugin.evaluate(context, config)).eligible).toBe(false);
    expect((await plugin.validateConfig(config)).valid).toBe(false);
    state.enabled = true;
    await expect(plugin.evaluate(context, config)).rejects.toThrow("invalid 'cardcheckDefinitions'");
    state.storage.cardcheckDefinitions = { async getCardcheckDefinitionById() { return undefined; } };
    state.storage.cardchecks = { getSignedWorkerIds: "not callable" };
    await expect(plugin.evaluate(context, config)).rejects.toThrow("invalid 'cardchecks'");
  });
  it("restores real evidence without guessing and preserves method receivers", async () => {
    state.enabled = true;
    state.storage.cardcheckDefinitions = {
      name: "Definition", async getCardcheckDefinitionById(this: { name: string }) { return { id: "definition", name: this.name }; },
    };
    state.storage.cardchecks = { ids: ["worker"], async getSignedWorkerIds(this: { ids: string[] }) { return this.ids; } };
    expect((await plugin.evaluate(context, config)).eligible).toBe(true);
    state.storage.cardchecks = { async getSignedWorkerIds() { return []; } };
    expect((await plugin.evaluate(context, config)).eligible).toBe(false);
  });
});
