/**
 * Focused verification tests for S1 Employer Hourly (`bao-hourly`) and
 * Employee Contribution (`sitespecific-bao-ee-contribution`) charge attribution:
 *   1. Pure discriminator readers (`parseS1EeContributionKey`,
 *      `S1UnitConsistencyTracker`) and fail-closed attribution rules
 *      (`resolveHourlyChargeAttribution`, `resolveEeContributionChargeAttribution`).
 *   2. Real `load-ledger.ts` fresh loads, in-place upgrades from `s1-import`,
 *      whole-unit mixed-unit holding (HWP-on-HF hourly, Kaiser↔HealthNet EE),
 *      HWP exclusion, DP/COBRA preservation, subscriber contact cross-check,
 *      and policy-unresolved holding.
 *   3. Real `verify-balance-parity.ts` with attributed S1 hourly & EE rows and
 *      coexisting native S2 adjustments.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import {
  S1_IMPORT_PLUGIN,
  S1_HOURLY_PLUGIN_TYPE_ID,
  S2_HOURLY_CHARGE_PLUGIN_ID,
  S1_HOURLY_ATTRIBUTION_RULE,
  S1_EE_CONTRIB_PLUGIN_TYPE_ID,
  S2_EE_CONTRIB_CHARGE_PLUGIN_ID,
  S1_EE_CONTRIB_ATTRIBUTION_RULE,
  S2_EE_CONTRIB_REFERENCE_TYPE,
  s1BillingUnitKey,
  parseS1EeContributionKey,
  S1UnitConsistencyTracker,
  resolveHourlyChargeAttribution,
  resolveEeContributionChargeAttribution,
} from "../../scripts/s1-migration/lib/s1-charge-attribution";

const io = vi.hoisted(() => ({
  execute: vi.fn(),
  mappings: vi.fn(),
  putMany: vi.fn(),
  deleteMapping: vi.fn(),
  createEntry: vi.fn(),
  updateEntry: vi.fn(),
  deleteByKey: vi.fn(),
  ea: vi.fn(),
  result: vi.fn(),
  hourlyConfig: vi.fn(),
  eeConfig: vi.fn(),
  resolvePolicy: vi.fn(),
}));

type Row = Record<string, any>;
interface RawRow {
  ledgerId: number;
  participant: number;
  account: number;
  amount: string;
  ts: number;
  reference: number | null;
  key: string | null;
  json: string | null;
}

const HF_HOURLY_UUID = "54a9b912-1658-4d97-934a-d31b277f33b5";
const HF_RESTAURANT_UUID = "0f5c5277-1f9c-4d40-8e92-d36c558143a1";
const HWP_UUID = "029b60bf-4725-49f5-98f4-8468caab43f3";
const HWP_CROSS_UUID = "d1a35aeb-027a-4678-838b-b012538af557";
const EE_KAISER_UUID = "13c01f95-6d8c-4262-ab30-a65a2b16bdd9";
const EE_HEALTHNET_UUID = "059a34c0-0421-4efe-9295-e3c64e08ee2a";

const HOURLY_CFG = "hourly-cfg-1";
const EE_CFG = "ee-cfg-1";
const TS = 1767225600; // 2026-01-01T00:00:00Z

let entries: Row[];
let arMap: Map<number, Row>;
let rawRows: RawRow[];
let payperiodMap: Map<number, { s2Id: string; stub: boolean }>;
let workerMap: Map<number, { s2Id: string; stub: boolean }>;
let contactMap: Map<number, { s2Id: string; stub: boolean }>;
let benefitMap: Map<number, { s2Id: string; stub: boolean }>;
let s2Workers: Array<{ id: string; contact_id: string }>;
const originalArgv = process.argv;
const dialect = new PgDialect();

vi.mock("../../scripts/s1-migration/lib/script-bootstrap", () => ({ isImportOnlyCheck: () => false }));
vi.mock("../../../../server/storage/db", () => ({
  db: { execute: io.execute },
  pool: { end: async () => {} },
}));
vi.mock("../../../../server/storage/transaction-context", () => ({
  getClient: () => ({ execute: io.execute }),
  runInTransaction: async (fn: () => unknown) => fn(),
}));
vi.mock("../../../../server/storage/database", () => ({
  storage: {
    ledger: {
      ea: { getOrCreate: io.ea },
      entries: {
        create: io.createEntry,
        update: io.updateEntry,
        deleteByChargePluginKey: io.deleteByKey,
      },
    },
  },
}));
vi.mock("../../../../server/storage/drain-storage-side-effects", () => ({
  drainStorageSideEffects: async () => {},
}));
vi.mock("../../../../server/storage/middleware/logging", () => ({
  setStorageLogSampling: async () => {},
}));
vi.mock("../../../../server/middleware/request-context", () => ({
  withNotificationsSuppressed: async (fn: () => unknown) => fn(),
  withChargePluginsSuppressed: async (fn: () => unknown) => fn(),
}));
vi.mock("../../../../server/services/policy-resolution", () => ({
  createPolicyResolutionCache: () => new Map(),
}));
vi.mock("../../../trust.elections/server/services/policy-resolution", () => ({
  resolveGrantingWorkerPolicyAsOf: io.resolvePolicy,
}));
vi.mock("../../scripts/s1-migration/lib/script-env", () => ({
  getEnvironmentVariable: () => undefined,
}));
vi.mock("../../scripts/s1-migration/lib/migration-lock", () => ({
  acquireMigrationSeedLock: async () => null,
}));
vi.mock("../../scripts/s1-migration/lib/timezone-contract", () => ({
  getTimeZoneEvidence: () => null,
}));
vi.mock("../../scripts/s1-migration/lib/progress", () => ({
  makeProgressLogger: () => ({ phase: () => {}, add: () => {}, stop: () => {} }),
}));
vi.mock("../../scripts/s1-migration/lib/staging", () => ({
  ensureStagingSchema: async () => {},
  ensureRawLedgerTable: async () => {},
  recordRun: async () => 1,
  stagedRawLedgerCount: async () => rawRows.length,
  stagedFieldValues: async () => new Map(),
  pagedRawLedger: async function* () {
    yield rawRows.map((r) => ({
      ledgerId: r.ledgerId,
      participant: r.participant,
      account: r.account,
      status: "Cleared",
      amount: r.amount,
      ts: r.ts,
      reference: r.reference,
      memo: null,
      key: r.key,
      json: r.json,
      contentHash: `raw-${r.ledgerId}-${r.amount}-${r.key ?? ""}-${r.json ?? ""}`,
    }));
  },
}));
vi.mock("../../scripts/s1-migration/lib/idmap", () => ({
  ensureIdMap: async () => {},
  getMappings: io.mappings,
  putMappings: io.putMany,
  deleteMapping: io.deleteMapping,
  remapMapping: async (entity: string, s1Id: number, s2Id: string) => {
    if (entity === "ledger-ar") {
      const m = arMap.get(s1Id);
      if (m) m.s2Id = s2Id;
    }
  },
  advanceFingerprints: async (
    entity: string,
    items: Array<{ s1Id: number; fingerprint: string | null }>,
    v: number,
  ) => {
    if (entity !== "ledger-ar") return;
    for (const item of items) {
      const m = arMap.get(item.s1Id);
      if (m) {
        m.fingerprint = item.fingerprint;
        m.logicVersion = v;
      }
    }
  },
  clearFingerprints: async () => {},
}));
vi.mock("../../scripts/s1-migration/lib/financial-identity", () => ({
  loadFinancialSourceIndex: async () => ({ byContact: new Map(), byWorker: new Map() }),
}));
vi.mock("../../scripts/s1-migration/lib/resolvers", () => ({
  ensureLedgerAccounts: async () => ({
    map: new Map([
      [2457512, "acct-er"],
      [2457513, "acct-ee"],
      [17602972, "acct-hwp"],
    ]),
    failed: new Map(),
    stagedAccounts: 3,
    viaIdMap: 3,
    adoptedByName: 0,
    created: 0,
  }),
  buildEntityResolver: async () => (nid: number) => {
    if (nid === 200) return { entityType: "employer", entityId: "emp-1" };
    if (nid === 10) return { entityType: "worker", entityId: "w-1" };
    if (nid === 20) return { entityType: "worker", entityId: "w-2" };
    return null;
  },
  laStatementYmd: () => "2026-01-01",
}));

const ROUTING = {
  s1AccountNid: 2457513,
  eeAccountId: "acct-ee",
  targets: {
    cobra: "acct-cobra",
    domestic_partnership: "acct-dp",
    ee_hours_purchase: "acct-echp",
    ee_contribution: "acct-ee",
  },
};

vi.mock("../../scripts/s1-migration/lib/category-accounts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../scripts/s1-migration/lib/category-accounts")>()),
  preflightCategoryAccounts: async () => ROUTING,
  resolveUniqueEnabledEchpConfig: async () => ({
    config: { configId: "echp-cfg-1", accountId: "acct-echp" },
    enabledCount: 1,
    ambiguous: false,
  }),
  resolveUniqueEnabledHourlyConfig: io.hourlyConfig,
  resolveEnabledHourlyConfigs: async () => {
    const erRes = await io.hourlyConfig();
    const er = erRes.config
      ? { ...erRes.config, name: "BAO Hourly", siriusId: "s1-migration.bao-hourly", accountName: "Employer Contributions", settings: {} }
      : null;
    const byAccount = new Map();
    if (er) byAccount.set(er.accountId, er);
    return {
      er,
      hwp: null,
      byAccount,
      ambiguousAccounts: erRes.ambiguous ? ["acct-er"] : [],
      enabledCount: erRes.enabledCount,
    };
  },
  resolveUniqueEnabledEeContributionConfig: io.eeConfig,
}));
vi.mock("../../scripts/s1-migration/lib/sync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../scripts/s1-migration/lib/sync")>()),
  emitLoaderResult: io.result,
}));
vi.mock("../../scripts/s1-migration/lib/financial-link-inventory", () => ({
  inventoryFinancialLinks: async () => ({
    checkpoint: "x",
    evidenceHash: "a".repeat(64),
    blocked: 0,
    mismatched: 0,
    counts: {},
    rebinds: [],
  }),
  publicFinancialInventory: (inv: Row) => inv,
}));

const parseEa = (eaId: string) => {
  const [entityType, entityId, accountId] = eaId.split(":");
  return { entityType, entityId, accountId };
};

const isS1OwnedRow = (e: Row) =>
  e.chargePlugin === S1_IMPORT_PLUGIN ||
  (e.data?.source === "s1-migration" && e.data?.s1LedgerId != null);

function installDbMocks() {
  io.ea.mockImplementation(async (entityType: string, entityId: string, accountId: string) => ({
    id: `${entityType}:${entityId}:${accountId}`,
    entityType,
    entityId,
    accountId,
  }));
  io.createEntry.mockImplementation(async (v: Row) => {
    const row = { id: `led-${entries.length + 1}`, ...v };
    entries.push(row);
    return row;
  });
  io.updateEntry.mockImplementation(async (id: string, v: Row) => {
    const row = entries.find((e) => e.id === id);
    if (!row) return undefined;
    Object.assign(row, v);
    return row;
  });
  io.deleteByKey.mockImplementation(async (chargePlugin: string, key: string) => {
    const before = entries.length;
    entries = entries.filter(
      (e) => !(e.chargePlugin === chargePlugin && e.chargePluginKey === key),
    );
    return entries.length < before;
  });
  io.mappings.mockImplementation(async (entity: string, ids: number[]) => {
    if (entity === "ledger-ar") {
      return new Map(ids.flatMap((id) => (arMap.has(id) ? [[id, arMap.get(id)!]] : [])));
    }
    if (entity === "payperiod") {
      return new Map(ids.flatMap((id) => (payperiodMap.has(id) ? [[id, payperiodMap.get(id)!]] : [])));
    }
    if (entity === "worker") {
      return new Map(ids.flatMap((id) => (workerMap.has(id) ? [[id, workerMap.get(id)!]] : [])));
    }
    if (entity === "contact") {
      return new Map(ids.flatMap((id) => (contactMap.has(id) ? [[id, contactMap.get(id)!]] : [])));
    }
    if (entity === "benefit") {
      return new Map(ids.flatMap((id) => (benefitMap.has(id) ? [[id, benefitMap.get(id)!]] : [])));
    }
    return new Map();
  });
  io.putMany.mockImplementation(
    async (
      entity: string,
      rows: Array<{ s1Id: number; s2Id: string; fingerprint: string | null }>,
      opts: { logicVersion?: number },
    ) => {
      if (entity !== "ledger-ar") return;
      for (const r of rows) {
        arMap.set(r.s1Id, {
          s2Id: r.s2Id,
          stub: false,
          fingerprint: r.fingerprint,
          logicVersion: opts.logicVersion ?? 0,
        });
      }
    },
  );
  io.deleteMapping.mockImplementation(async (entity: string, id: number) => {
    if (entity === "ledger-ar") arMap.delete(id);
  });

  io.execute.mockImplementation(async (query: SQL) => {
    const { sql: text, params } = dialect.sqlToQuery(query);
    if (/SELECT id, contact_id FROM workers/i.test(text)) {
      return { rows: s2Workers.filter((w) => params.includes(w.id)) };
    }
    if (/FROM ledger l LEFT JOIN ledger_ea/i.test(text)) {
      const keys = params.filter((p) => typeof p === "string" && p.startsWith("ar-"));
      return {
        rows: entries
          .filter((e) => isS1OwnedRow(e) && keys.includes(e.chargePluginKey))
          .map((e) => {
            const c = parseEa(e.eaId);
            return {
              id: e.id,
              key: e.chargePluginKey,
              charge_plugin: e.chargePlugin,
              charge_plugin_config_id: e.chargePluginConfigId ?? null,
              amount: e.amount,
              memo: e.memo ?? null,
              ea_id: e.eaId,
              statement_ymd: e.statementYmd ?? null,
              date_epoch: e.date ? Math.trunc(new Date(e.date).getTime() / 1000) : null,
              reference_type: e.referenceType ?? null,
              reference_id: e.referenceId ?? null,
              data: e.data,
              entity_type: c.entityType,
              entity_id: c.entityId,
              account_id: c.accountId,
            };
          }),
      };
    }
    if (/SELECT id, charge_plugin, charge_plugin_key AS key FROM ledger/i.test(text)) {
      const after = String(params[params.length - 1] ?? "");
      return {
        rows: entries
          .filter((e) => isS1OwnedRow(e) && e.id > after)
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((e) => ({
            id: e.id,
            charge_plugin: e.chargePlugin,
            key: e.chargePluginKey,
          })),
      };
    }
    if (/SELECT ledger_id FROM s1_staging\.raw_ledger_ar/i.test(text)) {
      const ids = params.map(Number);
      return {
        rows: rawRows
          .filter((r) => ids.includes(r.ledgerId))
          .map((r) => ({ ledger_id: r.ledgerId })),
      };
    }
    if (/GROUP BY ea\.account_id/i.test(text) && !/raw_ledger_ar/i.test(text)) {
      const sums = new Map<string, { n: number; cents: number }>();
      for (const e of entries.filter(isS1OwnedRow)) {
        const accountId = parseEa(e.eaId).accountId;
        const agg = sums.get(accountId) ?? { n: 0, cents: 0 };
        agg.n++;
        agg.cents += Math.round(Number(e.amount) * 100);
        sums.set(accountId, agg);
      }
      return {
        rows: [...sums].map(([account_id, v]) => ({
          account_id,
          n: v.n,
          total: (v.cents / 100).toFixed(2),
        })),
      };
    }
    if (/GROUP BY ea\.account_id/i.test(text) && /raw_ledger_ar/i.test(text)) {
      const s1Acct = Number(params[params.length - 1]);
      const rawById = new Map(rawRows.map((r) => [r.ledgerId, r]));
      const sums = new Map<string, { n: number; cents: number }>();
      for (const e of entries.filter(isS1OwnedRow)) {
        const id = Number(String(e.chargePluginKey ?? "").slice(3));
        if (rawById.get(id)?.account !== s1Acct) continue;
        const accountId = parseEa(e.eaId).accountId;
        const agg = sums.get(accountId) ?? { n: 0, cents: 0 };
        agg.n++;
        agg.cents += Math.round(Number(e.amount) * 100);
        sums.set(accountId, agg);
      }
      return {
        rows: [...sums].map(([account_id, v]) => ({
          account_id,
          n: v.n,
          total: (v.cents / 100).toFixed(2),
        })),
      };
    }
    if (/SELECT count\(\*\)::int AS n/i.test(text)) {
      return { rows: [{ n: 0 }] };
    }
    return { rows: [] };
  });
}

async function runLedgerLoader(args: string[] = []): Promise<Row> {
  io.result.mockReset();
  vi.resetModules();
  process.argv = ["node", "load-ledger.ts", ...args];
  const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
  exitSpy.mockClear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  errSpy.mockClear();
  await import("../../scripts/s1-migration/load-ledger");
  await vi.waitFor(() => expect(exitSpy).toHaveBeenCalled());
  const result = io.result.mock.calls[0]?.[0];
  if (!result) {
    throw new Error(
      `load-ledger exited without result: ${JSON.stringify(errSpy.mock.calls)}`,
    );
  }
  return result;
}

describe("pure S1 hourly and EE contribution discriminators & whole-unit rules", () => {
  it("parses S1 monthly_benefit keys strictly and fails closed on invalid shapes", () => {
    expect(parseS1EeContributionKey("12345|2025-09")).toEqual({
      workerNid: 12345,
      billingMonth: "2025-09",
      year: 2025,
      month: 9,
    });
    expect(parseS1EeContributionKey("0|2025-09")).toBeNull();
    expect(parseS1EeContributionKey("12345|2025-13")).toBeNull();
    expect(parseS1EeContributionKey("12345")).toBeNull();
    expect(parseS1EeContributionKey(null)).toBeNull();
  });

  it("detects mixed S1 units across cross-plugin hourly and Kaiser↔HealthNet EE rows", () => {
    const tracker = new S1UnitConsistencyTracker();
    // Uniform Employer Contributions hourly unit (base + correction)
    tracker.observe({
      status: "Cleared",
      participant: 200,
      account: 2457512,
      key: "5001",
      reference: 5001,
      amount: "100.00",
      ts: TS,
      json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HF_HOURLY_UUID } }),
    });
    tracker.observe({
      status: "Cleared",
      participant: 200,
      account: 2457512,
      key: "5001",
      reference: 5001,
      amount: "-10.00",
      ts: TS,
      json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HF_HOURLY_UUID } }),
    });

    // Cross-plugin hourly unit: 0f5c5277 billed, HWP d1a35aeb corrected on 2457512
    tracker.observe({
      status: "Cleared",
      participant: 200,
      account: 2457512,
      key: "5002",
      reference: 5002,
      amount: "200.00",
      ts: TS,
      json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HF_RESTAURANT_UUID } }),
    });
    tracker.observe({
      status: "Cleared",
      participant: 200,
      account: 2457512,
      key: "5002",
      reference: 5002,
      amount: "-200.00",
      ts: TS,
      json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HWP_CROSS_UUID } }),
    });

    // Cross-benefit EE contribution unit: Kaiser + HealthNet on same worker|YYYY-MM
    tracker.observe({
      status: "Cleared",
      participant: 10,
      account: 2457513,
      key: "100|2025-10",
      reference: 8868663,
      amount: "50.00",
      ts: TS,
      json: JSON.stringify({
        category: "ee_contribution",
        plugin: { type_id: "monthly_benefit", uuid: EE_KAISER_UUID },
      }),
    });
    tracker.observe({
      status: "Cleared",
      participant: 10,
      account: 2457513,
      key: "100|2025-10",
      reference: 8868663,
      amount: "-25.00",
      ts: TS,
      json: JSON.stringify({
        category: "ee_contribution",
        plugin: { type_id: "monthly_benefit", uuid: EE_HEALTHNET_UUID },
      }),
    });

    const mixed = tracker.finalizeMixedUnits();
    expect(mixed.has(s1BillingUnitKey(200, 2457512, "5001")!)).toBe(false);
    expect(mixed.has(s1BillingUnitKey(200, 2457512, "5002")!)).toBe(true);
    expect(mixed.has(s1BillingUnitKey(10, 2457513, "100|2025-10")!)).toBe(true);
  });

  it("enforces every fail-closed precondition for Employer Hourly attribution", () => {
    const base = {
      s1PluginTypeId: S1_HOURLY_PLUGIN_TYPE_ID,
      s1PluginUuid: HF_HOURLY_UUID,
      unitKey: "200|2457512|5001",
      isMixedUnit: false,
      entityType: "employer",
      referenceType: "hour",
      referenceId: "hrs-1",
      accountId: "acct-er",
      hourlyConfig: { configId: HOURLY_CFG, accountId: "acct-er" },
    };
    expect(resolveHourlyChargeAttribution(base)).toEqual({
      chargePlugin: S2_HOURLY_CHARGE_PLUGIN_ID,
      chargePluginConfigId: HOURLY_CFG,
      attributed: true,
      reason: "attributed_hourly",
      hourlyFamily: "er",
    });
    expect(
      resolveHourlyChargeAttribution({ ...base, s1PluginUuid: HWP_UUID }),
    ).toMatchObject({ chargePlugin: S1_IMPORT_PLUGIN, attributed: false, reason: "no_unique_hourly_config" });
    expect(
      resolveHourlyChargeAttribution({ ...base, s1PluginUuid: "unknown-uuid-not-allowlisted" }),
    ).toMatchObject({ chargePlugin: S1_IMPORT_PLUGIN, attributed: false, reason: "uuid_not_allowlisted" });
    expect(
      resolveHourlyChargeAttribution({ ...base, isMixedUnit: true }),
    ).toMatchObject({ chargePlugin: S1_IMPORT_PLUGIN, attributed: false, reason: "mixed_s1_unit" });
    expect(
      resolveHourlyChargeAttribution({ ...base, accountId: "acct-hwp" }),
    ).toMatchObject({ chargePlugin: S1_IMPORT_PLUGIN, attributed: false, reason: "account_mismatch" });
    expect(
      resolveHourlyChargeAttribution({ ...base, hourlyConfig: null }),
    ).toMatchObject({ chargePlugin: S1_IMPORT_PLUGIN, attributed: false, reason: "no_unique_hourly_config" });
  });

  it("enforces every fail-closed precondition for Employee Contribution attribution", () => {
    const base = {
      s1PluginTypeId: S1_EE_CONTRIB_PLUGIN_TYPE_ID,
      s1PluginUuid: EE_KAISER_UUID,
      unitKey: "10|2457513|100|2025-09",
      isMixedUnit: false,
      parsedKey: parseS1EeContributionKey("100|2025-09"),
      entityType: "worker",
      entityId: "w-1",
      accountId: "acct-ee",
      eeContributionAccountId: "acct-ee",
      eeContributionConfig: { configId: EE_CFG, accountId: "acct-ee" },
      subscriberWorkerId: "w-1",
      subscriberContactId: "c-1",
      participantContactId: "c-1",
      benefitId: "ben-kaiser",
      policyId: "pol-1",
      policyStatus: "resolved" as const,
      amount: "50.00",
    };
    expect(resolveEeContributionChargeAttribution(base)).toEqual({
      chargePlugin: S2_EE_CONTRIB_CHARGE_PLUGIN_ID,
      chargePluginConfigId: EE_CFG,
      attributed: true,
      reason: "attributed_ee_contribution",
      referenceType: S2_EE_CONTRIB_REFERENCE_TYPE,
      referenceId: "w-1:ben-kaiser:2025:9:pol-1",
      metadata: {
        subscriberWorkerId: "w-1",
        policyId: "pol-1",
        benefitId: "ben-kaiser",
        billingMonth: "2025-09",
        rate: "50.00",
        policySource: "s1-migration",
      },
    });
    expect(
      resolveEeContributionChargeAttribution({ ...base, isMixedUnit: true }),
    ).toMatchObject({ attributed: false, reason: "mixed_s1_unit" });
    expect(
      resolveEeContributionChargeAttribution({ ...base, participantContactId: "c-other" }),
    ).toMatchObject({ attributed: false, reason: "subscriber_contact_mismatch" });
    expect(
      resolveEeContributionChargeAttribution({ ...base, policyStatus: "ambiguous", policyId: null }),
    ).toMatchObject({ attributed: false, reason: "policy_ambiguous" });
    expect(
      resolveEeContributionChargeAttribution({ ...base, policyStatus: "none", policyId: null }),
    ).toMatchObject({ attributed: false, reason: "policy_unresolved" });
  });
});

describe("load-ledger Employer Hourly & Employee Contribution attribution", () => {
  beforeEach(() => {
    entries = [];
    arMap = new Map();
    rawRows = [];
    payperiodMap = new Map([
      [5001, { s2Id: "hrs-1", stub: false }],
      [5002, { s2Id: "hrs-2", stub: false }],
      [5003, { s2Id: "hrs-3", stub: false }],
    ]);
    workerMap = new Map([
      [100, { s2Id: "w-1", stub: false }],
      [200, { s2Id: "w-2", stub: false }],
    ]);
    contactMap = new Map([
      [10, { s2Id: "c-1", stub: false }],
      [20, { s2Id: "c-2", stub: false }],
    ]);
    benefitMap = new Map([
      [2457502, { s2Id: "ben-kaiser", stub: false }],
      [2457510, { s2Id: "ben-healthnet", stub: false }],
    ]);
    s2Workers = [
      { id: "w-1", contact_id: "c-1" },
      { id: "w-2", contact_id: "c-2" },
    ];
    io.hourlyConfig.mockResolvedValue({
      config: { configId: HOURLY_CFG, accountId: "acct-er" },
      enabledCount: 1,
      ambiguous: false,
    });
    io.eeConfig.mockResolvedValue({
      config: { configId: EE_CFG, accountId: "acct-ee" },
      enabledCount: 1,
      ambiguous: false,
    });
    io.resolvePolicy.mockImplementation(async (_storage: unknown, workerId: string) => {
      if (workerId === "w-1") {
        return { policy: { id: "pol-1" }, resolutionStatus: "resolved", policySource: "election" };
      }
      return { policy: null, resolutionStatus: "none", policySource: "none" };
    });
    installDbMocks();
  });

  afterEach(() => {
    process.argv = originalArgv;
    vi.restoreAllMocks();
  });

  it("attributes qualifying hourly & EE rows, holds mixed/HWP/DP/COBRA/unresolved rows on s1-import", async () => {
    rawRows = [
      // 1. Qualifying Employer Contributions hourly row
      {
        ledgerId: 101,
        participant: 200,
        account: 2457512,
        amount: "400.00",
        ts: TS,
        reference: 5001,
        key: "5001",
        json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HF_HOURLY_UUID } }),
      },
      // 2. HWP hourly row on 17602972 → stays s1-import (uuid_not_allowlisted)
      {
        ledgerId: 102,
        participant: 200,
        account: 17602972,
        amount: "75.00",
        ts: TS,
        reference: 5003,
        key: "5003",
        json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HWP_UUID } }),
      },
      // 3 & 4. Mixed hourly unit on 2457512 (0f5c5277 + d1a35aeb) → WHOLE unit stays s1-import
      {
        ledgerId: 103,
        participant: 200,
        account: 2457512,
        amount: "200.00",
        ts: TS,
        reference: 5002,
        key: "5002",
        json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HF_RESTAURANT_UUID } }),
      },
      {
        ledgerId: 104,
        participant: 200,
        account: 2457512,
        amount: "-200.00",
        ts: TS,
        reference: 5002,
        key: "5002",
        json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HWP_CROSS_UUID } }),
      },
      // 5. Qualifying Kaiser EE contribution row
      {
        ledgerId: 105,
        participant: 10,
        account: 2457513,
        amount: "50.00",
        ts: TS,
        reference: 8868663,
        key: "100|2025-09",
        json: JSON.stringify({
          category: "ee_contribution",
          plugin: { type_id: "monthly_benefit", uuid: EE_KAISER_UUID },
        }),
      },
      // 6 & 7. Mixed Kaiser↔HealthNet EE unit → WHOLE unit stays s1-import
      {
        ledgerId: 106,
        participant: 10,
        account: 2457513,
        amount: "50.00",
        ts: TS,
        reference: 8868663,
        key: "100|2025-10",
        json: JSON.stringify({
          category: "ee_contribution",
          plugin: { type_id: "monthly_benefit", uuid: EE_KAISER_UUID },
        }),
      },
      {
        ledgerId: 107,
        participant: 10,
        account: 2457513,
        amount: "-25.00",
        ts: TS,
        reference: 8868663,
        key: "100|2025-10",
        json: JSON.stringify({
          category: "ee_contribution",
          plugin: { type_id: "monthly_benefit", uuid: EE_HEALTHNET_UUID },
        }),
      },
      // 8. Policy-unresolved EE row (w-2) → stays s1-import
      {
        ledgerId: 108,
        participant: 20,
        account: 2457513,
        amount: "25.00",
        ts: TS,
        reference: 8868663,
        key: "200|2025-09",
        json: JSON.stringify({
          category: "ee_contribution",
          plugin: { type_id: "monthly_benefit", uuid: EE_HEALTHNET_UUID },
        }),
      },
      // 9. Manual DP payment-node row (no plugin) → stays s1-import on DP account
      {
        ledgerId: 109,
        participant: 10,
        account: 2457513,
        amount: "360.00",
        ts: TS,
        reference: null,
        key: null,
        json: JSON.stringify({ category: "domestic_partnership" }),
      },
    ];

    const result = await runLedgerLoader();
    expect(result.verify.status).toBe("pass");
    expect(result.rejectGate.status).toBe("pass");

    const byKey = new Map(entries.map((e) => [e.chargePluginKey, e]));

    // Hourly attributed
    expect(byKey.get("ar-101")).toMatchObject({
      chargePlugin: S2_HOURLY_CHARGE_PLUGIN_ID,
      chargePluginConfigId: HOURLY_CFG,
      referenceType: "hour",
      referenceId: "hrs-1",
      data: expect.objectContaining({
        source: "s1-migration",
        s1LedgerId: 101,
        s1PluginTypeId: "hourly",
        s1PluginUuid: HF_HOURLY_UUID,
        s1AttributionRule: S1_HOURLY_ATTRIBUTION_RULE,
      }),
    });

    // HWP & mixed hourly unit stay s1-import
    expect(byKey.get("ar-102")?.chargePlugin).toBe(S1_IMPORT_PLUGIN);
    expect(byKey.get("ar-103")?.chargePlugin).toBe(S1_IMPORT_PLUGIN);
    expect(byKey.get("ar-104")?.chargePlugin).toBe(S1_IMPORT_PLUGIN);

    // EE contribution attributed with native referenceType/Id & parseMetadata fields
    expect(byKey.get("ar-105")).toMatchObject({
      chargePlugin: S2_EE_CONTRIB_CHARGE_PLUGIN_ID,
      chargePluginConfigId: EE_CFG,
      referenceType: S2_EE_CONTRIB_REFERENCE_TYPE,
      referenceId: "w-1:ben-kaiser:2025:9:pol-1",
      data: expect.objectContaining({
        source: "s1-migration",
        s1LedgerId: 105,
        s1PluginTypeId: "monthly_benefit",
        s1PluginUuid: EE_KAISER_UUID,
        s1AttributionRule: S1_EE_CONTRIB_ATTRIBUTION_RULE,
        subscriberWorkerId: "w-1",
        policyId: "pol-1",
        benefitId: "ben-kaiser",
        billingMonth: "2025-09",
        rate: "50.00",
        policySource: "s1-migration",
      }),
    });

    // Mixed EE unit, unresolved policy, and manual DP stay s1-import
    expect(byKey.get("ar-106")?.chargePlugin).toBe(S1_IMPORT_PLUGIN);
    expect(byKey.get("ar-107")?.chargePlugin).toBe(S1_IMPORT_PLUGIN);
    expect(byKey.get("ar-108")?.chargePlugin).toBe(S1_IMPORT_PLUGIN);
    expect(byKey.get("ar-109")?.chargePlugin).toBe(S1_IMPORT_PLUGIN);

    // Aggregate reporting (no IDs/PII)
    expect(result.detail.hourlyAttribution).toEqual({
      configResolved: true,
      hwpConfigResolved: false,
      configAmbiguous: false,
      ambiguousAccounts: [],
      enabledConfigCount: 1,
      attributed: 1,
      erAttributed: 1,
      hwpAttributed: 0,
      upgradedInPlace: 0,
      unattributedByReason: { mixed_s1_unit: 2, no_unique_hourly_config: 1 },
      unitsAttributed: 1,
      unitsHeldMixed: 1,
    });
    expect(result.detail.eeContributionAttribution).toEqual({
      configResolved: true,
      configAmbiguous: false,
      enabledConfigCount: 1,
      attributed: 1,
      upgradedInPlace: 0,
      unattributedByReason: { mixed_s1_unit: 2, policy_unresolved: 1 },
      unitsAttributed: 1,
      unitsHeldMixed: 1,
    });
  });

  it("upgrades existing s1-import hourly & EE rows in place preserving UUIDs and ignores native adjustments during sweep", async () => {
    rawRows = [
      {
        ledgerId: 201,
        participant: 200,
        account: 2457512,
        amount: "400.00",
        ts: TS,
        reference: 5001,
        key: "5001",
        json: JSON.stringify({ plugin: { type_id: "hourly", uuid: HF_HOURLY_UUID } }),
      },
      {
        ledgerId: 202,
        participant: 10,
        account: 2457513,
        amount: "50.00",
        ts: TS,
        reference: 8868663,
        key: "100|2025-09",
        json: JSON.stringify({
          category: "ee_contribution",
          plugin: { type_id: "monthly_benefit", uuid: EE_KAISER_UUID },
        }),
      },
    ];

    // Seed pre-existing s1-import rows at old LOGIC_VERSION=7
    entries = [
      {
        id: "uuid-hourly-201",
        chargePlugin: S1_IMPORT_PLUGIN,
        chargePluginKey: "ar-201",
        chargePluginConfigId: null,
        amount: "400.00",
        eaId: "employer:emp-1:acct-er",
        referenceType: "hour",
        referenceId: "hrs-1",
        date: new Date(TS * 1000),
        memo: null,
        statementYmd: "2026-01-01",
        data: { source: "s1-migration", s1LedgerId: 201, s1Key: "5001", s1ReferenceNid: 5001 },
      },
      {
        id: "uuid-ee-202",
        chargePlugin: S1_IMPORT_PLUGIN,
        chargePluginKey: "ar-202",
        chargePluginConfigId: null,
        amount: "50.00",
        eaId: "worker:w-1:acct-ee",
        referenceType: "s1-unknown",
        referenceId: "8868663",
        date: new Date(TS * 1000),
        memo: null,
        statementYmd: "2026-01-01",
        data: { source: "s1-migration", s1LedgerId: 202, s1Key: "100|2025-09", s1ReferenceNid: 8868663 },
      },
      // Native S2 EE contribution adjustment — must NEVER be touched or swept
      {
        id: "uuid-native-adj",
        chargePlugin: S2_EE_CONTRIB_CHARGE_PLUGIN_ID,
        chargePluginKey: `${EE_CFG}:w-1:pol-1:ben-kaiser:2025:9:worker:w-1:acct-ee:adjustment:1`,
        chargePluginConfigId: EE_CFG,
        amount: "10.00",
        eaId: "worker:w-1:acct-ee",
        referenceType: "bao_ee_contribution_adjustment",
        referenceId: "w-1:ben-kaiser:2025:9:pol-1",
        date: new Date(TS * 1000),
        memo: "Native rate adjustment",
        statementYmd: "2025-09-01",
        data: { pluginId: S2_EE_CONTRIB_CHARGE_PLUGIN_ID, subscriberWorkerId: "w-1", policyId: "pol-1" },
      },
    ];
    arMap.set(201, { s2Id: "uuid-hourly-201", stub: false, fingerprint: "old", logicVersion: 7 });
    arMap.set(202, { s2Id: "uuid-ee-202", stub: false, fingerprint: "old", logicVersion: 7 });

    const upgraded = await runLedgerLoader();
    expect(upgraded.verify.status).toBe("pass");
    expect(upgraded.detail.hourlyAttribution.upgradedInPlace).toBe(1);
    expect(upgraded.detail.eeContributionAttribution.upgradedInPlace).toBe(1);
    expect(entries.find((e) => e.id === "uuid-hourly-201")?.chargePlugin).toBe(S2_HOURLY_CHARGE_PLUGIN_ID);
    expect(entries.find((e) => e.id === "uuid-ee-202")?.chargePlugin).toBe(S2_EE_CONTRIB_CHARGE_PLUGIN_ID);
    expect(entries.find((e) => e.id === "uuid-native-adj")).toBeDefined();

    // Remove ar-202 from S1 staging → swept cleanly, native adjustment untouched!
    rawRows = rawRows.filter((r) => r.ledgerId !== 202);
    const swept = await runLedgerLoader();
    expect(swept.verify.status).toBe("pass");
    expect(entries.find((e) => e.id === "uuid-ee-202")).toBeUndefined();
    expect(entries.find((e) => e.id === "uuid-native-adj")).toBeDefined();
  });
});
