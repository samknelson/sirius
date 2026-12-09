import { describe, expect, it } from "vitest";
import "../../../server/storage/database";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../server/middleware/request-context";
import {
  contractReadCacheConfig,
  createContractStorage,
  type ContractStorage,
} from "../server/storage/contract";

describe("contractReadCacheConfig", () => {
  it("declares every method on ContractStorage explicitly", () => {
    const storage = createContractStorage();
    const missing = Object.entries(storage)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .filter(name => !(name in contractReadCacheConfig.methods));
    expect(missing).toEqual([]);
  });

  it("caches contract/article/section reads, leaves list uncached, and invalidates across hierarchy writes", async () => {
    const counts = {
      list: 0,
      getById: 0,
      getByName: 0,
      getCounts: 0,
      listLogHostIds: 0,
      listArticles: 0,
      getArticle: 0,
      listSections: 0,
      getSection: 0,
    };

    const fake = withStorageReadCache(
      {
        list: async () => {
          counts.list++;
          return [];
        },
        getById: async (id: string) => {
          counts.getById++;
          return { id, name: `Contract ${id}` };
        },
        getByName: async (name: string) => {
          counts.getByName++;
          return { id: "c1", name };
        },
        getCounts: async () => {
          counts.getCounts++;
          return { articleCount: 1, sectionCount: 2 };
        },
        listLogHostIds: async (id: string) => {
          counts.listLogHostIds++;
          return [id];
        },
        listArticles: async (contractId: string) => {
          counts.listArticles++;
          return [{ id: `a-${contractId}`, contractId }];
        },
        getArticle: async (id: string) => {
          counts.getArticle++;
          return { id, contractId: "c1" };
        },
        listSections: async (articleId: string) => {
          counts.listSections++;
          return [{ id: `s-${articleId}`, articleId }];
        },
        getSection: async (id: string) => {
          counts.getSection++;
          return { id, articleId: "a1" };
        },
        createContract: async (c: any) => ({ id: "c-new", ...c }),
        update: async (id: string) => ({ id }),
        delete: async () => true,
        deleteByName: async () => 1,
        createArticle: async (a: any) => ({ id: "a-new", ...a }),
        updateArticle: async (id: string) => ({ id }),
        deleteArticle: async () => true,
        moveArticle: async () => [],
        createSection: async (s: any) => ({ id: "s-new", ...s }),
        updateSection: async (id: string) => ({ id }),
        deleteSection: async () => true,
        moveSection: async () => [],
      } as unknown as ContractStorage,
      contractReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.list("abc");
      await fake.list("abc");
      await fake.getById("c1");
      await fake.getById("c1");
      await fake.getById("c2");
      await fake.getByName("Master");
      await fake.getByName("Master");
      await fake.getCounts("c1");
      await fake.getCounts("c1");
      await fake.listLogHostIds("c1");
      await fake.listLogHostIds("c1");
      await fake.listArticles("c1");
      await fake.listArticles("c1");
      await fake.listArticles("c2");
      await fake.getArticle("a1");
      await fake.getArticle("a1");
      await fake.listSections("a1");
      await fake.listSections("a1");
      await fake.getSection("s1");
      await fake.getSection("s1");

      expect(counts).toEqual({
        list: 2,
        getById: 2,
        getByName: 1,
        getCounts: 1,
        listLogHostIds: 1,
        listArticles: 2,
        getArticle: 1,
        listSections: 1,
        getSection: 1,
      });

      // update contract invalidates target getById and getByName, preserving other contracts and articles.
      await fake.update("c1", { name: "Updated" });
      await fake.getById("c1");
      await fake.getById("c2");
      await fake.getByName("Master");
      await fake.getArticle("a1");
      expect(counts.getById).toBe(3);
      expect(counts.getByName).toBe(2);
      expect(counts.getArticle).toBe(1);

      // createArticle invalidates target contract's articles/counts/logHostIds, preserving c2.
      await fake.createArticle({ contractId: "c1", name: "Art 2" } as any);
      await fake.listArticles("c1");
      await fake.listArticles("c2");
      await fake.getCounts("c1");
      await fake.listLogHostIds("c1");
      expect(counts.listArticles).toBe(3);
      expect(counts.getCounts).toBe(2);
      expect(counts.listLogHostIds).toBe(2);

      // createSection invalidates target article's sections + counts + logHostIds.
      await fake.createSection({ articleId: "a1", name: "Sec 2" } as any);
      await fake.listSections("a1");
      await fake.getCounts("c1");
      await fake.listLogHostIds("c1");
      expect(counts.listSections).toBe(2);
      expect(counts.getCounts).toBe(3);
      expect(counts.listLogHostIds).toBe(3);

      // delete contract drops all cached entries in the module (cascade deletes articles/sections).
      await fake.delete("c1");
      await fake.getById("c2");
      await fake.getArticle("a1");
      await fake.getSection("s1");
      expect(counts.getById).toBe(4);
      expect(counts.getArticle).toBe(2);
      expect(counts.getSection).toBe(2);
    });
  });
});
