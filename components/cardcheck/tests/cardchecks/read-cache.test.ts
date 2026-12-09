import { describe, expect, it } from "vitest";
import "../../../../server/storage/database";
import { withStorageReadCache } from "../../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../../server/middleware/request-context";
import {
  cardcheckReadCacheConfig,
  createCardcheckStorage,
  type CardcheckStorage,
} from "../../server/storage/cardchecks";
import {
  cardcheckDefinitionReadCacheConfig,
  createCardcheckDefinitionStorage,
  type CardcheckDefinitionStorage,
} from "../../server/storage/cardcheck-definitions";

function missingDeclaredMethods(storageObj: Record<string, unknown>, declared: Record<string, unknown>) {
  return Object.entries(storageObj)
    .filter(([, value]) => typeof value === "function")
    .map(([name]) => name)
    .filter(name => !(name in declared));
}

describe("cardcheckReadCacheConfig", () => {
  it("declares every method on CardcheckStorage explicitly", () => {
    expect(missingDeclaredMethods(createCardcheckStorage() as any, cardcheckReadCacheConfig.methods)).toEqual([]);
  });

  it("caches single-table reads, canonicalizes set/optional args, leaves reports uncached, and invalidates on writes", async () => {
    const counts = {
      getAllCardchecks: 0,
      getSignedCardchecks: 0,
      getAllSignedWorkerIds: 0,
      getCardcheckById: 0,
      getCardcheckByEsigId: 0,
      getCardchecksByWorkerId: 0,
      getCardchecksByDefinitionId: 0,
      getCardchecksWithExternalIdMissingEsig: 0,
      getSignedWorkerIds: 0,
      getCardcheckStatusSummary: 0,
      getCardcheckReport: 0,
    };

    const fake = withStorageReadCache(
      {
        getAllCardchecks: async () => {
          counts.getAllCardchecks++;
          return [];
        },
        getSignedCardchecks: async () => {
          counts.getSignedCardchecks++;
          return [];
        },
        getAllSignedWorkerIds: async () => {
          counts.getAllSignedWorkerIds++;
          return [];
        },
        getCardcheckById: async (id: string) => {
          counts.getCardcheckById++;
          return { id, workerId: "w1", cardcheckDefinitionId: "def1" };
        },
        getCardcheckByEsigId: async (esigId: string) => {
          counts.getCardcheckByEsigId++;
          return { id: "cc1", esigId };
        },
        getCardchecksByWorkerId: async (workerId: string) => {
          counts.getCardchecksByWorkerId++;
          return [{ id: `cc-${workerId}`, workerId }];
        },
        getCardchecksByDefinitionId: async (defId: string) => {
          counts.getCardchecksByDefinitionId++;
          return [{ id: `cc-${defId}`, cardcheckDefinitionId: defId }];
        },
        getCardchecksWithExternalIdMissingEsig: async () => {
          counts.getCardchecksWithExternalIdMissingEsig++;
          return [];
        },
        getSignedWorkerIds: async (workerIds: string[]) => {
          counts.getSignedWorkerIds++;
          return workerIds;
        },
        getCardcheckStatusSummary: async () => {
          counts.getCardcheckStatusSummary++;
          return [];
        },
        getCardcheckReport: async () => {
          counts.getCardcheckReport++;
          return [];
        },
        createCardcheck: async (data: any) => ({ id: "cc-new", ...data }),
        updateCardcheck: async (id: string) => ({ id }),
        deleteCardcheck: async () => true,
        signCardcheck: async (params: any) => ({ esig: { id: "es1" }, cardcheck: { id: params.cardcheckId } }),
      } as unknown as CardcheckStorage,
      cardcheckReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getAllCardchecks();
      await fake.getAllCardchecks();
      await fake.getSignedCardchecks();
      await fake.getSignedCardchecks();
      await fake.getAllSignedWorkerIds();
      await fake.getAllSignedWorkerIds();
      await fake.getCardcheckById("cc1");
      await fake.getCardcheckById("cc1");
      await fake.getCardcheckById("cc2");
      await fake.getCardcheckByEsigId("es1");
      await fake.getCardcheckByEsigId("es1");
      await fake.getCardchecksByWorkerId("w1");
      await fake.getCardchecksByWorkerId("w1");
      await fake.getCardchecksByWorkerId("w2");
      await fake.getCardchecksByDefinitionId("def1");
      await fake.getCardchecksByDefinitionId("def1");
      await fake.getCardchecksByDefinitionId("def2");
      // Omitted and undefined share one key.
      await fake.getCardchecksWithExternalIdMissingEsig();
      await fake.getCardchecksWithExternalIdMissingEsig(undefined);
      await fake.getCardchecksWithExternalIdMissingEsig("def1");
      // Set-like array arguments canonicalize order/duplicates.
      await fake.getSignedWorkerIds(["w2", "w1", "w2"], ["def2", "def1"]);
      await fake.getSignedWorkerIds(["w1", "w2"], ["def1", "def2"]);
      await fake.getSignedWorkerIds(["w1"], []);
      await fake.getSignedWorkerIds(["w1"]);

      // Multi-table reports pass through without caching or invalidating.
      await fake.getCardcheckStatusSummary();
      await fake.getCardcheckStatusSummary();
      await fake.getCardcheckReport({});
      await fake.getCardcheckReport({});
      await fake.getCardcheckById("cc1");

      expect(counts).toEqual({
        getAllCardchecks: 1,
        getSignedCardchecks: 1,
        getAllSignedWorkerIds: 1,
        getCardcheckById: 2,
        getCardcheckByEsigId: 1,
        getCardchecksByWorkerId: 2,
        getCardchecksByDefinitionId: 2,
        getCardchecksWithExternalIdMissingEsig: 2,
        getSignedWorkerIds: 2,
        getCardcheckStatusSummary: 2,
        getCardcheckReport: 2,
      });

      // createCardcheck targets worker and definition while preserving by-id and other workers/definitions.
      await fake.createCardcheck({ workerId: "w1", cardcheckDefinitionId: "def1", status: "pending" } as any);
      await fake.getCardcheckById("cc1");
      await fake.getCardchecksByWorkerId("w1");
      await fake.getCardchecksByWorkerId("w2");
      await fake.getCardchecksByDefinitionId("def1");
      await fake.getCardchecksByDefinitionId("def2");
      expect(counts.getCardcheckById).toBe(2);
      expect(counts.getCardchecksByWorkerId).toBe(3);
      expect(counts.getCardchecksByDefinitionId).toBe(3);

      // updateCardcheck invalidates target id while preserving other ids.
      await fake.updateCardcheck("cc1", { status: "signed" } as any);
      await fake.getCardcheckById("cc1");
      await fake.getCardcheckById("cc2");
      expect(counts.getCardcheckById).toBe(3);

      // signCardcheck invalidates params.cardcheckId while preserving other ids.
      await fake.signCardcheck({ cardcheckId: "cc1" } as any);
      await fake.getCardcheckById("cc1");
      await fake.getCardcheckById("cc2");
      expect(counts.getCardcheckById).toBe(4);

      // deleteCardcheck invalidates target id while preserving other ids.
      await fake.deleteCardcheck("cc1");
      await fake.getCardcheckById("cc1");
      await fake.getCardcheckById("cc2");
      expect(counts.getCardcheckById).toBe(5);
    });
  });
});

