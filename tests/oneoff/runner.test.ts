import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { state, db, jobRunColumns, oneoffStateColumns } = vi.hoisted(() => {
  const jobRunColumns = {
    __table: "jobRuns",
    id: { table: "jobRuns", name: "id" },
    processId: { table: "jobRuns", name: "processId" },
    kind: { table: "jobRuns", name: "kind" },
    title: { table: "jobRuns", name: "title" },
    configurationId: { table: "jobRuns", name: "configurationId" },
    pluginKind: { table: "jobRuns", name: "pluginKind" },
    pluginId: { table: "jobRuns", name: "pluginId" },
    operation: { table: "jobRuns", name: "operation" },
    status: { table: "jobRuns", name: "status" },
    mode: { table: "jobRuns", name: "mode" },
    triggeredBy: { table: "jobRuns", name: "triggeredBy" },
    startedAt: { table: "jobRuns", name: "startedAt" },
    updatedAt: { table: "jobRuns", name: "updatedAt" },
    completedAt: { table: "jobRuns", name: "completedAt" },
    output: { table: "jobRuns", name: "output" },
    error: { table: "jobRuns", name: "error" },
    statusNote: { table: "jobRuns", name: "statusNote" },
    cancelRequested: { table: "jobRuns", name: "cancelRequested" },
  };
  const oneoffStateColumns = {
    __table: "oneoffRunState",
    runId: { table: "oneoffRunState", name: "runId" },
    configurationId: { table: "oneoffRunState", name: "configurationId" },
    pluginId: { table: "oneoffRunState", name: "pluginId" },
    operation: { table: "oneoffRunState", name: "operation" },
    input: { table: "oneoffRunState", name: "input" },
    progress: { table: "oneoffRunState", name: "progress" },
    checkpoint: { table: "oneoffRunState", name: "checkpoint" },
    confirmationHash: { table: "oneoffRunState", name: "confirmationHash" },
    confirmationUsedAt: { table: "oneoffRunState", name: "confirmationUsedAt" },
  };
  const state: {
    runs: any[];
    states: any[];
    lockCalls: any[];
    nextId: number;
    beforeUpdate?: (values: any, condition: any) => void;
  } = {
    runs: [],
    states: [],
    lockCalls: [],
    nextId: 1,
  };
  function tableRows(table: any): any[] {
    return table?.__table === "oneoffRunState" ? state.states : state.runs;
  }
  const db: any = {
    execute: vi.fn(async (query: any) => {
      state.lockCalls.push(query);
      return {};
    }),
    select: vi.fn((projection?: any) => {
      let rows: any[] = [];
      let joined = false;
      const builder: any = {
        from: (table: any) => {
          rows = tableRows(table).map((r) => ({ [table.__table]: r, ...r }));
          return builder;
        },
        innerJoin: (table: any) => {
          joined = true;
          const other = tableRows(table);
          rows = rows.flatMap((row) => {
            const match = table.__table === "jobRuns"
              ? other.find((r) => r.id === row.oneoffRunState?.runId)
              : other.find((r) => r.runId === row.jobRuns?.id);
            return match ? [{ ...row, [table.__table]: match }] : [];
          });
          return builder;
        },
        where: (condition: any) => {
          rows = rows.filter((row) => matches(row, condition, joined));
          return builder;
        },
        mapRows: (selected: any[]) => selected.map((row) => {
          if (!projection) return joined ? row : (row.jobRuns ?? row.oneoffRunState ?? row);
          return Object.fromEntries(Object.entries(projection).map(([key, column]: any) => {
            const source = row[column.table] ?? row;
            return [key, source[column.name]];
          }));
        }),
        limit: async (count: number) => builder.mapRows(rows.slice(0, count)),
        then: (resolve: (value: any) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(builder.mapRows(rows)).then(resolve, reject),
      };
      return builder;
    }),
    insert: vi.fn((table: any) => ({
      values: (values: any) => {
        if (table?.__table === "oneoffRunState") {
          const entry = {
            confirmationUsedAt: null,
            confirmationHash: null,
            checkpoint: null,
            progress: null,
            ...values,
          };
          state.states.push(entry);
          return {
            returning: async () => [entry],
            then: (resolve: (value: any) => unknown, reject: (reason: unknown) => unknown) =>
              Promise.resolve([entry]).then(resolve, reject),
          };
        }
        const now = values.startedAt ?? new Date();
        const run = {
          id: `oneoff-run-${state.nextId++}`,
          startedAt: now,
          updatedAt: values.updatedAt ?? now,
          completedAt: null,
          cancelRequested: false,
          ...values,
        };
        state.runs.push(run);
        return {
          returning: async () => [run],
          then: (resolve: (value: any) => unknown, reject: (reason: unknown) => unknown) =>
            Promise.resolve([run]).then(resolve, reject),
        };
      },
    })),
    update: vi.fn((table: any) => ({
      set: (values: any) => {
        const targetRows = tableRows(table);
        const builder: any = {
          returning: async (projection: any) => {
            const updated = builder.updated;
            return updated.map((row: any) => Object.fromEntries(
              Object.entries(projection).map(([key, column]: any) => [key, row[column.name]]),
            ));
          },
          then: (resolve: (value: any) => unknown, reject: (reason: unknown) => unknown) =>
            Promise.resolve(builder.updated).then(resolve, reject),
        };
        builder.where = (condition: any) => {
          builder.condition = condition;
          state.beforeUpdate?.(values, condition);
          const updated = targetRows.filter((row) => matches(row, condition, false));
          builder.updated = updated;
          updated.forEach((row) => Object.assign(row, values));
          return builder;
        };
        return builder;
      },
    })),
  };
  function matches(row: any, condition: any, joined: boolean): boolean {
    if (!condition) return true;
    if (condition.kind === "and") return condition.parts.every((part: any) => matches(row, part, joined));
    if (condition.kind === "or") return condition.parts.some((part: any) => matches(row, part, joined));
    const source = joined ? row[condition.column.table] : (row[condition.column.table] ?? row);
    const actual = source?.[condition.column.name];
    if (condition.kind === "eq") return actual === condition.value;
    if (condition.kind === "isNull") return actual == null;
    if (condition.kind === "lt") return actual != null && actual < condition.value;
    if (condition.kind === "gte") return actual != null && actual >= condition.value;
    if (condition.kind === "inArray") return Array.isArray(condition.value) && condition.value.includes(actual);
    return false;
  }
  return { state, db, jobRunColumns, oneoffStateColumns };
});

vi.mock("@shared/schema", () => ({ jobRuns: jobRunColumns, oneoffRunState: oneoffStateColumns }));
vi.mock("../../server/storage/db", () => ({ db }));
vi.mock("../../server/storage/transaction-context", async () => (await import("../storage/fixtures/storage-mocks")).createTransactionContextMock({
  getClient: () => db,
  runInTransaction: (fn: () => unknown) => fn(),
  runOutsideTransaction: (fn: () => unknown) => fn(),
}));
vi.mock("../../server/middleware/request-context", () => ({
  requestContext: { run: (_context: unknown, fn: () => unknown) => fn() },
}));
const jobRunMocks = vi.hoisted(() => ({
  startCalls: [] as Array<{ options: any; runId: string; controller: AbortController; progressUpdates: any[] }>,
  cancelLocalCalls: [] as string[],
}));
vi.mock("../../server/services/job-runs", () => {
  class JobRunCancelledError extends Error {
    readonly code = "JOB_RUN_CANCELLED";
    constructor(message = "Job run was cancelled") { super(message); this.name = "JobRunCancelledError"; }
  }
  return {
    JobRunCancelledError,
    ensureLocalProcessId: async () => "00000000-0000-4000-8000-000000000001",
    cancelLocalJobRun: (runId: string) => {
      jobRunMocks.cancelLocalCalls.push(runId);
      const entry = jobRunMocks.startCalls.find((c) => c.runId === runId);
      if (entry && !entry.controller.signal.aborted) {
        entry.controller.abort(new JobRunCancelledError());
        return true;
      }
      return false;
    },
    startJobRun: async (options: any, fn: (ctx: any) => Promise<unknown>) => {
      const runId = options.existingRunId ?? `job-run-${jobRunMocks.startCalls.length + 1}`;
      const controller = new AbortController();
      const progressUpdates: any[] = [];
      jobRunMocks.startCalls.push({ options, runId, controller, progressUpdates });
      const ctx = {
        runId,
        signal: controller.signal,
        isCancelled: () => controller.signal.aborted,
        checkCancelled: () => { if (controller.signal.aborted) throw new JobRunCancelledError(); },
        progress: (u: any) => { progressUpdates.push(u); },
        setOutput: () => {},
      };
      const promise = new Promise<void>((resolve) => {
        setImmediate(() => {
          void Promise.resolve(fn(ctx)).catch(() => {}).finally(() => resolve());
        });
      });
      return { runId, promise };
    },
  };
});
vi.mock("drizzle-orm", () => ({
  and: (...parts: any[]) => ({ kind: "and", parts }),
  or: (...parts: any[]) => ({ kind: "or", parts }),
  eq: (column: any, value: any) => ({ kind: "eq", column, value }),
  gte: (column: any, value: any) => ({ kind: "gte", column, value }),
  inArray: (column: any, value: any[]) => ({ kind: "inArray", column, value }),
  isNull: (column: any) => ({ kind: "isNull", column }),
  lt: (column: any, value: any) => ({ kind: "lt", column, value }),
  sql: Object.assign((strings: TemplateStringsArray, ...values: any[]) => ({ strings, values }), {
    raw: (value: string) => value,
  }),
}));

import {
  cancelOneoff,
  interruptStaleOneoffRuns,
  oneoffActiveRun,
  preflightOneoff,
  startOneoff,
  OneoffRefusal,
} from "../../server/plugins/system/oneoff/runner";
import type { OneoffPlugin } from "../../server/plugins/system/oneoff/types";

const config = { id: "config-oneoff-test", pluginId: "test-plugin", pluginKind: "oneoff", enabled: true } as any;
const waitFor = async (predicate: () => boolean) => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("Timed out waiting for Oneoff run state");
};

