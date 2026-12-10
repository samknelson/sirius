import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  LOG_RETENTION_BATCH_SIZE, logRetentionKey, logRetentionPolicySchema, mergeLogRetentionCounts,
  type LogRetentionPolicy,
} from "@shared/log-retention";

const f = vi.hoisted(() => ({ query: vi.fn(), db: undefined as any, emit: vi.fn() }));
vi.mock("../../server/storage/transaction-context", async () => (await import("../storage/fixtures/storage-mocks")).createTransactionContextMock({ getClient: () => f.db }));
vi.mock("../../server/services/event-bus", () => ({ eventBus: { emit: f.emit }, EventType: { LOG: "log" } }));
import { createLogsStorage } from "../../server/storage/system/logs";
const storage = createLogsStorage();
const now = new Date("2026-11-02T12:00:00Z");
const policy: LogRetentionPolicy = { rules: [
  { module: "fixture", operation: null, retentionDays: 1 },
  { module: null, operation: "", retentionDays: 2 },
  { module: "keep", operation: "always", retentionDays: null },
] };
beforeEach(() => {
  vi.resetAllMocks();
  f.db = drizzle({ client: { query: f.query } as any });
  f.query.mockResolvedValue({ rows: [[9]], rowCount: 1 });
});

describe("exact System Log retention contract", () => {
  it.each([0, -1, 1.5, 3651, "1", undefined, NaN])("refuses invalid destructive retention %s", retentionDays => {
    expect(logRetentionPolicySchema.safeParse({ rules: [{ module: null, operation: null, retentionDays }] }).success).toBe(false);
  });
  it("refuses duplicate pairs and missing categories rather than treating them as wildcards", () => {
    expect(logRetentionPolicySchema.safeParse({ rules: [policy.rules[0], policy.rules[0]] }).success).toBe(false);
    expect(logRetentionPolicySchema.safeParse({ rules: [{ retentionDays: 1 }] }).success).toBe(false);
    expect(new Set([null, "", "*", "null"].map(module => logRetentionKey({ module, operation: null }))).size).toBe(4);
  });
  it("merges zero-count saved categories without confusing null, empty or literal names", () => {
    const rows = mergeLogRetentionCounts([{ module: "new", operation: "action", count: 3 }], policy);
    expect(rows).toHaveLength(4);
    expect(rows.find(row => row.module === "new")).toMatchObject({ count: 3, retentionDays: null });
    expect(rows.find(row => row.module === "fixture")).toMatchObject({ operation: null, count: 0, retentionDays: 1 });
  });
  it("uses one timestamp-correct exact predicate for bounded selection and per-row deletion", async () => {
    expect(await storage.getRetentionCandidates(policy, now)).toEqual([9, 9]);
    expect(await storage.deleteExpiredEntry(9, policy, now)).toBe(true);
    const [select, selectParams] = f.query.mock.calls[0];
    const [deletion, deleteParams] = f.query.mock.calls[2];
    expect(select.text).toContain('"winston_logs"."operation" IS NULL');
    expect(f.query.mock.calls[1][0].text).toContain('"winston_logs"."module" IS NULL');
    expect(select.text).toContain("AT TIME ZONE current_setting('TimeZone')");
    expect(select.text).toContain("order by");
    expect(selectParams).toEqual(["fixture", "2026-11-01T12:00:00.000Z", LOG_RETENTION_BATCH_SIZE + 1]);
    expect(deletion.text).toContain('"winston_logs"."id" = $1');
    expect(deletion.text).toContain("EXISTS (SELECT 1");
    expect(deletion.text).toContain("AT TIME ZONE current_setting('TimeZone')");
    expect(deleteParams).toEqual([9, ...selectParams.slice(0, -1), "", "2026-10-31T12:00:00.000Z", "log_entry_retention", JSON.stringify(policy)]);
    expect(f.emit).not.toHaveBeenCalled();
  });
  it("keeps everything for an empty or Keep always policy and reports concurrent deletion accurately", async () => {
    await storage.getRetentionCandidates({ rules: [] }, now);
    await storage.getRetentionCandidates({ rules: [policy.rules[2]] }, now);
    expect(f.query).not.toHaveBeenCalled();
    f.query.mockResolvedValue({ rows: [], rowCount: 0 });
    expect(await storage.deleteExpiredEntry(9, policy, now)).toBe(false);
  });
  it("refuses malformed policy before querying the database", async () => {
    await expect(storage.getRetentionCandidates({ rules: [{ ...policy.rules[0], retentionDays: -1 }] }, now)).rejects.toThrow();
    expect(f.query).not.toHaveBeenCalled();
  });
});
