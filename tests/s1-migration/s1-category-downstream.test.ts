/**
 * Spec tests 13–14: what downstream S2 readers see once imported S1 rows are
 * routed by category and carry the payment's statement month.
 *
 * 13 runs the REAL EE Contributions eligibility plugin; the ledger is an
 * in-memory set of imported rows placed on accounts by the migration's own
 * routing, and `getOutstandingStatementMonths` mirrors the storage SQL
 * (per-month net > 0 on the EA, evaluated month excluded).
 * 14 runs the REAL invoice storage `getDetails` over a scripted query client.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  rows: [] as Array<{ account: string; ymd: string; cents: number }>,
  queue: [] as unknown[][],
}));

vi.mock("../../server/storage/database", () => ({
  storage: {
    ledger: {
      accounts: { get: vi.fn(async (id: string) => ({ id })) },
      ea: { getByEntityAndAccount: vi.fn(async (_t: string, workerId: string, accountId: string) => ({ id: `${workerId}:${accountId}` })) },
      entries: {
        getOutstandingStatementMonths: vi.fn(async (eaId: string, excluded: { year: number; month: number }) => {
          const account = eaId.split(":")[1];
          const net = new Map<string, number>();
          for (const r of h.rows.filter(r => r.account === account)) {
            const key = r.ymd.slice(0, 7);
            net.set(key, (net.get(key) ?? 0) + r.cents);
          }
          const months = [...net].filter(([, c]) => c > 0).map(([k]) => ({ year: Number(k.slice(0, 4)), month: Number(k.slice(5, 7)) }))
            .filter(m => !(m.year === excluded.year && m.month === excluded.month))
            .sort((a, b) => a.year - b.year || a.month - b.month);
          return { count: months.length, months };
        }),
      },
    },
    workers: { getWorker: vi.fn(async (id: string) => ({ id, contactId: null })) },
    contacts: { getContact: vi.fn(async () => undefined) },
    employers: { getEmployer: vi.fn(async (id: string) => ({ id })) },
    workerTrustElections: { getActiveByWorkerAsOf: vi.fn() },
    workerRelations: { findActiveBetween: vi.fn() },
  },
}));
vi.mock("../../server/modules/components", () => ({ getEnabledComponentIds: vi.fn(async () => ["sitespecific.bao"]) }));

// Scripted drizzle client for getDetails: every awaited query chain resolves
// to the next queued result set, in call order.
vi.mock("../../server/storage/transaction-context", () => {
  const chain = (): any => new Proxy(function () {}, {
    get: (_t, prop) => prop === "then"
      ? (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
          const next = h.queue.shift();
          return next ? resolve(next) : reject(new Error("unscripted query"));
        }
      : () => chain(),
  });
  return { getClient: () => ({ select: () => chain() }), onAfterCommit: vi.fn(), runInTransaction: vi.fn() };
});

import { evaluateEligibilityRules } from "../../server/plugins/trust/eligibility/executor";
import { registerTrustEligibilityKind } from "../../server/plugins/trust/eligibility";
import { validateCategoryRouting, parseCategoryAccountSetting, targetAccountForCategory } from "../../scripts/s1-migration/lib/category-accounts";
import { createLedgerStorage } from "../../server/storage/ledger";

registerTrustEligibilityKind();

const EE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const COBRA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const routing = validateCategoryRouting({
  setting: parseCategoryAccountSetting(JSON.stringify({ cobra: COBRA, domestic_partnership: "dp", ee_hours_purchase: "echp", ee_contribution: EE })),
  accounts: [COBRA, "dp", "echp", EE].map(id => ({ id, siriusId: null, isActive: true, currencyCode: "USD" })),
  plugins: {
    cobra: { accountId: COBRA, ambiguous: false },
    domestic_partnership: { accountId: "dp", ambiguous: false },
    ee_hours_purchase: { accountId: "echp", ambiguous: false },
    ee_contribution: { accountId: EE, ambiguous: false },
  },
  s1AccountMap: new Map([[301, EE]]),
});

/** Import S1-category-account rows the way T18 places them. */
function importRows(rows: Array<{ category: string | null; ymd: string; cents: number }>) {
  h.rows = rows.map(r => ({ account: targetAccountForCategory(routing, r.category).accountId, ymd: r.ymd, cents: r.cents }));
}
const evaluate = () => evaluateEligibilityRules([{
  pluginKey: "sitespecific-bao-ee-contributions",
  appliesTo: ["start", "continue"],
  config: { appliesTo: ["start", "continue"], accountId: EE },
}], { scanType: "continue", workerId: "w1", worker: { id: "w1", contactId: null } as any,
  employerId: "employer", asOfYear: 2026, asOfMonth: 12 });

