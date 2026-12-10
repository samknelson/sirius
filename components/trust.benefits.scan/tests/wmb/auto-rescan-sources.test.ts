import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { alterHooks } from "@shared/alter";
import { getWmbAutoRescanSources, wmbAutoRescanSourcesHook } from "../../server/services/wmb-auto-rescan-sources";

const mocks = vi.hoisted(() => ({
  getWorkerQueueEntry: vi.fn(), enqueueWorker: vi.fn(),
  processNextQueueJob: vi.fn(), tryImmediateScan: vi.fn(),
}));
vi.mock("../../../../server/storage", () => ({
  storage: { wmbScanQueue: { getWorkerQueueEntry: mocks.getWorkerQueueEntry, enqueueWorker: mocks.enqueueWorker } },
}));
vi.mock("../../../../server/storage/transaction-context", async () => (await import("../../../../tests/storage/fixtures/storage-mocks")).createTransactionContextMock({ onAfterCommit: (callback: () => void) => callback() }));
vi.mock("../../../../server/logger", () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }));
vi.mock("../../../../server/services/event-bus", () => ({
  registerComponentEvent: (key: string) => key,
  EventType: {}, eventBus: { on: vi.fn(), off: vi.fn() },
}));
vi.mock("../../../../server/services/component/cache", () => ({ isCacheInitialized: () => true, isComponentEnabledSync: () => true }));
vi.mock("../../server/services/write-context", () => ({ isWmbScanWrite: () => false }));
vi.mock("../../server/services/wmb-scan-queue", () => ({
  enqueueMonthScan: vi.fn(), processNextQueueJob: mocks.processNextQueueJob, tryImmediateScan: mocks.tryImmediateScan,
}));

import { enqueueWorkerMonths, requestWmbAutoRescanDrain } from "../../server/services/wmb-auto-rescan";

let enabled = true;
beforeAll(() => {
  alterHooks.registerSync(wmbAutoRescanSourcesHook, {
    id: "fixture.sources", component: "fixture", priority: 0, metadata: {},
    description: "Exercise owned queue source additions without dropping core sources",
    alter: () => ({ perWorker: ["fixture_worker", "fixture_worker"], bulk: ["fixture_bulk"] }),
  });
  alterHooks.close({ isKnown: () => true, isEnabled: () => enabled, isEnabledSync: () => enabled });
});
beforeEach(() => {
  enabled = true;
  mocks.getWorkerQueueEntry.mockResolvedValue(null);
  mocks.enqueueWorker.mockResolvedValue({ id: "queued" });
  mocks.processNextQueueJob.mockReset().mockResolvedValue({ processed: false });
  mocks.tryImmediateScan.mockResolvedValue(undefined);
});

describe("automatic rescan source extensions", () => {
  it("retains core sources, deduplicates additions, and removes unavailable contributions immediately", () => {
    expect(getWmbAutoRescanSources()).toEqual({
      perWorker: ["worker_update", "work_status_saved", "wmb_saved", "cardcheck_saved", "ledger_entry_saved", "employment_saved", "fixture_worker"],
      bulk: ["auto_hours_bulk", "fixture_bulk"],
    });
    enabled = false;
    const sources = getWmbAutoRescanSources();
    expect(sources.perWorker).toContain("worker_update");
    expect(sources.bulk).toEqual(["auto_hours_bulk"]);
    expect(sources.perWorker).not.toContain("fixture_worker");
  });
  it("uses the existing rate-capped immediate path for an offered per-worker source", async () => {
    await enqueueWorkerMonths("worker", [{ month: 3, year: 2026 }], "fixture", "fixture_worker");
    expect(mocks.enqueueWorker).toHaveBeenCalledWith("worker", 3, 2026, "fixture_worker");
    expect(mocks.tryImmediateScan).toHaveBeenCalledWith(expect.anything(), "worker", ["queued"]);
    expect(mocks.processNextQueueJob).not.toHaveBeenCalled();
  });
  it("keeps one filtered drainer and refreshes availability before the next claim", async () => {
    let release!: (result: { processed: boolean }) => void;
    mocks.processNextQueueJob.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    requestWmbAutoRescanDrain();
    requestWmbAutoRescanDrain();
    expect(mocks.processNextQueueJob).toHaveBeenCalledTimes(1);
    const initialSources = mocks.processNextQueueJob.mock.calls[0][1];
    expect(initialSources).toEqual(expect.arrayContaining(["fixture_worker", "fixture_bulk", "auto_hours_bulk"]));
    expect(initialSources).not.toContain("manual");
    enabled = false;
    release({ processed: true });
    await vi.waitFor(() => expect(mocks.processNextQueueJob.mock.calls.length).toBeGreaterThanOrEqual(2));
    for (const [, sources] of mocks.processNextQueueJob.mock.calls.slice(1)) {
      expect(sources).not.toContain("fixture_worker");
      expect(sources).not.toContain("fixture_bulk");
      expect(sources).toContain("auto_hours_bulk");
    }
  });
});
