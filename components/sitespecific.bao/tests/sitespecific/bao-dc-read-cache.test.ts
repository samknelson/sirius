/**
 * Caching, key-normalization, and invalidation tests for
 * `baoDisabilityCreditReadCacheConfig`.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { storage } from "../../../../server/storage";
import type {
  DashboardContentContext,
  DashboardContentResolver,
} from "../../../../server/plugins/dashboard/types";
import {
  getStorageReadCacheStats,
  withStorageReadCache,
} from "../../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../../server/middleware/request-context";
import { baoDcSummaryPlugin } from "../../server/plugins/dashboard/plugins/bao-dc-summary";
import {
  baoDisabilityCreditReadCacheConfig,
  createBaoDisabilityCreditStorage,
  type BaoDisabilityCreditStorage,
} from "../../server/storage/sitespecific/bao/disability-credit";
import { ensureBaoDcSchema } from "./fixtures/bao-schema";

describe("baoDisabilityCreditReadCacheConfig", () => {
  it("declares every method on BaoDisabilityCreditStorage explicitly", () => {
    const storage = createBaoDisabilityCreditStorage();
    const methodNames = Object.entries(storage)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name);
    const declared = new Set(Object.keys(baoDisabilityCreditReadCacheConfig.methods));
    const missing = methodNames.filter((name) => !declared.has(name));
    expect(missing).toEqual([]);
  });

  it("caches repeated reads, canonicalizes set-like array arguments, and preserves uncached reads", async () => {
    const counts = {
      tableExists: 0,
      listCasesByStatus: 0,
      listApplicableMonthCountsByWorkerYear: 0,
      listApplicableMonthsForWorker: 0,
      getWorkerRefs: 0,
      getLatestEventPerWorker: 0,
      listMonthsByStatuses: 0,
      getHoursRowsForWorkerEmployerMonth: 0,
    };

    const fake = withStorageReadCache(
      {
        tableExists: async () => {
          counts.tableExists++;
          return true;
        },
        listCasesByStatus: async (status: string) => {
          counts.listCasesByStatus++;
          return [{ id: `case-${status}`, status }];
        },
        listApplicableMonthCountsByWorkerYear: async () => {
          counts.listApplicableMonthCountsByWorkerYear++;
          return [{ workerId: "w1", year: 2026, used: 3 }];
        },
        listApplicableMonthsForWorker: async (workerId: string, excludeCaseId?: string) => {
          counts.listApplicableMonthsForWorker++;
          return [{ id: `m-${workerId}-${excludeCaseId ?? "all"}` }];
        },
        getWorkerRefs: async (workerIds: string[]) => {
          counts.getWorkerRefs++;
          return workerIds.map((workerId) => ({ workerId, siriusId: null, name: workerId }));
        },
        getLatestEventPerWorker: async (workerIds: string[]) => {
          counts.getLatestEventPerWorker++;
          return workerIds.map((workerId) => ({
            workerId,
            eventType: "case_opened",
            createdAt: new Date("2026-01-01T00:00:00Z"),
          }));
        },
        listMonthsByStatuses: async (statuses: string[]) => {
          counts.listMonthsByStatuses++;
          return statuses.map((s) => ({ id: `m-${s}`, status: s }));
        },
        getHoursRowsForWorkerEmployerMonth: async () => {
          counts.getHoursRowsForWorkerEmployerMonth++;
          return [{ id: "h1", day: 1, hours: 80 }];
        },
        openCase: async () => ({ id: "c-new" }),
        transitionCase: async () => ({ id: "c-1" }),
        replaceCaseMonths: async () => [],
        ensureDcFundIdentities: async () => ({ employerId: "e1", employmentStatusId: "s1" }),
      } as unknown as BaoDisabilityCreditStorage,
      baoDisabilityCreditReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      // Repeated scalar/no-arg reads collapse to a single query.
      await fake.tableExists();
      await fake.tableExists();
      await fake.listCasesByStatus("draft");
      await fake.listCasesByStatus("draft");
      await fake.listCasesByStatus("in_queue");
      await fake.listCasesByStatus("in_queue");
      await fake.listApplicableMonthCountsByWorkerYear();
      await fake.listApplicableMonthCountsByWorkerYear();

      // Optional excludeCaseId: omitted and undefined share a key; concrete id is distinct.
      await fake.listApplicableMonthsForWorker("w1");
      await fake.listApplicableMonthsForWorker("w1", undefined);
      await fake.listApplicableMonthsForWorker("w1", "c1");

      // Set-like array args deduplicate and sort so order/dups share a cache entry.
      await fake.getWorkerRefs(["w2", "w1", "w2"]);
      await fake.getWorkerRefs(["w1", "w2"]);
      await fake.getWorkerRefs([]);
      await fake.getWorkerRefs([]);
      await fake.getLatestEventPerWorker(["w2", "w1"]);
      await fake.getLatestEventPerWorker(["w1", "w2", "w1"]);
      await fake.listMonthsByStatuses(["queued", "selected"]);
      await fake.listMonthsByStatuses(["selected", "queued"]);

      // Uncached read passes through every time without invalidating cached reads.
      await fake.getHoursRowsForWorkerEmployerMonth("w1", "e1", 2026, 1);
      await fake.getHoursRowsForWorkerEmployerMonth("w1", "e1", 2026, 1);
      await fake.listCasesByStatus("draft");

      expect(counts).toEqual({
        tableExists: 1,
        listCasesByStatus: 2,
        listApplicableMonthCountsByWorkerYear: 1,
        listApplicableMonthsForWorker: 2,
        getWorkerRefs: 2,
        getLatestEventPerWorker: 1,
        listMonthsByStatuses: 1,
        getHoursRowsForWorkerEmployerMonth: 2,
      });

      const stats = getStorageReadCacheStats();
      expect(stats?.byMethod["baoDisabilityCredit.tableExists"]).toEqual({ hits: 1, misses: 1 });
      expect(stats?.byMethod["baoDisabilityCredit.listCasesByStatus"]).toEqual({ hits: 3, misses: 2 });
      expect(stats?.byMethod["baoDisabilityCredit.getWorkerRefs"]).toEqual({ hits: 2, misses: 2 });
      expect(stats?.byMethod["baoDisabilityCredit.getLatestEventPerWorker"]).toEqual({ hits: 1, misses: 1 });

      // Invalidating writes drop cached module entries.
      await fake.transitionCase("c-1", { to: "in_queue", actorUserId: "u1" });
      await fake.listCasesByStatus("draft");
      await fake.listApplicableMonthCountsByWorkerYear();
      await fake.getLatestEventPerWorker(["w1", "w2"]);
      expect(counts.listCasesByStatus).toBe(3);
      expect(counts.listApplicableMonthCountsByWorkerYear).toBe(2);
      expect(counts.getLatestEventPerWorker).toBe(2);

      // ensureDcFundIdentities is a get-or-create write and also invalidates.
      await fake.ensureDcFundIdentities();
      await fake.listCasesByStatus("draft");
      expect(counts.listCasesByStatus).toBe(4);
    });
  });
});

describe("bao-dc-summary dashboard read-cache integration", () => {
  beforeAll(async () => {
    await ensureBaoDcSchema();
    if (!(await storage.baoDisabilityCredit.tableExists())) {
      throw new Error("DC migration did not create its tables");
    }
  });

  it("collapses repeated storage.baoDisabilityCredit queries when invoking baoDcSummaryPlugin.content[''] inside a read-cache scope", async () => {
    const contentMap = baoDcSummaryPlugin.content as Record<string, DashboardContentResolver>;
    const defaultContent = contentMap[""];
    expect(typeof defaultContent).toBe("function");

    const ctx = { storage } as unknown as DashboardContentContext;

    await openStorageReadCacheScope(async () => {
      const payload = await defaultContent(ctx);
      const afterFirst = getStorageReadCacheStats();
      expect(afterFirst).toBeDefined();
      const firstByMethod = afterFirst!.byMethod;

      // tableExists is invoked by every requireTables() guard across the six
      // reporting queries; all calls must collapse to a single miss.
      expect(firstByMethod["baoDisabilityCredit.tableExists"]).toBeDefined();
      expect(firstByMethod["baoDisabilityCredit.tableExists"].misses).toBe(1);
      expect(firstByMethod["baoDisabilityCredit.tableExists"].hits).toBeGreaterThanOrEqual(1);

      // listCasesByStatus is called for draft (x2), ready_for_review (x1), and
      // in_queue (x2) across openCaseWorkerIds + draft/approval queues:
      // 3 distinct statuses -> 3 misses and at least 2 hits.
      expect(firstByMethod["baoDisabilityCredit.listCasesByStatus"]).toBeDefined();
      expect(firstByMethod["baoDisabilityCredit.listCasesByStatus"].misses).toBe(3);
      expect(firstByMethod["baoDisabilityCredit.listCasesByStatus"].hits).toBeGreaterThanOrEqual(2);

      // listApplicableMonthCountsByWorkerYear is called by both activeGrants
      // and maxedOut: 1 miss, 1 hit.
      expect(firstByMethod["baoDisabilityCredit.listApplicableMonthCountsByWorkerYear"]).toEqual({
        misses: 1,
        hits: 1,
      });

      // getWorkerRefs is called by all six reporting sections; verify it went
      // through the wrapped cache and collapses matching worker-id sets.
      expect(firstByMethod["baoDisabilityCredit.getWorkerRefs"]).toBeDefined();
      expect(firstByMethod["baoDisabilityCredit.getWorkerRefs"].misses).toBeGreaterThanOrEqual(1);
      if (
        payload.draftCount === 0 &&
        payload.recentlyDeniedCount === 0 &&
        payload.activeGrants.length === 0 &&
        payload.queue.length === 0 &&
        payload.maxedOut.length === 0
      ) {
        expect(firstByMethod["baoDisabilityCredit.getWorkerRefs"].hits).toBeGreaterThanOrEqual(4);
        if (payload.fmlaEligibleCount === 0) {
          expect(firstByMethod["baoDisabilityCredit.getWorkerRefs"].misses).toBe(1);
        }
      }

      // getLatestEventPerWorker is called by activeGrants and maxedOut; when
      // both pass the same canonical worker-id set they collapse to 1 miss + 1 hit.
      expect(firstByMethod["baoDisabilityCredit.getLatestEventPerWorker"]).toBeDefined();
      const activeWorkerKey = JSON.stringify(
        Array.from(
          new Set((payload.activeGrants as Array<{ worker: { workerId: string } }>).map((g) => g.worker.workerId)),
        ).sort(),
      );
      const maxedWorkerKey = JSON.stringify(
        Array.from(
          new Set((payload.maxedOut as Array<{ worker: { workerId: string } }>).map((m) => m.worker.workerId)),
        ).sort(),
      );
      if (activeWorkerKey === maxedWorkerKey) {
        expect(firstByMethod["baoDisabilityCredit.getLatestEventPerWorker"]).toEqual({
          misses: 1,
          hits: 1,
        });
      } else {
        expect(firstByMethod["baoDisabilityCredit.getLatestEventPerWorker"].misses).toBe(2);
      }

      // Invoking the default dashboard content a second time in the same scope
      // must serve every outer read from cache with zero additional misses (and
      // because outer reads return from cache, internal tableExists is not
      // called again either).
      await defaultContent(ctx);
      const afterSecond = getStorageReadCacheStats();
      expect(afterSecond).toBeDefined();
      const secondByMethod = afterSecond!.byMethod;

      expect(secondByMethod["baoDisabilityCredit.tableExists"]).toEqual(
        firstByMethod["baoDisabilityCredit.tableExists"],
      );

      for (const method of [
        "baoDisabilityCredit.listCasesByStatus",
        "baoDisabilityCredit.listApplicableMonthCountsByWorkerYear",
        "baoDisabilityCredit.getWorkerRefs",
        "baoDisabilityCredit.getLatestEventPerWorker",
      ]) {
        expect(secondByMethod[method].misses).toBe(firstByMethod[method].misses);
        expect(secondByMethod[method].hits).toBeGreaterThan(firstByMethod[method].hits);
      }
    });
  });
});
