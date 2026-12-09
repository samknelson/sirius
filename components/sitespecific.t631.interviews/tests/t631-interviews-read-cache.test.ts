import { describe, expect, it } from "vitest";
import "../../../server/storage/database";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../server/middleware/request-context";
import {
  createT631InterviewsStorage,
  t631InterviewsReadCacheConfig,
  type T631InterviewsStorage,
} from "../server/storage/sitespecific/t631/interviews";

describe("t631InterviewsReadCacheConfig", () => {
  it("declares every method on T631InterviewsStorage explicitly", () => {
    const storage = createT631InterviewsStorage();
    const missing = Object.entries(storage)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .filter(name => !(name in t631InterviewsReadCacheConfig.methods));
    expect(missing).toEqual([]);
  });

  it("caches single-table reads, leaves getForUpdate uncached, and invalidates on writes", async () => {
    const counts = {
      tableExists: 0,
      get: 0,
      getForUpdate: 0,
      getByWorker: 0,
      getByJob: 0,
    };

    const fake = withStorageReadCache(
      {
        tableExists: async () => {
          counts.tableExists++;
          return true;
        },
        get: async (id: string) => {
          counts.get++;
          return { id, workerId: "w1", jobId: "j1", status: "offered" };
        },
        getForUpdate: async (id: string) => {
          counts.getForUpdate++;
          return { id, workerId: "w1", jobId: "j1", status: "offered" };
        },
        getByWorker: async (workerId: string) => {
          counts.getByWorker++;
          return [{ id: `i-${workerId}`, workerId }];
        },
        getByJob: async (jobId: string) => {
          counts.getByJob++;
          return [{ id: `i-${jobId}`, jobId }];
        },
        create: async (record: any) => ({ id: "i-new", ...record }),
        update: async (id: string) => ({ id }),
        delete: async (id: string) => ({ id }),
      } as unknown as T631InterviewsStorage,
      t631InterviewsReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.tableExists();
      await fake.tableExists();
      await fake.get("i1");
      await fake.get("i1");
      await fake.get("i2");
      await fake.getByWorker("w1");
      await fake.getByWorker("w1");
      await fake.getByWorker("w2");
      await fake.getByJob("j1");
      await fake.getByJob("j1");
      await fake.getByJob("j2");

      // Row-locked read passes through without caching or invalidating.
      await fake.getForUpdate("i1");
      await fake.getForUpdate("i1");
      await fake.get("i1");

      expect(counts).toEqual({
        tableExists: 1,
        get: 2,
        getForUpdate: 2,
        getByWorker: 2,
        getByJob: 2,
      });

      // create invalidates only the created worker and job, preserving tableExists, get, and others.
      await fake.create({ workerId: "w1", jobId: "j1", status: "offered" } as any);
      await fake.tableExists();
      await fake.get("i1");
      await fake.getByWorker("w1");
      await fake.getByWorker("w2");
      await fake.getByJob("j1");
      await fake.getByJob("j2");
      expect(counts).toEqual({
        tableExists: 1,
        get: 2,
        getForUpdate: 2,
        getByWorker: 3,
        getByJob: 3,
      });

      // update invalidates updated id and worker/job lists, preserving other ids and tableExists.
      await fake.update("i1", { status: "passed" } as any);
      await fake.tableExists();
      await fake.get("i1");
      await fake.get("i2");
      await fake.getByWorker("w2");
      await fake.getByJob("j2");
      expect(counts.tableExists).toBe(1);
      expect(counts.get).toBe(3);
      expect(counts.getByWorker).toBe(4);
      expect(counts.getByJob).toBe(4);

      // delete invalidates deleted id and worker/job lists, preserving other ids.
      await fake.delete("i1");
      await fake.get("i1");
      await fake.get("i2");
      expect(counts.get).toBe(4);
    });
  });
});
