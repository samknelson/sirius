import { describe, expect, it } from "vitest";
import type { ChargePluginConfig } from "@shared/schema";
import { getChargePlugin } from "../../../../server/plugins/ledger/charge/registry";
import { TriggerType, type CareIncentiveSavedContext } from "../../../../server/plugins/ledger/charge/types";
import "../../server/plugins/ledger/charge/plugins/sitespecific-bao-care-incentive";

const plugin = getChargePlugin("sitespecific-bao-care-incentive")!;
const config: ChargePluginConfig = {
  id: "test-config",
  pluginId: "sitespecific-bao-care-incentive",
  name: "Test care incentive",
  enabled: true,
  scope: "global",
  employerId: null,
  account: "dedicated-account",
  settings: { rate: 18.29, noteTypeId: "worker-note" },
};
const context: CareIncentiveSavedContext = {
  trigger: TriggerType.CARE_INCENTIVE_SAVED,
  workerId: "worker-1",
  serviceDate: new Date("2026-05-14T12:00:00.000Z"),
  accountId: "dedicated-account",
  reportName: "primary-care-eligibility.csv",
  wizardId: "wizard-one",
  rowIndex: 4,
};

describe("BAO Care Incentive charge plugin", () => {
  it("returns one positive worker ledger credit with a stable service-date key", async () => {
    const before = Date.now();
    const first = await plugin.execute(context, config);
    const after = Date.now();
    const retried = await plugin.execute({ ...context, wizardId: "wizard-two", rowIndex: 99 }, config);

    expect(first.success).toBe(true);
    expect(first.transactions).toHaveLength(1);
    expect(first.transactions[0]).toMatchObject({
      accountId: "dedicated-account",
      entityType: "worker",
      entityId: "worker-1",
      amount: "18.29",
      statementYmd: "2026-05-14",
      referenceType: "bao_care_incentive",
      memo: expect.stringContaining("service date 2026-05-14"),
    });
    expect(first.transactions[0].transactionDate.getTime()).toBeGreaterThanOrEqual(before);
    expect(first.transactions[0].transactionDate.getTime()).toBeLessThanOrEqual(after);
    expect(retried.transactions[0].chargePluginKey).toBe(first.transactions[0].chargePluginKey);
  });

  it("rejects invalid rates and a mismatched account without creating a transaction", async () => {
    expect(plugin.validateSettings({ rate: 18.255, noteTypeId: "worker-note" }).valid).toBe(false);

    const mismatch = await plugin.execute({ ...context, accountId: "other-account" }, config);
    expect(mismatch.success).toBe(false);
    expect(mismatch.transactions).toEqual([]);
  });
});
