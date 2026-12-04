import { beforeEach, describe, expect, it, vi } from "vitest";
import { DrizzleQueryError, sql } from "drizzle-orm";
import { getDatabaseError } from "@shared/utils/database-error";

const f = vi.hoisted(() => ({
  client: { query: vi.fn(), on: vi.fn(), removeListener: vi.fn(), release: vi.fn() },
  statements: [] as string[],
  queryError: undefined as Error | undefined,
}));
vi.mock("../../server/storage/db", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { db: drizzle(f.client as any), pool: { connect: async () => f.client } };
});
import {
  getClient, isInTransaction, onAfterCommit, runInSavepoint, runInTransaction, TransactionInterrupted,
} from "../../server/storage/transaction-context";

const limits = { statementMs: 100, idleMs: 100, applicationName: "error-inspection-test" };

beforeEach(() => {
  vi.clearAllMocks();
  f.statements = [];
  f.queryError = undefined;
  f.client.query.mockImplementation(async (config: string | { text: string }) => {
    const text = typeof config === "string" ? config : config.text;
    f.statements.push(text);
    if (text === "select failure" && f.queryError) throw f.queryError;
    return { rows: [] };
  });
});

describe("Drizzle transaction failures", () => {
  it.each(["57014", "25P03", "08006", "57P01", "57P02", "57P03"])(
    "recognizes wrapped interruption %s, rolls back and drops deferred callbacks", async code => {
      f.queryError = Object.assign(new Error("interrupted"), { code });
      const committed = vi.fn();
      await expect(runInTransaction(async () => {
        onAfterCommit(committed);
        await getClient().execute(sql`select failure`);
      }, limits)).rejects.toBeInstanceOf(TransactionInterrupted);
      expect(f.statements.at(-1)).toBe("rollback");
      expect(f.client.release).toHaveBeenCalledExactlyOnceWith(true);
      expect(committed).not.toHaveBeenCalled();
      expect(isInTransaction()).toBe(false);
    },
  );

  it("rethrows other query errors unchanged rather than treating a duplicate as an interruption", async () => {
    f.queryError = Object.assign(new Error("duplicate"), { code: "23505", constraint: "example_unique" });
    let caught: unknown;
    await runInTransaction(async () => {
      await getClient().execute(sql`select failure`);
    }, limits).catch(error => { caught = error; });
    expect(caught).toBeInstanceOf(DrizzleQueryError);
    expect((caught as DrizzleQueryError).cause).toBe(f.queryError);
    expect(getDatabaseError(caught)).toMatchObject({ code: "23505", constraint: "example_unique" });
    expect(f.statements.at(-1)).toBe("rollback");
  });

  it("leaves application errors intact", async () => {
    const failure = new Error("business refusal");
    await expect(runInTransaction(async () => { throw failure; }, limits)).rejects.toBe(failure);
    expect(f.statements.at(-1)).toBe("rollback");
  });

  it("rolls back a failed savepoint before continuing and emits only committed callbacks", async () => {
    const committed = vi.fn();
    const rolledBack = vi.fn();
    f.queryError = Object.assign(new Error("duplicate"), { code: "23505" });
    await runInTransaction(async () => {
      onAfterCommit(committed);
      await runInSavepoint(async () => {
        onAfterCommit(rolledBack);
        await getClient().execute(sql`select failure`);
      }).catch(error => {
        expect(getDatabaseError(error)?.code).toBe("23505");
      });
      expect(committed).not.toHaveBeenCalled();
      await getClient().execute(sql`select 1`);
    });
    expect(f.statements).toEqual([
      "begin", "savepoint sp1", "select failure", "rollback to savepoint sp1", "select 1", "commit",
    ]);
    expect(committed).toHaveBeenCalledOnce();
    expect(rolledBack).not.toHaveBeenCalled();
  });
});
