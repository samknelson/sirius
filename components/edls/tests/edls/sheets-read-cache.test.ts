import { afterEach, describe, expect, it, vi } from "vitest";
import "../../../../server/storage/database";
import { db } from "../../../../server/storage/db";
import {
  getStorageReadCacheStats,
  withStorageReadCache,
} from "../../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../../server/middleware/request-context";
import {
  evaluatePolicy,
  getEntityLoader,
  invalidateAccessCache,
  type AccessControlStorage,
} from "../../../../server/services/access-policy-evaluator";
import type { User } from "../../../../shared/schema";
import {
  edlsSheetsReadCacheConfig,
  type EdlsSheetsStorage,
} from "../../server/storage/edls/sheets";
import { createStorage } from "../../server/storage";
import { register as registerEdls } from "../../server/startup";

vi.mock("../../../../server/services/component/cache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../server/services/component/cache")>();
  return {
    ...actual,
    isComponentEnabledSync: (componentId: string) => componentId === "edls",
  };
});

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

describe("wired EDLS sheet storage and entity loader read-cache", () => {
  const supervisorUser = {
    id: "user-supervisor-1",
    email: "supervisor@example.test",
  } as User;

  const accessStorage: AccessControlStorage = {
    getUserPermissions: async () => ["edls.supervisor"],
    hasPermission: async (_userId, key) => key === "edls.supervisor",
    getUser: async () => supervisorUser,
  };

  const checkComponent = async (componentId: string) => componentId === "edls";

  afterEach(() => {
    invalidateAccessCache({ userId: supervisorUser.id });
    vi.restoreAllMocks();
  });

  it("collapses repeated edls_sheet entity loader reads across tab policy checks to one DB read per request", async () => {
    registerEdls();
    expect(getEntityLoader("edls_sheet")).toBeDefined();

    const wiredStorage = createStorage();
    let currentSheet = {
      id: "sheet-1",
      employerId: "emp-1",
      title: "Morning Shift",
      ymd: "2026-12-09",
      status: "draft",
      supervisor: supervisorUser.id,
      assignee: null,
      workerCount: 0,
    };

    let dbSelectCount = 0;
    vi.spyOn(db, "select").mockImplementation((() => ({
      from: () => ({
        where: async () => {
          dbSelectCount += 1;
          return [{ ...currentSheet }];
        },
      }),
    })) as unknown as typeof db.select);

    // First request scope: simulates POST /api/access/tabs evaluating base access
    // plus every entity-scoped tab policy on edls_sheet.
    await openStorageReadCacheScope(async () => {
      const baseView = await evaluatePolicy(
        supervisorUser,
        "edls.sheet.view",
        wiredStorage,
        accessStorage,
        checkComponent,
        currentSheet.id,
      );
      const detailsTab = await evaluatePolicy(
        supervisorUser,
        "edls.sheet.view",
        wiredStorage,
        accessStorage,
        checkComponent,
        currentSheet.id,
      );
      const editTab = await evaluatePolicy(
        supervisorUser,
        "edls.sheet.edit",
        wiredStorage,
        accessStorage,
        checkComponent,
        currentSheet.id,
      );
      const manageTab = await evaluatePolicy(
        supervisorUser,
        "edls.sheet.manage_view",
        wiredStorage,
        accessStorage,
        checkComponent,
        currentSheet.id,
      );
      const assignTab = await evaluatePolicy(
        supervisorUser,
        "edls.sheet.assign",
        wiredStorage,
        accessStorage,
        checkComponent,
        currentSheet.id,
      );

      expect(baseView.granted).toBe(true);
      expect(detailsTab.granted).toBe(true);
      expect(editTab.granted).toBe(true);
      expect(manageTab.granted).toBe(true);
      expect(assignTab.granted).toBe(true);
      expect(dbSelectCount).toBe(1);
      expect(getStorageReadCacheStats()?.byMethod["edlsSheets.get"]).toEqual({
        hits: 5,
        misses: 1,
      });
    });

    // Next request scope: sheet status changed to locked; cache does not leak across
    // scopes, and the new request still performs only one underlying DB read.
    currentSheet = { ...currentSheet, status: "lock" };
    await openStorageReadCacheScope(async () => {
      const viewRes = await evaluatePolicy(
        supervisorUser,
        "edls.sheet.view",
        wiredStorage,
        accessStorage,
        checkComponent,
        currentSheet.id,
      );
      const editRes = await evaluatePolicy(
        supervisorUser,
        "edls.sheet.edit",
        wiredStorage,
        accessStorage,
        checkComponent,
        currentSheet.id,
      );
      const assignRes = await evaluatePolicy(
        supervisorUser,
        "edls.sheet.assign",
        wiredStorage,
        accessStorage,
        checkComponent,
        currentSheet.id,
      );

      expect(viewRes.granted).toBe(true);
      expect(editRes.granted).toBe(false);
      expect(assignRes.granted).toBe(false);
      expect(dbSelectCount).toBe(2);
      expect(getStorageReadCacheStats()?.byMethod["edlsSheets.get"]).toEqual({
        hits: 2,
        misses: 1,
      });
    });
  });
});
