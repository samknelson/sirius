import { describe, expect, it, vi } from "vitest";
import {
  AsyncTaskCanceledError,
  cancelLocalAsyncTask,
  runAsyncTask,
  startAsyncTask,
} from "../../server/services/async-tasks";
import type { AsyncTasksStorage, CompleteAsyncTaskInput, CreateAsyncTaskInput, UpdateAsyncTaskProgressInput } from "../../server/storage/system/async-tasks";
import { computeAsyncTaskPercent } from "../../shared/async-tasks";

function createFakeStore() {
  const records = new Map<string, {
    id: string;
    processId: string;
    kind: string;
    title: string;
    totalCount: number | null;
    completeCount: number;
    errorCount: number;
    statusNote: string | null;
    status: "running" | "complete" | "error" | "canceled";
    cancelRequested: boolean;
    heartbeats: number;
    progressWrites: number;
  }>();

  const store = {
    async create(input: CreateAsyncTaskInput) {
      records.set(input.id, {
        id: input.id,
        processId: input.processId,
        kind: input.kind,
        title: input.title,
        totalCount: input.totalCount ?? null,
        completeCount: input.completeCount ?? 0,
        errorCount: input.errorCount ?? 0,
        statusNote: input.statusNote ?? null,
        status: "running",
        cancelRequested: false,
        heartbeats: 0,
        progressWrites: 0,
      });
      return {} as any;
    },
    async updateProgress(id: string, patch: UpdateAsyncTaskProgressInput) {
      const rec = records.get(id);
      if (!rec || rec.status !== "running") return false;
      rec.progressWrites++;
      if (patch.totalCount !== undefined) rec.totalCount = patch.totalCount;
      if (patch.completeCount !== undefined) rec.completeCount = patch.completeCount;
      if (patch.errorCount !== undefined) rec.errorCount = patch.errorCount;
      if (patch.statusNote !== undefined) rec.statusNote = patch.statusNote;
      return true;
    },
    async heartbeat(id: string) {
      const rec = records.get(id);
      if (!rec || rec.status !== "running") return false;
      rec.heartbeats++;
      return true;
    },
    async complete(id: string, patch: CompleteAsyncTaskInput) {
      const rec = records.get(id);
      if (!rec || rec.status !== "running") return undefined;
      rec.status = patch.status;
      if (patch.totalCount !== undefined) rec.totalCount = patch.totalCount;
      if (patch.completeCount !== undefined) rec.completeCount = patch.completeCount;
      if (patch.errorCount !== undefined) rec.errorCount = patch.errorCount;
      if (patch.statusNote !== undefined) rec.statusNote = patch.statusNote;
      return rec as any;
    },
    async isCancelRequested(id: string) {
      const rec = records.get(id);
      if (!rec) return null;
      return { cancelRequested: rec.cancelRequested, status: rec.status };
    },
  } as unknown as AsyncTasksStorage;

  return { store, records };
}

describe("async task harness", () => {
  it("computes completion percentages safely", () => {
    expect(computeAsyncTaskPercent(0, null, "running")).toBeNull();
    expect(computeAsyncTaskPercent(0, 0, "running")).toBeNull();
    expect(computeAsyncTaskPercent(25, 100, "running")).toBe(25);
    expect(computeAsyncTaskPercent(150, 100, "running")).toBe(100);
    expect(computeAsyncTaskPercent(0, null, "complete")).toBe(100);
  });

  it("registers a task, coalesces progress writes, and persists completion", async () => {
    const { store, records } = createFakeStore();
    const { taskId, result } = await runAsyncTask(
      {
        kind: "test.batch",
        title: "Test batch",
        totalCount: 100,
        processId: "00000000-0000-4000-8000-000000000001",
        progressFlushMs: 50,
        store,
      },
      async (ctx) => {
        for (let i = 1; i <= 100; i++) {
          ctx.progress({ completeCount: i, statusNote: `Item ${i}` });
        }
        return "done";
      },
    );

    expect(result).toBe("done");
    const rec = records.get(taskId);
    expect(rec?.status).toBe("complete");
    expect(rec?.completeCount).toBe(100);
    expect(rec?.statusNote).toBe("Item 100");
    // Coalescing ensures 100 rapid updates did not turn into 100 DB writes.
    expect(rec?.progressWrites).toBeLessThan(10);
  });

  it("records error status and message when the task throws", async () => {
    const { store, records } = createFakeStore();
    let capturedId = "";
    await expect(
      runAsyncTask(
        {
          kind: "test.fail",
          title: "Failing task",
          processId: "00000000-0000-4000-8000-000000000001",
          store,
        },
        async (ctx) => {
          capturedId = ctx.taskId;
          throw new Error("Boom during batch");
        },
      ),
    ).rejects.toThrow("Boom during batch");

    const rec = records.get(capturedId);
    expect(rec?.status).toBe("error");
    expect(rec?.statusNote).toBe("Boom during batch");
  });

  it("aborts cooperatively via database cancel polling", async () => {
    const { store, records } = createFakeStore();
    let observedAbort = false;

    const { taskId, promise } = await startAsyncTask(
      {
        kind: "test.cancel.poll",
        title: "Cancelable poll task",
        processId: "00000000-0000-4000-8000-000000000001",
        cancelPollMs: 100,
        store,
      },
      async (ctx) => {
        for (let i = 0; i < 40; i++) {
          if (ctx.isCanceled()) {
            observedAbort = true;
            ctx.checkCanceled();
          }
          await new Promise((r) => setTimeout(r, 25));
        }
        return "unexpected";
      },
    );

    const rec = records.get(taskId)!;
    rec.cancelRequested = true;

    const out = await promise;
    expect(out).toBeUndefined();
    expect(observedAbort).toBe(true);
    expect(rec.status).toBe("canceled");
  });

  it("aborts immediately via local fast-path cancellation", async () => {
    const { store, records } = createFakeStore();
    const onAbort = vi.fn();

    const { taskId, promise } = await startAsyncTask(
      {
        kind: "test.cancel.local",
        title: "Local cancel task",
        processId: "00000000-0000-4000-8000-000000000001",
        cancelPollMs: 10_000,
        store,
      },
      async (ctx) => {
        await new Promise<void>((_, reject) => {
          ctx.signal.addEventListener("abort", () => {
            onAbort();
            reject(new AsyncTaskCanceledError());
          });
        });
      },
    );

    expect(cancelLocalAsyncTask(taskId)).toBe(true);
    await promise;
    expect(onAbort).toHaveBeenCalledTimes(1);
    expect(records.get(taskId)?.status).toBe("canceled");
  });
});
