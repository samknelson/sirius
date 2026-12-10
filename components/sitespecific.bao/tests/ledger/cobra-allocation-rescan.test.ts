import { beforeAll, describe, expect, it, vi } from "vitest";
import { alterHooks } from "@shared/alter";
import { decideCobraLifecycle } from "@shared/schema";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (payload: any) => Promise<void>>(),
  enqueueWorker: vi.fn(),
  getWorkerQueueEntry: vi.fn(),
  tryImmediateScan: vi.fn(),
}));
vi.mock("../../../../server/services/event-bus", () => ({
  EventType: { LEDGER_ENTRY_SAVED: "ledger.entry.saved" },
  eventBus: {
    on: vi.fn(({ name, handler }) => {
      mocks.handlers.set(name, handler);
      return name;
    }),
    off: vi.fn(),
  },
}));
vi.mock("../../../../server/storage/transaction-context", async () => (await import("../../../../tests/storage/fixtures/storage-mocks")).createTransactionContextMock({
  onAfterCommit: (callback: () => void) => callback(),
}));
vi.mock("../../../trust.benefits.scan/server/services/write-context", () => ({
  isWmbScanWrite: () => false,
}));
vi.mock("../../../../server/services/component/cache", () => ({
  isCacheInitialized: () => true,
  isComponentEnabledSync: () => true,
}));
vi.mock("../../../../server/storage", () => ({
  storage: {
    wmbScanQueue: {
      getWorkerQueueEntry: mocks.getWorkerQueueEntry,
      enqueueWorker: mocks.enqueueWorker,
    },
  },
}));
vi.mock("../../../trust.benefits.scan/server/services/wmb-scan-queue", () => ({
  enqueueMonthScan: vi.fn(),
  processNextQueueJob: vi.fn(),
  tryImmediateScan: mocks.tryImmediateScan,
}));

const { initWmbAutoRescan, shutdownWmbAutoRescan } = await import(
  "../../../trust.benefits.scan/server/services/wmb-auto-rescan"
);
beforeAll(() => {
  alterHooks.close({ isKnown: () => true, isEnabled: () => false, isEnabledSync: () => false });
});

describe("COBRA allocation rescan and independent case grace", () => {
  it("enqueues both old and new statement months when an allocation is moved", async () => {
    mocks.getWorkerQueueEntry.mockResolvedValue(null);
    mocks.enqueueWorker.mockImplementation(async (_worker, month, year) => ({
      id: `${year}-${month}`,
    }));
    mocks.tryImmediateScan.mockResolvedValue(undefined);
    initWmbAutoRescan();
    try {
      const handler = mocks.handlers.get("wmb-auto-rescan-ledger-entry");
      expect(handler).toBeDefined();
      // Ledger storage emits both old and new statements after an update.
      for (const statementYmd of ["2026-03-01", "2026-04-01"]) {
        await handler!({
          entryId: "allocation-1",
          eaId: "ea-cobra",
          accountId: "cobra-account",
          entityType: "worker",
          entityId: "worker-1",
          statementYmd,
          operation: "updated",
        });
      }
      expect(mocks.enqueueWorker.mock.calls).toEqual(expect.arrayContaining([
        ["worker-1", 3, 2026, "ledger_entry_saved"],
        ["worker-1", 4, 2026, "ledger_entry_saved"],
      ]));
    } finally {
      shutdownWmbAutoRescan();
    }
  });

  it("keeps grace as a case payment state, not proof of monthly eligibility", () => {
    const input = {
      electedYmd: "2026-04-01", effectiveYmd: "2026-04-01",
      initialDeadlineYmd: "2026-05-16", maxPeriodYmd: "2027-10-01",
      todayYmd: "2026-04-15", currentClosed: false,
      months: [{ ym: "2026-04", caseChargeCents: 10000, paymentCents: 0 }],
    };
    expect(decideCobraLifecycle(input).paymentStatus).toBe("grace");
    expect(decideCobraLifecycle({ ...input, todayYmd: "2026-06-15" }).paymentStatus).toBe("delinquent");
    expect(decideCobraLifecycle({ ...input, todayYmd: "2026-07-01" }).paymentStatus).toBe("delinquent");
  });
});