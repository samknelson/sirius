/**
 * Focused verification tests for S1 ECHP charge attribution:
 *   1. Pure discriminator reader (`readLedgerJsonPlugin`) and attribution rule
 *      (`resolveEchpChargeAttribution`).
 *   2. Real `load-ledger.ts` fresh loads, in-place upgrades from `s1-import`,
 *      fail-closed missing/ambiguous config handling, non-ECHP preservation,
 *      and deletion sweep / per-account verify with coexisting native S2
 *      adjustments.
 *   3. Real `verify-balance-parity.ts` with attributed S1 ECHP rows and native
 *      S2 ECHP adjustments.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { readLedgerJsonPlugin } from "../../scripts/s1-migration/lib/s1-payment-fields";
import {
  S1_IMPORT_PLUGIN,
  S1_ECHP_PLUGIN_TYPE_ID,
  S2_ECHP_CHARGE_PLUGIN_ID,
  S1_ECHP_ATTRIBUTION_RULE,
  isS1OwnedLedgerEntry,
  resolveEchpChargeAttribution,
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
  echpConfig: vi.fn(),
}));

type Row = Record<string, any>;
interface RawRow {
  ledgerId: number;
  participant: number;
  account: number;
  amount: string;
  ts: number;
  reference: number | null;
  json: string | null;
}

let entries: Row[];
let arMap: Map<number, Row>;
let rawRows: RawRow[];
let payperiodMap: Map<number, { s2Id: string; stub: boolean }>;
const originalArgv = process.argv;
const dialect = new PgDialect();
const TS = 1767225600; // 2026-01-01T00:00:00Z
const ECHP_CFG = "echp-cfg-1";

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
      key: null,
      json: r.json,
      contentHash: `raw-${r.ledgerId}-${r.account}-${r.amount}-${r.reference ?? "null"}-${r.json ?? ""}`,
    }));
  },
}));
vi.mock("../../scripts/s1-migration/lib/loader-utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../scripts/s1-migration/lib/loader-utils")>()),
  stagedCountOf: async () => 0,
  pagedStaged: async function* () {},
}));
vi.mock("../../scripts/s1-migration/lib/idmap", () => ({
  ensureIdMap: async () => {},
  getMappings: io.mappings,
  putMappings: io.putMany,
  advanceFingerprints: async (
    _kind: string,
    rows: Array<{ s1Id: number; fingerprint: string | null }>,
    logicVersion: number,
  ) => {
    for (const row of rows) {
      const m = arMap.get(row.s1Id);
      if (m) Object.assign(m, { consumedFingerprint: row.fingerprint, logicVersion });
    }
  },
  deleteMapping: io.deleteMapping,
  remapMapping: vi.fn(),
  clearFingerprints: vi.fn(),
}));
vi.mock("../../scripts/s1-migration/lib/resolvers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../scripts/s1-migration/lib/resolvers")>()),
  ensureLedgerAccounts: async () => ({
    map: new Map([
      [301, "ee"],
      [302, "other"],
    ]),
    failed: new Map(),
  }),
}));
const ROUTING = {
  s1AccountNid: 301,
  eeAccountId: "ee",
  targets: {
    cobra: "cobra",
    domestic_partnership: "dp",
    ee_hours_purchase: "echp",
    ee_contribution: "ee",
  },
};
vi.mock("../../scripts/s1-migration/lib/category-accounts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../scripts/s1-migration/lib/category-accounts")>()),
  preflightCategoryAccounts: async () => ROUTING,
  resolveUniqueEnabledEchpConfig: io.echpConfig,
  resolveUniqueEnabledHourlyConfig: async () => ({ config: null, enabledCount: 0, ambiguous: false }),
  resolveEnabledHourlyConfigs: async () => ({ er: null, hwp: null, byAccount: new Map(), ambiguousAccounts: [], enabledCount: 0 }),
  resolveUniqueEnabledEeContributionConfig: async () => ({ config: null, enabledCount: 0, ambiguous: false }),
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
  publicFinancialInventory: (inventory: Row) => inventory,
}));

const coordinate = (eaId: string) => {
  const [entityType, entityId, accountId] = eaId.split(":");
  return { entityType, entityId, accountId };
};
const accountOf = (row: Row) => coordinate(row.eaId).accountId;
const rawOf = (row: Row) => rawRows.find((r) => `ar-${r.ledgerId}` === row.chargePluginKey);
const s1OwnedEntries = () => entries.filter((e) => isS1OwnedLedgerEntry(e));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
  entries = [];
  arMap = new Map();
  payperiodMap = new Map([[2001, { s2Id: "hours-1", stub: false }]]);
  rawRows = [];

  io.echpConfig.mockResolvedValue({
    config: { configId: ECHP_CFG, accountId: "echp" },
    enabledCount: 1,
    ambiguous: false,
  });
  io.ea.mockImplementation(async (entityType, entityId, accountId) => ({
    id: `${entityType}:${entityId}:${accountId}`,
    entityType,
    entityId,
    accountId,
  }));
  io.createEntry.mockImplementation(async (patch) => {
    const row = { id: `entry-${entries.length + 1}`, ...patch };
    entries.push(row);
    return row;
  });
  io.updateEntry.mockImplementation(async (id, patch) => {
    const row = entries.find((r) => r.id === id)!;
    Object.assign(row, patch);
    return row;
  });
  io.deleteByKey.mockImplementation(async (plugin: string, key: string) => {
    const idx = entries.findIndex(
      (r) => r.chargePlugin === plugin && r.chargePluginKey === key,
    );
    if (idx < 0) return false;
    entries.splice(idx, 1);
    return true;
  });
  io.deleteMapping.mockImplementation(async (_entity: string, s1Id: number) => {
    arMap.delete(s1Id);
  });
  io.putMany.mockImplementation(async (_kind, rows) => {
    for (const row of rows) {
      arMap.set(row.s1Id, {
        s2Id: row.s2Id,
        consumedFingerprint: row.fingerprint,
        logicVersion: 7,
        stub: false,
      });
    }
  });
  io.mappings.mockImplementation(async (kind: string, nids: number[]) => {
    if (kind === "ledger-ar") {
      return new Map([...arMap].filter(([nid]) => nids.includes(nid)));
    }
    if (kind === "ledger-account") {
      return new Map(
        [
          [301, { s2Id: "ee", stub: false }],
          [302, { s2Id: "other", stub: false }],
        ].filter(([nid]) => nids.includes(nid as number)) as Array<[number, Row]>,
      );
    }
    if (kind === "payment" && nids.includes(1001)) {
      return new Map([[1001, { s2Id: "pay-s2", stub: false }]]);
    }
    if (kind === "payperiod") {
      return new Map([...payperiodMap].filter(([nid]) => nids.includes(nid)));
    }
    return new Map();
  });

  io.execute.mockImplementation(async (query: SQL) => {
    const { sql, params } = dialect.sqlToQuery(query);
    const text = sql.replace(/\s+/g, " ").trim();
    let rows: Row[] = [];
    if (text.includes("SELECT id, name FROM ledger_accounts")) {
      rows = ["ee", "cobra", "dp", "echp", "other"].map((id) => ({ id, name: id }));
    } else if (text.includes("FROM ledger_payments p JOIN ledger_ea")) {
      rows = [];
    } else if (text.includes("JOIN s1_staging.records r")) {
      rows = [];
    } else if (text.includes("extract(epoch FROM l.date)::bigint <> r.ledger_ts")) {
      rows = [
        {
          n: s1OwnedEntries().filter((e) => e.date.getTime() / 1000 !== rawOf(e)?.ts).length,
        },
      ];
    } else if (text.includes("AS ar_outside")) {
      rows = [{ ar_outside: "0" }];
    } else if (text.includes("r.ledger_account =") && text.includes("GROUP BY ea.account_id")) {
      const targetS1Account = params.find((p) => typeof p === "number");
      const byAccount = new Map<string, { n: number; cents: number }>();
      for (const e of s1OwnedEntries().filter((row) => rawOf(row)?.account === targetS1Account)) {
        const a = byAccount.get(accountOf(e)) ?? { n: 0, cents: 0 };
        a.n++;
        a.cents += Math.round(Number(e.amount) * 100);
        byAccount.set(accountOf(e), a);
      }
      rows = [...byAccount].map(([account_id, a]) => ({
        account_id,
        n: a.n,
        total: (a.cents / 100).toFixed(2),
      }));
    } else if (text.includes("SELECT entity, s1_id")) {
      rows = [
        { entity: "contact", s1_id: "11", s2_id: "c1" },
        { entity: "worker", s1_id: "101", s2_id: "w1" },
        { entity: "employer", s1_id: "22", s2_id: "e-real" },
      ].filter((row) => params.includes(Number(row.s1_id)));
    } else if (text.includes("jsonb_build_object")) {
      rows = [{ nid: 101, fields: { field_sirius_contact: [{ target_id: 11 }] } }];
    } else if (text.includes('contact_id AS "contactId"')) {
      rows = [{ id: "w1", contactId: "c1" }];
    } else if (text.startsWith("SELECT id FROM employers")) {
      rows = [{ id: "e-real" }];
    } else if (text.startsWith("SELECT id FROM contacts")) {
      rows = [{ id: "c1" }];
    } else if (text.includes("SELECT l.id, charge_plugin_key AS key")) {
      rows = s1OwnedEntries()
        .filter((row) => params.includes(row.chargePluginKey))
        .map((row) => ({
          id: row.id,
          key: row.chargePluginKey,
          charge_plugin: row.chargePlugin,
          charge_plugin_config_id: row.chargePluginConfigId ?? null,
          amount: row.amount,
          memo: row.memo,
          ea_id: row.eaId,
          statement_ymd: row.statementYmd,
          date_epoch: row.date.getTime() / 1000,
          reference_type: row.referenceType,
          reference_id: row.referenceId,
          data: row.data,
          ...{
            entity_type: coordinate(row.eaId).entityType,
            entity_id: coordinate(row.eaId).entityId,
            account_id: accountOf(row),
          },
        }));
    } else if (text.includes("SELECT l.charge_plugin_key AS k, l.amount::text AS amount")) {
      rows = s1OwnedEntries()
        .filter((row) => params.includes(row.chargePluginKey))
        .map((row) => ({
          k: row.chargePluginKey,
          amount: row.amount,
          account_id: accountOf(row),
        }));
    } else if (text.includes("SELECT l.id AS row_id, l.charge_plugin_key AS k")) {
      const lastId = String(params[1]);
      rows = s1OwnedEntries()
        .filter((row) => row.id > lastId)
        .map((row) => ({
          row_id: row.id,
          k: row.chargePluginKey,
          amount: row.amount,
          account_id: accountOf(row),
        }));
    } else if (text.includes("count(*)::int AS n")) {
      const byAccount = new Map<string, Row[]>();
      for (const row of s1OwnedEntries()) {
        byAccount.set(accountOf(row), [...(byAccount.get(accountOf(row)) ?? []), row]);
      }
      rows = [...byAccount].map(([account_id, list]) => ({
        account_id,
        n: list.length,
        total: list.reduce((sum, row) => sum + Number(row.amount), 0).toFixed(2),
      }));
    } else if (text.includes("SELECT id, charge_plugin, charge_plugin_key AS key FROM ledger")) {
      const lastId = String(params[1]);
      rows = s1OwnedEntries()
        .filter((row) => row.id > lastId)
        .map((row) => ({
          id: row.id,
          charge_plugin: row.chargePlugin,
          key: row.chargePluginKey,
        }));
    } else if (text.includes("SELECT ledger_id FROM s1_staging.raw_ledger_ar")) {
      rows = rawRows
        .filter((r) => params.includes(r.ledgerId))
        .map((r) => ({ ledger_id: r.ledgerId }));
    } else if (
      text.includes("reference_type = 's1-unknown'") ||
      text.includes("reference_type = 'hour'")
    ) {
      rows = [];
    } else {
      throw new Error(`Unhandled fixture query: ${text}`);
    }
    return { rows };
  });
});

afterEach(() => {
  process.argv = originalArgv;
  vi.restoreAllMocks();
});

async function runLedgerLoader(args: string[] = []) {
  vi.resetModules();
  vi.mocked(process.exit).mockClear();
  io.result.mockClear();
  io.updateEntry.mockClear();
  io.createEntry.mockClear();
  io.deleteByKey.mockClear();
  process.argv = ["node", "load-ledger.ts", ...args];
  await import("../../scripts/s1-migration/load-ledger");
  await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());
  const result = io.result.mock.calls[0]?.[0];
  if (!result) {
    throw new Error(
      `load-ledger exited without result: ${JSON.stringify(vi.mocked(console.error).mock.calls)}`,
    );
  }
  return result;
}

async function runBalanceParity() {
  vi.resetModules();
  vi.mocked(process.exit).mockClear();
  vi.mocked(console.log).mockClear();
  process.argv = ["node", "verify-balance-parity.ts"];
  await import("../../scripts/s1-migration/verify-balance-parity");
  await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());
  const printed = vi
    .mocked(console.log)
    .mock.calls.map((c) => String(c[0]))
    .find((s) => s.trim().startsWith("{"));
  if (!printed) {
    throw new Error(
      `verify-balance-parity produced no report: ${JSON.stringify(vi.mocked(console.error).mock.calls)}`,
    );
  }
  return JSON.parse(printed);
}

describe("pure S1 ECHP discriminator reader and attribution rule", () => {
  it("extracts strictly non-PII plugin.type_id and plugin.uuid from ledger_json", () => {
    expect(
      readLedgerJsonPlugin(
        JSON.stringify({
          category: "ee_hours_purchase",
          plugin: { type_id: "smf-echp", uuid: "u-123", worker_name: "DO NOT COPY" },
        }),
      ),
    ).toEqual({
      plugin: { typeId: "smf-echp", uuid: "u-123" },
      unparsed: false,
    });
    expect(readLedgerJsonPlugin('{"category":"ee_hours_purchase"}')).toEqual({
      plugin: null,
      unparsed: false,
    });
    expect(readLedgerJsonPlugin("{bad json")).toEqual({
      plugin: null,
      unparsed: true,
    });
    expect(() => readLedgerJsonPlugin("[object Object]")).toThrow(/Staging defect/);
  });

  it("attributes only when all five preconditions hold and fails closed otherwise", () => {
    const base = {
      s1PluginTypeId: S1_ECHP_PLUGIN_TYPE_ID,
      entityType: "worker",
      referenceType: "hour",
      referenceId: "hours-1",
      accountId: "echp",
      echpAccountId: "echp",
      echpConfig: { configId: ECHP_CFG, accountId: "echp" },
    };

    expect(resolveEchpChargeAttribution(base)).toEqual({
      chargePlugin: S2_ECHP_CHARGE_PLUGIN_ID,
      chargePluginConfigId: ECHP_CFG,
      attributed: true,
      reason: "attributed_echp",
    });

    expect(resolveEchpChargeAttribution({ ...base, s1PluginTypeId: "smf-hourly" })).toMatchObject({
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_smf_echp",
    });
    expect(resolveEchpChargeAttribution({ ...base, entityType: "employer" })).toMatchObject({
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_worker_entity",
    });
    expect(resolveEchpChargeAttribution({ ...base, referenceType: "s1-unknown" })).toMatchObject({
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "not_hour_reference",
    });
    expect(resolveEchpChargeAttribution({ ...base, accountId: "ee" })).toMatchObject({
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "account_mismatch",
    });
    expect(resolveEchpChargeAttribution({ ...base, echpConfig: null })).toMatchObject({
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      reason: "no_unique_echp_config",
    });
  });
});

describe("load-ledger ECHP attribution, in-place upgrade, fail-closed, and sweep", () => {
  const echpJson = JSON.stringify({
    category: "ee_hours_purchase",
    plugin: { type_id: "smf-echp", uuid: "s1-echp-uuid-1" },
  });

  it("attributes qualifying ECHP rows on fresh load and keeps non-ECHP rows on s1-import", async () => {
    rawRows = [
      // Qualifying S1 ECHP charge
      { ledgerId: 10, participant: 11, account: 301, amount: "150.00", ts: TS, reference: 2001, json: echpJson },
      // Payment allocation (no ECHP plugin discriminator)
      { ledgerId: 11, participant: 11, account: 301, amount: "-150.00", ts: TS, reference: 1001, json: null },
      // Manual ECHP-category entry without plugin.type_id = smf-echp
      { ledgerId: 12, participant: 11, account: 301, amount: "25.00", ts: TS, reference: 2001, json: '{"category":"ee_hours_purchase"}' },
      // ECHP plugin row whose hours reference is unresolved (s1-unknown)
      { ledgerId: 13, participant: 11, account: 301, amount: "75.00", ts: TS, reference: 9999, json: echpJson },
      // ECHP plugin row billed to an employer (not a worker)
      { ledgerId: 14, participant: 22, account: 301, amount: "50.00", ts: TS, reference: 2001, json: echpJson },
    ];

    const res = await runLedgerLoader();
    expect(res.verify.status).toBe("pass");
    expect(res.detail.echpAttribution).toEqual({
      configResolved: true,
      configAmbiguous: false,
      enabledConfigCount: 1,
      attributed: 1,
      upgradedInPlace: 0,
      unattributedByReason: {
        not_hour_reference: 1,
        not_worker_entity: 1,
      },
    });

    const attributed = entries.find((e) => e.chargePluginKey === "ar-10")!;
    expect(attributed.chargePlugin).toBe(S2_ECHP_CHARGE_PLUGIN_ID);
    expect(attributed.chargePluginConfigId).toBe(ECHP_CFG);
    expect(attributed.referenceType).toBe("hour");
    expect(attributed.referenceId).toBe("hours-1");
    expect(attributed.data).toMatchObject({
      source: "s1-migration",
      s1LedgerId: 10,
      s1ReferenceNid: 2001,
      s1Category: "ee_hours_purchase",
      s1PluginTypeId: "smf-echp",
      s1PluginUuid: "s1-echp-uuid-1",
      s1AttributionRule: S1_ECHP_ATTRIBUTION_RULE,
    });

    for (const key of ["ar-11", "ar-12", "ar-13", "ar-14"]) {
      const row = entries.find((e) => e.chargePluginKey === key)!;
      expect(row.chargePlugin).toBe(S1_IMPORT_PLUGIN);
      expect(row.chargePluginConfigId).toBeNull();
    }
  });

  it("upgrades an already-imported s1-import ECHP row in place without duplicates or UUID/money/date drift", async () => {
    rawRows = [
      { ledgerId: 20, participant: 11, account: 301, amount: "150.00", ts: TS, reference: 2001, json: echpJson },
    ];
    // Pre-existing row imported under old LOGIC_VERSION=6 as s1-import
    entries.push({
      id: "existing-uuid-20",
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginKey: "ar-20",
      chargePluginConfigId: null,
      amount: "150.00",
      eaId: "worker:w1:echp",
      referenceType: "hour",
      referenceId: "hours-1",
      date: new Date(TS * 1000),
      memo: null,
      statementYmd: "2025-12-01",
      data: {
        source: "s1-migration",
        s1LedgerId: 20,
        s1ReferenceNid: 2001,
        s1Json: echpJson,
        s1StatementMonthSource: "ts",
        s1Category: "ee_hours_purchase",
      },
    });
    arMap.set(20, {
      s2Id: "existing-uuid-20",
      consumedFingerprint: `raw-20-301-150.00-2001-${echpJson}`,
      logicVersion: 6,
      stub: false,
    });

    const upgraded = await runLedgerLoader();
    expect(upgraded.verify.status).toBe("pass");
    expect(upgraded.summary.updated).toBe(1);
    expect(upgraded.summary.created).toBe(0);
    expect(upgraded.detail.echpAttribution).toMatchObject({
      attributed: 1,
      upgradedInPlace: 1,
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: "existing-uuid-20",
      chargePlugin: S2_ECHP_CHARGE_PLUGIN_ID,
      chargePluginKey: "ar-20",
      chargePluginConfigId: ECHP_CFG,
      amount: "150.00",
      statementYmd: "2025-12-01",
    });
    expect(entries[0].date.getTime()).toBe(TS * 1000);

    // Subsequent sync is an exact no-op
    const rerun = await runLedgerLoader();
    expect(rerun.summary).toMatchObject({ created: 0, updated: 0, unchanged: 1 });
    expect(io.updateEntry).not.toHaveBeenCalled();
  });

  it("fails closed to s1-import when ECHP config is missing or ambiguous", async () => {
    rawRows = [
      { ledgerId: 30, participant: 11, account: 301, amount: "150.00", ts: TS, reference: 2001, json: echpJson },
    ];

    io.echpConfig.mockResolvedValue({ config: null, enabledCount: 2, ambiguous: true });
    const ambiguous = await runLedgerLoader();
    expect(ambiguous.verify.status).toBe("pass");
    expect(entries[0].chargePlugin).toBe(S1_IMPORT_PLUGIN);
    expect(entries[0].chargePluginConfigId).toBeNull();
    expect(ambiguous.detail.echpAttribution).toMatchObject({
      configResolved: false,
      configAmbiguous: true,
      enabledConfigCount: 2,
      attributed: 0,
      unattributedByReason: { no_unique_echp_config: 1 },
    });

    entries = [];
    arMap.clear();
    io.echpConfig.mockResolvedValue({ config: null, enabledCount: 0, ambiguous: false });
    const missing = await runLedgerLoader();
    expect(missing.verify.status).toBe("pass");
    expect(entries[0].chargePlugin).toBe(S1_IMPORT_PLUGIN);
    expect(entries[0].chargePluginConfigId).toBeNull();
  });

  it("sweeps removed attributed ECHP rows while ignoring native S2 ECHP adjustments, and passes balance parity", async () => {
    rawRows = [
      { ledgerId: 40, participant: 11, account: 301, amount: "150.00", ts: TS, reference: 2001, json: echpJson },
      { ledgerId: 41, participant: 11, account: 301, amount: "-150.00", ts: TS, reference: 1001, json: null },
    ];
    const first = await runLedgerLoader();
    expect(first.verify.status).toBe("pass");

    // Add a native S2 ECHP adjustment alongside the attributed S1 base
    entries.push({
      id: "native-adj-1",
      chargePlugin: S2_ECHP_CHARGE_PLUGIN_ID,
      chargePluginKey: `${ECHP_CFG}:worker:w1:echp:hours-1:adj:123456`,
      chargePluginConfigId: ECHP_CFG,
      amount: "50.00",
      eaId: "worker:w1:echp",
      referenceType: "hour_adjustment",
      referenceId: "hours-1",
      date: new Date(TS * 1000),
      memo: "Native S2 adjustment",
      statementYmd: "2026-01-01",
      data: {
        pluginId: S2_ECHP_CHARGE_PLUGIN_ID,
        pluginConfigId: ECHP_CFG,
        adjustmentType: "amount_change",
        originalAmount: "150.00",
        newAmount: "200.00",
      },
    });

    // Balance parity sees the attributed S1 ECHP row and ignores the native S2 adjustment
    const parity = await runBalanceParity();
    expect(parity.result).toBe("PASS");
    expect(parity.failures).toEqual([]);
    expect(parity.s2ArEntries).toBe(2);
    expect(parity.mismatches).toEqual({});

    // Remove the attributed ECHP row from staging → sweep deletes it using its native chargePlugin,
    // leaving the native S2 adjustment untouched.
    rawRows = [rawRows[1]];
    const swept = await runLedgerLoader();
    expect(swept.verify.status).toBe("pass");
    expect(swept.detail.sweep.deleted).toBe(1);
    expect(io.deleteByKey).toHaveBeenCalledWith(S2_ECHP_CHARGE_PLUGIN_ID, "ar-40");
    expect(io.deleteMapping).toHaveBeenCalledWith("ledger-ar", 40);
    expect(entries.some((e) => e.id === "native-adj-1")).toBe(true);
    expect(entries.some((e) => e.chargePluginKey === "ar-40")).toBe(false);
  });
});
