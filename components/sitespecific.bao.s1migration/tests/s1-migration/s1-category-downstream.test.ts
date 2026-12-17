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
  cobraElections: [] as any[],
  cobraCases: [] as any[],
  cobraEvidence: [] as any[],
}));

vi.mock("../../../../server/storage/database", () => ({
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
    workerTrustElections: {
      getActiveByWorkerAsOf: vi.fn(),
      listByWorker: vi.fn(async () => h.cobraElections),
    },
    baoLedger: { getCobraLifecycleEvidence: vi.fn(async () => h.cobraEvidence) },
    baoCobraCases: {
      search: vi.fn(async () => h.cobraCases),
    },
    workerRelations: { findActiveBetween: vi.fn() },
  },
}));
vi.mock("../../../../server/modules/components", () => ({ getEnabledComponentIds: vi.fn(async () => ["sitespecific.bao"]) }));

// Scripted drizzle client for getDetails: every awaited query chain resolves
// to the next queued result set, in call order.
vi.mock("../../../../server/storage/transaction-context", () => {
  const chain = (): any => new Proxy(function () {}, {
    get: (_t, prop) => prop === "then"
      ? (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
          const next = h.queue.shift();
          return next ? resolve(next) : reject(new Error("unscripted query"));
        }
      : () => chain(),
  });
  return { getClient: () => ({ select: () => chain() }), onAfterCommit: vi.fn(), runOutsideTransaction: async (fn: any) => fn(),
  runInTransaction: vi.fn() };
});

import { evaluateEligibilityRules } from "../../../trust.benefits/server/plugins/trust/eligibility/executor";
import { registerTrustEligibilityKind } from "../../../trust.benefits/server/plugins/trust/eligibility";
import { validateCategoryRouting, parseCategoryAccountSetting, targetAccountForCategory } from "../../scripts/s1-migration/lib/category-accounts";
import { routeCategoryAr } from "../../scripts/s1-migration/lib/category-parity";
import { readPaymentStatementFields, serializeRawLedgerJson } from "../../scripts/s1-migration/lib/s1-payment-fields";
import { calculateDpPaymentState } from "../../../sitespecific.bao/server/modules/sitespecific/bao/dp-payment-state";
import { evaluateCobraCasePayment, computeCobraCasePaymentState } from "../../../sitespecific.bao/server/modules/sitespecific/bao/cobra-payment-state";
import { createLedgerStorage } from "../../../../server/storage/ledger";

import { alterHooks } from "@shared/alter";
import "../../../sitespecific.bao/server/plugins/trust/eligibility/plugins/sitespecific-bao-ee-contributions";
registerTrustEligibilityKind();
if (!alterHooks.isClosed()) alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });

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

describe("DP payment state with all DP charges and payments routed to DP", () => {
  it("routes pre-2026-11 and 2026-11+ DP charges and payments to the DP account cleanly", () => {
    // Both DP Adjustment - Charge nodes and DP payments carry domestic_partnership.
    const s1Rows: Array<{
      ym: string;
      cents: number;
      json: string | null;
      paymentFields?: Record<string, unknown>;
    }> = [
      { ym: "2026-09", cents: 20000, json: null, paymentFields: { field_sirius_payment_category: [{ value: "domestic_partnership" }], field_sirius_statement_month: [{ value: "2026-09-01 00:00:00" }] } },
      { ym: "2026-09", cents: -20000, json: null, paymentFields: { field_sirius_payment_category: [{ value: "domestic_partnership" }], field_sirius_statement_month: [{ value: "2026-09-01 00:00:00" }] } },
      { ym: "2026-10", cents: 20000, json: null, paymentFields: { field_sirius_payment_category: [{ value: "domestic_partnership" }], field_sirius_statement_month: [{ value: "2026-10-01 00:00:00" }] } },
      { ym: "2026-10", cents: -20000, json: null, paymentFields: { field_sirius_payment_category: [{ value: "domestic_partnership" }], field_sirius_statement_month: [{ value: "2026-10-01 00:00:00" }] } },
      { ym: "2026-11", cents: 20000, json: '{"category":"domestic_partnership"}' },
      { ym: "2026-11", cents: -20000, json: null, paymentFields: { field_sirius_payment_category: [{ value: "domestic_partnership" }], field_sirius_statement_month: [{ value: "2026-11-01 00:00:00" }] } },
      { ym: "2026-12", cents: 20000, json: '{"category":"domestic_partnership"}' },
    ];

    const routed = s1Rows.map((r) => ({
      ...r,
      account: routeCategoryAr(routing, {
        json: r.json,
        paymentFields: r.paymentFields ? readPaymentStatementFields(r.paymentFields) : undefined,
      }).accountId,
    }));

    const eeBalanceCents = routed.filter((r) => r.account === EE).reduce((s, r) => s + r.cents, 0);
    const dpBalanceCents = routed.filter((r) => r.account === "dp").reduce((s, r) => s + r.cents, 0);
    expect(eeBalanceCents).toBe(0);
    expect(dpBalanceCents).toBe(20000);

    const importedDpCharges = routed
      .filter((r) => r.account === "dp" && r.cents > 0)
      .map((r) => ({ ym: r.ym, cents: r.cents }));

    const state = calculateDpPaymentState({
      accountId: "dp",
      configId: "cfg-dp",
      balance: dpBalanceCents / 100,
      elections: [],
      entriesByElection: new Map(),
      importedMonths: importedDpCharges,
      dpRelations: [],
      workerId: "w1",
    });

    expect(state.balance).toBe("200.00");
    expect(state.months.map((m) => ({ month: m.month, status: m.status, paid: m.paidAmount }))).toEqual([
      { month: "2026-09", status: "paid", paid: "200.00" },
      { month: "2026-10", status: "paid", paid: "200.00" },
      { month: "2026-11", status: "paid", paid: "200.00" },
      { month: "2026-12", status: "unpaid", paid: "0.00" },
    ]);
  });

  it("attributes mysql2-object-staged DP charges to the worker's Domestic Partner tab", () => {
    const stagedJson = serializeRawLedgerJson({ category: "domestic_partnership" });
    const routedCharge = routeCategoryAr(routing, { json: stagedJson, paymentFields: undefined });
    expect(routedCharge.accountId).toBe("dp");

    const state = calculateDpPaymentState({
      accountId: "dp",
      configId: "cfg-dp",
      balance: 200,
      elections: [{
        id: "elec-1",
        workerId: "w1",
        startYmd: "2026-01-01",
        endYmd: null,
        relationshipIds: ["rel-dp-1"],
      } as any],
      entriesByElection: new Map(),
      importedMonths: [{ ym: "2026-11", cents: 20000 }],
      dpRelations: [{
        id: "rel-dp-1",
        worker1: "w1",
        worker2: "w-dp",
        startYmd: "2026-01-01",
        endYmd: null,
      } as any],
      workerId: "w1",
    });

    expect(state.balance).toBe("200.00");
    expect(state.months).toEqual([
      {
        month: "2026-11",
        electionId: "elec-1",
        dpRelationshipId: "rel-dp-1",
        dpWorkerId: "w-dp",
        source: "s1-import",
        netCharge: "200.00",
        paidAmount: "0.00",
        status: "unpaid",
      },
    ]);
  });
});

