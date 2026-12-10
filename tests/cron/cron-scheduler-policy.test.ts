import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setEnvironmentVariableOverride } from "../../server/config/env-registry";

const mocks = vi.hoisted(() => ({
  search: vi.fn(),
  createRun: vi.fn(),
  updateRun: vi.fn(),
  acquireFence: vi.fn(),
  createTask: vi.fn(),
  execute: vi.fn(),
  acquireLock: vi.fn(),
}));

vi.mock("node-cron", () => ({
  validate: vi.fn(() => true),
  createTask: mocks.createTask,
}));

vi.mock("../../server/storage", () => ({
  storage: {
    pluginConfigs: { search: mocks.search, getWithSubsidiary: vi.fn() },
    jobRuns: { create: mocks.createRun, update: mocks.updateRun },
  },
}));

vi.mock("../../server/services/app-write-fence", () => ({
  tryAcquireAppWriteFence: mocks.acquireFence,
}));

vi.mock("../../server/plugins/system/cron/execution-lock", () => ({
  CronExecutionLock: { acquire: mocks.acquireLock },
  CronExecutionLost: class extends Error {},
}));

vi.mock("../../server/plugins/system/cron/registry", () => ({
  cronPluginRegistry: {
    get: vi.fn(() => ({ metadata: {} })),
    has: vi.fn(() => true),
    listIds: vi.fn(() => ["test-job"]),
  },
  executeCronPlugin: mocks.execute,
}));

import { CronScheduler } from "../../server/plugins/system/cron/scheduler";

const originalNodeEnv = process.env.NODE_ENV;
const originalCronExecution = process.env.CRON_EXECUTION;
const job = (configurationId: string) => ({
  configurationId, name: "test-job", schedule: "0 * * * *", enabled: true, settings: {},
});

beforeEach(() => {
  vi.clearAllMocks();
  process.env.NODE_ENV = "production";
});

afterEach(() => {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalCronExecution === undefined) delete process.env.CRON_EXECUTION;
  else process.env.CRON_EXECUTION = originalCronExecution;
  setEnvironmentVariableOverride("CRON_EXECUTION", null);
});

describe("CronScheduler deployment policy enforcement", () => {
  it("does not elect, read or schedule enabled configurations when suppressed", async () => {
    process.env.CRON_EXECUTION = "disabled";
    const scheduler = new CronScheduler();
    scheduler.setOwnership(true);

    await scheduler.start();

    expect(scheduler.isStarted()).toBe(false);
    expect(mocks.search).not.toHaveBeenCalled();
    expect(mocks.createTask).not.toHaveBeenCalled();
    expect(mocks.createRun).not.toHaveBeenCalled();
  });

  it("refuses direct execution before fences, locks or run records", async () => {
    process.env.CRON_EXECUTION = "disabled";

    await expect(new CronScheduler().executeJob(job("config-1"), true))
      .rejects.toMatchObject({ code: "CRON_EXECUTION_SUPPRESSED" });

    expect(mocks.acquireFence).not.toHaveBeenCalled();
    expect(mocks.acquireLock).not.toHaveBeenCalled();
    expect(mocks.createRun).not.toHaveBeenCalled();
  });

  it("records a skipped run without locking or executing while S1 owns the fence", async () => {
    process.env.CRON_EXECUTION = "enabled";
    mocks.acquireFence.mockResolvedValue(undefined);
    mocks.createRun.mockResolvedValue({ id: "deferred-run" });

    const result = await new CronScheduler().executeJob(job("config-2"), true, "admin-1");

    expect(result).toBe("deferred-run");
    expect(mocks.createRun).toHaveBeenCalledWith(expect.objectContaining({
      configurationId: "config-2", pluginKind: "cron", pluginId: "test-job",
      operation: "execute", status: "skipped", triggeredBy: "admin-1",
      output: expect.stringContaining("s1-sync-deferred"),
    }));
    expect(mocks.acquireLock).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});
