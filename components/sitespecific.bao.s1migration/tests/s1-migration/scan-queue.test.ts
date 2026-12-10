import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  transaction: vi.fn(),
  getClient: vi.fn(),
  capture: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("../../../../server/storage/transaction-context", async () => (await import("../../../../tests/storage/fixtures/storage-mocks")).createTransactionContextMock({
  getClient: fixture.getClient,
  runInTransaction: fixture.transaction,
}));
vi.mock("../../../trust.benefits/server/storage/trust/coverage-span-invalidation", () => ({
  captureCoverageScanReceivers: fixture.capture,
  enqueueCoverageSpanInvalidations: fixture.invalidate,
}));

import { trustWmbScanQueue, trustWmbScanStatus } from "@shared/schema";
import { PgDialect } from "drizzle-orm/pg-core";
import { invalidateWorkerScansBulk } from "../../server/plugins/system/oneoff/plugins/s1-migration/scan-queue";

describe("S1 migration bulk scan reset", () => {
  const dialect = new PgDialect();
  let writes: { table: unknown; values?: unknown; predicate?: any }[];
  let rows: { statusId: string }[][];
  let order: string[];

  beforeEach(() => {
    vi.resetAllMocks();
    writes = [];
    rows = [];
    order = [];
    fixture.transaction.mockImplementation(async (fn: () => Promise<unknown>) => {
      order.push("transaction");
      return fn();
    });
    fixture.capture.mockImplementation(async () => {
      order.push("capture");
      return ["former-dependent", "worker"];
    });
    fixture.invalidate.mockImplementation(async () => { order.push("invalidate"); });
    fixture.getClient.mockReturnValue({
      update(table: unknown) {
        const write = { table, values: undefined as unknown, predicate: undefined as any };
        writes.push(write);
        return {
          set(values: unknown) {
            write.values = values;
            return {
              where(predicate: unknown) {
                write.predicate = predicate;
                order.push(table === trustWmbScanQueue ? "queue" : "status");
                return { returning: async () => rows.shift() ?? [] };
              },
            };
          },
        };
      },
    });
  });

  it("does nothing for an empty worker list", async () => {
    expect(await invalidateWorkerScansBulk([])).toBe(0);
    expect(fixture.transaction).not.toHaveBeenCalled();
    expect(fixture.getClient).not.toHaveBeenCalled();
  });

  it("chunks workers and preserves former receivers before clearing evidence in one transaction", async () => {
    rows = [[{ statusId: "month-a" }, { statusId: "month-b" }], [{ statusId: "month-a" }]];
    const workerIds = Array.from({ length: 501 }, (_, index) => `worker-${index}`);
    expect(await invalidateWorkerScansBulk(workerIds)).toBe(3);
    expect(fixture.transaction).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["transaction", "capture", "queue", "capture", "queue", "invalidate", "status"]);
    expect(writes.map(write => write.table)).toEqual([trustWmbScanQueue, trustWmbScanQueue, trustWmbScanStatus]);
    expect(writes[0].values).toEqual({
      status: "pending", triggerSource: "worker_update", attempts: 0,
      lastError: null, pickedAt: null, completedAt: null, resultSummary: null,
    });
    const first = dialect.sqlToQuery(writes[0].predicate);
    const second = dialect.sqlToQuery(writes[1].predicate);
    expect(first.params.filter(value => workerIds.includes(value as string))).toEqual(workerIds.slice(0, 500));
    expect(second.params.filter(value => workerIds.includes(value as string))).toEqual(workerIds.slice(500));
    expect(first.params).toContain(new Date().getFullYear());
    expect(first.params).toContain(new Date().getMonth() + 1);
    expect(first.params).toContain("success");
    expect(first.params).toContain("pending");
    expect(first.sql).toContain(">=");
    expect(fixture.invalidate).toHaveBeenCalledWith(["former-dependent", "worker"], "scan_worker_bulk_reset");
    expect(writes[2].values).toEqual({ status: "stale" });
    expect(dialect.sqlToQuery(writes[2].predicate).params).toEqual(["month-a", "month-b", "completed"]);
  });

  it("does not invalidate coverage or month statuses when no queue rows match", async () => {
    expect(await invalidateWorkerScansBulk(["worker"])).toBe(0);
    expect(writes).toHaveLength(1);
    expect(fixture.invalidate).not.toHaveBeenCalled();
  });

  it("propagates invalidation failures to the transaction instead of completing the reset", async () => {
    rows = [[{ statusId: "month-a" }]];
    fixture.invalidate.mockRejectedValue(new Error("invalidation failed"));
    await expect(invalidateWorkerScansBulk(["worker"])).rejects.toThrow("invalidation failed");
    expect(writes).toHaveLength(1);
  });
});
