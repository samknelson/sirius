// Install shared database mocks before importing the owned storage.
import { balanceHistoryFixture } from "../../../../tests/ledger/fixtures/balance-history";
import { describe, expect, it } from "vitest";
import { createBaoLedgerStorage } from "../../server/storage/ledger-evidence";

describe.skipIf(process.env.BALANCE_HISTORY_PG !== "1")("monthly contribution balance history", () => {
  const { entries, post } = balanceHistoryFixture();
  const owned = createBaoLedgerStorage((...args) => entries.hasNonzeroBalanceHistory(...args));
  it.each([["12.00", "-12.00"], ["-12.00", "12.00"], ["9007199254740992.01", "-9007199254740992.01"]])(
    "keeps settled contribution evidence instead of losing it to monthly netting (%s)", async (first, second) => {
      await post("a", [first, second], "sitespecific-bao-ee-contribution");
      const monthly = await owned.getMonthlyAccountHistoryByEntityAndAccount("worker", "worker", ["usd"], []);
      expect(monthly).toEqual([expect.objectContaining({ hadNonzeroBalance: true, balanceDelta: "0.00" })]);
    },
  );
});
