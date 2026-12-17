import { describe, expect, it, vi } from "vitest";
import {
  JobRunCancelledError,
  cancelLocalJobRun,
  runJobRun,
  startJobRun,
} from "../../server/services/job-runs";
import type {
  CompleteJobRunInput,
  CreateJobRunInput,
  JobRunStorage,
  UpdateJobRunProgressInput,
} from "../../server/storage/system/job-runs";
import { computeJobRunPercent, type JobRunStatus } from "../../shared/job-runs";

function createFakeStore() {
  const records = new Map<string, {
    id: string;
    processId: string | null;
    kind: string;
    title: string;
    totalCount: number | null;
    completeCount: number;
    errorCount: number;
    statusNote: string | null;
    output: string | null;
    error: string | null;
    status: JobRunStatus;
    cancelRequested: boolean;
    heartbeats: number;
    progressWrites: number;
  }>();

  const store = {
    async create(input: CreateJobRunInput) {
      const id = input.id ?? `run-${records.size + 1}`;
      const rec = {
        id,
        processId: input.processId ?? null,
        kind: input.kind,
        title: input.title,
        totalCount: input.totalCount ?? null,
        completeCount: input.completeCount ?? 0,
        errorCount: input.errorCount ?? 0,
        statusNote: input.statusNote ?? null,
        output: input.output ?? null,
        error: input.error ?? null,
        status: (input.status ?? "running") as JobRunStatus,
        cancelRequested: false,
        heartbeats: 0,
        progressWrites: 0,
      };
      records.set(id, rec);
      return rec as any;
    },
    async updateProgress(id: string, patch: UpdateJobRunProgressInput) {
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
    async complete(id: string, patch: CompleteJobRunInput) {
      const rec = records.get(id);
      if (!rec || rec.status !== "running") return undefined;
      rec.status = patch.status;
      if (patch.totalCount !== undefined) rec.totalCount = patch.totalCount;
      if (patch.completeCount !== undefined) rec.completeCount = patch.completeCount;
      if (patch.errorCount !== undefined) rec.errorCount = patch.errorCount;
      if (patch.statusNote !== undefined) rec.statusNote = patch.statusNote;
      if (patch.output !== undefined) rec.output = patch.output;
      if (patch.error !== undefined) rec.error = patch.error;
      return rec as any;
    },
    async isCancelRequested(id: string) {
      const rec = records.get(id);
      if (!rec) return null;
      return { cancelRequested: rec.cancelRequested, status: rec.status };
    },
  } as unknown as JobRunStorage;

  return { store, records };
}

describe("job-runs harness", () => {
  it("computes completion percentages safely", () => {
    expect(computeJobRunPercent(0, null, "running")).toBeNull();
    expect(computeJobRunPercent(0, 0, "running")).toBeNull();
    expect(computeJobRunPercent(25, 100, "running")).toBe(25);
    expect(computeJobRunPercent(150, 100, "running")).toBe(100);
    expect(computeJobRunPercent(0, null, "success")).toBe(100);
  });

  it("registers a job run, coalesces progress writes, and persists success with output", async () => {
    const { store, records } = createFakeStore();
    const { runId, result } = await runJobRun(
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
        ctx.setOutput(JSON.stringify({ processed: 100 }));
        return "done";
      },
    );

    expect(result).toBe("done");
    const rec = records.get(runId);
    expect(rec?.status).toBe("success");
    expect(rec?.completeCount).toBe(100);
    expect(rec?.statusNote).toBe("Item 100");
    expect(rec?.output).toBe(JSON.stringify({ processed: 100 }));
    // Coalescing ensures 100 rapid updates did not turn into 100 DB writes.
    expect(rec?.progressWrites).toBeLessThan(10);
  });

  it("records error status, full error text, and summary note when the job throws", async () => {
    const { store, records } = createFakeStore();
    let capturedId = "";
    await expect(
      runJobRun(
        {
          kind: "test.fail",
          title: "Failing job",
          processId: "00000000-0000-4000-8000-000000000001",
          store,
        },
        async (ctx) => {
          capturedId = ctx.runId;
          throw new Error("Boom during batch");
        },
      ),
    ).rejects.toThrow("Boom during batch");

    const rec = records.get(capturedId);
    expect(rec?.status).toBe("error");
    expect(rec?.statusNote).toBe("Boom during batch");
    expect(rec?.error).toContain("Boom during batch");
  });

  it("aborts cooperatively via database cancel polling", async () => {
    const { store, records } = createFakeStore();
    let observedAbort = false;

    const { runId, promise } = await startJobRun(
      {
        kind: "test.cancel.poll",
        title: "Cancelable poll job",
        processId: "00000000-0000-4000-8000-000000000001",
        cancelPollMs: 100,
        store,
      },
      async (ctx) => {
        for (let i = 0; i < 40; i++) {
          if (ctx.isCancelled()) {
            observedAbort = true;
            ctx.checkCancelled();
          }
          await new Promise((r) => setTimeout(r, 25));
        }
        return "unexpected";
      },
    );

    const rec = records.get(runId)!;
    rec.cancelRequested = true;

    const out = await promise;
    expect(out).toBeUndefined();
    expect(observedAbort).toBe(true);
    expect(rec.status).toBe("cancelled");
  });

  it("aborts immediately via local fast-path cancellation", async () => {
    const { store, records } = createFakeStore();
    const onAbort = vi.fn();

    const { runId, promise } = await startJobRun(
      {
        kind: "test.cancel.local",
        title: "Local cancel job",
        processId: "00000000-0000-4000-8000-000000000001",
        cancelPollMs: 10_000,
        store,
      },
      async (ctx) => {
        await new Promise<void>((_, reject) => {
          ctx.signal.addEventListener("abort", () => {
            onAbort();
            reject(new JobRunCancelledError());
          });
        });
      },
    );

    expect(cancelLocalJobRun(runId)).toBe(true);
    await promise;
    expect(onAbort).toHaveBeenCalledTimes(1);
    expect(records.get(runId)?.status).toBe("cancelled");
  });
});
