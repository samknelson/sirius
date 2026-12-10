import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: any) => Promise<void>>(),
  commits: [] as Array<() => void>, disabled: new Set<string>(), initialized: true,
  enqueue: vi.fn(), drain: vi.fn(), error: vi.fn(),
}));
vi.mock("../../../../server/storage", () => ({ storage: {} }));
vi.mock("../../../../server/logger", () => ({ logger: { info: vi.fn(), error: mocks.error } }));
vi.mock("../../../../server/storage/transaction-context", async () => (await import("../../../../tests/storage/fixtures/storage-mocks")).createTransactionContextMock({
  onAfterCommit: (callback: () => void) => { mocks.commits.push(callback); },
}));
vi.mock("../../../../server/services/event-bus", () => ({
  EventType: { EMPLOYER_INDUSTRY_SAVED: "employer.industry.saved" },
  eventBus: {
    on: ({ name, handler }: { name: string; handler: (payload: any) => Promise<void> }) => {
      mocks.handlers.set(name, handler); return name;
    },
    off: (id: string) => { mocks.handlers.delete(id); },
  },
}));
vi.mock("../../../../server/services/component/cache", () => ({
  isCacheInitialized: () => mocks.initialized,
  isComponentEnabledSync: (id: string) => !mocks.disabled.has(id),
}));
vi.mock("../../../trust.benefits.scan/server/services/wmb-scan-queue", () => ({ enqueueMonthScan: mocks.enqueue }));
vi.mock("../../../trust.benefits.scan/server/services/wmb-auto-rescan", () => ({ requestWmbAutoRescanDrain: mocks.drain }));

import { registerIndustryBenefitsRescan, shutdownIndustryBenefitsRescan } from "../../server/services/industry-benefits-rescan";
const payload = { employerId: "employer", previousIndustryId: "old", newIndustryId: "new" };
const emit = () => mocks.handlers.get("wmb-auto-rescan-industry")!(payload);
beforeEach(() => {
  mocks.disabled.clear(); mocks.initialized = true; mocks.commits.length = 0;
  mocks.enqueue.mockResolvedValue({ queuedCount: 2 });
  registerIndustryBenefitsRescan();
});
afterEach(shutdownIndustryBenefitsRescan);

describe("industry-change benefit rescans", () => {
  it("waits for commit, queues the current employer month and requests shared draining", async () => {
    await emit();
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(mocks.commits).toHaveLength(1);
    mocks.commits[0]();
    await vi.waitFor(() => expect(mocks.drain).toHaveBeenCalledTimes(1));
    const now = new Date();
    expect(mocks.enqueue).toHaveBeenCalledWith({}, now.getMonth() + 1, now.getFullYear(),
      { type: "employer", employerId: "employer" }, "auto_industry_bulk");
  });
  it.each(["sitespecific.bao", "trust.benefits"])("does nothing when %s is disabled", async id => {
    mocks.disabled.add(id);
    await emit();
    expect(mocks.commits).toHaveLength(0);
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });
  it("does not enqueue if disabled before commit", async () => {
    await emit();
    mocks.disabled.add("sitespecific.bao");
    mocks.commits[0]();
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });
  it("reports enqueue failure without requesting a drain", async () => {
    mocks.enqueue.mockRejectedValueOnce(new Error("fixture failure"));
    await emit(); mocks.commits[0]();
    await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(1));
    expect(mocks.drain).not.toHaveBeenCalled();
  });
});
