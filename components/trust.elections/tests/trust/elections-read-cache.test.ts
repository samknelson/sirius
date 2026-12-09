import { describe, expect, it } from "vitest";
import "../../../../server/storage/database";
import { withStorageReadCache } from "../../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../../server/middleware/request-context";
import {
  createWorkerTrustElectionsStorage,
  workerTrustElectionsReadCacheConfig,
  type WorkerTrustElectionsStorage,
} from "../../server/storage/trust/elections";

describe("workerTrustElectionsReadCacheConfig", () => {
  it("declares every method on WorkerTrustElectionsStorage explicitly", () => {
    const storage = createWorkerTrustElectionsStorage();
    const missing = Object.entries(storage)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .filter(name => !(name in workerTrustElectionsReadCacheConfig.methods));
    expect(missing).toEqual([]);
  });

  it("caches single-table election reads, canonicalizes batch worker ids, keeps views uncached, and invalidates on writes", async () => {
    const counts = {
      getById: 0,
      listByWorker: 0,
      getActiveByWorker: 0,
      getActiveByWorkerAsOf: 0,
      getActiveByWorkersAsOf: 0,
      search: 0,
      getViewById: 0,
    };

    const fake = withStorageReadCache(
      {
        getById: async (id: string) => {
          counts.getById++;
          return { id, workerId: "w1" };
        },
        listByWorker: async (workerId: string) => {
          counts.listByWorker++;
          return [{ id: `e-${workerId}`, workerId }];
        },
        getActiveByWorker: async (workerId: string) => {
          counts.getActiveByWorker++;
          return { id: `a-${workerId}`, workerId };
        },
        getActiveByWorkerAsOf: async (workerId: string, asOfYmd: string) => {
          counts.getActiveByWorkerAsOf++;
          return { id: `asof-${workerId}-${asOfYmd}`, workerId };
        },
        getActiveByWorkersAsOf: async (workerIds: string[]) => {
          counts.getActiveByWorkersAsOf++;
          return workerIds.map(workerId => ({ id: `b-${workerId}`, workerId }));
        },
        search: async () => {
          counts.search++;
          return [];
        },
        getViewById: async () => {
          counts.getViewById++;
          return undefined;
        },
        hasActiveMedicalOrDentalElection: async () => false,
        checkDualCoverage: async () => [],
        searchViews: async () => [],
        getActiveViewsByWorkers: async () => [],
        getActiveViewByWorker: async () => undefined,
        create: async (workerId: string) => ({ id: "e-new", workerId }),
        update: async (id: string) => ({ id }),
        delete: async () => true,
      } as unknown as WorkerTrustElectionsStorage,
      workerTrustElectionsReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getById("e1");
      await fake.getById("e1");
      await fake.listByWorker("w1");
      await fake.listByWorker("w1");
      await fake.listByWorker("w2");
      await fake.getActiveByWorker("w1");
      await fake.getActiveByWorker("w1");
      await fake.getActiveByWorker("w2");
      await fake.getActiveByWorkerAsOf("w1", "2026-07-01");
      await fake.getActiveByWorkerAsOf("w1", "2026-07-01");
      await fake.getActiveByWorkersAsOf(["w2", "w1", "w2"], "2026-07-01");
      await fake.getActiveByWorkersAsOf(["w1", "w2"], "2026-07-01");

      // Uncached reads pass through without caching or invalidating.
      await fake.search({ workerId: "w1" });
      await fake.search({ workerId: "w1" });
      await fake.getViewById("e1");
      await fake.getViewById("e1");
      await fake.listByWorker("w1");

      expect(counts).toEqual({
        getById: 1,
        listByWorker: 2,
        getActiveByWorker: 2,
        getActiveByWorkerAsOf: 1,
        getActiveByWorkersAsOf: 1,
        search: 2,
        getViewById: 2,
      });

      // create invalidates w1 + getById (prior active election may be end-dated), preserving w2 list/active.
      await fake.create("w1", {});
      await fake.getById("e1");
      await fake.listByWorker("w1");
      await fake.listByWorker("w2");
      await fake.getActiveByWorker("w1");
      await fake.getActiveByWorker("w2");
      await fake.getActiveByWorkerAsOf("w1", "2026-07-01");
      await fake.getActiveByWorkersAsOf(["w1", "w2"], "2026-07-01");
      expect(counts.getById).toBe(2);
      expect(counts.listByWorker).toBe(3);
      expect(counts.getActiveByWorker).toBe(3);
      expect(counts.getActiveByWorkerAsOf).toBe(2);
      expect(counts.getActiveByWorkersAsOf).toBe(2);

      // update and delete drop all cached reads in the module.
      await fake.update("e1", {});
      await fake.listByWorker("w2");
      expect(counts.listByWorker).toBe(4);

      await fake.delete("e1");
      await fake.listByWorker("w2");
      expect(counts.listByWorker).toBe(5);
    });
  });
});
