import { describe, expect, it, vi } from "vitest";
vi.mock("../../server/services/component/cache", () => ({ isComponentEnabledSync: () => false }));
import { alterHooks } from "../../shared/alter";
import { normalizeWorkerFilterExtensions } from "../../server/storage/workers/query-extensions";
alterHooks.close({ isKnown: () => false, isEnabled: () => false, isEnabledSync: () => false });
describe("unavailable saved member-status restrictions", () => {
  it.each([
    { memberStatusId: "paid" }, { memberStatusIds: ["paid"] },
    { memberStatusIds: "paid,pending" }, { memberStatusIds: ["none"] },
  ])("refuses rather than broadening %j", filters => {
    expect(() => normalizeWorkerFilterExtensions(filters)).toThrow("saved member-status restriction");
  });
  it("leaves unrestricted directory requests independent", () => {
    expect(normalizeWorkerFilterExtensions({ memberStatusId: "all", memberStatusIds: [] })).toEqual({});
  });
});