describe("cardcheckDefinitionReadCacheConfig", () => {
  it("declares every method on CardcheckDefinitionStorage explicitly", () => {
    expect(
      missingDeclaredMethods(createCardcheckDefinitionStorage() as any, cardcheckDefinitionReadCacheConfig.methods),
    ).toEqual([]);
  });

  it("caches reads and invalidates cleanly on writes", async () => {
    const counts = {
      getAllCardcheckDefinitions: 0,
      getCardcheckDefinitionById: 0,
      getCardcheckDefinitionBySiriusId: 0,
    };

    const fake = withStorageReadCache(
      {
        getAllCardcheckDefinitions: async () => {
          counts.getAllCardcheckDefinitions++;
          return [];
        },
        getCardcheckDefinitionById: async (id: string) => {
          counts.getCardcheckDefinitionById++;
          return { id, siriusId: `s-${id}` };
        },
        getCardcheckDefinitionBySiriusId: async (siriusId: string) => {
          counts.getCardcheckDefinitionBySiriusId++;
          return { id: "d1", siriusId };
        },
        createCardcheckDefinition: async (data: any) => ({ id: "d-new", ...data }),
        updateCardcheckDefinition: async (id: string) => ({ id }),
        deleteCardcheckDefinition: async () => true,
      } as unknown as CardcheckDefinitionStorage,
      cardcheckDefinitionReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getAllCardcheckDefinitions();
      await fake.getAllCardcheckDefinitions();
      await fake.getCardcheckDefinitionById("d1");
      await fake.getCardcheckDefinitionById("d1");
      await fake.getCardcheckDefinitionById("d2");
      await fake.getCardcheckDefinitionBySiriusId("S1");
      await fake.getCardcheckDefinitionBySiriusId("S1");
      await fake.getCardcheckDefinitionBySiriusId("S2");
      expect(counts).toEqual({
        getAllCardcheckDefinitions: 1,
        getCardcheckDefinitionById: 2,
        getCardcheckDefinitionBySiriusId: 2,
      });

      await fake.createCardcheckDefinition({ siriusId: "S1", name: "Def" } as any);
      await fake.getAllCardcheckDefinitions();
      await fake.getCardcheckDefinitionById("d1");
      await fake.getCardcheckDefinitionBySiriusId("S1");
      await fake.getCardcheckDefinitionBySiriusId("S2");
      expect(counts).toEqual({
        getAllCardcheckDefinitions: 2,
        getCardcheckDefinitionById: 2,
        getCardcheckDefinitionBySiriusId: 3,
      });

      await fake.updateCardcheckDefinition("d1", { name: "Renamed" } as any);
      await fake.getCardcheckDefinitionById("d1");
      await fake.getCardcheckDefinitionById("d2");
      await fake.getCardcheckDefinitionBySiriusId("S2");
      expect(counts.getCardcheckDefinitionById).toBe(3);
      expect(counts.getCardcheckDefinitionBySiriusId).toBe(4);

      await fake.deleteCardcheckDefinition("d1");
      await fake.getCardcheckDefinitionById("d1");
      await fake.getCardcheckDefinitionById("d2");
      expect(counts.getCardcheckDefinitionById).toBe(4);
    });
  });
});
