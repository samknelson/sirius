import { describe, expect, it, vi } from "vitest";
vi.mock("../../../../server/storage/database", () => ({ storage: {} }));
vi.mock("../../../../server/storage/unified-options", () => ({
  unifiedOptionsLoggingConfig: { module: "unified-options", methods: {} },
  createUnifiedOptionsStorage: () => ({ get: vi.fn() }),
  createUnifiedOptionsStorageImpl: () => ({ get: vi.fn() }),
}));
import { RelationshipTypePlugin } from "../../server/plugins/trust/eligibility/plugins/relationshipType";

describe("relationship eligibility subscriber decision", () => {
  it.each([true, false])("preserves allowSelf=%s without reading relationships", async allowSelf => {
    const plugin = new RelationshipTypePlugin();
    const result = await plugin.evaluate({
      subscriberWorker: { id: "subscriber" }, dependentWorker: { id: "subscriber" },
      asOfMonth: 11, asOfYear: 2026,
    }, { appliesTo: ["start", "continue"], allowedRelationTypeIds: [], allowSelf });
    expect(result.eligible).toBe(allowSelf);
  });
});
