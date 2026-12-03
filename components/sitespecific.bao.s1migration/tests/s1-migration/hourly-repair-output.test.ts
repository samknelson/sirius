import { expect, it } from "vitest";
import {
  EMPLOYER, HOURS_ID, ACCOUNT, CONFIG_ID, EA_ID,
  persist, addImported, plugin, config, ctx,
} from "../../../sitespecific.bao/tests/sitespecific/fixtures/hourly-reconciliation";
import { toRepairLedgerInsert } from "../../scripts/s1-migration/lib/repair-hour-links-persist";

it("repair persistence maps the correction to the work month, not the run date", async () => {
  addImported("400.00");
  persist([{
    chargePlugin: "bao-hourly",
    chargePluginKey: `${CONFIG_ID}:${EA_ID}:${HOURS_ID}`,
    chargePluginConfigId: CONFIG_ID,
    accountId: ACCOUNT,
    entityType: "employer",
    entityId: EMPLOYER,
    amount: "400.00",
    description: "dup base",
    transactionDate: new Date(2026, 3, 1),
    statementYmd: "2026-04-01",
    referenceType: "hour",
    referenceId: HOURS_ID,
    metadata: {},
  }]);
  const result = await plugin.execute(ctx(100), config);
  expect(result.success).toBe(true);
  expect(result.transactions).toHaveLength(1);
  const insert = toRepairLedgerInsert(result.transactions[0], EA_ID);
  expect(insert.date).toEqual(new Date(2026, 3, 1));
  expect(insert.statementYmd).toBe("2026-04-01");
  expect(insert.amount).toBe("-400.00");
  expect(insert.eaId).toBe(EA_ID);
  expect((insert.data as any).repairSource).toBe("repair-hour-links");
  expect(() => toRepairLedgerInsert(
    { ...result.transactions[0], statementYmd: undefined } as any, EA_ID,
  )).toThrow(/statementYmd/);
});
