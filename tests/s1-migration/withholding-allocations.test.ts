import { beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";

/**
 * S1 withheld amounts loader (operator ruling 2026-12-03): S1's per-worker
 * `allocate` on a month's smf:ehrs parent becomes withholding allocations on
 * the migrated main upload, with consumption inferred from migrated payments.
 *
 * Runs only against the isolated PostgreSQL cluster:
 *   npx vitest run -c vitest.wizard-isolated.config.ts tests/s1-migration/withholding-allocations.test.ts
 */
const fixture = vi.hoisted(() => ({ accountId: "" }));
vi.mock("../../server/logger", () => ({
  storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
// The wizard's own account resolution, pinned to the fixture fund account.
vi.mock("../../server/plugins/wizards/engine/types/bao-withholding-account", () => ({
  resolveBaoWithholdingAccount: vi.fn(async () => ({ ok: true, accountId: fixture.accountId })),
}));
import { db, databaseSourceInfo } from "../../server/storage/db";
import { storage } from "../../server/storage";
import * as schema from "../../shared/schema";
import {
  s1EmployerWizards, migratedUploadWizardId, type MigratedUploadSource,
} from "../../server/plugins/system/oneoff/plugins/s1-migration/employer-wizards";
import { ensureIdMap } from "../../scripts/s1-migration/lib/idmap";
import {
  classifyConsumption,
  EXPLICIT_CONSUMPTION_RULINGS,
  syncWithholdingAllocations,
} from "../../scripts/s1-migration/lib/withholding-allocations";
import "../../server/plugins/ledger/charge/plugins/sitespecific-bao-er-report-to-ee-allocation";
import { getChargePlugin } from "../../server/plugins/ledger/charge/registry";
import { TriggerType } from "../../server/plugins/ledger/charge/types";

const EMPLOYER_NID = 7101, YEAR = 2089;
const W1 = 501, W2 = 502, W2_MERGED_AWAY = 503;
const FEED = { a: 8101, b: 8102, c: 8103, d: 8104, e: 8105 };
const PARENT = { a: 9101, b: 9102, c: 9103, d: 9104, e: 9105 };

const v = (value: unknown) => [{ value }];
async function stage(bundle: string, nid: number, fields: Record<string, unknown>) {
  await db.execute(sql`INSERT INTO s1_staging.records (bundle, nid, created, fields)
    VALUES (${bundle}, ${nid}, 1700000000, ${JSON.stringify(fields)}::jsonb)
    ON CONFLICT (bundle, nid) DO UPDATE SET fields = EXCLUDED.fields`);
}
const stageParent = (nid: number, feedNid: number, month: number, workers: Record<string, string>, total?: string) =>
  stage("sirius_log", nid, {
    field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${EMPLOYER_NID}/${YEAR}/${month}`),
    field_sirius_log_handler: [{ target_id: EMPLOYER_NID }, { target_id: feedNid }],
    field_sirius_json: v(JSON.stringify({ allocate: {
      total: total ?? Object.values(workers).reduce((a, b) => a + Number(b), 0).toFixed(2), workers } })),
  });
function source(feedNid: number, month: number): MigratedUploadSource {
  return {
    s1Import: { kind: "s1-employer-upload", version: 2, feedNid, parentNid: 9000, employerNid: EMPLOYER_NID,
      sourceType: "sirius_smf_feed_ehrs", sourceStatus: "complete", createdEpoch: 1700000000, changedEpoch: null,
      postComplete: true, reviewComplete: null },
    year: YEAR, month, wizardType: "bao_monthly_hours", siblingFeedNids: [],
  };
}
const allocations = async (wizardId: string) => (await db.execute(sql`
  SELECT a.*, a.amount::text AS amount_text, ea.account_id, ea.entity_id AS ea_worker
  FROM sitespecific_bao_withholding_allocations a JOIN ledger_ea ea ON ea.id = a.worker_ea_id
  WHERE a.wizard_id = ${wizardId} ORDER BY a.amount`)).rows as any[];
const ledgerCount = async () => Number(((await db.execute(sql`SELECT count(*)::int AS n FROM ledger`)).rows[0] as any).n);

describe.skipIf((databaseSourceInfo as any).source !== "isolated-test").sequential("S1 withheld amounts loader", () => {
  let employerId: string, worker1: string, worker2: string, paymentType: string, employerEa: string, s1Account: string;
  let paymentSeq = 0;
  /** A migrated, S1-allocated payment with its migrated worker credits on S1's account. */
  async function migratedPayment(amount: string, credits: Array<[string, string]>, s1Nid?: number) {
    const [p] = await db.insert(schema.ledgerPayments).values({ status: "cleared", allocated: true, amount,
      paymentType, ledgerEaId: employerEa,
      details: { source: "s1-migration", s1Nid: s1Nid ?? 60000 + ++paymentSeq, s1LedgerAllocated: "Yes" } }).returning();
    for (const [workerId, credit] of credits) {
      const ea = await storage.ledger.ea.getOrCreate("worker", workerId, s1Account);
      await db.insert(schema.ledger).values({ chargePlugin: "s1-import", chargePluginKey: `ar-${p.id}-${workerId}`,
        amount: `-${credit}`, eaId: ea.id, referenceType: "payment", referenceId: p.id, statementYmd: "2089-01-01" });
    }
    return p.id;
  }

  beforeAll(async () => {
    await db.execute(sql`CREATE SCHEMA IF NOT EXISTS s1_staging`);
    await ensureIdMap();
    await db.execute(sql`CREATE TABLE IF NOT EXISTS s1_staging.records (bundle text NOT NULL, nid bigint NOT NULL,
      vid bigint, title text, uid bigint, status integer, created bigint, changed bigint,
      fields jsonb NOT NULL DEFAULT '{}'::jsonb, content_hash text, extracted_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (bundle, nid))`);
    const [industry] = await db.insert(schema.optionsIndustry).values({ name: "Event Center" }).returning();
    const [employer] = await db.insert(schema.employers).values({ name: "Synthetic Employer", industryId: industry.id }).returning();
    employerId = employer.id;
    const [fund] = await db.insert(schema.ledgerAccounts).values({ name: "Synthetic Fund" }).returning();
    const [s1] = await db.insert(schema.ledgerAccounts).values({ name: "Synthetic S1 Account" }).returning();
    fixture.accountId = fund.id; s1Account = s1.id;
    const [type] = await db.insert(schema.optionsLedgerPaymentType).values({ name: "Check" }).returning();
    paymentType = type.id;
    employerEa = (await storage.ledger.ea.getOrCreate("employer", employerId, s1Account)).id;
    worker1 = (await storage.workers.createWorker("Synthetic worker one")).id;
    worker2 = (await storage.workers.createWorker("Synthetic worker two")).id;
    await db.execute(sql`INSERT INTO s1_staging.id_map (entity, s1_id, s2_id, loader) VALUES
      ('employer', ${EMPLOYER_NID}, ${employerId}, 'fixture'),
      ('worker', ${W1}, ${worker1}, 'fixture'), ('worker', ${W2}, ${worker2}, 'fixture')`);
    // S1 merged worker 503 into 502; 503 has no mapping of its own (snapshot format with PII canary).
    await stage("sirius_log", 9199, { field_sirius_log_category: v("sirius_worker"), field_sirius_log_type: v("merge"),
      field_sirius_log_handler: [{ target_id: W2 }],
      field_sirius_json: v(JSON.stringify({
        snapshot: {
          merge: { removed_worker_nid: W2_MERGED_AWAY, kept_worker_nid: W2 },
          worker: { nid: W2_MERGED_AWAY, title: "Synthetic Snapshot PII" },
          contact: { display_name: "Synthetic Contact PII" },
        },
      })) });
    for (const [key, month] of [["a", 1], ["b", 2], ["c", 3], ["d", 4], ["e", 5]] as const) {
      await stage("sirius_feed", FEED[key], { field_sirius_type: v("sirius_smf_feed_ehrs"), field_sirius_feed_status: v("complete") });
      await s1EmployerWizards.reconcile(source(FEED[key], month), 2, false);
    }
  });

  it("lands rows on the right wizard, worker and EA, following the merge map; no match stays selectable", async () => {
    await stageParent(PARENT.a, FEED.a, 1, { [W1]: "10.00", [W2_MERGED_AWAY]: "25.50" });
    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.rejects.counts).toEqual({});
    expect(run.verifyFailures).toBe(0);
    const rows = await allocations(migratedUploadWizardId(FEED.a));
    expect(rows.map(r => [r.worker_id, r.amount_text, r.account_id, r.ea_worker, r.employer_id, r.year, r.month,
      r.consumed_by_payment_id])).toEqual([
      [worker1, "10.00", fixture.accountId, worker1, employerId, YEAR, 1, null],
      [worker2, "25.50", fixture.accountId, worker2, employerId, YEAR, 1, null],
    ]);
    expect(rows.map(r => r.data)).toEqual([
      { s1: { parentNid: PARENT.a, workerNid: W1 } }, { s1: { parentNid: PARENT.a, workerNid: W2_MERGED_AWAY } }]);
    expect(JSON.stringify(run.detail)).not.toContain("Synthetic");
  });

  it("marks an exact payment match consumed without creating ledger entries", async () => {
    const payment = await migratedPayment("12.00", [[worker1, "5.00"], [worker2, "7.00"]]);
    await stageParent(PARENT.b, FEED.b, 2, { [W1]: "5.00", [W2]: "7.00" });
    const before = await ledgerCount();
    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.rejects.counts).toEqual({});
    expect(await ledgerCount()).toBe(before);
    const rows = await allocations(migratedUploadWizardId(FEED.b));
    expect(rows).toHaveLength(2);
    expect(rows.every(r => r.consumed_by_payment_id === payment)).toBe(true);
  });

  it("rejects two matching payments as ambiguous and writes nothing for the month", async () => {
    await migratedPayment("9.00", [[worker1, "9.00"]]);
    await migratedPayment("9.00", [[worker1, "9.00"]]);
    await stageParent(PARENT.c, FEED.c, 3, { [W1]: "9.00" });
    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.rejects.counts).toEqual({ allocation_consumption_ambiguous: 1 });
    expect(await allocations(migratedUploadWizardId(FEED.c))).toEqual([]);
    await db.execute(sql`DELETE FROM s1_staging.records WHERE nid = ${PARENT.c}`);
  });

  it("changes nothing on a rerun", async () => {
    const before = [...await allocations(migratedUploadWizardId(FEED.a)), ...await allocations(migratedUploadWizardId(FEED.b))];
    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.summary).toMatchObject({ created: 0, updated: 0, deleted: 0, unchanged: 2 });
    expect(run.detail.counts).toMatchObject({ rowsCreated: 0, rowsUpdated: 0, rowsDeleted: 0 });
    const after = [...await allocations(migratedUploadWizardId(FEED.a)), ...await allocations(migratedUploadWizardId(FEED.b))];
    expect(after).toEqual(before);
  });

  it("updates and removes unconsumed rows before handoff, never touches a consumed upload", async () => {
    await stageParent(PARENT.a, FEED.a, 1, { [W1]: "11.00" });
    await stageParent(PARENT.b, FEED.b, 2, { [W1]: "99.00" });
    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.detail.counts).toMatchObject({ rowsUpdated: 1, rowsDeleted: 1, monthsConsumedKept: 1, consumedKeptDiffers: 1 });
    expect((await allocations(migratedUploadWizardId(FEED.a))).map(r => [r.worker_id, r.amount_text])).toEqual([[worker1, "11.00"]]);
    expect((await allocations(migratedUploadWizardId(FEED.b))).map(r => r.amount_text)).toEqual(["5.00", "7.00"]);
  });

  it("keeps inferred consumption through an ordinary save of the migrated payment", async () => {
    const id = migratedUploadWizardId(FEED.b);
    const [row] = await allocations(id);
    const payment = row.consumed_by_payment_id;
    vi.spyOn(storage.pluginConfigs, "search").mockResolvedValueOnce(
      [{ config: { id: "cfg-upload-source" }, subsidiary: { scope: "global", account: s1Account } }] as any);
    const result = await getChargePlugin("bao-er-report-to-ee-allocation")!.execute({
      trigger: TriggerType.PAYMENT_SAVED, paymentId: payment, amount: "12.00", status: "cleared",
      ledgerEaId: employerEa, accountId: s1Account, entityType: "employer", entityId: employerId,
      dateReceived: null, dateCleared: null, memo: "edited memo", paymentTypeId: paymentType,
      details: { source: "s1-migration", s1LedgerAllocated: "Yes" },
    } as any, { id: "cfg-upload-source", account: s1Account } as any);
    expect(result).toMatchObject({ success: true, message: "Payment carries no upload source" });
    expect((await allocations(id)).every(r => r.consumed_by_payment_id === payment)).toBe(true);
  });

  it("matches existing credits even when S1's header total disagrees with its worker amounts", async () => {
    const payment = await migratedPayment("90.00", [[worker1, "40.00"], [worker2, "50.00"]]);
    await stageParent(PARENT.d, FEED.d, 4, { [W1]: "40.00", [W2]: "50.00" }, "100.00");
    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.rejects.counts).toEqual({});
    expect(run.detail.counts).toMatchObject({ totalMismatch: 1 });
    const rows = await allocations(migratedUploadWizardId(FEED.d));
    expect(rows.map(r => r.consumed_by_payment_id)).toEqual([payment, payment]);
  });

  it("removes earlier unconsumed rows when S1's total drops to zero", async () => {
    await stageParent(PARENT.e, FEED.e, 5, { [W1]: "3.00" });
    await syncWithholdingAllocations({ dryRun: false });
    expect(await allocations(migratedUploadWizardId(FEED.e))).toHaveLength(1);
    await stageParent(PARENT.e, FEED.e, 5, {}, "0");
    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.rejects.counts).toEqual({});
    expect(run.detail.counts).toMatchObject({ zeroTotal: 1, monthsEmptied: 1 });
    expect(await allocations(migratedUploadWizardId(FEED.e))).toEqual([]);
    const rerun = await syncWithholdingAllocations({ dryRun: false });
    expect(rerun.detail.counts).toMatchObject({ monthsEmptied: 0, rowsDeleted: 0 });
  });

  it("leaves a wizard's rows alone once S2 work has started on it", async () => {
    const id = migratedUploadWizardId(FEED.a);
    await db.execute(sql`UPDATE wizards SET data = data || '{"progress":{"process":{"status":"completed"}}}'::jsonb WHERE id = ${id}`);
    await stageParent(PARENT.a, FEED.a, 1, { [W1]: "42.00", [W2]: "1.00" });
    const before = await allocations(id);
    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.detail.counts).toMatchObject({ monthsHandedOff: 1 });
    expect(await allocations(id)).toEqual(before);
  });

  it("skips non-Event-Center (Hospitality) allocations before parsing and empties previously imported unconsumed rows", async () => {
    const HOSP_EMPLOYER_NID = 7201, HOSP_FEED = 8201, HOSP_PARENT_INVALID = 9201, HOSP_PARENT_PRIOR = 9202, HOSP_FEED_PRIOR = 8202;
    const [hospInd] = await db.insert(schema.optionsIndustry).values({ name: "Hospitality" }).returning();
    const [hospEmp] = await db.insert(schema.employers).values({ name: "Synthetic Hospitality", industryId: hospInd.id }).returning();
    await db.execute(sql`INSERT INTO s1_staging.id_map (entity, s1_id, s2_id, loader)
      VALUES ('employer', ${HOSP_EMPLOYER_NID}, ${hospEmp.id}, 'fixture')`);
    for (const [feedNid, month] of [[HOSP_FEED, 6], [HOSP_FEED_PRIOR, 7]] as const) {
      await stage("sirius_feed", feedNid, { field_sirius_type: v("sirius_smf_feed_ehrs"), field_sirius_feed_status: v("complete") });
      await s1EmployerWizards.reconcile({
        s1Import: { kind: "s1-employer-upload", version: 2, feedNid, parentNid: 9200, employerNid: HOSP_EMPLOYER_NID,
          sourceType: "sirius_smf_feed_ehrs", sourceStatus: "complete", createdEpoch: 1700000000, changedEpoch: null,
          postComplete: true, reviewComplete: null },
        year: YEAR, month, wizardType: "bao_monthly_hours", siblingFeedNids: [],
      }, 2, false);
    }
    // Invalid Hospitality parent (blank key + sub-cent amount) — must skip without raising allocation_invalid.
    await stage("sirius_log", HOSP_PARENT_INVALID, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${HOSP_EMPLOYER_NID}/${YEAR}/6`),
      field_sirius_log_handler: [{ target_id: HOSP_EMPLOYER_NID }, { target_id: HOSP_FEED }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "100.00", workers: { "": "50.00", [W1]: "50.005" } } })),
    });
    // Previously imported unconsumed Hospitality row — must be emptied on reconcile.
    await stage("sirius_log", HOSP_PARENT_PRIOR, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${HOSP_EMPLOYER_NID}/${YEAR}/7`),
      field_sirius_log_handler: [{ target_id: HOSP_EMPLOYER_NID }, { target_id: HOSP_FEED_PRIOR }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "500.00", workers: { [W1]: "500.00" } } })),
    });
    const priorWizId = migratedUploadWizardId(HOSP_FEED_PRIOR);
    const worker1Ea = (await storage.ledger.ea.getOrCreate("worker", worker1, fixture.accountId)).id;
    await db.execute(sql`
      INSERT INTO sitespecific_bao_withholding_allocations
        (wizard_id, employer_id, year, month, worker_id, worker_ea_id, amount, data)
      VALUES (${priorWizId}, ${hospEmp.id}, ${YEAR}, 7, ${worker1}, ${worker1Ea}, '500.00',
        ${JSON.stringify({ s1: { parentNid: HOSP_PARENT_PRIOR, workerNid: W1 } })}::jsonb)`);
    expect(await allocations(priorWizId)).toHaveLength(1);

    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.rejects.counts).toEqual({});
    expect(run.verifyFailures).toBe(0);
    expect(run.detail.counts).toMatchObject({ nonEventCenterSkipped: 2, monthsEmptied: 1, rowsDeleted: 1 });
    expect(await allocations(migratedUploadWizardId(HOSP_FEED))).toEqual([]);
    expect(await allocations(priorWizId)).toEqual([]);

    // Identical rerun deletes nothing further.
    const rerun = await syncWithholdingAllocations({ dryRun: false });
    expect(rerun.rejects.counts).toEqual({});
    expect(rerun.detail.counts).toMatchObject({ nonEventCenterSkipped: 2, monthsEmptied: 0, rowsDeleted: 0 });
  });

  it("lets a unique exact match beat a coincidental same-total partial, and ignores already-consumed partials", async () => {
    const FEED_EXACT = 8301, PARENT_EXACT = 9301;
    const FEED_UNCONSUMED = 8302, PARENT_UNCONSUMED = 9302;
    for (const [feedNid, month] of [[FEED_EXACT, 8], [FEED_UNCONSUMED, 9]] as const) {
      await stage("sirius_feed", feedNid, { field_sirius_type: v("sirius_smf_feed_ehrs"), field_sirius_feed_status: v("complete") });
      await s1EmployerWizards.reconcile(source(feedNid, month), 2, false);
    }
    // Two $75 payments with different worker splits: exactMatch matches PARENT_EXACT;
    // otherMonthSplit has the same $75 total but different workers (coincidental partial).
    const exactPay = await migratedPayment("75.00", [[worker1, "50.00"], [worker2, "25.00"]]);
    await migratedPayment("75.00", [[worker1, "25.00"], [worker2, "50.00"]]);
    await stageParent(PARENT_EXACT, FEED_EXACT, 8, { [W1]: "50.00", [W2]: "25.00" });

    // PARENT_UNCONSUMED totals $12.00 (different split from FEED.b's already-consumed $12.00 payment).
    // Because FEED.b's $12.00 payment is already consumed by FEED.b, it must not block PARENT_UNCONSUMED.
    await stageParent(PARENT_UNCONSUMED, FEED_UNCONSUMED, 9, { [W1]: "12.00" });

    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.rejects.counts).toEqual({});
    expect(run.verifyFailures).toBe(0);
    const exactRows = await allocations(migratedUploadWizardId(FEED_EXACT));
    expect(exactRows).toHaveLength(2);
    expect(exactRows.every(r => r.consumed_by_payment_id === exactPay)).toBe(true);
    const unconsumedRows = await allocations(migratedUploadWizardId(FEED_UNCONSUMED));
    expect(unconsumedRows).toHaveLength(1);
    expect(unconsumedRows[0].consumed_by_payment_id).toBeNull();
  });

  it("applies explicit operator-ruled pairings for identical-roster months and fails closed on drift", async () => {
    // Pure unit checks for EXPLICIT_CONSUMPTION_RULINGS integrity and fail-closed behavior.
    const entries = Object.entries(EXPLICIT_CONSUMPTION_RULINGS);
    expect(entries).toHaveLength(14);
    const paidNids = entries
      .filter(([, r]) => r.kind === "payment")
      .map(([, r]) => (r as { kind: "payment"; paymentS1Nid: number }).paymentS1Nid);
    expect(paidNids).toHaveLength(13);
    expect(new Set(paidNids).size).toBe(13);

    const desired = new Map([[worker1, 5000]]);
    const mkPay = (paymentId: string, s1Nid: number, cents: number) => ({
      paymentId, s1Nid, employerId, amountCents: cents,
      workers: new Map([[worker1, cents]]), unresolvedWorkerEntries: 0, consumingWizards: new Set<string>(),
    });
    // Two identical payments: explicit ruling picks the named payment NID.
    expect(classifyConsumption(
      employerId, "wiz-1", [5000], desired,
      [mkPay("p-1", 18464535, 5000), mkPay("p-2", 18867859, 5000)],
      EXPLICIT_CONSUMPTION_RULINGS["17302790/2026-07"],
    )).toEqual({ kind: "exact", paymentId: "p-1" });
    // Fail closed if the named payment's worker vector no longer matches.
    expect(classifyConsumption(
      employerId, "wiz-1", [5000], desired,
      [mkPay("p-1", 18464535, 2500), mkPay("p-2", 18867859, 5000)],
      EXPLICIT_CONSUMPTION_RULINGS["17302790/2026-07"],
    )).toEqual({ kind: "ambiguous", exact: 1, partial: 0 });
    // Excluded-payments ruling (DreamWorks 2026-10, parent 18915241) ignores Aug/Sep payments
    // so the unpaid month imports as unconsumed, but matches if a new payment arrives later.
    const dwRuling = EXPLICIT_CONSUMPTION_RULINGS["17299102/2026-10"];
    expect(classifyConsumption(
      employerId, "wiz-oct", [5000], desired,
      [mkPay("p-aug", 18867144, 5000), mkPay("p-sep", 18867360, 5000)],
      dwRuling, 18915241,
    )).toEqual({ kind: "none" });
    expect(classifyConsumption(
      employerId, "wiz-oct", [5000], desired,
      [mkPay("p-aug", 18867144, 5000), mkPay("p-sep", 18867360, 5000), mkPay("p-oct", 19200001, 5000)],
      dwRuling, 18915241,
    )).toEqual({ kind: "exact", paymentId: "p-oct" });
    // Wrong parentNid does not bypass ambiguity.
    expect(classifyConsumption(
      employerId, "wiz-oct", [5000], desired,
      [mkPay("p-aug", 18867144, 5000), mkPay("p-sep", 18867360, 5000)],
      dwRuling, 99999999,
    )).toEqual({ kind: "ambiguous", exact: 2, partial: 0 });

    // End-to-end DB check: two identical-roster months for DreamWorks (2026-08 paid by 18867144,
    // 2026-10 parent 18915241 unpaid despite identical Sep payment 18867360).
    const DW_EMP_NID = 17299102, FEED_AUG = 8401, FEED_OCT = 8402, PARENT_AUG = 9401, PARENT_OCT = 18915241;
    const [ecInd] = (await db.execute(sql`SELECT id FROM options_industries WHERE lower(btrim(name)) = 'event center' LIMIT 1`)).rows as any[];
    const [dwEmp] = await db.insert(schema.employers).values({ name: "Synthetic DW", industryId: ecInd.id }).returning();
    const dwEmpEa = (await storage.ledger.ea.getOrCreate("employer", dwEmp.id, s1Account)).id;
    await db.execute(sql`INSERT INTO s1_staging.id_map (entity, s1_id, s2_id, loader)
      VALUES ('employer', ${DW_EMP_NID}, ${dwEmp.id}, 'fixture')`);
    for (const [feedNid, month] of [[FEED_AUG, 8], [FEED_OCT, 10]] as const) {
      await stage("sirius_feed", feedNid, { field_sirius_type: v("sirius_smf_feed_ehrs"), field_sirius_feed_status: v("complete") });
      await s1EmployerWizards.reconcile({
        s1Import: { kind: "s1-employer-upload", version: 2, feedNid, parentNid: 9400, employerNid: DW_EMP_NID,
          sourceType: "sirius_smf_feed_ehrs", sourceStatus: "complete", createdEpoch: 1700000000, changedEpoch: null,
          postComplete: true, reviewComplete: null },
        year: 2026, month, wizardType: "bao_monthly_hours", siblingFeedNids: [],
      }, 2, false);
    }
    const mkDwPay = async (s1Nid: number) => {
      const [p] = await db.insert(schema.ledgerPayments).values({ status: "cleared", allocated: true, amount: "50.00",
        paymentType, ledgerEaId: dwEmpEa,
        details: { source: "s1-migration", s1Nid, s1LedgerAllocated: "Yes" } }).returning();
      const ea = await storage.ledger.ea.getOrCreate("worker", worker1, s1Account);
      await db.insert(schema.ledger).values({ chargePlugin: "s1-import", chargePluginKey: `ar-${p.id}-${worker1}`,
        amount: "-50.00", eaId: ea.id, referenceType: "payment", referenceId: p.id, statementYmd: "2026-08-01" });
      return p.id;
    };
    const payAug = await mkDwPay(18867144);
    await mkDwPay(18867360); // Sep payment, identical roster
    await stage("sirius_log", PARENT_AUG, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${DW_EMP_NID}/2026/8`),
      field_sirius_log_handler: [{ target_id: DW_EMP_NID }, { target_id: FEED_AUG }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "50.00", workers: { [W1]: "50.00" } } })),
    });
    await stage("sirius_log", PARENT_OCT, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${DW_EMP_NID}/2026/10`),
      field_sirius_log_handler: [{ target_id: DW_EMP_NID }, { target_id: FEED_OCT }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "50.00", workers: { [W1]: "50.00" } } })),
    });

    const run = await syncWithholdingAllocations({ dryRun: false });
    expect(run.rejects.counts).toEqual({});
    expect(run.verifyFailures).toBe(0);
    expect(run.detail.counts).toMatchObject({ explicitRulingsApplied: 2 });
    const augRows = await allocations(migratedUploadWizardId(FEED_AUG));
    expect(augRows).toHaveLength(1);
    expect(augRows[0].consumed_by_payment_id).toBe(payAug);
    const octRows = await allocations(migratedUploadWizardId(FEED_OCT));
    expect(octRows).toHaveLength(1);
    expect(octRows[0].consumed_by_payment_id).toBeNull();
  });
});
