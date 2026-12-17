/**
 * Spec tests 5–10 (S1 statement month & category through the daily sync):
 * runs the REAL T19/T18 loader modules; only IO is replaced by an in-memory
 * model of staging, id_map and the S2 ledger.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const io = vi.hoisted(() => ({
  execute: vi.fn(), mappings: vi.fn(), put: vi.fn(), putMany: vi.fn(),
  createPayment: vi.fn(), updatePayment: vi.fn(), createEntry: vi.fn(), updateEntry: vi.fn(),
  ea: vi.fn(), result: vi.fn(),
}));
type Row = Record<string, any>;
interface RawRow { ledgerId: number; account: number; amount: string; ts: number; reference: number | null; json: string | null }

let payments: Row[], entries: Row[];
let maps: Record<"payment" | "ledger-ar", Map<number, Row>>;
let stream: "payment" | "ar";
let paymentFields: Record<string, unknown>;
let rawRows: RawRow[];
let paymentAccountNid: number;
let payerNid: number;
let linkedParticipant: number | null | undefined;
const originalArgv = process.argv;
const dialect = new PgDialect();
const MONTH = "field_sirius_statement_month";
const DEFER = "field_sirius_statement_defer";
const CATEGORY = "field_sirius_payment_category";
const TS = 1767225600; // 2026-01-01T00:00:00Z

vi.mock("../../scripts/s1-migration/lib/script-bootstrap", () => ({ isImportOnlyCheck: () => false }));
vi.mock("../../../../server/storage/db", () => ({ db: { execute: io.execute }, pool: { end: async () => {} } }));
vi.mock("../../../../server/storage/transaction-context", () => ({
  getClient: () => ({ execute: io.execute }), runInTransaction: async (fn: () => unknown) => fn(),
}));
vi.mock("../../server/plugins/system/oneoff/plugins/s1-migration/payments", () => ({
  s1Payments: { createForMigration: io.createPayment, updateForMigration: io.updatePayment },
}));
vi.mock("../../../../server/storage/database", () => ({
  storage: { ledger: {
    ea: { getOrCreate: io.ea },
    payments: { getByIds: async (ids: string[]) => payments.filter(row => ids.includes(row.id)) },
    entries: { create: io.createEntry, update: io.updateEntry },
  } },
}));
vi.mock("../../../../server/storage/drain-storage-side-effects", () => ({ drainStorageSideEffects: async () => {} }));
vi.mock("../../../../server/storage/middleware/logging", () => ({ setStorageLogSampling: async () => {} }));
vi.mock("../../../../server/middleware/request-context", () => ({
  withNotificationsSuppressed: async (fn: () => unknown) => fn(),
  withChargePluginsSuppressed: async (fn: () => unknown) => fn(),
}));
vi.mock("../../scripts/s1-migration/lib/script-env", () => ({ getEnvironmentVariable: () => undefined }));
vi.mock("../../scripts/s1-migration/lib/migration-lock", () => ({ acquireMigrationSeedLock: async () => null }));
vi.mock("../../scripts/s1-migration/lib/timezone-contract", () => ({ getTimeZoneEvidence: () => null }));
vi.mock("../../scripts/s1-migration/lib/progress", () => ({
  makeProgressLogger: () => ({ phase: () => {}, add: () => {}, stop: () => {} }),
}));
vi.mock("../../scripts/s1-migration/lib/staging", () => ({
  ensureStagingSchema: async () => {}, ensureRawLedgerTable: async () => {}, recordRun: async () => 1,
  stagedRawLedgerCount: async () => rawRows.length,
  stagedFieldValues: async (_bundle: string, nids: number[], fields: string[]) => {
    const out = new Map<number, Record<string, unknown>>();
    if (nids.includes(1001)) {
      out.set(1001, Object.fromEntries(fields.filter(f => f in paymentFields).map(f => [f, paymentFields[f]])));
    }
    return out;
  },
  pagedRawLedger: async function* () {
    yield rawRows.map(r => ({ ledgerId: r.ledgerId, participant: payerNid, account: r.account, status: "Cleared",
      amount: r.amount, ts: r.ts, reference: r.reference, memo: null, key: null, json: r.json,
      contentHash: `raw-${r.ledgerId}-${r.account}-${r.amount}-${r.json ?? ""}-${payerNid}` }));
  },
}));
const paymentPayload = () => ({
  field_sirius_payer: [{ target_id: payerNid }], field_sirius_ledger_account: [{ target_id: paymentAccountNid }],
  field_sirius_dollar_amt: [{ value: "10.00" }], field_sirius_payment_status: [{ value: "Cleared" }],
  field_sirius_datetime_created: [{ value: "2026-01-01 00:00:00" }],
  field_sirius_payment_type: [{ tid: 401 }],
  ...paymentFields,
});
vi.mock("../../scripts/s1-migration/lib/loader-utils", async importOriginal => ({
  ...await importOriginal<typeof import("../../scripts/s1-migration/lib/loader-utils")>(),
  stagedCountOf: async () => 1,
  pagedStaged: async function* () {
    const fields = paymentPayload();
    yield [{ nid: 1001, contentHash: `pay-${JSON.stringify(fields)}`, fields }];
  },
}));
vi.mock("../../scripts/s1-migration/lib/idmap", () => ({
  ensureIdMap: async () => {}, getMappings: io.mappings,
  putMapping: io.put, putMappings: io.putMany,
  advanceFingerprints: async (kind: string, rows: Array<{ s1Id: number; fingerprint: string | null }>, logicVersion: number) => {
    for (const row of rows) {
      const m = maps[kind as "payment"].get(row.s1Id);
      if (m) Object.assign(m, { consumedFingerprint: row.fingerprint, logicVersion });
    }
  },
  deleteMapping: vi.fn(), remapMapping: vi.fn(), clearFingerprints: vi.fn(),
}));
vi.mock("../../scripts/s1-migration/lib/resolvers", async importOriginal => ({
  ...await importOriginal<typeof import("../../scripts/s1-migration/lib/resolvers")>(),
  ensureLedgerAccounts: async () => ({ map: new Map([[301, "ee"], [302, "other"]]), failed: new Map() }),
}));
const ROUTING = {
  s1AccountNid: 301, eeAccountId: "ee",
  targets: { cobra: "cobra", domestic_partnership: "dp", ee_hours_purchase: "echp", ee_contribution: "ee" },
};
vi.mock("../../scripts/s1-migration/lib/category-accounts", async importOriginal => ({
  ...await importOriginal<typeof import("../../scripts/s1-migration/lib/category-accounts")>(),
  preflightCategoryAccounts: async () => ROUTING,
  resolveUniqueEnabledEchpConfig: async () => ({ config: { configId: "echp-cfg-1", accountId: "echp" }, enabledCount: 1, ambiguous: false }),
  resolveUniqueEnabledHourlyConfig: async () => ({ config: null, enabledCount: 0, ambiguous: false }),
  resolveEnabledHourlyConfigs: async () => ({ er: null, hwp: null, byAccount: new Map(), ambiguousAccounts: [], enabledCount: 0 }),
  resolveUniqueEnabledEeContributionConfig: async () => ({ config: null, enabledCount: 0, ambiguous: false }),
}));
vi.mock("../../scripts/s1-migration/lib/sync", async importOriginal => ({
  ...await importOriginal<typeof import("../../scripts/s1-migration/lib/sync")>(),
  emitLoaderResult: io.result,
  sweepDeletions: async () => ({ candidates: 0, deleted: 0, alreadyHandled: 0, findings: [] }),
}));
vi.mock("../../scripts/s1-migration/lib/financial-link-inventory", () => ({
  inventoryFinancialLinks: async () => ({ checkpoint: "x", evidenceHash: "a".repeat(64), blocked: 0, mismatched: 0, counts: {}, rebinds: [] }),
  publicFinancialInventory: (inventory: Row) => inventory,
}));

const coordinate = (eaId: string) => {
  const [entityType, entityId, accountId] = eaId.split(":");
  return { entityType, entityId, accountId };
};
const accountOf = (row: Row) => coordinate(row.ledgerEaId ?? row.eaId).accountId;
const rawOf = (row: Row) => rawRows.find(r => `ar-${r.ledgerId}` === row.chargePluginKey);

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
  payments = []; entries = [];
  maps = { payment: new Map(), "ledger-ar": new Map() };
  paymentFields = {};
  paymentAccountNid = 301;
  payerNid = 11;
  linkedParticipant = undefined;
  rawRows = [
    // Allocation of payment 1001, and a charge stamped by the ECHP plugin.
    { ledgerId: 1, account: 301, amount: "-10.00", ts: TS, reference: 1001, json: null },
    { ledgerId: 2, account: 301, amount: "25.00", ts: TS, reference: null, json: '{"category":"ee_hours_purchase"}' },
  ];
  io.ea.mockImplementation(async (entityType, entityId, accountId) => ({
    id: `${entityType}:${entityId}:${accountId}`, entityType, entityId, accountId,
  }));
  io.createPayment.mockImplementation(async patch => {
    const row = { id: "pay-s2", ...patch }; payments.push(row); return row;
  });
  io.updatePayment.mockImplementation(async (id, patch) => {
    const row = payments.find(row => row.id === id)!; Object.assign(row, patch); return row;
  });
  io.createEntry.mockImplementation(async patch => {
    const row = { id: `entry${entries.length + 1}`, ...patch }; entries.push(row); return row;
  });
  io.updateEntry.mockImplementation(async (id, patch) => {
    const row = entries.find(row => row.id === id)!; Object.assign(row, patch); return row;
  });
  const mapping = (id: string, fingerprint: string) => ({
    s2Id: id, consumedFingerprint: fingerprint, logicVersion: stream === "payment" ? 5 : 7, stub: false,
  });
  io.put.mockImplementation(async (kind, nid, id, opts) => {
    maps[kind as "payment"].set(nid, { s2Id: id, consumedFingerprint: opts.fingerprint, logicVersion: opts.logicVersion });
    return id;
  });
  io.putMany.mockImplementation(async (kind, rows) => {
    for (const row of rows) maps[kind as "payment"].set(row.s1Id, mapping(row.s2Id, row.fingerprint));
  });
  io.mappings.mockImplementation(async (kind, nids: number[]) => {
    if (kind === (stream === "payment" ? "payment" : "ledger-ar")) {
      return new Map([...maps[kind as "payment"]].filter(([nid]) => nids.includes(nid)));
    }
    if (kind === "term") return new Map([[401, { s2Id: "check" }]]);
    if (kind === "payment" && nids.includes(1001)) return new Map([[1001, { s2Id: "pay-s2" }]]);
    return new Map();
  });
  io.execute.mockImplementation(async (query: SQL) => {
    const { sql, params } = dialect.sqlToQuery(query);
    const text = sql.replace(/\s+/g, " ").trim();
    let rows: Row[] = [];
    if (text.includes("GROUP BY ledger_reference")) {
      rows = [{ nid: 1001, participant: linkedParticipant === undefined ? payerNid : linkedParticipant }];
    } else if (text.includes("JOIN s1_staging.records r")) {
      // T18 verify: rows referencing a payment whose month field is present.
      rows = MONTH in paymentFields ? entries.filter(e => e.data?.s1ReferenceNid === 1001)
        .map(e => ({ id: e.id, statement_ymd: e.statementYmd, month: paymentFields[MONTH] })) : [];
    } else if (text.includes("extract(epoch FROM l.date)::bigint <> r.ledger_ts")) {
      rows = [{ n: entries.filter(e => e.date.getTime() / 1000 !== rawOf(e)?.ts).length }];
    } else if (text.includes("r.ledger_account =") && text.includes("GROUP BY ea.account_id")) {
      const byAccount = new Map<string, { n: number; cents: number }>();
      for (const e of entries.filter(e => rawOf(e)?.account === params.find(p => typeof p === "number"))) {
        const a = byAccount.get(accountOf(e)) ?? { n: 0, cents: 0 };
        a.n++; a.cents += Math.round(Number(e.amount) * 100);
        byAccount.set(accountOf(e), a);
      }
      rows = [...byAccount].map(([account_id, a]) => ({ account_id, n: a.n, total: (a.cents / 100).toFixed(2) }));
    } else if (text.includes("SELECT entity, s1_id")) {
      // 21 = PAYMENTS PENDING placeholder employer, 22/23 = real employers.
      rows = [{ entity: "contact", s1_id: "11", s2_id: "c1" }, { entity: "worker", s1_id: "101", s2_id: "w1" },
        { entity: "employer", s1_id: "21", s2_id: "e-pending" }, { entity: "employer", s1_id: "22", s2_id: "e-real" },
        { entity: "employer", s1_id: "23", s2_id: "e-other" }]
        .filter(row => params.includes(Number(row.s1_id)));
    } else if (text.includes("jsonb_build_object")) {
      rows = [{ nid: 101, fields: { field_sirius_contact: [{ target_id: 11 }] } }];
    } else if (text.includes('contact_id AS "contactId"')) {
      rows = [{ id: "w1", contactId: "c1" }];
    } else if (text.startsWith("SELECT id FROM employers")) {
      rows = params.filter(p => typeof p === "string" && p.startsWith("e-")).map(id => ({ id }));
    } else if (text.startsWith("SELECT id FROM contacts")) {
      rows = [{ id: "c1" }];
    } else if (text.includes("FROM options_ledger_payment_type")) {
      rows = [{ id: "check", name: "Check", currency_code: "USD" }];
    } else if (text.includes("SELECT id, currency_code FROM ledger_accounts")) {
      rows = ["ee", "cobra", "dp", "echp", "other"].map(id => ({ id, currency_code: "USD" }));
    } else if (text.includes("SELECT id, details->>'s1Nid'")) {
      rows = payments.map(row => ({ id: row.id, nid: String(row.details.s1Nid) }));
    } else if (text.includes('AS "sourceNid"')) {
      rows = payments.map(row => ({ id: row.id, ...coordinate(row.ledgerEaId), ledgerEaId: row.ledgerEaId,
        details: row.details, source: "s1-migration", sourceNid: String(row.details.s1Nid) }));
    } else if (text.includes("SELECT l.id, charge_plugin_key AS key")) {
      rows = entries.map(row => ({
        id: row.id, key: row.chargePluginKey,
        charge_plugin: row.chargePlugin, charge_plugin_config_id: row.chargePluginConfigId ?? null,
        amount: row.amount, memo: row.memo, ea_id: row.eaId,
        statement_ymd: row.statementYmd, date_epoch: row.date.getTime() / 1000,
        reference_type: row.referenceType, reference_id: row.referenceId, data: row.data,
        ...{ entity_type: coordinate(row.eaId).entityType, entity_id: coordinate(row.eaId).entityId, account_id: accountOf(row) },
      }));
    } else if (text.includes("count(*)::int AS n")) {
      const money = text.includes("ledger_payments") ? payments : entries;
      const byAccount = new Map<string, Row[]>();
      for (const row of money) byAccount.set(accountOf(row), [...(byAccount.get(accountOf(row)) ?? []), row]);
      rows = [...byAccount].map(([account_id, list]) => ({ account_id, n: list.length,
        total: list.reduce((sum, row) => sum + Number(row.amount), 0).toFixed(2) }));
    } else if (text.includes("SELECT id, charge_plugin, charge_plugin_key AS key FROM ledger")) {
      rows = entries
        .filter(row => row.id > String(params[1]))
        .map(row => ({ id: row.id, charge_plugin: row.chargePlugin, key: row.chargePluginKey }));
    } else if (text.includes("SELECT ledger_id FROM s1_staging.raw_ledger_ar")) {
      rows = rawRows.map(r => ({ ledger_id: r.ledgerId }));
    } else if (text.includes("reference_type = 's1-unknown'") || text.includes("reference_type = 'hour'")
      || text.includes("reference_type = 'payment' AND reference_id")) {
      rows = [];
    } else throw new Error(`Unhandled fixture query: ${text}`);
    return { rows };
  });
});
afterEach(() => { process.argv = originalArgv; vi.restoreAllMocks(); });

async function load(which: "payment" | "ar", args: string[] = []) {
  stream = which;
  vi.resetModules();
  vi.mocked(process.exit).mockClear();
  io.result.mockClear();
  io.updateEntry.mockClear();
  io.updatePayment.mockClear();
  process.argv = ["node", "loader.ts", ...args];
  if (which === "payment") await import("../../scripts/s1-migration/load-payments");
  else await import("../../scripts/s1-migration/load-ledger");
  await vi.waitFor(() => expect(process.exit).toHaveBeenCalled());
  const result = io.result.mock.calls[0]?.[0];
  if (!result) throw new Error(`loader exited without a result: ${JSON.stringify(vi.mocked(console.error).mock.calls)}`);
  return result;
}
const allocation = () => entries.find(e => e.chargePluginKey === "ar-1")!;
const charge = () => entries.find(e => e.chargePluginKey === "ar-2")!;
const findingCount = (result: Row, kind: string) =>
  (result.findings ?? [])
    .filter((f: Row) => f.kind === kind).reduce((n: number, f: Row) => n + (f.count ?? 1), 0);

describe("T18 statement month change detection (spec 5, 6, 7)", () => {
  it("re-evaluates rows when only the payment month changes, then writes nothing", async () => {
    const first = await load("ar");
    expect(first.summary.created).toBe(2);
    const baselineYmd = allocation().statementYmd;
    const dates = entries.map(e => e.date.getTime());

    paymentFields = { [MONTH]: [{ value: "2026-10-01 00:00:00" }] };
    const moved = await load("ar");
    expect(moved.summary.updated).toBe(1);
    expect(moved.verify.status).toBe("pass");
    expect(allocation().statementYmd).toBe("2026-10-01");
    expect(allocation().data).toMatchObject({ s1StatementMonthSource: "payment" });
    expect(charge().statementYmd).toBe(baselineYmd); // no payment reference: timestamp month
    // R1: ledger.date never moves with the statement month (spec 7).
    expect(entries.map(e => e.date.getTime())).toEqual(dates);

    const again = await load("ar");
    expect(again.summary).toMatchObject({ created: 0, updated: 0 });
    expect(io.updateEntry).not.toHaveBeenCalled();
  });

  it("re-evaluates rows when only the payment category changes", async () => {
    await load("ar");
    paymentFields = { [CATEGORY]: [{ value: "cobra" }] };
    const moved = await load("ar");
    expect(moved.summary.updated).toBe(1);
    expect(accountOf(allocation())).toBe("cobra");
    expect((await load("ar")).summary.updated).toBe(0);
  });

  it("LOGIC_VERSION bump re-evaluates but does not rewrite rows that already match (spec 6)", async () => {
    await load("ar");
    for (const m of maps["ledger-ar"].values()) m.logicVersion = 3;
    const bumped = await load("ar");
    expect(io.updateEntry).not.toHaveBeenCalled();
    expect(bumped.detail.skippedEqual).toBe(2);
    expect(bumped.verify.status).toBe("pass");
  });

  it("dry run reports statement-month moves split by EA type without writing", async () => {
    await load("ar");
    paymentFields = { [MONTH]: [{ value: "2026-10-01 00:00:00" }] };
    const dry = await load("ar", ["--dry-run"]);
    expect(dry.detail.statementMonthMoves).toEqual({ worker: 1, employer: 0, other: 0 });
    expect(allocation().statementYmd).not.toBe("2026-10-01");
  });
});

describe("T19 payments carry the S1 fields without touching dates (spec 7, 8)", () => {
  it("imports July, backfills v5 without changing history, then tracks corrections and removal", async () => {
    paymentFields = { [MONTH]: "2025-07-01", [DEFER]: "Yes" };
    const july = [{ eaId: "worker:w1:ee", amount: "10.00", statementYmd: "2025-07-01" }];
    expect((await load("payment")).verify.status).toBe("pass");
    const payment = payments[0];
    expect(payment.details).toMatchObject({ s1StatementMonth: "2025-07", proposedAllocation: july });
    await load("ar");
    const history = structuredClone(entries);
    delete payment.details.proposedAllocation;
    delete payment.details.s1AllocationSnapshot;
    payment.details.extra = { kept: true };
    maps.payment.get(1001)!.logicVersion = 5;
    expect((await load("payment", ["--dry-run"])).detail.statementAllocations.added).toBe(1);
    expect(payment.details.proposedAllocation).toBeUndefined();
    expect((await load("payment")).summary.updated).toBe(1);
    expect(payment.details).toMatchObject({ proposedAllocation: july, extra: { kept: true } });
    expect((await load("payment")).summary.unchanged).toBe(1);
    expect(io.updatePayment).not.toHaveBeenCalled();
    await load("ar");
    expect(entries).toEqual(history);
    paymentFields = { [MONTH]: "2025-08", field_sirius_dollar_amt: "-0010.5", [CATEGORY]: "cobra" };
    await load("payment");
    expect(payment.details.proposedAllocation).toEqual([{ eaId: "worker:w1:cobra", amount: "10.50", statementYmd: "2025-08-01" }]);
    for (const fields of [{ [DEFER]: "Yes" }, { [MONTH]: "2025-13" }, {}]) {
      paymentFields = fields;
      await load("payment");
      expect(payment.details.proposedAllocation).toBeUndefined();
      expect(payment.details.s1AllocationSnapshot).toBeUndefined();
    }
  });

  it("keeps S2 splits, manual clears and legacy allocations even on force", async () => {
    paymentFields = { [MONTH]: "2025-07" };
    await load("payment");
    const split = ["08", "09"].map(m => ({ eaId: "worker:w1:ee", amount: "5.00", statementYmd: `2025-${m}-01` }));
    payments[0].details.proposedAllocation = split;
    paymentFields = { [MONTH]: "2025-10" };
    expect(findingCount(await load("payment"), "statement_allocation_conflict")).toBe(1);
    expect(payments[0].details.proposedAllocation).toEqual(split);
    delete payments[0].details.proposedAllocation;
    await load("payment", ["--force-reconcile"]);
    expect(payments[0].details.proposedAllocation).toBeUndefined();
    payments[0].details = { source: "s1-migration", s1Nid: 1001, statementAllocations: [{ month: 1, year: 2025 }] };
    await load("payment", ["--force-reconcile"]);
    expect(payments[0].details.proposedAllocation).toBeUndefined();
  });

  it("refuses an ambiguous AR participant and rechecks on unchanged source", async () => {
    linkedParticipant = null;
    paymentFields = { [MONTH]: "2025-07" };
    expect((await load("payment")).detail.statementAllocations.conflicts).toBe(1);
    expect(payments[0].details.proposedAllocation).toBeUndefined();
    linkedParticipant = payerNid;
    expect((await load("payment")).detail.statementAllocations.added).toBe(1);
  });

  it("does not consume a fingerprint when read-back lost the allocation", async () => {
    paymentFields = { [MONTH]: "2025-07" };
    io.createPayment.mockImplementationOnce(async patch => {
      const row = { id: "pay-s2", ...structuredClone(patch) };
      delete row.details.proposedAllocation;
      payments.push(row);
      return row;
    });
    expect((await load("payment")).verify.status).toBe("fail");
    expect(maps.payment.get(1001)?.consumedFingerprint).toBeUndefined();
  });

  it("writes details keys, routes COBRA, and leaves dates unchanged on a month move", async () => {
    paymentFields = { [CATEGORY]: [{ value: "cobra" }], [DEFER]: [{ value: "Yes" }] };
    const first = await load("payment");
    expect(first.verify.status).toBe("pass");
    expect(accountOf(payments[0])).toBe("cobra");
    expect(payments[0].details).toMatchObject({ s1Category: "cobra", s1StatementDefer: true });
    const dates = { received: payments[0].dateReceived?.getTime(), cleared: payments[0].dateCleared?.getTime() };

    paymentFields = { [CATEGORY]: [{ value: "cobra" }], [DEFER]: [{ value: "Yes" }], [MONTH]: [{ value: "2026-10-01 00:00:00" }] };
    const moved = await load("payment");
    expect(moved.verify.status).toBe("pass");
    // Month wins over the defer flag (spec 3).
    expect(payments[0].details.s1StatementMonth).toBe("2026-10");
    expect(payments[0].details.s1StatementDefer).toBeUndefined();
    expect({ received: payments[0].dateReceived?.getTime(), cleared: payments[0].dateCleared?.getTime() }).toEqual(dates);
  });
});

describe("T18 account routing (spec 8, 9, 10)", () => {
  it("routes COBRA allocations, ECHP-stamped charges, uncategorized and EE rows, and leaves other accounts", async () => {
    paymentFields = { [CATEGORY]: [{ value: "cobra" }] };
    rawRows.push(
      { ledgerId: 3, account: 301, amount: "5.00", ts: TS, reference: null, json: null },
      { ledgerId: 4, account: 301, amount: "6.00", ts: TS, reference: null, json: '{"category":"ee_contribution"}' },
      { ledgerId: 5, account: 302, amount: "7.00", ts: TS, reference: null, json: '{"category":"cobra"}' },
    );
    const result = await load("ar");
    expect(result.verify.status).toBe("pass");
    const byKey = Object.fromEntries(entries.map(e => [e.chargePluginKey, accountOf(e)]));
    expect(byKey).toEqual({ "ar-1": "cobra", "ar-2": "echp", "ar-3": "ee", "ar-4": "ee", "ar-5": "other" });
    expect(charge().data.s1Category).toBe("ee_hours_purchase");
  });

  it("recategorizing in S1 moves the row as an approved category move and keeps totals", async () => {
    paymentFields = { [CATEGORY]: [{ value: "cobra" }], [MONTH]: [{ value: "2026-11-01 00:00:00" }] };
    await load("ar");
    const total = entries.reduce((s, e) => s + Number(e.amount), 0);
    paymentFields = { [CATEGORY]: [{ value: "domestic_partnership" }], [MONTH]: [{ value: "2026-11-01 00:00:00" }] };
    const moved = await load("ar"); // no --approve-financial-links
    expect(moved.verify.status).toBe("pass");
    expect(accountOf(allocation())).toBe("dp");
    expect(moved.detail.categoryAccountMoves).toEqual({ domestic_partnership: 1 });
    expect(entries.reduce((s, e) => s + Number(e.amount), 0)).toBe(total);
  });

  it("routes pre-2026-11 DP payments and allocations to DP and moves previously cutoff-held EE rows back cleanly", async () => {
    // 1) Pre-2026-11 DP payment (created 2026-01-01, no statement month) routes directly to DP in T19 and T18,
    //    preserving s1Category = "domestic_partnership" in details/data.
    paymentFields = { [CATEGORY]: [{ value: "domestic_partnership" }] };
    const payRes = await load("payment");
    expect(payRes.verify.status).toBe("pass");
    expect(accountOf(payments[0])).toBe("dp");
    expect(payments[0].details.s1Category).toBe("domestic_partnership");
    expect(payRes.detail.dpPaymentsHeldOnEeByCutoff).toBeUndefined();

    const arRes = await load("ar");
    expect(arRes.verify.status).toBe("pass");
    expect(accountOf(allocation())).toBe("dp");
    expect(allocation().data.s1Category).toBe("domestic_partnership");
    expect(arRes.detail.categories.dpHeldOnEeByCutoff).toBeUndefined();

    // 2) Simulate a pre-2026-11 DP payment and AR allocation previously held on EE under the old cutoff
    //    logic versions (4 / 5): next run moves both back to DP as auto-approved category moves.
    payments[0].ledgerEaId = "worker:w1:ee";
    maps.payment.get(1001)!.logicVersion = 4;
    const payMovedBack = await load("payment");
    expect(payMovedBack.verify.status).toBe("pass");
    expect(accountOf(payments[0])).toBe("dp");
    expect(payMovedBack.detail.categoryAccountMoves).toEqual({ domestic_partnership: 1 });

    allocation().eaId = "worker:w1:ee";
    maps["ledger-ar"].get(1)!.logicVersion = 5;
    const arMovedBack = await load("ar");
    expect(arMovedBack.verify.status).toBe("pass");
    expect(accountOf(allocation())).toBe("dp");
    expect(arMovedBack.detail.categoryAccountMoves).toEqual({ domestic_partnership: 1 });

    // 3) Pre-2026-11 explicit statement month (e.g. 2026-09) also stays on the DP account.
    paymentFields = { [CATEGORY]: [{ value: "domestic_partnership" }], [MONTH]: [{ value: "2026-09-01 00:00:00" }] };
    const paySep = await load("payment");
    expect(paySep.verify.status).toBe("pass");
    expect(accountOf(payments[0])).toBe("dp");

    const arSep = await load("ar");
    expect(arSep.verify.status).toBe("pass");
    expect(accountOf(allocation())).toBe("dp");
    expect(allocation().statementYmd).toBe("2026-09-01");
  });

  it("a stamp that disagrees with its payment follows the payment and counts a conflict", async () => {
    paymentFields = { [CATEGORY]: [{ value: "cobra" }] };
    rawRows[0].json = '{"category":"ee_hours_purchase"}';
    const result = await load("ar");
    expect(accountOf(allocation())).toBe("cobra");
    expect(allocation().data.s1Category).toBe("ee_hours_purchase");
    expect(result.detail.categories.conflicts).toBe(1);
    expect(findingCount(result, "category_conflict")).toBe(1);
  });

  it("unparseable ledger JSON is uncategorized and counted", async () => {
    rawRows[1].json = "{not json";
    const result = await load("ar");
    expect(accountOf(charge())).toBe("ee");
    expect(result.detail.categories.ledgerJsonUnparsed).toBe(1);
  });

  it("fails closed with a staging-defect error when raw_ledger_ar.ledger_json is '[object Object]' or non-string", async () => {
    async function expectAbort(badJson: unknown, account = 301) {
      rawRows[1].account = account;
      rawRows[1].json = badJson as string;
      stream = "ar";
      vi.resetModules();
      vi.mocked(process.exit).mockClear();
      vi.mocked(console.error).mockClear();
      io.result.mockClear();
      io.createEntry.mockClear();
      process.argv = ["node", "loader.ts"];
      await import("../../scripts/s1-migration/load-ledger");
      await vi.waitFor(() => expect(process.exit).toHaveBeenCalledWith(1));
      expect(io.result).not.toHaveBeenCalled();
      const errText = vi.mocked(console.error).mock.calls.flat().join(" ");
      expect(errText).toMatch(/Staging defect/);
    }

    await expectAbort("[object Object]", 301);
    await expectAbort({ category: "cobra" }, 301);
    // Even on a non-category account, a coerced "[object Object]" still aborts.
    await expectAbort("[object Object]", 302);
  });

  it("routes COBRA and DP charges and moves backfilled charges in place on add and remove with no duplicates", async () => {
    rawRows = [
      { ledgerId: 10, account: 301, amount: "500.00", ts: TS, reference: null, json: null },
      { ledgerId: 11, account: 301, amount: "200.00", ts: TS, reference: null, json: null },
      { ledgerId: 12, account: 301, amount: "75.00", ts: TS, reference: null, json: null },
    ];
    const initial = await load("ar");
    expect(initial.verify.status).toBe("pass");
    expect(entries).toHaveLength(3);
    const id10 = entries.find(e => e.chargePluginKey === "ar-10")!.id;
    const id11 = entries.find(e => e.chargePluginKey === "ar-11")!.id;
    const id12 = entries.find(e => e.chargePluginKey === "ar-12")!.id;
    expect(entries.every(e => accountOf(e) === "ee")).toBe(true);
    expect(initial.detail.categories.uncategorizedOnCategoryAccount).toEqual({
      charges: { count: 3, sum: "775.00" },
      payments: { count: 0, sum: "0.00" },
    });

    // Staff backfill adds category stamps on all three charges.
    rawRows[0].json = '{"category":"cobra"}';
    rawRows[1].json = '{"category":"domestic_partnership"}';
    rawRows[2].json = '{"category":"ee_hours_purchase"}';
    const added = await load("ar");
    expect(added.verify.status).toBe("pass");
    expect(entries).toHaveLength(3); // moved in place — no duplicates
    expect(entries.find(e => e.chargePluginKey === "ar-10")!.id).toBe(id10);
    expect(entries.find(e => e.chargePluginKey === "ar-11")!.id).toBe(id11);
    expect(entries.find(e => e.chargePluginKey === "ar-12")!.id).toBe(id12);
    expect(accountOf(entries.find(e => e.chargePluginKey === "ar-10")!)).toBe("cobra");
    expect(accountOf(entries.find(e => e.chargePluginKey === "ar-11")!)).toBe("dp");
    expect(accountOf(entries.find(e => e.chargePluginKey === "ar-12")!)).toBe("echp");
    expect(added.detail.categoryAccountMoves).toEqual({
      cobra: 1,
      domestic_partnership: 1,
      ee_hours_purchase: 1,
    });
    expect(added.detail.categories.byBucket).toEqual({
      cobra: { count: 1, sum: "500.00" },
      domestic_partnership: { count: 1, sum: "200.00" },
      ee_hours_purchase: { count: 1, sum: "75.00" },
    });
    expect(added.detail.categories.uncategorizedOnCategoryAccount).toEqual({
      charges: { count: 0, sum: "0.00" },
      payments: { count: 0, sum: "0.00" },
    });

    // Staff backfill removes COBRA and DP stamps — rows move back to EE in place.
    rawRows[0].json = null;
    rawRows[1].json = "{}";
    const removed = await load("ar");
    expect(removed.verify.status).toBe("pass");
    expect(entries).toHaveLength(3);
    expect(entries.find(e => e.chargePluginKey === "ar-10")!.id).toBe(id10);
    expect(entries.find(e => e.chargePluginKey === "ar-11")!.id).toBe(id11);
    expect(accountOf(entries.find(e => e.chargePluginKey === "ar-10")!)).toBe("ee");
    expect(accountOf(entries.find(e => e.chargePluginKey === "ar-11")!)).toBe("ee");
    expect(entries.find(e => e.chargePluginKey === "ar-10")!.data.s1Category).toBeUndefined();
    expect(entries.find(e => e.chargePluginKey === "ar-11")!.data.s1Category).toBeUndefined();
    expect(removed.detail.categoryAccountMoves).toEqual({ ee_contribution: 2 });
    expect(removed.detail.categories.byBucket).toEqual({
      ee_contribution: { count: 2, sum: "700.00" },
      ee_hours_purchase: { count: 1, sum: "75.00" },
    });
    expect(removed.detail.categories.uncategorizedOnCategoryAccount).toEqual({
      charges: { count: 2, sum: "700.00" },
      payments: { count: 0, sum: "0.00" },
    });
  });

  it("moves stub-saved payment and its allocation together when category is added or removed", async () => {
    paymentFields = {};
    expect((await load("payment")).verify.status).toBe("pass");
    expect((await load("ar")).verify.status).toBe("pass");
    expect(accountOf(payments[0])).toBe("ee");
    expect(accountOf(allocation())).toBe("ee");
    const payId = payments[0].id;
    const allocId = allocation().id;

    // Stub-saved category update on sirius_payment: payment and allocation move together.
    paymentFields = { [CATEGORY]: [{ value: "cobra" }] };
    const payMoved = await load("payment");
    expect(payMoved.verify.status).toBe("pass");
    expect(payments).toHaveLength(1);
    expect(payments[0].id).toBe(payId);
    expect(accountOf(payments[0])).toBe("cobra");

    const arMoved = await load("ar");
    expect(arMoved.verify.status).toBe("pass");
    expect(allocation().id).toBe(allocId);
    expect(accountOf(allocation())).toBe("cobra");

    // Removing the category moves both back to EE together.
    paymentFields = {};
    expect((await load("payment")).verify.status).toBe("pass");
    expect((await load("ar")).verify.status).toBe("pass");
    expect(accountOf(payments[0])).toBe("ee");
    expect(accountOf(allocation())).toBe("ee");
  });

  it("reports uncategorizedOnCategoryAccount split by charges vs payments and rolls back on write failure", async () => {
    paymentFields = {};
    rawRows = [
      { ledgerId: 1, account: 301, amount: "-10.00", ts: TS, reference: 1001, json: null }, // uncategorized payment allocation
      { ledgerId: 2, account: 301, amount: "25.00", ts: TS, reference: null, json: null }, // uncategorized charge
      { ledgerId: 3, account: 301, amount: "40.00", ts: TS, reference: null, json: '{"category":"ee_contribution"}' }, // explicitly categorized
      { ledgerId: 4, account: 301, amount: "50.00", ts: TS, reference: null, json: '{"category":"cobra"}' }, // categorized
      { ledgerId: 5, account: 302, amount: "99.00", ts: TS, reference: null, json: null }, // non-category account
    ];
    const first = await load("ar");
    expect(first.verify.status).toBe("pass");
    expect(first.detail.categories.uncategorizedOnCategoryAccount).toEqual({
      charges: { count: 1, sum: "25.00" },
      payments: { count: 1, sum: "-10.00" },
    });
    // Aggregates only — no IDs or memos.
    expect(Object.keys(first.detail.categories.uncategorizedOnCategoryAccount.charges).sort()).toEqual(["count", "sum"]);
    expect(Object.keys(first.detail.categories.uncategorizedOnCategoryAccount.payments).sort()).toEqual(["count", "sum"]);

    // Write failure on a new uncategorized charge rolls back its count/sum.
    rawRows.push({ ledgerId: 6, account: 301, amount: "33.00", ts: TS, reference: null, json: null });
    io.createEntry.mockRejectedValueOnce(new Error("simulated write failure"));
    const failed = await load("ar", ["--allow-rejects", "entry_create_failed"]);
    expect(failed.detail.categories.uncategorizedOnCategoryAccount).toEqual({
      charges: { count: 1, sum: "25.00" },
      payments: { count: 1, sum: "-10.00" },
    });
  });
});

describe("employer payer corrections follow S1 automatically (2026-12-09 ruling)", () => {
  const rejectCount = (result: Row, reason: string) => result.rejects?.[reason] ?? result.rejectGate?.counts?.[reason] ?? 0;

  it("moves the payment and its allocation from PAYMENTS PENDING to the real employer, idempotently", async () => {
    payerNid = 21;
    expect((await load("payment")).verify.status).toBe("pass");
    expect((await load("ar")).verify.status).toBe("pass");
    expect(payments[0].ledgerEaId).toBe("employer:e-pending:ee");
    expect(allocation().eaId).toBe("employer:e-pending:ee");
    const facts = { amount: payments[0].amount, status: payments[0].status, details: { ...payments[0].details } };

    payerNid = 22;
    const dryPay = await load("payment", ["--dry-run"]);
    expect(dryPay.rejectGate.status).toBe("pass");
    expect(rejectCount(dryPay, "historical_identity_repair_required")).toBe(0);
    expect(dryPay.detail.employerPayerMoves).toEqual({ count: 1, total: "10.00" });
    expect(payments[0].ledgerEaId).toBe("employer:e-pending:ee"); // dry run writes nothing

    const pay = await load("payment", ["--allow-findings", "employer_payer_corrected"]);
    expect(pay.verify.status).toBe("pass");
    expect(pay.rejectGate.status).toBe("pass");
    expect(pay.blockingFindings).toEqual([]);
    expect(pay.detail.employerPayerMoves).toMatchObject({ count: 1, total: "10.00" });
    expect(pay.findings.filter((f: Row) => f.kind === "employer_payer_corrected")).toEqual([expect.objectContaining({
      s1Id: 1001, detail: { fromEmployer: "e-pending", toEmployer: "e-real", amount: "10.00" },
    })]);
    expect(payments[0].ledgerEaId).toBe("employer:e-real:ee");
    expect(payments[0]).toMatchObject({ amount: facts.amount, status: facts.status });
    expect(payments[0].details).toMatchObject({ source: "s1-migration", s1Nid: 1001 });

    const dryAr = await load("ar", ["--dry-run"]);
    expect(rejectCount(dryAr, "historical_identity_repair_required")).toBe(0);
    expect(dryAr.detail.employerPayerMoves).toEqual({ count: 2, total: "15.00" }); // allocation -10 + charge 25

    const ar = await load("ar", ["--allow-findings", "employer_payer_corrected"]);
    expect(ar.verify.status).toBe("pass");
    expect(ar.rejectGate.status).toBe("pass");
    expect(allocation().eaId).toBe("employer:e-real:ee");
    expect(allocation().amount).toBe("-10.00");

    const payAgain = await load("payment");
    expect(payAgain.summary).toMatchObject({ updated: 0, unchanged: 1 });
    expect(payAgain.detail.employerPayerMoves.count).toBe(0);
    const arAgain = await load("ar");
    expect(arAgain.summary).toMatchObject({ created: 0, updated: 0 });
    expect(arAgain.detail.employerPayerMoves.count).toBe(0);
  });

  it("still refuses a move from an employer to a worker without reviewed approval", async () => {
    payerNid = 21;
    await load("payment");
    payerNid = 11;
  linkedParticipant = undefined;
    const dry = await load("payment", ["--dry-run"]);
    expect(rejectCount(dry, "historical_identity_repair_required")).toBe(1);
    expect(dry.rejectGate.status).toBe("fail");
    expect(dry.detail.employerPayerMoves.count).toBe(0);
  });
});
