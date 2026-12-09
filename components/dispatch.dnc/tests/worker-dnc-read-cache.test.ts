import { describe, expect, it } from "vitest";
import "../../../server/storage/database";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../server/middleware/request-context";
import {
  createWorkerDispatchDncStorageImpl,
  workerDispatchDncReadCacheConfig,
  type WorkerDispatchDncStorage,
} from "../server/storage/dispatch/worker-dnc";

describe("workerDispatchDncReadCacheConfig", () => {
  it("declares every method on WorkerDispatchDncStorage explicitly", () => {
    const storage = createWorkerDispatchDncStorageImpl();
    const missing = Object.entries(storage)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .filter(name => !(name in workerDispatchDncReadCacheConfig.methods));
    expect(missing).toEqual([]);
  });

  it("caches single-table reads and invalidates cleanly on writes", async () => {
    const counts = {
      getAll: 0,
      get: 0,
      getByWorker: 0,
      getByEmployer: 0,
      getByWorkerAndEmployer: 0,
    };

    const fake = withStorageReadCache(
      {
        getAll: async () => {
          counts.getAll++;
          return [];
        },
        get: async (id: string) => {
          counts.get++;
          return { id, workerId: "w1", employerId: "e1", type: "employer" };
        },
        getByWorker: async (workerId: string) => {
          counts.getByWorker++;
          return [{ id: `d-${workerId}`, workerId }];
        },
        getByEmployer: async (employerId: string) => {
          counts.getByEmployer++;
          return [{ id: `d-${employerId}`, employerId }];
        },
        getByWorkerAndEmployer: async () => {
          counts.getByWorkerAndEmployer++;
          return [];
        },
        create: async (dnc: any) => ({ id: "d-new", ...dnc }),
        update: async (id: string) => ({ id }),
        delete: async () => true,
      } as unknown as WorkerDispatchDncStorage,
      workerDispatchDncReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getAll();
      await fake.getAll();
      await fake.get("d1");
      await fake.get("d1");
      await fake.get("d2");
      await fake.getByWorker("w1");
      await fake.getByWorker("w1");
      await fake.getByWorker("w2");
      await fake.getByEmployer("e1");
      await fake.getByEmployer("e1");
      await fake.getByEmployer("e2");
      await fake.getByWorkerAndEmployer("w1", "e1");
      await fake.getByWorkerAndEmployer("w1", "e1");

      expect(counts).toEqual({
        getAll: 1,
        get: 2,
        getByWorker: 2,
        getByEmployer: 2,
        getByWorkerAndEmployer: 1,
      });

      // create invalidates getAll, target worker, target employer, and pair lookup, preserving get and others.
      await fake.create({ workerId: "w1", employerId: "e1", type: "employer" } as any);
      await fake.get("d1");
      await fake.getAll();
      await fake.getByWorker("w1");
      await fake.getByWorker("w2");
      await fake.getByEmployer("e1");
      await fake.getByEmployer("e2");
      await fake.getByWorkerAndEmployer("w1", "e1");
      expect(counts).toEqual({
        getAll: 2,
        get: 2,
        getByWorker: 3,
        getByEmployer: 3,
        getByWorkerAndEmployer: 2,
      });

      // update invalidates the updated id and list queries, preserving other ids.
      await fake.update("d1", { type: "worker" } as any);
      await fake.get("d1");
      await fake.get("d2");
      await fake.getByWorker("w2");
      expect(counts.get).toBe(3);
      expect(counts.getByWorker).toBe(4);

      // delete invalidates the deleted id and list queries, preserving other ids.
      await fake.delete("d1");
      await fake.get("d1");
      await fake.get("d2");
      expect(counts.get).toBe(4);
    });
  });
});
