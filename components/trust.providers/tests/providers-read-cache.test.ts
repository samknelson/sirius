import { describe, expect, it } from "vitest";
import "../../../server/storage/database";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../server/middleware/request-context";
import {
  createTrustProviderStorage,
  trustProviderReadCacheConfig,
  type TrustProviderStorage,
} from "../server/storage/trust/providers";

describe("trustProviderReadCacheConfig", () => {
  it("declares every method on TrustProviderStorage explicitly", () => {
    const storage = createTrustProviderStorage();
    const missing = Object.entries(storage)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .filter(name => !(name in trustProviderReadCacheConfig.methods));
    expect(missing).toEqual([]);
  });

  it("caches reads and invalidates cleanly on writes", async () => {
    const counts = {
      getAllTrustProviders: 0,
      getTrustProvider: 0,
    };

    const fake = withStorageReadCache(
      {
        getAllTrustProviders: async () => {
          counts.getAllTrustProviders++;
          return [{ id: "p1", name: "Provider 1" }];
        },
        getTrustProvider: async (id: string) => {
          counts.getTrustProvider++;
          return { id, name: `Provider ${id}` };
        },
        createTrustProvider: async (provider: any) => ({ id: "p-new", ...provider }),
        updateTrustProvider: async (id: string) => ({ id }),
        setLedgerAccountId: async (id: string) => ({ id }),
        deleteTrustProvider: async () => true,
      } as unknown as TrustProviderStorage,
      trustProviderReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getAllTrustProviders();
      await fake.getAllTrustProviders();
      await fake.getTrustProvider("p1");
      await fake.getTrustProvider("p1");
      await fake.getTrustProvider("p2");
      expect(counts).toEqual({ getAllTrustProviders: 1, getTrustProvider: 2 });

      await fake.createTrustProvider({ name: "New" } as any);
      await fake.getAllTrustProviders();
      await fake.getTrustProvider("p1");
      expect(counts).toEqual({ getAllTrustProviders: 2, getTrustProvider: 2 });

      await fake.updateTrustProvider("p1", { name: "Updated" });
      await fake.getAllTrustProviders();
      await fake.getTrustProvider("p1");
      await fake.getTrustProvider("p2");
      expect(counts).toEqual({ getAllTrustProviders: 3, getTrustProvider: 3 });

      await fake.setLedgerAccountId("p1", "acct1");
      await fake.getTrustProvider("p1");
      await fake.getTrustProvider("p2");
      expect(counts.getTrustProvider).toBe(4);

      await fake.deleteTrustProvider("p1");
      await fake.getAllTrustProviders();
      await fake.getTrustProvider("p1");
      await fake.getTrustProvider("p2");
      expect(counts).toEqual({ getAllTrustProviders: 4, getTrustProvider: 5 });
    });
  });
});