function plugin(overrides: Partial<OneoffPlugin> = {}): OneoffPlugin {
  return {
    metadata: { id: "test-plugin", name: "Test", description: "Test", requiredPolicy: "admin" } as any,
    actions: [{
      id: "inspect",
      label: "Inspect",
      preflight: async () => ({ message: "Ready" }),
      execute: async () => ({ ok: true }),
    }],
    status: async () => ({ tableExists: false, rowCount: 0 }),
    ...overrides,
  };
}

beforeEach(() => {
  state.runs.length = 0;
  state.states.length = 0;
  state.lockCalls.length = 0;
  state.nextId = 1;
  state.beforeUpdate = undefined;
  jobRunMocks.startCalls.length = 0;
  jobRunMocks.cancelLocalCalls.length = 0;
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Oneoff runner authorization and lifecycle", () => {
  it("only provides direct database access to actions that opt in", async () => {
    const observed: Array<{ phase: string; database: unknown }> = [];
    const actions = [
      {
        id: "no-db",
        label: "No DB",
        preflight: async (context: any) => {
          observed.push({ phase: "preflight", database: context.db });
          return { message: "Ready" };
        },
        execute: async (context: any) => {
          observed.push({ phase: "execute", database: context.db });
        },
      },
      {
        id: "with-db",
        label: "With DB",
        preflightDatabaseAccess: "read-write" as const,
        executeDatabaseAccess: "read-write" as const,
        preflight: async (context: any) => {
          observed.push({ phase: "preflight", database: context.db });
          return { message: "Ready" };
        },
        execute: async (context: any) => {
          observed.push({ phase: "execute", database: context.db });
        },
      },
    ];
    for (const action of actions) {
      const checked = await preflightOneoff(config, plugin({ actions }), action.id, {}, "actor");
      await startOneoff(config, plugin({ actions }), action.id, {}, checked.confirmationToken, "actor");
      await waitFor(() => state.runs.at(-1)?.status !== "running");
    }
    expect(observed.map(({ phase, database }) => [phase, database === db])).toEqual([
      ["preflight", false], ["execute", false], ["preflight", true], ["execute", true],
    ]);
  });

  it("binds confirmations to config, action, input, and actor, and consumes them once", async () => {
    const registered = plugin();
    const approved = await preflightOneoff(config, registered, "inspect", { key: "value" }, "actor-1");
    await expect(startOneoff(config, registered, "inspect", { key: "other" }, approved.confirmationToken, "actor-1"))
      .rejects.toMatchObject({ statusCode: 409 });
    await expect(startOneoff(config, registered, "inspect", { key: "value" }, approved.confirmationToken, "actor-2"))
      .rejects.toMatchObject({ statusCode: 409 });
    await expect(startOneoff({ ...config, id: "another-config" }, registered, "inspect", { key: "value" }, approved.confirmationToken, "actor-1"))
      .rejects.toMatchObject({ statusCode: 409 });
    await startOneoff(config, registered, "inspect", { key: "value" }, approved.confirmationToken, "actor-1");
    await expect(startOneoff(config, registered, "inspect", { key: "value" }, approved.confirmationToken, "actor-1"))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(state.lockCalls.length).toBeGreaterThan(0);
  });

  it("accepts a fresh confirmation and rejects one older than ten minutes", async () => {
    const registered = plugin();
    const fresh = await preflightOneoff(config, registered, "inspect", {}, "actor");
    await startOneoff(config, registered, "inspect", {}, fresh.confirmationToken, "actor");
    await waitFor(() => state.runs.at(-1)?.status !== "running");
    expect(state.runs.at(-1)?.status).toBe("success");

    const stale = await preflightOneoff(config, registered, "inspect", {}, "actor");
    const preflight = state.runs.find((run) => run.id === stale.runId);
    const preflightState = state.states.find((s) => s.runId === stale.runId);
    preflight.startedAt = new Date(Date.now() - 10 * 60_000 - 1000);
    await expect(startOneoff(config, registered, "inspect", {}, stale.confirmationToken, "actor"))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(preflightState.confirmationUsedAt).toBeNull();
  });

  it("invalidates an older approval when a second preflight has the same row count", async () => {
    const registered = plugin({
      actions: [{
        id: "inspect",
        label: "Inspect",
        preflight: async () => ({ message: "Five rows found", rowCount: 5 }),
        execute: async () => ({ ok: true }),
      }],
    });
    const first = await preflightOneoff(config, registered, "inspect", {}, "actor");
    const second = await preflightOneoff(config, registered, "inspect", {}, "actor");
    expect(first.rowCount).toBe(second.rowCount);
    await expect(startOneoff(config, registered, "inspect", {}, first.confirmationToken, "actor"))
      .rejects.toMatchObject({ statusCode: 409 });
    await startOneoff(config, registered, "inspect", {}, second.confirmationToken, "actor");
    await waitFor(() => state.runs.at(-1)?.status !== "running");
    expect(state.runs.at(-1)?.status).toBe("success");
  });

  it("does not invoke an action cancelled before its scheduled execution starts", async () => {
    const execute = vi.fn(async () => ({ shouldNotRun: true }));
    const registered = plugin({
      actions: [{
        id: "inspect",
        label: "Inspect",
        preflight: async () => ({ message: "Ready" }),
        execute,
      }],
    });
    const approved = await preflightOneoff(config, registered, "inspect", {}, "actor");
    let scheduled: (() => void) | undefined;
    const setImmediateSpy = vi.spyOn(globalThis, "setImmediate").mockImplementation(
      ((callback: (...args: any[]) => void, ...args: any[]) => {
        scheduled = () => callback(...args);
        return {} as NodeJS.Immediate;
      }) as typeof setImmediate,
    );
    try {
      const run = await startOneoff(config, registered, "inspect", {}, approved.confirmationToken, "actor");
      await cancelOneoff(run);
      expect(state.runs.find((item) => item.id === run.id)?.cancelRequested).toBe(true);
      expect(scheduled).toBeDefined();
      scheduled!();
      await waitFor(() => state.runs.find((item) => item.id === run.id)?.status !== "running");
      expect(execute).not.toHaveBeenCalled();
      expect(state.runs.find((item) => item.id === run.id)?.status).toBe("cancelled");
    } finally {
      setImmediateSpy.mockRestore();
    }
  });

  it("finishes cancelled when cancellation wins between action return and success compare-and-swap", async () => {
    const execute = vi.fn(async () => ({ ok: true }));
    const registered = plugin({
      actions: [{
        id: "inspect",
        label: "Inspect",
        preflight: async () => ({ message: "Ready" }),
        execute,
      }],
    });
    const approved = await preflightOneoff(config, registered, "inspect", {}, "actor");
    const run = await startOneoff(config, registered, "inspect", {}, approved.confirmationToken, "actor");
    state.beforeUpdate = (values, condition) => {
      if (values.status === "success" && condition?.kind === "and" &&
          condition.parts.some((part: any) =>
            part.kind === "eq" && part.column.name === "cancelRequested" && part.value === false)) {
        state.beforeUpdate = undefined;
        const current = state.runs.find((item) => item.id === run.id);
        if (current) current.cancelRequested = true;
      }
    };
    await waitFor(() => state.runs.find((item) => item.id === run.id)?.status !== "running");
    expect(execute).toHaveBeenCalledOnce();
    expect(state.runs.find((item) => item.id === run.id)).toMatchObject({
      status: "cancelled",
      cancelRequested: true,
    });
  });

  it("refuses cancellation when success has already won", async () => {
    const registered = plugin();
    const approved = await preflightOneoff(config, registered, "inspect", {}, "actor");
    const run = await startOneoff(config, registered, "inspect", {}, approved.confirmationToken, "actor");
    await waitFor(() => state.runs.find((item) => item.id === run.id)?.status !== "running");
    expect(state.runs.find((item) => item.id === run.id)?.status).toBe("success");
    await expect(cancelOneoff(run)).rejects.toMatchObject({ statusCode: 409 });
  });

  it.each([
    ["row count", { tableExists: true, rowCount: 5 }, { tableExists: true, rowCount: 4 }],
    ["table existence", { tableExists: true, rowCount: 5 }, { tableExists: false, rowCount: 0 }],
  ])("rejects destructive confirmation when %s changes after preflight", async (_change, before, after) => {
    const status = vi.fn()
      .mockResolvedValueOnce(before)
      .mockResolvedValue(after);
    const execute = vi.fn(async () => ({ dropped: true }));
    const registered = plugin({
      actions: [{
        id: "cleanup",
        label: "Cleanup",
        destructive: true,
        preflight: async () => ({ message: "Drop scratch table?", rowCount: before.rowCount }),
        execute,
      }],
      status,
    });
    const approved = await preflightOneoff(config, registered, "cleanup", {}, "actor");
    expect(approved.rowCount).toBe(before.rowCount);
    await expect(startOneoff(config, registered, "cleanup", {}, approved.confirmationToken, "actor"))
      .rejects.toMatchObject({ statusCode: 409, message: "The table changed since preflight. Review a new confirmation." });
    expect(execute).not.toHaveBeenCalled();
  });

  it("keeps a long-running preflight alive with periodic heartbeats", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-01-01T00:00:00.000Z"));
    let entered!: () => void;
    let release!: () => void;
    const hasEntered = new Promise<void>((resolve) => { entered = resolve; });
    const registered = plugin({
      actions: [{
        id: "inspect",
        label: "Inspect",
        preflight: async () => {
          entered();
          await new Promise<void>((resolve) => { release = resolve; });
          return { message: "Ready" };
        },
        execute: async () => ({ ok: true }),
      }],
    });
    const pending = preflightOneoff(config, registered, "inspect", {}, "actor");
    await hasEntered;
    const claim = state.runs[0];
    const initialHeartbeat = claim.updatedAt.getTime();
    try {
      await vi.advanceTimersByTimeAsync(65_000);
      expect(claim.updatedAt.getTime()).toBeGreaterThan(initialHeartbeat);
      await expect(preflightOneoff(config, registered, "inspect", {}, "second-actor"))
        .rejects.toMatchObject({ statusCode: 409, message: "Another run for this plugin is active" });
      expect(claim.status).toBe("running");
    } finally {
      release();
      await pending;
      vi.useRealTimers();
    }
  });

  it("accepts equivalent jsonb input after Postgres reorders object keys", async () => {
    const registered = plugin();
    const checked = await preflightOneoff(
      config, registered, "inspect", { z: { beta: 2, alpha: 1 }, a: 3 }, "actor",
    );
    const preflightState = state.states.find((s) => s.runId === checked.runId);
    preflightState.input = { input: { a: 3, z: { alpha: 1, beta: 2 } }, action: "inspect" };
    await startOneoff(
      config, registered, "inspect", { z: { beta: 2, alpha: 1 }, a: 3 },
      checked.confirmationToken, "actor",
    );
    await waitFor(() => state.runs.at(-1)?.status !== "running");
    expect(state.runs.at(-1)?.status).toBe("success");
  });

  it("serializes claims and refuses another active plugin run", async () => {
    state.runs.push({
      id: "active-run", pluginKind: "oneoff", pluginId: "test-plugin", status: "running",
      startedAt: new Date(), updatedAt: new Date(),
    });
    await expect(preflightOneoff(config, plugin(), "inspect", {}, "actor"))
      .rejects.toBeInstanceOf(OneoffRefusal);
    expect(state.lockCalls).toHaveLength(1);
  });

  it("refuses preflight and execution for a dashboard with no actions before creating runs", async () => {
    const readOnly = plugin({ actions: [] });
    await expect(preflightOneoff(config, readOnly, "run-once", {}, "actor"))
      .rejects.toMatchObject({ statusCode: 400, message: "Unknown Oneoff action" });
    await expect(startOneoff(config, readOnly, "run-once", {}, "f".repeat(64), "actor"))
      .rejects.toMatchObject({ statusCode: 400, message: "Unknown Oneoff action" });
    expect(state.runs).toHaveLength(0);
  });

  it("persists a cancellation request for a live run", async () => {
    const active = {
      id: "cancellable-run", pluginKind: "oneoff", pluginId: "test-plugin",
      status: "running", cancelRequested: false,
    };
    state.runs.push(active);
    await cancelOneoff(active as any);
    expect(active.cancelRequested).toBe(true);
    expect(active.status).toBe("running");
    await expect(cancelOneoff({ ...active, status: "success" } as any))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it("interrupts stale runs and sanitizes execution failures", async () => {
    const stale: any = {
      id: "stale-run", pluginKind: "oneoff", pluginId: "test-plugin", status: "running",
      startedAt: new Date(Date.now() - 120_000), updatedAt: new Date(Date.now() - 120_000),
    };
    state.runs.push(stale);
    await interruptStaleOneoffRuns();
    expect(stale.status).toBe("interrupted");
    expect(String(stale.error)).not.toContain("stack");

    const registered = plugin({
      actions: [{
        id: "inspect",
        label: "Inspect",
        preflight: async () => { throw new Error("database password/private-value"); },
        execute: async () => ({ ok: true }),
      }],
    });
    await expect(preflightOneoff(config, registered, "inspect", {}, "actor"))
      .rejects.toMatchObject({ statusCode: 400, message: expect.not.stringContaining("private-value") });
    const failed = state.runs.find((item) => item.operation === "preflight" && item.status === "error")!;
    expect(failed.error).toContain("Preflight failed");
    expect(failed.error).not.toContain("private-value");
    expect(await oneoffActiveRun("test-plugin")).toBeUndefined();
  });

  it("attaches oneoff progress and harness-initiated cancellation onto the same job_runs row", async () => {
    jobRunMocks.startCalls.length = 0;
    let resume!: () => void;
    const waiting = new Promise<void>((resolve) => { resume = resolve; });
    const registered = plugin({
      actions: [{
        id: "batch",
        label: "Batch",
        preflight: async () => ({ message: "ok" }),
        execute: async ({ reportProgress, signal }) => {
          await reportProgress({ phase: "processing", completed: 3, total: 10, rowCount: 3 });
          resume();
          await new Promise<void>((resolve) => {
            if (signal.aborted) resolve();
            else signal.addEventListener("abort", () => resolve(), { once: true });
          });
          return { done: false };
        },
      }],
    });
    const preflight = await preflightOneoff(config, registered, "batch", {}, "actor");
    const run = await startOneoff(config, registered, "batch", {}, preflight.confirmationToken, "actor");
    await waiting;
    const taskCall = jobRunMocks.startCalls[0];
    expect(taskCall.options.existingRunId).toBe(run.id);
    expect(taskCall.progressUpdates).toContainEqual({
      totalCount: 10,
      completeCount: 3,
      statusNote: "processing (3/10)",
    });
    // Simulate cancellation initiated from /config/job-runs via the harness AbortSignal
    taskCall.controller.abort();
    await new Promise((r) => setTimeout(r, 20));
    const stored = state.runs.find((item) => item.id === run.id)!;
    expect(stored.status).toBe("cancelled");
  });
});