describe("EE Contributions rule over category-routed imports (spec 13)", () => {
  it("two unpaid COBRA months no longer block once COBRA rows leave the EE account", async () => {
    importRows([
      { category: "cobra", ymd: "2026-08-01", cents: 50000 },
      { category: "cobra", ymd: "2026-09-01", cents: 50000 },
      { category: "ee_contribution", ymd: "2026-08-01", cents: 4000 },
      { category: "ee_contribution", ymd: "2026-08-01", cents: -4000 },
      { category: "ee_contribution", ymd: "2026-09-01", cents: 4000 },
      { category: "ee_contribution", ymd: "2026-09-01", cents: -4000 },
    ]);
    const [result] = await evaluate();
    expect(result.eligible).toBe(true);
    expect(h.rows.filter(r => r.account === COBRA)).toHaveLength(2);
  });
  it.each([["ee_contribution"], [null]])("two unpaid %s months still block", async category => {
    importRows([
      { category, ymd: "2026-08-01", cents: 4000 },
      { category, ymd: "2026-09-01", cents: 4000 },
    ]);
    const [result] = await evaluate();
    expect(result.eligible).toBe(false);
  });
});

describe("invoice placement by S1 statement month (spec 14)", () => {
  beforeEach(() => { h.queue = []; });
  it("a November allocation with statement month October is applied on October, not November", async () => {
    const ea = { id: "ea1", entityType: "worker", entityId: "w1", accountId: "ee" };
    const charge = { id: "c1", amount: "40.00", date: new Date("2026-10-05T12:00:00Z"), statementYmd: "2026-10-01",
      referenceType: null, referenceId: null, eaId: "ea1", memo: null, data: null };
    // T18 output: allocation dated in November (ledger.date untouched),
    // statement_ymd from the payment's S1 statement month.
    const alloc = { id: "a1", amount: "-40.00", date: new Date("2026-11-12T12:00:00Z"), statementYmd: "2026-10-01",
      referenceType: "payment", referenceId: "p1", eaId: "ea1", memo: null, data: null };
    const novCharge = { ...charge, id: "c2", date: new Date("2026-11-05T12:00:00Z"), statementYmd: "2026-11-01" };
    const detailRow = (entry: Record<string, unknown>) => ({ entry, ea, account: { id: "ee", name: "EE" },
      payment: entry.referenceType === "payment" ? { amount: "40.00", memo: null } : null,
      paymentType: entry.referenceType === "payment" ? { name: "Check", currencyCode: "USD" } : null });
    const script = () => [
      [ea], [{ id: "ee", name: "EE", data: null }],
      [charge, alloc, novCharge],
      [detailRow(novCharge), detailRow(alloc), detailRow(charge)],
      [{ paymentId: "p1", category: "financial" }],
      [{ siriusId: 7 }],
    ];
    const invoices = createLedgerStorage().invoices;

    h.queue = script();
    const october = await invoices.getDetails("ea1", 10, 2026);
    expect(october?.sections.paymentsApplied.entries.map(e => e.id)).toEqual(["a1"]);

    h.queue = script();
    const november = await invoices.getDetails("ea1", 11, 2026);
    expect(november?.sections.paymentsApplied.entries).toEqual([]);
  });
});
