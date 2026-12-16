import { beforeEach, describe, expect, it, vi } from "vitest";
import { DrizzleQueryError, sql } from "drizzle-orm";
import { getDatabaseError } from "@shared/utils/database-error";

const f = vi.hoisted(() => ({
  client: { query: vi.fn() },
  statements: [] as string[],
  inserted: [] as unknown[],
  winner: [] as unknown[],
  insertError: undefined as Error | undefined,
}));
vi.mock("../../../server/storage/db", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { db: drizzle(f.client as any), pool: {} };
});
vi.mock("../../../server/logger", () => ({ logger: {} }));
vi.mock("../../../server/storage/middleware/logging", async () => (await import("../../../tests/storage/fixtures/storage-mocks")).createStorageLoggingMock({
  defineLoggingConfig: (config: unknown) => config,
  withStorageLogging: (storage: unknown) => storage,
  registerLoggedTables: vi.fn(),
}));
import { getStorage } from "../../../server/storage/registry";
import { ledgerPaymentBatchAssignmentStorage } from "../server/storage/payment-batches";
import { getClient, onAfterCommit, runInTransaction } from "../../../server/storage/transaction-context";

const storage = getStorage(ledgerPaymentBatchAssignmentStorage, { logging: false, cache: false });
// Drizzle's node-postgres adapter requests rows in column order.
const row = ["assignment", "winning-batch", "payment", null];
const assignment = { id: row[0], batchId: row[1], paymentId: row[2], data: null };

beforeEach(() => {
  vi.clearAllMocks();
  f.statements = [];
  f.inserted = [];
  f.winner = [row];
  f.insertError = undefined;
  f.client.query.mockImplementation(async (config: string | { text: string }) => {
    const text = typeof config === "string" ? config : config.text;
    f.statements.push(text);
    if (text.startsWith("insert into")) {
      if (f.insertError) throw f.insertError;
      return { rows: f.inserted };
    }
    if (text.startsWith("select") && text.includes("ledger_payment_batch_assignments")) {
      return { rows: f.winner };
    }
    return { rows: [] };
  });
});

describe("payment batch assignment conflict contract", () => {
  it("returns a newly created assignment without a winner lookup", async () => {
    f.inserted = [row];
    await expect(storage.assignPayment("winning-batch", "payment")).resolves.toEqual({
      kind: "created", assignment,
    });
    expect(f.statements).toHaveLength(1);
    expect(f.statements[0]).toContain('on conflict ("payment_id") do nothing returning');
  });

  it.each(["winning-batch", "other-batch"])(
    "returns the winner for a duplicate in %s and commits the surrounding save",
    async batchId => {
      const committed = vi.fn();
      await runInTransaction(async () => {
        onAfterCommit(committed);
        await expect(storage.assignPayment(batchId, "payment")).resolves.toEqual({
          kind: "conflict", assignment,
        });
        await getClient().execute(sql`select 1`);
      });
      expect(f.statements).toEqual([
        "begin",
        expect.stringContaining('on conflict ("payment_id") do nothing returning'),
        expect.stringMatching(/^select .* where .*"payment_id" = \$1$/),
        "select 1",
        "commit",
      ]);
      expect(f.client.query.mock.calls[2][1]).toEqual(["payment"]);
      expect(committed).toHaveBeenCalledOnce();
    },
  );

  it("fails explicitly if the winning assignment disappears before the lookup", async () => {
    f.winner = [];
    await expect(storage.assignPayment("batch", "payment")).rejects.toThrow(
      "Conflicting payment batch assignment no longer exists",
    );
  });

  it.each(["23503", "23505"])("does not swallow an unrelated database failure %s", async code => {
    f.insertError = Object.assign(new Error("database refusal"), { code });
    const error = await runInTransaction(() => storage.assignPayment("batch", "payment"))
      .catch(error => error);
    expect(error).toBeInstanceOf(DrizzleQueryError);
    expect(getDatabaseError(error)?.code).toBe(code);
    expect(f.statements).toEqual([
      "begin", expect.stringContaining("insert into"), "rollback",
    ]);
  });

  it("still lets the caller roll back a newly created payment on conflict", async () => {
    const committed = vi.fn();
    await expect(runInTransaction(async () => {
      onAfterCommit(committed);
      const result = await storage.assignPayment("batch", "payment");
      if (result.kind === "conflict") throw new Error("roll back new payment");
    })).rejects.toThrow("roll back new payment");
    expect(f.statements.at(-1)).toBe("rollback");
    expect(committed).not.toHaveBeenCalled();
  });
});
