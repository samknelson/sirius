import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const startCalls: Array<{
    options: any;
    taskId: string;
    controller: AbortController;
    progressUpdates: any[];
    promise?: Promise<void>;
  }> = [];
  const stepWrites: Array<{ wizardId: string; stepId: string; runId: string; patch: Record<string, unknown> }> = [];
  const accessCheckers = new Map<string, (task: any, req: any) => Promise<boolean> | boolean>();
  return {
    startCalls,
    stepWrites,
    accessCheckers,
    wizard: { id: "wiz-1", type: "example_feed", entityId: "emp-1", status: "draft", data: {} } as any,
    pluginGateOk: true,
    entityGateOk: true,
  };
});

vi.mock("../../server/storage", () => ({
  storage: {
    wizards: {
      getById: vi.fn(async (id: string) => (id === mocks.wizard.id ? mocks.wizard : undefined)),
      writeStepProgress: vi.fn(async (wizardId: string, stepId: string, runId: string, patch: Record<string, unknown>) => {
        mocks.stepWrites.push({ wizardId, stepId, runId, patch });
        return { ...mocks.wizard, data: { progress: { [stepId]: { runId, ...patch } } } };
      }),
      update: vi.fn(async () => mocks.wizard),
    },
  },
}));

vi.mock("../../server/storage/wizard-process-lock", () => ({
  acquireWizardProcessLock: vi.fn(async () => ({
    backendPid: 1234,
    isHeld: () => true,
    release: vi.fn(async () => {}),
  })),
  withWizardProcessWrite: vi.fn(async (fn: () => Promise<any>) => fn()),
}));

vi.mock("../../server/storage/wizard-validation-lock", () => ({
  acquireWizardValidationLock: vi.fn(async () => ({
    isHeld: () => true,
    release: vi.fn(async () => {}),
  })),
  withWizardValidationWrite: vi.fn(async (fn: () => Promise<any>) => fn()),
}));

vi.mock("../../server/plugins/_core", () => ({
  enforcePluginGating: vi.fn(async () =>
    mocks.pluginGateOk ? { ok: true } : { ok: false, status: 403, message: "Forbidden" },
  ),
}));

vi.mock("../../server/plugins/wizards/entity-access", () => ({
  enforceWizardEntityAccess: vi.fn(async () =>
    mocks.entityGateOk ? { ok: true } : { ok: false, status: 403, message: "Forbidden" },
  ),
  enforceWizardRecordAccess: vi.fn(async () =>
    mocks.entityGateOk ? { ok: true } : { ok: false, status: 403, message: "Forbidden" },
  ),
}));

vi.mock("../../server/plugins/wizards/registry", () => ({
  wizardPluginRegistry: {
    get: vi.fn((type: string) =>
      type === "example_feed"
        ? { id: "example_feed", name: "Example Feed", description: "", entityType: "employer", steps: [] }
        : undefined,
    ),
    getMetadata: vi.fn((p: any) => p),
  },
}));

vi.mock("../../server/services/job-runs", () => {
  class JobRunCancelledError extends Error {
    readonly code = "JOB_RUN_CANCELLED";
    constructor(message = "Job run was cancelled") {
      super(message);
      this.name = "JobRunCancelledError";
    }
  }
  return {
    JobRunCancelledError,
    registerJobRunAccessChecker: (entityType: string, checker: (task: any, req: any) => Promise<boolean> | boolean) => {
      mocks.accessCheckers.set(entityType, checker);
    },
    startJobRun: async (options: any, fn: (ctx: any) => Promise<unknown>) => {
      const runId = `async-wiz-${mocks.startCalls.length + 1}`;
      const controller = new AbortController();
      const progressUpdates: any[] = [];
      const entry: (typeof mocks.startCalls)[number] = { options, taskId: runId, controller, progressUpdates };
      mocks.startCalls.push(entry);
      const ctx = {
        runId,
        signal: controller.signal,
        isCancelled: () => controller.signal.aborted,
        checkCancelled: () => {
          if (controller.signal.aborted) throw new JobRunCancelledError();
        },
        progress: (u: any) => {
          progressUpdates.push(u);
        },
        setOutput: () => {},
      };
      entry.promise = new Promise<void>((resolve) => {
        setImmediate(() => {
          void Promise.resolve(fn(ctx)).catch(() => {}).finally(() => resolve());
        });
      });
      return { runId, promise: entry.promise };
    },
  };
});

