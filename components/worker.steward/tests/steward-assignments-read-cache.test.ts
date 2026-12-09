import { describe, expect, it } from "vitest";
import "../../../server/storage/database";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import { openStorageReadCacheScope } from "../../../server/middleware/request-context";
import {
  createWorkerStewardAssignmentStorage,
  workerStewardAssignmentReadCacheConfig,
  type WorkerStewardAssignmentStorage,
} from "../server/storage/worker-steward-assignments";

describe("workerStewardAssignmentReadCacheConfig", () => {
  it("declares every method on WorkerStewardAssignmentStorage explicitly", () => {
    const storage = createWorkerStewardAssignmentStorage();
    const missing = Object.entries(storage)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .filter(name => !(name in workerStewardAssignmentReadCacheConfig.methods));
    expect(missing).toEqual([]);
  });

  it("caches single-table reads, leaves joined reads uncached, and invalidates on writes", async () => {
    const counts = {
      getAssignmentsByEmployerId: 0,
      getAssignmentById: 0,
      findExistingAssignment: 0,
      isWorkerSteward: 0,
      getAssignmentsByWorkerId: 0,
      getAllAssignments: 0,
    };

    const fake = withStorageReadCache(
      {
        getAssignmentsByEmployerId: async (employerId: string) => {
          counts.getAssignmentsByEmployerId++;
          return [{ id: `a-${employerId}`, employerId }];
        },
        getAssignmentById: async (id: string) => {
          counts.getAssignmentById++;
          return { id, workerId: "w1", employerId: "e1", bargainingUnitId: "bu1" };
        },
        findExistingAssignment: async () => {
          counts.findExistingAssignment++;
          return undefined;
        },
        isWorkerSteward: async () => {
          counts.isWorkerSteward++;
          return true;
        },
        getAssignmentsByWorkerId: async () => {
          counts.getAssignmentsByWorkerId++;
          return [];
        },
        getAllAssignments: async () => {
          counts.getAllAssignments++;
          return [];
        },
        createAssignment: async (data: any) => ({ id: "a-new", ...data }),
        updateAssignment: async (id: string) => ({ id }),
        deleteAssignment: async () => true,
      } as unknown as WorkerStewardAssignmentStorage,
      workerStewardAssignmentReadCacheConfig,
    );

    await openStorageReadCacheScope(async () => {
      await fake.getAssignmentsByEmployerId("e1");
      await fake.getAssignmentsByEmployerId("e1");
      await fake.getAssignmentsByEmployerId("e2");
      await fake.getAssignmentById("a1");
      await fake.getAssignmentById("a1");
      await fake.getAssignmentById("a2");
      await fake.findExistingAssignment("w1", "e1", "bu1");
      await fake.findExistingAssignment("w1", "e1", "bu1");
      await fake.isWorkerSteward("w1");
      await fake.isWorkerSteward("w1");
      await fake.isWorkerSteward("w2");

      // Multi-table joined views pass through without caching or invalidating.
      await fake.getAssignmentsByWorkerId("w1");
      await fake.getAssignmentsByWorkerId("w1");
      await fake.getAllAssignments();
      await fake.getAllAssignments();
      await fake.getAssignmentById("a1");

      expect(counts).toEqual({
        getAssignmentsByEmployerId: 2,
        getAssignmentById: 2,
        findExistingAssignment: 1,
        isWorkerSteward: 2,
        getAssignmentsByWorkerId: 2,
        getAllAssignments: 2,
      });

      await fake.createAssignment({ workerId: "w1", employerId: "e1", bargainingUnitId: "bu1" } as any);
      await fake.getAssignmentById("a1");
      await fake.getAssignmentsByEmployerId("e1");
      await fake.getAssignmentsByEmployerId("e2");
      await fake.isWorkerSteward("w1");
      await fake.isWorkerSteward("w2");
      await fake.findExistingAssignment("w1", "e1", "bu1");
      expect(counts.getAssignmentById).toBe(2);
      expect(counts.getAssignmentsByEmployerId).toBe(3);
      expect(counts.isWorkerSteward).toBe(3);
      expect(counts.findExistingAssignment).toBe(2);

      await fake.updateAssignment("a1", { bargainingUnitId: "bu2" } as any);
      await fake.getAssignmentById("a1");
      await fake.getAssignmentById("a2");
      await fake.getAssignmentsByEmployerId("e2");
      expect(counts.getAssignmentById).toBe(3);
      expect(counts.getAssignmentsByEmployerId).toBe(4);

      await fake.deleteAssignment("a1");
      await fake.getAssignmentById("a1");
      await fake.getAssignmentById("a2");
      expect(counts.getAssignmentById).toBe(4);
    });
  });
});
