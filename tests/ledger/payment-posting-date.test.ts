import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null as any, als: null as any }));
vi.mock("../../server/storage/transaction-context", () => ({
  getClient: () => state.als.getStore() ?? state.db,
  runInTransaction: (fn: () => Promise<unknown>) =>
    state.als.getStore()
      ? fn()
      : state.db.transaction((tx: any) => state.als.run(tx, fn)),
  onAfterCommit: vi.fn(),
}));
vi.mock("../../server/storage/middleware/logging", () => ({
  defineLoggingConfig: (config: any) => config,
  withStorageLogging: (storage: any) => storage,
}));
vi.mock("../../server/storage", () => ({ storage: {} }));
vi.mock("../../server/logger", () => ({
  logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../../server/services/event-bus", () => ({
  eventBus: { emit: vi.fn() },
  EventType: {
    LEDGER_ENTRY_CREATED: "ledger_entry:created",
    LEDGER_ENTRY_UPDATED: "ledger_entry:updated",
    LEDGER_ENTRY_DELETED: "ledger_entry:deleted",
  },
}));

import { createLedgerEntryStorage } from "../../server/storage/ledger";

// Isolated local PostgreSQL verifying the real ON CONFLICT DO UPDATE CASE expression
// in storage.ledger.entries.bulkCreate without touching DATABASE_URL.
describe("payment ledger posting date upsert semantics (Postgres)", () => {
  let root: string;
  let pool: pg.Pool;
  let started = false;
  const entries = createLedgerEntryStorage();

  beforeAll(async () => {
    root = mkdtempSync(`${tmpdir()}/payment-posting-date-pg-`);
    execFileSync("initdb", ["-D", `${root}/data`, "-A", "trust", "-U", "postgres"], {
      stdio: "ignore",
    });
    execFileSync(
      "pg_ctl",
      ["-D", `${root}/data`, "-l", `${root}/pg.log`, "-o", `-k ${root} -h ''`, "-w", "start"],
      { stdio: "ignore" },
    );
    started = true;
    pool = new pg.Pool({ host: root, user: "postgres", database: "postgres" });
    state.als = new AsyncLocalStorage();
    state.db = drizzle(pool);
    await pool.query(`
      CREATE TABLE ledger_ea (
        id varchar PRIMARY KEY
      );
      CREATE TABLE ledger (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
        charge_plugin varchar NOT NULL,
        charge_plugin_key varchar NOT NULL,
        charge_plugin_config_id varchar,
        amount numeric(10, 2) NOT NULL,
        ea_id varchar NOT NULL REFERENCES ledger_ea(id) ON DELETE RESTRICT,
        reference_type varchar,
        reference_id varchar,
        date timestamp,
        memo text,
        data jsonb,
        statement_ymd date NOT NULL,
        UNIQUE (charge_plugin, charge_plugin_key)
      );
      INSERT INTO ledger_ea (id) VALUES ('ea-1'), ('ea-2');
    `);
  });

  beforeEach(async () => {
    await pool.query("DELETE FROM ledger");
  });

  afterAll(async () => {
    await pool?.end();
    if (started) {
      execFileSync("pg_ctl", ["-D", `${root}/data`, "-m", "immediate", "-w", "stop"], {
        stdio: "ignore",
      });
    }
    if (root) rmSync(root, { recursive: true, force: true });
  });

  const basePaymentEntry = (overrides: Record<string, unknown> = {}) => ({
    chargePlugin: "payment-simple-allocation",
    chargePluginKey: "cfg-1:pay-1",
    chargePluginConfigId: "cfg-1",
    amount: "-100.00",
    eaId: "ea-1",
    referenceType: "payment",
    referenceId: "pay-1",
    date: new Date("2026-03-01T10:00:00.000Z"),
    memo: "Initial memo",
    statementYmd: "2026-01-15",
    data: { paymentId: "pay-1" },
    ...overrides,
  });

  it("creates a payment entry with posting time while keeping prior-month statement_ymd", async () => {
    const postingTime = new Date("2026-03-01T10:00:00.000Z");
    const [row] = await entries.bulkCreate([
      basePaymentEntry({ date: postingTime, statementYmd: "2026-01-15" }),
    ]);
    expect(row.date).toEqual(postingTime);
    expect(row.statementYmd).toBe("2026-01-15");
  });

  it("preserves existing ledger.date on memo-only or same-statement-month re-saves", async () => {
    const originalPosting = new Date("2026-03-01T10:00:00.000Z");
    const laterSave = new Date("2026-03-10T14:30:00.000Z");

    const [created] = await entries.bulkCreate([basePaymentEntry({ date: originalPosting })]);
    const [memoUpdated] = await entries.bulkCreate([
      basePaymentEntry({ date: laterSave, memo: "Updated memo" }),
    ]);

    expect(memoUpdated.id).toBe(created.id);
    expect(memoUpdated.memo).toBe("Updated memo");
    expect(memoUpdated.date).toEqual(originalPosting);
    expect(memoUpdated.statementYmd).toBe("2026-01-15");
  });

  it("advances ledger.date when amount, sign, ea_id, or statement_ymd changes", async () => {
    const t0 = new Date("2026-03-01T10:00:00.000Z");
    const t1 = new Date("2026-03-02T10:00:00.000Z");
    const t2 = new Date("2026-03-03T10:00:00.000Z");
    const t3 = new Date("2026-03-04T10:00:00.000Z");
    const t4 = new Date("2026-03-05T10:00:00.000Z");

    await entries.bulkCreate([basePaymentEntry({ date: t0 })]);

    const [amountChanged] = await entries.bulkCreate([
      basePaymentEntry({ date: t1, amount: "-125.00" }),
    ]);
    expect(amountChanged.date).toEqual(t1);

    const [signFlipped] = await entries.bulkCreate([
      basePaymentEntry({ date: t2, amount: "125.00" }),
    ]);
    expect(signFlipped.date).toEqual(t2);

    const [eaChanged] = await entries.bulkCreate([
      basePaymentEntry({ date: t3, amount: "125.00", eaId: "ea-2" }),
    ]);
    expect(eaChanged.date).toEqual(t3);

    const [statementChanged] = await entries.bulkCreate([
      basePaymentEntry({ date: t4, amount: "125.00", eaId: "ea-2", statementYmd: "2026-02-01" }),
    ]);
    expect(statementChanged.date).toEqual(t4);
  });

  it("dates a re-cleared payment at re-creation time after cancel deletes its row", async () => {
    const t0 = new Date("2026-03-01T10:00:00.000Z");
    const t1 = new Date("2026-03-08T16:45:00.000Z");

    const [initial] = await entries.bulkCreate([basePaymentEntry({ date: t0 })]);
    await entries.delete(initial.id);

    const [recreated] = await entries.bulkCreate([basePaymentEntry({ date: t1 })]);
    expect(recreated.id).not.toBe(initial.id);
    expect(recreated.date).toEqual(t1);
  });

  it("keeps unconditional date updates for non-payment charge plugin upserts", async () => {
    const t0 = new Date("2026-03-01T10:00:00.000Z");
    const t1 = new Date("2026-03-09T12:00:00.000Z");

    const nonPayment = (date: Date) => ({
      chargePlugin: "hours-charge",
      chargePluginKey: "cfg-h:row-1",
      chargePluginConfigId: "cfg-h",
      amount: "75.00",
      eaId: "ea-1",
      referenceType: "hours",
      referenceId: "hrs-1",
      date,
      memo: "Hours charge",
      statementYmd: "2026-01-31",
      data: { hoursId: "hrs-1" },
    });

    const [created] = await entries.bulkCreate([nonPayment(t0)]);
    const [updated] = await entries.bulkCreate([nonPayment(t1)]);

    expect(updated.id).toBe(created.id);
    expect(updated.date).toEqual(t1);
  });
});
