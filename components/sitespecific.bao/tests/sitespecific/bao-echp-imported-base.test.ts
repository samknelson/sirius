/**
 * Verification tests for BaoEchpChargePlugin against attributed imported S1
 * ECHP bases:
 *   - unchanged expected price → no-op (no duplicate charge)
 *   - price change → single signed adjustment delta, idempotent on rerun
 *   - no-longer-qualifying purchase → reversing adjustment instead of deleting
 *     the imported historical base (pure native base still deletes)
 *   - scoped group isolation (different plugin/config/EA/referenceType ignored)
 *   - verifyEntry against attributed imported bases (single, multi-base,
 *     with adjustments, reversed to $0.00, mismatched, and missing hours row)
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChargePluginConfig, Ledger } from "@shared/schema";
import { TriggerType, type HoursSavedContext, type LedgerTransaction } from "../../../../server/plugins/ledger/charge/types";

const mocks = vi.hoisted(() => ({
  entries: [] as Ledger[],
  hoursById: new Map<string, any>(),
  threshold: 120,
  policyId: "policy-1",
  enabledPolicyIds: ["policy-1"],
  breakpoints: [
    { maxHoursWorked: 60, price: 200 },
    { maxHoursWorked: 120, price: 150 },
  ],
  deleteEntry: vi.fn(),
  electionEmployerId: "emp-1" as string | null,
}));

vi.mock("../../../../server/storage/database", () => ({
  storage: {
    pluginConfigs: {
      search: vi.fn(async () => [
        {
          config: {
            id: "echp-cfg-1",
            pluginId: "sitespecific-bao-echp",
            name: "ECHP",
            enabled: true,
            data: {
              policyIds: mocks.enabledPolicyIds,
              breakpoints: mocks.breakpoints,
            },
          },
          subsidiary: {
            scope: "global",
            employerId: null,
            account: "acct-echp",
          },
        },
      ]),
    },
    ledger: {
      ea: {
        getOrCreate: vi.fn(async (entityType: string, entityId: string, accountId: string) => ({
          id: `${entityType}:${entityId}:${accountId}`,
          entityType,
          entityId,
          accountId,
        })),
      },
      entries: {
        getByReferenceAndConfig: vi.fn(async (referenceId: string, configId: string) =>
          mocks.entries.filter(
            (e) => e.referenceId === referenceId && e.chargePluginConfigId === configId,
          ),
        ),
        delete: mocks.deleteEntry,
      },
    },
    workerTrustElections: {
      getActiveByWorkerAsOf: vi.fn(async () =>
        mocks.electionEmployerId ? { id: "el-1", employerId: mocks.electionEmployerId } : null,
      ),
    },
    workerHours: {
      getWorkerHoursById: vi.fn(async (id: string) => mocks.hoursById.get(id)),
    },
  },
}));

vi.mock("../../../../server/storage/unified-options", () => ({
  createUnifiedOptionsStorage: () => ({
    list: vi.fn(async () => [
      { id: "status-echp", code: "ECHP" },
      { id: "status-worked", code: "WORKED" },
    ]),
  }),
}));

vi.mock("../../../../server/services/policy-resolution", () => ({
  resolveEmployerPolicyAsOf: vi.fn(async () => ({
    policy: mocks.policyId ? { id: mocks.policyId } : null,
  })),
}));

vi.mock("../../server/plugins/trust/eligibility/plugins/sitespecific-bao-buildup", () => ({
  fetchBuildupStatus: vi.fn(async () => ({ threshold: mocks.threshold })),
}));

vi.mock("../../../../server/plugins/ledger/charge/registry", () => ({
  registerChargePlugin: vi.fn(),
}));

vi.mock("../../../../server/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { BaoEchpChargePlugin } from "../../server/plugins/ledger/charge/plugins/sitespecific-bao-echp";

const PLUGIN_ID = "sitespecific-bao-echp";
const CONFIG_ID = "echp-cfg-1";
const ACCOUNT_ID = "acct-echp";
const WORKER_ID = "worker-1";
const HOURS_ID = "hours-1";
const EA_ID = `worker:${WORKER_ID}:${ACCOUNT_ID}`;

const plugin = new BaoEchpChargePlugin();

const config: ChargePluginConfig = {
  id: CONFIG_ID,
  pluginId: PLUGIN_ID,
  enabled: true,
  scope: "global",
  employerId: null,
  account: ACCOUNT_ID,
  settings: {
    policyIds: ["policy-1"],
    breakpoints: [
      { maxHoursWorked: 60, price: 200 },
      { maxHoursWorked: 120, price: 150 },
    ],
  },
} as ChargePluginConfig;

function hoursCtx(hours: number, employmentStatusId = "status-echp"): HoursSavedContext {
  return {
    trigger: TriggerType.HOURS_SAVED,
    hoursId: HOURS_ID,
    workerId: WORKER_ID,
    employerId: "emp-1",
    year: 2026,
    month: 3,
    day: 1,
    hours,
    employmentStatusId,
    home: true,
  };
}

function addImportedBase(amount: string, overrides: Partial<Ledger> = {}): Ledger {
  const row = {
    id: `imp-${mocks.entries.length + 1}`,
    chargePlugin: PLUGIN_ID,
    chargePluginKey: `ar-${100 + mocks.entries.length}`,
    chargePluginConfigId: CONFIG_ID,
    eaId: EA_ID,
    amount,
    date: new Date(2026, 2, 1),
    statementYmd: "2026-03-01",
    memo: "S1 ECHP Purchase",
    referenceType: "hour",
    referenceId: HOURS_ID,
    data: {
      source: "s1-migration",
      s1LedgerId: 100 + mocks.entries.length,
      s1PluginTypeId: "smf-echp",
      s1AttributionRule: "s1-echp-v1",
    },
    ...overrides,
  } as Ledger;
  mocks.entries.push(row);
  return row;
}

function persistTransactions(txns: LedgerTransaction[]) {
  for (const t of txns) {
    mocks.entries.push({
      id: `native-${mocks.entries.length + 1}`,
      chargePlugin: t.chargePlugin,
      chargePluginKey: t.chargePluginKey,
      chargePluginConfigId: t.chargePluginConfigId ?? null,
      eaId: `${t.entityType}:${t.entityId}:${t.accountId}`,
      amount: t.amount,
      date: t.transactionDate,
      statementYmd: t.statementYmd ?? null,
      memo: t.description,
      referenceType: t.referenceType ?? null,
      referenceId: t.referenceId ?? null,
      data: t.metadata ?? null,
    } as Ledger);
  }
}

function netTotalCents(): number {
  return mocks.entries
    .filter((e) => e.eaId === EA_ID && e.chargePlugin === PLUGIN_ID && e.chargePluginConfigId === CONFIG_ID)
    .reduce((sum, e) => sum + Math.round(parseFloat(e.amount) * 100), 0);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.entries = [];
  mocks.hoursById = new Map();
  mocks.threshold = 120;
  mocks.policyId = "policy-1";
  mocks.enabledPolicyIds = ["policy-1"];
  mocks.electionEmployerId = "emp-1";
  mocks.breakpoints = [
    { maxHoursWorked: 60, price: 200 },
    { maxHoursWorked: 120, price: 150 },
  ];
  mocks.deleteEntry.mockImplementation(async (id: string) => {
    const idx = mocks.entries.findIndex((e) => e.id === id);
    if (idx >= 0) mocks.entries.splice(idx, 1);
    return idx >= 0;
  });
});

describe("BaoEchpChargePlugin reconciliation against attributed imported bases", () => {
  it("unchanged expected price posts no duplicate charge", async () => {
    // threshold=120, purchased=40 => hoursWorked=80 (< 120 => $150)
    addImportedBase("150.00");
    const res = await plugin.execute(hoursCtx(40), config);
    expect(res.success).toBe(true);
    expect(res.transactions).toHaveLength(0);
    expect(netTotalCents()).toBe(15000);
  });

  it("price change posts only the signed adjustment delta and is idempotent on rerun", async () => {
    addImportedBase("150.00");
    // purchased=80 => hoursWorked=40 (< 60 => $200), delta = +$50.00
    const before = Date.now();
    const res = await plugin.execute(hoursCtx(80), config);
    const after = Date.now();
    expect(res.success).toBe(true);
    expect(res.transactions).toHaveLength(1);
    const adj = res.transactions[0];
    expect(adj.referenceType).toBe("hour_adjustment");
    expect(adj.amount).toBe("50.00");
    expect(adj.transactionDate.getTime()).toBeGreaterThanOrEqual(before);
    expect(adj.transactionDate.getTime()).toBeLessThanOrEqual(after);
    expect(adj.statementYmd).toBe("2026-03-01");
    expect(adj.metadata).toMatchObject({
      adjustmentType: "amount_change",
      originalAmount: "150.00",
      newAmount: "200.00",
      baseSource: "s1-import",
    });

    persistTransactions(res.transactions);
    expect(netTotalCents()).toBe(20000);

    // Rerun at same hours: exact no-op
    const rerun = await plugin.execute(hoursCtx(80), config);
    expect(rerun.success).toBe(true);
    expect(rerun.transactions).toHaveLength(0);
  });

  it("no-longer-qualifying purchase appends a reversing adjustment instead of deleting the imported base", async () => {
    const imported = addImportedBase("150.00");

    // Hours cleared to 0 => no charge applies
    const before = Date.now();
    const res = await plugin.execute(hoursCtx(0), config);
    const after = Date.now();
    expect(res.success).toBe(true);
    expect(mocks.deleteEntry).not.toHaveBeenCalled();
    expect(mocks.entries.some((e) => e.id === imported.id)).toBe(true);
    expect(res.transactions).toHaveLength(1);
    const rev = res.transactions[0];
    expect(rev.referenceType).toBe("hour_adjustment");
    expect(rev.amount).toBe("-150.00");
    expect(rev.transactionDate.getTime()).toBeGreaterThanOrEqual(before);
    expect(rev.transactionDate.getTime()).toBeLessThanOrEqual(after);
    expect(rev.statementYmd).toBe("2026-03-01");
    expect(rev.metadata).toMatchObject({
      adjustmentType: "no_longer_qualifying",
      baseSource: "s1-import",
      importedBaseIds: [imported.id],
      originalAmount: "150.00",
      newAmount: "0.00",
    });

    persistTransactions(res.transactions);
    expect(netTotalCents()).toBe(0);

    // Rerun after reversal: idempotent no-op, still never deletes
    const rerun = await plugin.execute(hoursCtx(0), config);
    expect(rerun.success).toBe(true);
    expect(rerun.transactions).toHaveLength(0);
    expect(mocks.deleteEntry).not.toHaveBeenCalled();

    // The reversing adjustment itself verifies cleanly
    const adjRow = mocks.entries[mocks.entries.length - 1];
    const adjVerify = await plugin.verifyEntry(adjRow, config);
    expect(adjVerify.isValid).toBe(true);
    expect(adjVerify.expectedAmount).toBe("-150.00");
  });

  it("still hard-deletes pure native ECHP entries when no longer qualifying", async () => {
    const before = Date.now();
    const first = await plugin.execute(hoursCtx(40), config);
    const after = Date.now();
    expect(first.transactions).toHaveLength(1);
    expect(first.transactions[0].transactionDate.getTime()).toBeGreaterThanOrEqual(before);
    expect(first.transactions[0].transactionDate.getTime()).toBeLessThanOrEqual(after);
    expect(first.transactions[0].statementYmd).toBe("2026-03-01");
    persistTransactions(first.transactions);
    expect(mocks.entries).toHaveLength(1);

    const removed = await plugin.execute(hoursCtx(0), config);
    expect(removed.success).toBe(true);
    expect(removed.transactions).toHaveLength(0);
    expect(mocks.deleteEntry).toHaveBeenCalledTimes(1);
    expect(mocks.entries).toHaveLength(0);
  });

  it("scopes group lookup to its own plugin, config, EA, and hour/adjustment reference types", async () => {
    // Unrelated entries sharing referenceId + configId (other EA, other plugin, other referenceType)
    mocks.entries.push(
      {
        id: "other-ea",
        chargePlugin: PLUGIN_ID,
        chargePluginKey: "ar-991",
        chargePluginConfigId: CONFIG_ID,
        eaId: `worker:other-worker:${ACCOUNT_ID}`,
        amount: "150.00",
        referenceType: "hour",
        referenceId: HOURS_ID,
        data: { source: "s1-migration", s1LedgerId: 991 },
      } as Ledger,
      {
        id: "other-plugin",
        chargePlugin: "bao-hourly",
        chargePluginKey: "ar-992",
        chargePluginConfigId: CONFIG_ID,
        eaId: EA_ID,
        amount: "150.00",
        referenceType: "hour",
        referenceId: HOURS_ID,
        data: { source: "s1-migration", s1LedgerId: 992 },
      } as Ledger,
      {
        id: "other-reftype",
        chargePlugin: PLUGIN_ID,
        chargePluginKey: "ar-993",
        chargePluginConfigId: CONFIG_ID,
        eaId: EA_ID,
        amount: "150.00",
        referenceType: "payment",
        referenceId: HOURS_ID,
        data: { source: "s1-migration", s1LedgerId: 993 },
      } as Ledger,
    );

    const res = await plugin.execute(hoursCtx(40), config);
    expect(res.success).toBe(true);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].referenceType).toBe("hour");
    expect(res.transactions[0].amount).toBe("150.00");
  });
});

describe("BaoEchpChargePlugin verifyEntry for attributed imported bases", () => {
  it("resolves live hours context and verifies full net total (single base, adjustment, mismatch, and reversal)", async () => {
    mocks.hoursById.set(HOURS_ID, {
      id: HOURS_ID,
      workerId: WORKER_ID,
      employerId: "emp-1",
      year: 2026,
      month: 3,
      day: 1,
      hours: 40, // hoursWorked = 80 => expected $150.00
      employmentStatusId: "status-echp",
      home: true,
    });

    const imported = addImportedBase("150.00");
    const ok = await plugin.verifyEntry(imported, config);
    expect(ok.isValid).toBe(true);
    expect(ok.expectedAmount).toBe("150.00");

    // Price changes to $200.00 (purchased=80 => hoursWorked=40) before adjustment is posted
    mocks.hoursById.set(HOURS_ID, {
      ...mocks.hoursById.get(HOURS_ID),
      hours: 80,
    });
    const mismatch = await plugin.verifyEntry(imported, config);
    expect(mismatch.isValid).toBe(false);
    expect(mismatch.expectedAmount).toBe("200.00");

    // Post +$50.00 adjustment => net total = $200.00 => valid
    const adjRes = await plugin.execute(hoursCtx(80), config);
    persistTransactions(adjRes.transactions);
    const okAfterAdj = await plugin.verifyEntry(imported, config);
    expect(okAfterAdj.isValid).toBe(true);
    expect(okAfterAdj.expectedAmount).toBe("200.00");

    // Hours cleared to 0: before reversal => invalid (net $200.00 != $0.00)
    mocks.hoursById.set(HOURS_ID, {
      ...mocks.hoursById.get(HOURS_ID),
      hours: 0,
    });
    const unreversed = await plugin.verifyEntry(imported, config);
    expect(unreversed.isValid).toBe(false);
    expect(unreversed.expectedAmount).toBe("0.00");

    // Post reversing adjustment (-$200.00) => net $0.00 => valid
    const revRes = await plugin.execute(hoursCtx(0), config);
    persistTransactions(revRes.transactions);
    const reversedOk = await plugin.verifyEntry(imported, config);
    expect(reversedOk.isValid).toBe(true);
    expect(reversedOk.expectedAmount).toBe("0.00");

    // Even if the hours row is subsequently deleted, a $0.00 reversed group verifies valid
    mocks.hoursById.delete(HOURS_ID);
    const deletedRowOk = await plugin.verifyEntry(imported, config);
    expect(deletedRowOk.isValid).toBe(true);
    expect(deletedRowOk.expectedAmount).toBe("0.00");
  });
});
