import { describe, expect, it } from "vitest";
import "../../../../server/storage/database";
import { withStorageReadCache } from "../../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../../server/middleware/request-context";
import {
  bulkMessageReadCacheConfig,
  createBulkMessageStorage,
  type BulkMessageStorage,
} from "../../server/storage/bulk/messages";

describe("bulkMessageReadCacheConfig", () => {
  it("declares every method on BulkMessageStorage explicitly", () => {
    const storage = createBulkMessageStorage();
    const missing = Object.entries(storage)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .filter(name => !(name in bulkMessageReadCacheConfig.methods));
    expect(missing).toEqual([]);
  });

  it("caches getById, keeps getAll and getByIdForUpdate uncached, and invalidates on writes", async () => {
    const counts = {
      getById: 0,
      getAll: 0,
      getByIdForUpdate: 0,
    };

    const fake = withStorageReadCache(
      {
        getById: async (id: string) => {
          counts.getById++;
          return { id, name: `Msg ${id}` };
        },
        getAll: async () => {
          counts.getAll++;
          return [];
        },
        getByIdForUpdate: async (id: string) => {
          counts.getByIdForUpdate++;
          return { id };
        },
        markDeliveryStarted: async () => {},
        create: async (data: any) => ({ id: "m-new", ...data }),
        update: async (id: string) => ({ id }),
        delete: async () => true,
      } as unknown as BulkMessageStorage,
      bulkMessageReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getById("m1");
      await fake.getById("m1");
      await fake.getById("m2");
      await fake.getAll();
      await fake.getAll();
      await fake.getByIdForUpdate("m1");
      await fake.getByIdForUpdate("m1");
      await fake.getById("m1");

      expect(counts).toEqual({ getById: 2, getAll: 2, getByIdForUpdate: 2 });

      await fake.markDeliveryStarted("m1");
      await fake.getById("m1");
      await fake.getById("m2");
      expect(counts.getById).toBe(3);

      await fake.update("m1", { name: "Updated" } as any);
      await fake.getById("m1");
      await fake.getById("m2");
      expect(counts.getById).toBe(4);

      await fake.delete("m1");
      await fake.getById("m1");
      await fake.getById("m2");
      expect(counts.getById).toBe(5);

      await fake.create({ name: "New" } as any);
      await fake.getById("m2");
      expect(counts.getById).toBe(6);
    });
  });
});