describe("migrated COBRA case obligations from mysql2-object-staged charges", () => {
  beforeEach(() => {
    h.cobraElections = [{
      id: "cobra-elec-1",
      workerId: "w1",
      enrollmentType: "cobra",
      startYmd: "2026-10-01",
      endYmd: null,
      benefitIds: ["ben-health"],
      data: { cobraCaseId: "case-1" },
    }];
    h.cobraCases = [{
      id: "case-1",
      coveredPersonWorkerId: "w1",
      source: "migrated",
      cobraEffectiveYmd: "2026-10-01",
      electionMadeYmd: "2026-10-05",
      initialPaymentDeadlineYmd: "2026-11-19",
      maxPeriodYmd: "2028-03-31",
    }];
    h.cobraEvidence = [];
  });

  it("surfaces routed COBRA charges as migrated case obligations and clears them when COBRA payment arrives", async () => {
    // 1) mysql2 returns a parsed object for ledger_json; staging serializes it verbatim and T18 routes to COBRA.
    const stagedChargeJson = serializeRawLedgerJson({ category: "cobra" });
    const chargeRoute = routeCategoryAr(routing, { json: stagedChargeJson, paymentFields: undefined });
    expect(chargeRoute).toEqual({ accountId: COBRA, bucket: "cobra" });

    // Unpaid October COBRA charge visible on migrated case obligation.
    h.cobraEvidence = [{
      ym: "2026-10",
      caseChargeCents: 0,
      paymentCents: 0,
      importedChargeCents: 50000,
      importedPaymentCents: 0,
      hasOtherObligation: false,
    }];
    const unpaid = await evaluateCobraCasePayment(h.cobraCases[0], "2026-10-20", COBRA);
    expect(unpaid.blockers).toEqual([]);
    expect(unpaid.balance).toBe("500.00");

    // 2) Once the COBRA payment allocation also lands on the COBRA account, case state becomes paid.
    const payRoute = routeCategoryAr(routing, {
      json: null,
      paymentFields: readPaymentStatementFields({
        field_sirius_payment_category: [{ value: "cobra" }],
        field_sirius_statement_month: [{ value: "2026-10-01 00:00:00" }],
      }),
    });
    expect(payRoute).toEqual({ accountId: COBRA, bucket: "cobra" });

    h.cobraEvidence = [{
      ym: "2026-10",
      caseChargeCents: 0,
      paymentCents: 0,
      importedChargeCents: 50000,
      importedPaymentCents: 50000,
      hasOtherObligation: false,
    }];
    const paidState = await computeCobraCasePaymentState(h.cobraCases[0], "2026-10-20", COBRA);
    expect(paidState).toEqual({
      state: "paid",
      balance: "0.00",
      accountId: COBRA,
    });
  });
});
