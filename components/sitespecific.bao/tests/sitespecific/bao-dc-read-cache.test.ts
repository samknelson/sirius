/**
 * Caching, key-normalization, and invalidation tests for
 * `baoDisabilityCreditReadCacheConfig`.
 */
import { describe, expect, it } from "vitest";
import "../../../../server/storage/database";
import {
  getStorageReadCacheStats,
  withStorageReadCache,
} from "../../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../../server/middleware/request-context";
import {
  baoDisabilityCreditReadCacheConfig,
  createBaoDisabilityCreditStorage,
  type BaoDisabilityCreditStorage,
} from "../../server/storage/sitespecific/bao/disability-credit";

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
