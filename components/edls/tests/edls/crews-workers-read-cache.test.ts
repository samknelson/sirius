import { describe, expect, it } from "vitest";
import "../../../../server/storage/database";
import {
  getStorageReadCacheStats,
  withStorageReadCache,
} from "../../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../../server/middleware/request-context";
import {
  createEdlsCrewsStorageImpl,
  edlsCrewsReadCacheConfig,
  type EdlsCrewsStorage,
} from "../../server/storage/edls/crews";
import {
  createWorkerEdlsStorage,
  workerEdlsReadCacheConfig,
  type WorkerEdlsStorage,
} from "../../server/storage/edls/workers";

function missingDeclaredMethods(storageObj: Record<string, unknown>, declared: Record<string, unknown>) {
  return Object.entries(storageObj)
    .filter(([, value]) => typeof value === "function")
    .map(([name]) => name)
    .filter(name => !(name in declared));
}

describe("edlsCrewsReadCacheConfig", () => {
  it("declares every method on EdlsCrewsStorage explicitly", () => {
    expect(missingDeclaredMethods(createEdlsCrewsStorageImpl() as any, edlsCrewsReadCacheConfig.methods)).toEqual([]);
  });

  it("caches single-table reads, leaves joined/export reads uncached, and invalidates on writes", async () => {
    const counts = {
      get: 0,
      getBySheetId: 0,
      getCrewsTotalWorkerCount: 0,
      getBySheetIdWithRelations: 0,
      exportBySheetId: 0,
    };

    const fake = withStorageReadCache(
      {
        get: async (id: string) => {
          counts.get++;
          return { id, sheetId: "s1", workerCount: 3 };
        },
        getBySheetId: async (sheetId: string) => {
          counts.getBySheetId++;
          return [{ id: `c-${sheetId}`, sheetId, workerCount: 3 }];
        },
        getCrewsTotalWorkerCount: async () => {
          counts.getCrewsTotalWorkerCount++;
          return 3;
        },
        getBySheetIdWithRelations: async () => {
          counts.getBySheetIdWithRelations++;
          return [];
        },
        exportBySheetId: async () => {
          counts.exportBySheetId++;
          return [];
        },
        create: async (crew: { sheetId: string }) => ({ id: "c-new", ...crew }),
        createMany: async (crews: Array<{ sheetId: string }>) => crews.map((c, i) => ({ id: `cm-${i}`, ...c })),
        update: async (id: string) => ({ id, sheetId: "s1" }),
        delete: async () => true,
        deleteBySheetId: async () => 1,
      } as unknown as EdlsCrewsStorage,
      edlsCrewsReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.get("c1");
      await fake.get("c1");
      await fake.get("c2");
      await fake.getBySheetId("s1");
      await fake.getBySheetId("s1");
      await fake.getBySheetId("s2");
      await fake.getCrewsTotalWorkerCount("s1");
      await fake.getCrewsTotalWorkerCount("s1");

      // Multi-table reads pass through without caching or invalidating.
      await fake.getBySheetIdWithRelations("s1");
      await fake.getBySheetIdWithRelations("s1");
      await fake.exportBySheetId("s1");
      await fake.exportBySheetId("s1");
      await fake.get("c1");

      expect(counts).toEqual({
        get: 2,
        getBySheetId: 2,
        getCrewsTotalWorkerCount: 1,
        getBySheetIdWithRelations: 2,
        exportBySheetId: 2,
      });

      expect(getStorageReadCacheStats()?.byMethod["edlsCrews.get"]).toEqual({ hits: 2, misses: 2 });

      // create invalidates only the created crew's sheet, preserving get and other sheets.
      await fake.create({ sheetId: "s1" } as any);
      await fake.get("c1");
      await fake.getBySheetId("s1");
      await fake.getBySheetId("s2");
      await fake.getCrewsTotalWorkerCount("s1");
      expect(counts.get).toBe(2);
      expect(counts.getBySheetId).toBe(3);
      expect(counts.getCrewsTotalWorkerCount).toBe(2);

      // createMany targets only sheets in the batch.
      await fake.createMany([{ sheetId: "s2" } as any]);
      await fake.getBySheetId("s1");
      await fake.getBySheetId("s2");
      expect(counts.getBySheetId).toBe(4);

      // update invalidates updated crew id and sheet-level reads, preserving other crew ids.
      await fake.update("c1", { workerCount: 4 });
      await fake.get("c1");
      await fake.get("c2");
      await fake.getBySheetId("s1");
      expect(counts.get).toBe(3);
      expect(counts.getBySheetId).toBe(5);

      // delete invalidates deleted crew id and sheet-level reads, preserving other crew ids.
      await fake.delete("c1");
      await fake.get("c1");
      await fake.get("c2");
      expect(counts.get).toBe(4);

      // Prime both sheets before deleteBySheetId so we verify s1 is invalidated and s2 is preserved.
      await fake.getBySheetId("s1");
      await fake.getBySheetId("s2");
      expect(counts.getBySheetId).toBe(7);

      // deleteBySheetId drops all get entries and only the target sheet's reads.
      await fake.deleteBySheetId("s1");
      await fake.get("c2");
      await fake.getBySheetId("s1");
      await fake.getBySheetId("s2");
      expect(counts.get).toBe(5);
      expect(counts.getBySheetId).toBe(8);
    });
  });
});

describe("workerEdlsReadCacheConfig", () => {
  it("declares every method on WorkerEdlsStorage explicitly", () => {
    expect(missingDeclaredMethods(createWorkerEdlsStorage() as any, workerEdlsReadCacheConfig.methods)).toEqual([]);
  });

  it("caches getByWorker, keeps cross-table reads uncached, and invalidates targeted worker on writes", async () => {
    const counts = {
      getByWorker: 0,
      getActiveWorkersWithCurrentMs: 0,
      hasEdlsPresence: 0,
    };

    const fake = withStorageReadCache(
      {
        getByWorker: async (workerId: string) => {
          counts.getByWorker++;
          return { workerId, active: true };
        },
        getActiveWorkersWithCurrentMs: async () => {
          counts.getActiveWorkersWithCurrentMs++;
          return [];
        },
        hasEdlsPresence: async () => {
          counts.hasEdlsPresence++;
          return true;
        },
        setActive: async (workerId: string, active: boolean) => ({ workerId, active }),
        ensure: async (workerId: string) => ({ workerId, active: true }),
      } as unknown as WorkerEdlsStorage,
      workerEdlsReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getByWorker("w1");
      await fake.getByWorker("w1");
      await fake.getByWorker("w2");
      await fake.getActiveWorkersWithCurrentMs(["ms1"]);
      await fake.getActiveWorkersWithCurrentMs(["ms1"]);
      await fake.hasEdlsPresence("w1");
      await fake.hasEdlsPresence("w1");
      await fake.getByWorker("w1");

      expect(counts).toEqual({
        getByWorker: 2,
        getActiveWorkersWithCurrentMs: 2,
        hasEdlsPresence: 2,
      });

      // setActive invalidates only w1.
      await fake.setActive("w1", false);
      await fake.getByWorker("w1");
      await fake.getByWorker("w2");
      expect(counts.getByWorker).toBe(3);

      // ensure invalidates only w2.
      await fake.ensure("w2");
      await fake.getByWorker("w1");
      await fake.getByWorker("w2");
      expect(counts.getByWorker).toBe(4);
    });
  });
});
