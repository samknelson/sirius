import { balanceHistoryFixture } from "./fixtures/balance-history";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.BALANCE_HISTORY_PG !== "1")("per-account historical balance evidence", () => {
  const { entries, post, getClient } = balanceHistoryFixture();
  const read = () => entries.hasNonzeroBalanceHistory("worker", "worker", ["usd", "credit", "eur"]);
  it("confirms empty and zero-only history, ignoring other workers/types and hours", async () => {
    expect(await read()).toBe(false);
    await post("a", ["0.00", "-0.00"]);
    await post("h", ["100"]);
    await post("other", ["100"]);
    await post("employer", ["100"]);
    expect(await read()).toBe(false);
    expect(await entries.hasNonzeroBalanceHistory("worker", "worker", [])).toBe(false);
  });
  it.each([["12.00", "-12.00"], ["-12.00", "12.00"], ["9007199254740992.01", "-9007199254740992.01"]])(
    "retains same-month settled debit/credit with exact numeric arithmetic (%s)", async (first, second) => {
      await post("a", [first, second]);
      expect(await read()).toBe(true);
    },
  );
  it("does not cancel evidence across accounts or currencies", async () => {
    await post("a", ["12"]);
    await post("b", ["-6"]);
    await post("c", ["-6"]);
    expect(await read()).toBe(true);
  });
  it("rejects failed and unreadable reads rather than answering false", async () => {
    getClient.mockReturnValueOnce({ execute: async () => ({ rows: [] }) });
    await expect(read()).rejects.toThrow("evidence is unavailable");
    getClient.mockReturnValueOnce({ execute: async () => { throw new Error("read failed"); } });
    await expect(read()).rejects.toThrow("read failed");
  });
});
