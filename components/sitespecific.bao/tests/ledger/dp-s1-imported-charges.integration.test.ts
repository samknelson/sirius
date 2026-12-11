import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveDatabaseUrlOptional } from "@shared/database-url";

// Real PostgreSQL integration in a disposable schema, NEVER fixture writes to
// public tables. Runs when a workspace DB is available; CI without a DB skips
// this file rather than substituting an in-memory database.
const fixture = vi.hoisted(() => ({
  pool: null as any,
  schema: "",
  storage: {} as any,
}));

vi.mock("../../../../server/storage/db", async () => {
  const { default: pg } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { resolveDatabaseUrlOptional } = await import("@shared/database-url");
  const url = resolveDatabaseUrlOptional();
  if (!url) return { db: null };
  fixture.schema = `dp_s1_test_${crypto.randomUUID().replaceAll("-", "")}`;
  fixture.pool = new pg.Pool({
    connectionString: url.url,
    options: `-c search_path=${fixture.schema}`,
    max: 5,
  });
  return { db: drizzle(fixture.pool) };
});

vi.mock("../../../../server/storage/database", () => ({ storage: fixture.storage }));
vi.mock("../../../../server/storage", () => ({ storage: fixture.storage }));

describe.skipIf(!resolveDatabaseUrlOptional())("DP S1 payment-node imported charges (PostgreSQL)", () => {
  const tables = [
    "ledger_ea",
    "ledger",
    "ledger_payments",
    "options_ledger_payment_type",
  ];
  let computeDpPaymentState: typeof import("../../server/modules/sitespecific/bao/dp-payment-state").computeDpPaymentState;

  beforeAll(async () => {
    const { getClient } = await import("../../../../server/storage/transaction-context");
    const { sql } = await import("drizzle-orm");
    const { createLedgerEntryStorage } = await import("../../../../server/storage/ledger");
    const { createBaoLedgerStorage } = await import("../../server/storage/ledger-evidence");

    await fixture.pool.query(`CREATE SCHEMA "${fixture.schema}"`);
    for (const table of tables) {
      await fixture.pool.query(
        `CREATE TABLE "${fixture.schema}"."${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING INDEXES)`,
      );
    }

    const entries = createLedgerEntryStorage();
    fixture.storage.ledger = { entries };
    fixture.storage.baoLedger = createBaoLedgerStorage((...args) =>
      entries.hasNonzeroBalanceHistory(...args),
    );
    fixture.storage.pluginConfigs = {
      search: async () => [{
        config: { id: "dp-config", pluginId: "sitespecific-bao-dp", enabled: true },
        subsidiary: { account: "dp", scope: "global" },
      }],
    };
    fixture.storage.workerTrustElections = { listByWorker: async () => [] };
    fixture.storage.workerRelations = { searchWorkerRelations: async () => [] };

    ({ computeDpPaymentState } = await import("../../server/modules/sitespecific/bao/dp-payment-state"));

    const identity = await getClient().execute(sql`SELECT current_schema() AS name`);
    expect(identity.rows[0].name).toBe(fixture.schema);
  });

  beforeEach(async () => {
    for (const table of tables) {
      await fixture.pool.query(`TRUNCATE "${table}"`);
    }
    await fixture.pool.query(
      "INSERT INTO options_ledger_payment_type (id, name, direction, currency_code) VALUES ('credit', 'Payment', 'credit', 'USD'), ('adj-charge', 'Adjustment - Charge', 'charge', 'USD')",
    );
    await fixture.pool.query(
      "INSERT INTO ledger_ea (id, account_id, entity_type, entity_id) VALUES ('ea', 'dp', 'worker', 'worker')",
    );
    await fixture.pool.query(
      "INSERT INTO ledger_payments (id, status, allocated, amount, payment_type, ledger_ea_id) VALUES ('p-charge', 'cleared', true, 150.00, 'adj-charge', 'ea'), ('p-credit', 'cleared', true, 150.00, 'credit', 'ea')",
    );
  });

  afterAll(async () => {
    if (!fixture.pool) return;
    try {
      await fixture.pool.query(`DROP SCHEMA IF EXISTS "${fixture.schema}" CASCADE`);
    } finally {
      await fixture.pool.end();
    }
  });

  it("includes positive payment-referenced S1 charges and excludes negative credit payments", async () => {
    await fixture.pool.query(`
      INSERT INTO ledger (charge_plugin, charge_plugin_key, amount, ea_id, reference_type, reference_id, statement_ymd) VALUES
        ('s1-import', 'ar-1',  150.00, 'ea', 'payment',   'p-charge', '2026-01-01'),
        ('s1-import', 'ar-2', -150.00, 'ea', 'payment',   'p-credit', '2026-01-01'),
        ('s1-import', 'ar-3',   25.00, 'ea', 'payment',   'p-credit', '2026-02-01'),
        ('s1-import', 'ar-4',  -25.00, 'ea', 'payment',   'p-credit', '2026-02-01'),
        ('s1-import', 'ar-5',  100.00, 'ea', 's1_ledger', 's1-node',  '2026-03-01'),
        ('s1-import', 'ar-6',  -40.00, 'ea', 'payment',   'p-credit', '2026-04-01'),
        ('s1-import', 'ar-7',  -10.00, 'ea', 'payment',   'missing',  '2026-04-01')
    `);

    const imported = await fixture.storage.baoLedger.getS1ImportedChargesByMonth(["worker"], "dp");
    expect(imported).toEqual([
      { workerId: "worker", ym: "2026-01", cents: 15000 },
      { workerId: "worker", ym: "2026-02", cents: 2500 },
      { workerId: "worker", ym: "2026-03", cents: 10000 },
    ]);

    const state = await computeDpPaymentState("worker");
    expect(state).not.toBeNull();
    expect(state).toMatchObject({
      totalCharges: "275.00",
      totalPaid: "225.00",
      balance: "50.00",
    });
    expect(state!.months).toEqual([
      expect.objectContaining({ month: "2026-01", source: "s1-import", netCharge: "150.00", paidAmount: "150.00", status: "paid" }),
      expect.objectContaining({ month: "2026-02", source: "s1-import", netCharge: "25.00", paidAmount: "25.00", status: "paid" }),
      expect.objectContaining({ month: "2026-03", source: "s1-import", netCharge: "100.00", paidAmount: "50.00", status: "partial" }),
    ]);
  });

  it("shows paid totals when S1 payment-node charges and credit payments net to zero", async () => {
    await fixture.pool.query(`
      INSERT INTO ledger (charge_plugin, charge_plugin_key, amount, ea_id, reference_type, reference_id, statement_ymd) VALUES
        ('s1-import', 'ar-1',  150.00, 'ea', 'payment', 'p-charge', '2026-01-01'),
        ('s1-import', 'ar-2', -150.00, 'ea', 'payment', 'p-credit', '2026-01-01')
    `);

    const state = await computeDpPaymentState("worker");
    expect(state).toMatchObject({
      totalCharges: "150.00",
      totalPaid: "150.00",
      balance: "0.00",
    });
    expect(state!.months).toEqual([
      expect.objectContaining({ month: "2026-01", source: "s1-import", netCharge: "150.00", paidAmount: "150.00", status: "paid" }),
    ]);
  });

  it("reduces imported charges on charge-directed reversals without faking payments", async () => {
    await fixture.pool.query(`
      INSERT INTO ledger (charge_plugin, charge_plugin_key, amount, ea_id, reference_type, reference_id, statement_ymd) VALUES
        ('s1-import', 'ar-1',  150.00, 'ea', 'payment', 'p-charge', '2026-05-01'),
        ('s1-import', 'ar-2', -150.00, 'ea', 'payment', 'p-charge', '2026-05-01'),
        ('s1-import', 'ar-3',  150.00, 'ea', 'payment', 'p-charge', '2026-06-01'),
        ('s1-import', 'ar-4',  -50.00, 'ea', 'payment', 'p-charge', '2026-06-01')
    `);

    const imported = await fixture.storage.baoLedger.getS1ImportedChargesByMonth(["worker"], "dp");
    expect(imported).toEqual([
      { workerId: "worker", ym: "2026-05", cents: 0 },
      { workerId: "worker", ym: "2026-06", cents: 10000 },
    ]);

    const state = await computeDpPaymentState("worker");
    expect(state).toMatchObject({
      totalCharges: "100.00",
      totalPaid: "0.00",
      balance: "100.00",
    });
    expect(state!.months).toEqual([
      expect.objectContaining({ month: "2026-06", source: "s1-import", netCharge: "100.00", paidAmount: "0.00", status: "unpaid" }),
    ]);
  });

  it("detects S1 duplicate months for payment-node charges while ignoring reversals and credit payments", async () => {
    await fixture.pool.query(`
      INSERT INTO ledger (charge_plugin, charge_plugin_key, charge_plugin_config_id, amount, ea_id, reference_type, reference_id, statement_ymd, data) VALUES
        ('sitespecific-bao-dp', 'nat-1', 'dp-config', 150.00, 'ea', 'dp_election', 'elec-1', '2026-01-01', '{"billingMonth":"2026-01"}'),
        ('sitespecific-bao-dp', 'nat-2', 'dp-config', 150.00, 'ea', 'dp_election', 'elec-1', '2026-02-01', '{"billingMonth":"2026-02"}'),
        ('sitespecific-bao-dp', 'nat-3', 'dp-config', 150.00, 'ea', 'dp_election', 'elec-1', '2026-03-01', '{"billingMonth":"2026-03"}')
    `);
    await fixture.pool.query(`
      INSERT INTO ledger (charge_plugin, charge_plugin_key, amount, ea_id, reference_type, reference_id, statement_ymd) VALUES
        -- 2026-01: positive S1 payment-node charge + negative credit payment -> duplicate month
        ('s1-import', 'ar-1',  150.00, 'ea', 'payment', 'p-charge', '2026-01-01'),
        ('s1-import', 'ar-2', -150.00, 'ea', 'payment', 'p-credit', '2026-01-01'),
        -- 2026-02: positive S1 payment-node charge fully reversed on charge-directed payment -> not a duplicate
        ('s1-import', 'ar-3',  150.00, 'ea', 'payment', 'p-charge', '2026-02-01'),
        ('s1-import', 'ar-4', -150.00, 'ea', 'payment', 'p-charge', '2026-02-01'),
        -- 2026-03: negative S1 credit payment only -> not a duplicate
        ('s1-import', 'ar-5', -150.00, 'ea', 'payment', 'p-credit', '2026-03-01')
    `);

    const duplicates = await fixture.storage.baoLedger.listDpS1DuplicateMonths("dp", "dp-config");
    expect(duplicates).toEqual([
      { workerId: "worker", ym: "2026-01", nativeCents: 15000, importedCents: 15000 },
    ]);
  });
});
