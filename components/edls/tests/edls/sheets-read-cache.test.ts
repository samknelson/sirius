import { describe, expect, it } from "vitest";
import "../../../../server/storage/database";
import {
  getStorageReadCacheStats,
  withStorageReadCache,
} from "../../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../../server/middleware/request-context";
import {
  edlsSheetsReadCacheConfig,
  type EdlsSheetsStorage,
} from "../../server/storage/edls/sheets";

describe("edlsSheetsReadCacheConfig", () => {
  it("caches single-table reads, leaves joined/streaming reads uncached, and invalidates on writes", async () => {
    const counts = {
      get: 0,
      getAll: 0,
      getByEmployer: 0,
      getPaginated: 0,
      getWithRelations: 0,
      exportMatching: 0,
      export: 0,
    };

    const fake = withStorageReadCache(
      {
        get: async (id: string) => {
          counts.get++;
          return { id, employerId: "e1", title: `Sheet ${id}` };
        },
        getAll: async () => {
          counts.getAll++;
          return [{ id: "s1" }];
        },
        getByEmployer: async (employerId: string) => {
          counts.getByEmployer++;
          return [{ id: `s-${employerId}`, employerId }];
        },
        getPaginated: async () => {
          counts.getPaginated++;
          return { data: [], total: 0, totalWorkerCount: 0, totalAssignedCount: 0, page: 0, limit: 25 };
        },
        getWithRelations: async (id: string) => {
          counts.getWithRelations++;
          return { id };
        },
        exportMatching: async () => {
          counts.exportMatching++;
        },
        export: async (id: string) => {
          counts.export++;
          return { version: 1, data: { id } };
        },
        create: async (sheet: { employerId: string }) => ({ id: "s-new", ...sheet, crews: [] }),
        update: async (id: string) => ({ id, crews: [] }),
        replaceFromImport: async (id: string | undefined) => ({
          kind: id ? "updated" : "created",
          sheet: { id: id ?? "s-imp", crews: [] },
          omittedAssignments: [],
        }),
        delete: async () => true,
      } as unknown as EdlsSheetsStorage,
      edlsSheetsReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      // Single-table reads are cached within the scope.
      await fake.get("s1");
      await fake.get("s1");
      await fake.get("s2");
      await fake.getAll();
      await fake.getAll();
      await fake.getByEmployer("e1");
      await fake.getByEmployer("e1");
      await fake.getByEmployer("e2");

      // Joined/streaming reads pass through without caching or invalidating.
      await fake.getPaginated(0, 25);
      await fake.getPaginated(0, 25);
      await fake.getWithRelations("s1");
      await fake.getWithRelations("s1");
      await fake.exportMatching(undefined, async () => {});
      await fake.exportMatching(undefined, async () => {});
      await fake.export("s1");
      await fake.export("s1");
      await fake.get("s1");

      expect(counts).toEqual({
        get: 2,
        getAll: 1,
        getByEmployer: 2,
        getPaginated: 2,
        getWithRelations: 2,
        exportMatching: 2,
        export: 2,
      });

      const stats = getStorageReadCacheStats();
      expect(stats?.byMethod["edlsSheets.get"]).toEqual({ hits: 2, misses: 2 });

      // create invalidates getAll and only the created sheet's employer, preserving get + other employers.
      await fake.create({ employerId: "e1" } as any, []);
      await fake.get("s1");
      await fake.get("s2");
      await fake.getAll();
      await fake.getByEmployer("e1");
      await fake.getByEmployer("e2");
      expect(counts.get).toBe(2);
      expect(counts.getAll).toBe(2);
      expect(counts.getByEmployer).toBe(3);

      // update invalidates the updated sheet id, getAll, and all getByEmployer, preserving other sheet ids.
      await fake.update("s1", { title: "Updated" });
      await fake.get("s1");
      await fake.get("s2");
      await fake.getAll();
      await fake.getByEmployer("e2");
      expect(counts.get).toBe(3);
      expect(counts.getAll).toBe(3);
      expect(counts.getByEmployer).toBe(4);

      // replaceFromImport with an id invalidates that sheet id, getAll, and getByEmployer, preserving other ids.
      await fake.replaceFromImport("s1", { employerId: "e1" } as any, []);
      await fake.get("s1");
      await fake.get("s2");
      await fake.getAll();
      await fake.getByEmployer("e2");
      expect(counts.get).toBe(4);
      expect(counts.getAll).toBe(4);
      expect(counts.getByEmployer).toBe(5);

      // replaceFromImport without an id drops all get entries conservatively.
      await fake.replaceFromImport(undefined, { employerId: "e1" } as any, []);
      await fake.get("s2");
      expect(counts.get).toBe(5);

      // delete invalidates the deleted sheet id, getAll, and getByEmployer, preserving other ids.
      await fake.get("s1");
      expect(counts.get).toBe(6);
      await fake.delete("s1");
      await fake.get("s1");
      await fake.get("s2");
      await fake.getAll();
      await fake.getByEmployer("e2");
      expect(counts.get).toBe(7);
      expect(counts.getAll).toBe(5);
      expect(counts.getByEmployer).toBe(6);
    });
  });
});
