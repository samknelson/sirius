import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableColumns } from "drizzle-orm";
import { jobRuns } from "@shared/schema";

const f = vi.hoisted(() => ({ query: vi.fn(), db: undefined as any }));
vi.mock("../../server/storage/transaction-context", async () =>
  (await import("../storage/fixtures/storage-mocks")).createTransactionContextMock({ getClient: () => f.db }),
);
import { createJobRunStorage } from "../../server/storage/system/job-runs";

const storage = createJobRunStorage();
let start: string;
let completion: string | null;

beforeEach(() => {
  vi.resetAllMocks();
  start = "2026-11-17 19:00:00.000";
  completion = "2026-11-17 19:00:00.250";
  f.db = drizzle({ client: { query: f.query } as any });
  f.query.mockImplementation(async () => ({
    rows: [[
      ...Object.keys(getTableColumns(jobRuns)).map(key =>
        key === "startedAt" || key === "updatedAt"
          ? start
          : key === "completedAt"
            ? completion
            : null),
      null, null, null,
    ]],
  }));
});

describe("unified job_runs timestamp boundary", () => {
  it("reads started_at and completed_at directly without cron-only AT TIME ZONE casts", async () => {
    const rows = [
      ...(await storage.list({ pluginKind: "cron", summaryOnly: true, limit: 25, offset: 25 })),
      ...(await storage.list({ pluginKind: "cron" })),
      await storage.getById("run"),
      await storage.getLatestByPlugin("cron", "job"),
      await storage.getLatestByConfigurationId("config"),
    ];
    for (const row of rows) {
      expect(row?.startedAt.toISOString()).toBe("2026-11-17T19:00:00.000Z");
      expect(row?.completedAt?.toISOString()).toBe("2026-11-17T19:00:00.250Z");
    }
    for (const [query] of f.query.mock.calls) {
      expect(query.text).not.toContain("AT TIME ZONE");
      expect(query.text).not.toContain("current_setting('TimeZone')");
    }
  });

  it("preserves a running run's missing completion", async () => {
    completion = null;
    const row = await storage.getLatestByPlugin("oneoff", "job");
    expect(row?.startedAt.toISOString()).toBe("2026-11-17T19:00:00.000Z");
    expect(row?.completedAt).toBeNull();
  });

  it("reads and upserts cron scheduler watermark independently of job_runs history", async () => {
    f.query.mockResolvedValueOnce({ rows: [["2026-11-17 19:00:00.000"]] });
    const last = await storage.getCronLastLiveSuccessAt("cfg-1");
    expect(last?.toISOString()).toBe("2026-11-17T19:00:00.000Z");
    expect(f.query.mock.calls[0][0].text).toContain('"cron_schedule_state"');
    expect(f.query.mock.calls[0][0].text).not.toContain('"job_runs"');

    const ownerQuery = vi.fn(async () => ({ rows: [] }));
    await storage.recordCronLiveSuccess("cfg-1", new Date("2026-11-17T20:00:00.000Z"), { query: ownerQuery } as any);
    expect(ownerQuery).toHaveBeenCalledTimes(1);
    const [upsertQuery] = ownerQuery.mock.calls[0] as unknown as [{ text: string }];
    expect(upsertQuery.text).toContain('insert into "cron_schedule_state"');
    expect(upsertQuery.text).toContain("GREATEST");
  });
});

it("recovers only other running executions of the same cron plugin on its owning session", async () => {
  const ownerQuery = vi.fn(async () => ({ rows: [["abandoned"]] }));
  const count = await storage.interruptAbandonedCronRuns("plugin", "current", { query: ownerQuery } as any);
  expect(count).toBe(1);
  expect(f.query).not.toHaveBeenCalled(); // never uses the ambient checkout
  const [query, values] = ownerQuery.mock.calls[0] as unknown as [{ text: string }, unknown[]];
  expect(query.text).toContain('update "job_runs" set');
  expect(query.text).toContain('"job_runs"."plugin_kind" =');
  expect(query.text).toContain('"job_runs"."plugin_id" =');
  expect(query.text).toContain('"job_runs"."operation" =');
  expect(query.text).toContain('"job_runs"."status" =');
  expect(query.text).toContain('"job_runs"."id" <>');
  expect(query.text).not.toContain("heartbeat_at");
  expect(query.text).not.toContain("started_at");
  expect(values).toEqual([
    "interrupted", expect.stringContaining("nothing was automatically replayed"), expect.any(String), expect.any(String),
    "cron", "plugin", "execute", "running", "current",
  ]);
});