import { startProcessRun } from "../../server/plugins/wizards/process-run";
import { startValidationRun } from "../../server/plugins/wizards/validation-run";
import { registerWizardDispatcherRoutes } from "../../server/plugins/wizards/dispatcher";

describe("wizard async-task integration", () => {
  beforeEach(() => {
    mocks.startCalls.length = 0;
    mocks.stepWrites.length = 0;
    mocks.pluginGateOk = true;
    mocks.entityGateOk = true;
  });

  it("tracks process runs via startAsyncTask, forwards counts, and cancels cooperatively", async () => {
    let waitForCancel!: () => void;
    const ready = new Promise<void>((r) => { waitForCancel = r; });
    const started = await startProcessRun(
      mocks.wizard,
      {
        id: "process",
        name: "Process",
        kind: "run",
        run: async (ctx) => {
          expect(ctx.signal).toBeInstanceOf(AbortSignal);
          expect(ctx.asyncTaskId).toBe("async-wiz-1");
          ctx.processRun!.phase("rows");
          ctx.processRun!.counts(25, 100);
          waitForCancel();
          await new Promise<void>((resolve) => {
            if (ctx.signal!.aborted) resolve();
            else ctx.signal!.addEventListener("abort", () => resolve(), { once: true });
          });
          ctx.processRun!.assertOwned();
        },
      },
      (wizard, runId) => ({ wizardId: wizard.id, wizard, runId, input: {}, req: {} as any, storage: {} as any, reportProgress: async () => {} }),
      "test-v1",
    );
    expect(started).toBe(true);
    await ready;
    const call = mocks.startCalls[0];
    expect(call.options.entityType).toBe("wizard");
    expect(call.options.entityId).toBe("wiz-1");
    expect(call.progressUpdates).toContainEqual({
      totalCount: 100,
      completeCount: 25,
      statusNote: "rows (25/100)",
    });

    call.controller.abort();
    await call.promise;

    const terminal = mocks.stepWrites.find((w) => w.patch.phase === "canceled");
    expect(terminal?.patch.status).toBe("failed");
    expect(String(terminal?.patch.error)).toContain("canceled");
    expect(mocks.stepWrites.some((w) => w.patch.asyncTaskId === "async-wiz-1")).toBe(true);
  });

  it("tracks validation runs via startAsyncTask and records asyncTaskId", async () => {
    const started = await startValidationRun(
      mocks.wizard,
      {
        id: "validate",
        name: "Validate",
        kind: "run",
        run: async (ctx) => {
          expect(ctx.signal).toBeInstanceOf(AbortSignal);
          expect(ctx.asyncTaskId).toBe("async-wiz-1");
          await ctx.reportProgress(50, { phase: "Validating", processed: 50, total: 100 });
          return { data: { validationResults: { totalRows: 100, validRows: 100, invalidRows: 0 } } };
        },
      },
      (wizard, runId) => ({ wizardId: wizard.id, wizard, runId, input: {}, req: {} as any, storage: {} as any, reportProgress: async () => {} }),
    );
    expect(started).toBe(true);
    await mocks.startCalls[0].promise;
    expect(mocks.startCalls[0].progressUpdates).toContainEqual({
      totalCount: 100,
      completeCount: 50,
      statusNote: "Validating",
    });
    expect(mocks.stepWrites.some((w) => w.patch.asyncTaskId === "async-wiz-1")).toBe(true);
    expect(mocks.stepWrites.some((w) => w.patch.status === "completed")).toBe(true);
  });

  it("scopes non-admin async-task access to the wizard's plugin and entity access policies", async () => {
    const fakeApp = { post: vi.fn(), get: vi.fn() } as any;
    registerWizardDispatcherRoutes(fakeApp, (_req, _res, next) => next());
    const checker = mocks.accessCheckers.get("wizard");
    expect(checker).toBeTypeOf("function");

    expect(await checker!({ entityType: "wizard", entityId: "wiz-1" }, {})).toBe(true);

    mocks.entityGateOk = false;
    expect(await checker!({ entityType: "wizard", entityId: "wiz-1" }, {})).toBe(false);

    mocks.entityGateOk = true;
    mocks.pluginGateOk = false;
    expect(await checker!({ entityType: "wizard", entityId: "wiz-1" }, {})).toBe(false);

    mocks.pluginGateOk = true;
    expect(await checker!({ entityType: "wizard", entityId: "missing" }, {})).toBe(false);
  });
});
