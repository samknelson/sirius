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
vi.mock("../../../../server/logger", () => ({
  storageLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
import { db, databaseSourceInfo } from "../../../../server/storage/db";
import { storage } from "../../../../server/storage";
import * as schema from "../../../../shared/schema";
import {
  s1EmployerWizards, migratedUploadWizardId, type MigratedUploadSource,
} from "../../server/plugins/system/oneoff/plugins/s1-migration/employer-wizards";
import { ensureIdMap } from "../../scripts/s1-migration/lib/idmap";
import {
  classifyConsumption,
  EXPLICIT_CONSUMPTION_RULINGS,
  syncWithholdingAllocations,
  type ConsumptionStats,
} from "../../scripts/s1-migration/lib/withholding-allocations";
import "../../../sitespecific.bao/server/plugins/ledger/charge/plugins/sitespecific-bao-er-report-to-ee-allocation";
import { getChargePlugin } from "../../../../server/plugins/ledger/charge/registry";
import { TriggerType } from "../../../../server/plugins/ledger/charge/types";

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

describe.skipIf((databaseSourceInfo as any).source !== "isolated-test")("S1 withheld amounts loader", () => {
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
    // Two enabled global bao-hourly configs: only the Employer Contributions config
    // carries `withholdingAccount: true`, matching the production baseline with HWP.
    const erCfg = await storage.pluginConfigs.create({
      pluginKind: "charge", pluginId: "bao-hourly", enabled: true, name: "Synthetic BAO Hourly",
      ordering: 0, data: { withholdingAccount: true },
    });
    await storage.pluginConfigs.upsertSubsidiary("charge", {
      id: erCfg.id, scope: "global", employerId: null, account: fund.id,
    });
    const hwpCfg = await storage.pluginConfigs.create({
      pluginKind: "charge", pluginId: "bao-hourly", enabled: true, name: "Synthetic BAO Hourly - HWP",
      ordering: 1, data: { withholdingAccount: false },
    });
    await storage.pluginConfigs.upsertSubsidiary("charge", {
      id: hwpCfg.id, scope: "global", employerId: null, account: s1.id,
    });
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
    const mkPay = (paymentId: string, s1Nid: number, cents: number, paidOn: string | null = null) => ({
      paymentId, s1Nid, employerId, amountCents: cents, paidOn,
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

  it("applies the period date floor in classifyConsumption while keeping null-date payments and explicit rulings fail-closed", () => {
    const desired = new Map([[worker1, 60000]]);
    const mkPay = (
      paymentId: string,
      s1Nid: number,
      workers: Array<[string, number]>,
      paidOn: string | null,
    ) => ({
      paymentId,
      s1Nid,
      employerId,
      amountCents: workers.reduce((a, [, c]) => a + c, 0),
      paidOn,
      workers: new Map(workers),
      unresolvedWorkerEntries: 0,
      consumingWizards: new Set<string>(),
    });
    const newStats = (): ConsumptionStats => ({ paymentsSkippedBeforePeriod: 0, rulingPaymentBeforePeriod: 0 });

    // 1. Pre-period same-total partial payment resolves to `none` with counter incremented.
    const s1 = newStats();
    expect(classifyConsumption(
      employerId, "wiz-nov", [60000], desired,
      [mkPay("p-old", 16906470, [[worker2, 60000]], "2025-11-15")],
      undefined, undefined, "2026-11-01", s1,
    )).toEqual({ kind: "none" });
    expect(s1).toEqual({ paymentsSkippedBeforePeriod: 1, rulingPaymentBeforePeriod: 0 });

    // 2. Payment dated on the first day of the period or inside/after it still rejects as `ambiguous`.
    for (const date of ["2026-11-01", "2026-11-20", "2026-12-05"]) {
      const s = newStats();
      expect(classifyConsumption(
        employerId, "wiz-nov", [60000], desired,
        [mkPay("p-in", 19190001, [[worker2, 60000]], date)],
        undefined, undefined, "2026-11-01", s,
      )).toEqual({ kind: "ambiguous", exact: 0, partial: 1 });
      expect(s).toEqual({ paymentsSkippedBeforePeriod: 0, rulingPaymentBeforePeriod: 0 });
    }

    // 3. Null-date same-total payment is never skipped and fails closed as `ambiguous`.
    const sNull = newStats();
    expect(classifyConsumption(
      employerId, "wiz-nov", [60000], desired,
      [mkPay("p-null", 19190002, [[worker2, 60000]], null)],
      undefined, undefined, "2026-11-01", sNull,
    )).toEqual({ kind: "ambiguous", exact: 0, partial: 1 });
    expect(sNull).toEqual({ paymentsSkippedBeforePeriod: 0, rulingPaymentBeforePeriod: 0 });

    // 4. In-period exact match plus older identical same-total payment resolves to `exact`.
    const sExact = newStats();
    expect(classifyConsumption(
      employerId, "wiz-nov", [60000], desired,
      [
        mkPay("p-old-exact", 16906471, [[worker1, 60000]], "2025-11-15"),
        mkPay("p-new-exact", 19190003, [[worker1, 60000]], "2026-11-20"),
      ],
      undefined, undefined, "2026-11-01", sExact,
    )).toEqual({ kind: "exact", paymentId: "p-new-exact" });
    expect(sExact).toEqual({ paymentsSkippedBeforePeriod: 1, rulingPaymentBeforePeriod: 0 });

    // 5. Explicit `kind: "payment"` ruling still wins even if its payment predates periodStart,
    //    incrementing `rulingPaymentBeforePeriod`.
    const sRulingBefore = newStats();
    expect(classifyConsumption(
      employerId, "wiz-jul", [60000], desired,
      [mkPay("p-ruled", 18464535, [[worker1, 60000]], "2026-06-20")],
      EXPLICIT_CONSUMPTION_RULINGS["17302790/2026-07"], undefined, "2026-07-01", sRulingBefore,
    )).toEqual({ kind: "exact", paymentId: "p-ruled" });
    expect(sRulingBefore).toEqual({ paymentsSkippedBeforePeriod: 0, rulingPaymentBeforePeriod: 1 });

    // 6. Explicit `kind: "payment"` ruling with an in-period payment does not increment `rulingPaymentBeforePeriod`.
    const sRulingIn = newStats();
    expect(classifyConsumption(
      employerId, "wiz-jul", [60000], desired,
      [mkPay("p-ruled-in", 18464535, [[worker1, 60000]], "2026-07-20")],
      EXPLICIT_CONSUMPTION_RULINGS["17302790/2026-07"], undefined, "2026-07-01", sRulingIn,
    )).toEqual({ kind: "exact", paymentId: "p-ruled-in" });
    expect(sRulingIn).toEqual({ paymentsSkippedBeforePeriod: 0, rulingPaymentBeforePeriod: 0 });
  });

  it("excludes pre-period payments end-to-end via date_received/date_cleared and reports date-floor counters", async () => {
    const FLOOR_EMP_NID = 7501;
    const FEED_NOV = 8501, FEED_OCT = 8502, FEED_SEP = 8503, FEED_AUG = 8504;
    const PARENT_NOV = 9501, PARENT_OCT = 9502, PARENT_SEP = 9503, PARENT_AUG = 9504;
    const [ecInd] = (await db.execute(sql`SELECT id FROM options_industries WHERE lower(btrim(name)) = 'event center' LIMIT 1`)).rows as any[];
    const [floorEmp] = await db.insert(schema.employers).values({ name: "Synthetic Floor Employer", industryId: ecInd.id }).returning();
    const floorEmpEa = (await storage.ledger.ea.getOrCreate("employer", floorEmp.id, s1Account)).id;
    await db.execute(sql`INSERT INTO s1_staging.id_map (entity, s1_id, s2_id, loader)
      VALUES ('employer', ${FLOOR_EMP_NID}, ${floorEmp.id}, 'fixture')`);

    for (const [feedNid, month] of [[FEED_NOV, 11], [FEED_OCT, 10], [FEED_SEP, 9], [FEED_AUG, 8]] as const) {
      await stage("sirius_feed", feedNid, { field_sirius_type: v("sirius_smf_feed_ehrs"), field_sirius_feed_status: v("complete") });
      await s1EmployerWizards.reconcile({
        s1Import: { kind: "s1-employer-upload", version: 2, feedNid, parentNid: 9500, employerNid: FLOOR_EMP_NID,
          sourceType: "sirius_smf_feed_ehrs", sourceStatus: "complete", createdEpoch: 1700000000, changedEpoch: null,
          postComplete: true, reviewComplete: null },
        year: 2026, month, wizardType: "bao_monthly_hours", siblingFeedNids: [],
      }, 2, false);
    }

    const mkFloorPay = async (
      s1Nid: number,
      amount: string,
      credits: Array<[string, string]>,
      dates: { dateReceived?: Date | null; dateCleared?: Date | null },
    ) => {
      const [p] = await db.insert(schema.ledgerPayments).values({
        status: "cleared", allocated: true, amount, paymentType, ledgerEaId: floorEmpEa,
        dateReceived: dates.dateReceived ?? null,
        dateCleared: dates.dateCleared ?? null,
        details: { source: "s1-migration", s1Nid, s1LedgerAllocated: "Yes" },
      }).returning();
      for (const [workerId, credit] of credits) {
        const ea = await storage.ledger.ea.getOrCreate("worker", workerId, s1Account);
        await db.insert(schema.ledger).values({
          chargePlugin: "s1-import", chargePluginKey: `ar-${p.id}-${workerId}`,
          amount: `-${credit}`, eaId: ea.id, referenceType: "payment", referenceId: p.id, statementYmd: "2026-01-01",
        });
      }
      return p.id;
    };

    // Case 1: Pre-period same-total payment ($600, cleared 2025-11-15) collides with unpaid 2026/11 ($600).
    await mkFloorPay(16906470, "600.00", [[worker2, "600.00"]], { dateCleared: new Date("2025-11-15T12:00:00") });
    await stage("sirius_log", PARENT_NOV, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${FLOOR_EMP_NID}/2026/11`),
      field_sirius_log_handler: [{ target_id: FLOOR_EMP_NID }, { target_id: FEED_NOV }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "600.00", workers: { [W1]: "600.00" } } })),
    });

    // Case 2: In-period exact match (date_received 2026-10-20) + older identical payment (date_cleared 2025-10-20).
    await mkFloorPay(16906471, "320.00", [[worker1, "320.00"]], { dateCleared: new Date("2025-10-20T12:00:00") });
    const payOctExact = await mkFloorPay(19106471, "320.00", [[worker1, "320.00"]], {
      dateReceived: new Date("2026-10-20T12:00:00"),
      dateCleared: new Date("2025-01-01T12:00:00"), // date_received takes precedence over date_cleared
    });
    await stage("sirius_log", PARENT_OCT, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${FLOOR_EMP_NID}/2026/10`),
      field_sirius_log_handler: [{ target_id: FLOOR_EMP_NID }, { target_id: FEED_OCT }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "320.00", workers: { [W1]: "320.00" } } })),
    });

    const run1 = await syncWithholdingAllocations({ dryRun: false });
    expect(run1.rejects.counts).toEqual({});
    expect(run1.verifyFailures).toBe(0);
    expect((run1.detail.counts as any).paymentsSkippedBeforePeriod).toBeGreaterThanOrEqual(4);
    expect((run1.detail.counts as any).monthsResolvedByDateFloor).toBe(2);
    expect((run1.detail.counts as any).rulingPaymentBeforePeriod).toBe(0);
    const novRows = await allocations(migratedUploadWizardId(FEED_NOV));
    expect(novRows).toHaveLength(1);
    expect(novRows[0].consumed_by_payment_id).toBeNull();
    const octRows = await allocations(migratedUploadWizardId(FEED_OCT));
    expect(octRows).toHaveLength(1);
    expect(octRows[0].consumed_by_payment_id).toBe(payOctExact);

    // Case 3: In-period same-total partial payment still rejects as `allocation_consumption_ambiguous`.
    await mkFloorPay(19106472, "410.00", [[worker2, "410.00"]], { dateCleared: new Date("2026-09-10T12:00:00") });
    await stage("sirius_log", PARENT_SEP, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${FLOOR_EMP_NID}/2026/9`),
      field_sirius_log_handler: [{ target_id: FLOOR_EMP_NID }, { target_id: FEED_SEP }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "410.00", workers: { [W1]: "410.00" } } })),
    });
    const runSep = await syncWithholdingAllocations({ dryRun: false });
    expect(runSep.rejects.counts).toEqual({ allocation_consumption_ambiguous: 1 });
    expect(await allocations(migratedUploadWizardId(FEED_SEP))).toEqual([]);
    await db.execute(sql`DELETE FROM s1_staging.records WHERE nid = ${PARENT_SEP}`);

    // Case 4: Null-date same-total partial payment still fails closed as `allocation_consumption_ambiguous`.
    await mkFloorPay(19106473, "420.00", [[worker2, "420.00"]], {});
    await stage("sirius_log", PARENT_AUG, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${FLOOR_EMP_NID}/2026/8`),
      field_sirius_log_handler: [{ target_id: FLOOR_EMP_NID }, { target_id: FEED_AUG }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "420.00", workers: { [W1]: "420.00" } } })),
    });
    const runAug = await syncWithholdingAllocations({ dryRun: false });
    expect(runAug.rejects.counts).toEqual({ allocation_consumption_ambiguous: 1 });
    expect(await allocations(migratedUploadWizardId(FEED_AUG))).toEqual([]);
    await db.execute(sql`DELETE FROM s1_staging.records WHERE nid = ${PARENT_AUG}`);

    // Case 5: Explicit `kind: "payment"` ruling (Paramount 17302790/2026-07 -> 18464535) still wins
    // even if the named payment predates 2026-07-01, incrementing `rulingPaymentBeforePeriod`.
    const PM_EMP_NID = 17302790, FEED_PM = 8505, PARENT_PM = 9505;
    const [pmEmp] = await db.insert(schema.employers).values({ name: "Synthetic PM", industryId: ecInd.id }).returning();
    const pmEmpEa = (await storage.ledger.ea.getOrCreate("employer", pmEmp.id, s1Account)).id;
    await db.execute(sql`INSERT INTO s1_staging.id_map (entity, s1_id, s2_id, loader)
      VALUES ('employer', ${PM_EMP_NID}, ${pmEmp.id}, 'fixture')`);
    await stage("sirius_feed", FEED_PM, { field_sirius_type: v("sirius_smf_feed_ehrs"), field_sirius_feed_status: v("complete") });
    await s1EmployerWizards.reconcile({
      s1Import: { kind: "s1-employer-upload", version: 2, feedNid: FEED_PM, parentNid: 9599, employerNid: PM_EMP_NID,
        sourceType: "sirius_smf_feed_ehrs", sourceStatus: "complete", createdEpoch: 1700000000, changedEpoch: null,
        postComplete: true, reviewComplete: null },
      year: 2026, month: 7, wizardType: "bao_monthly_hours", siblingFeedNids: [],
    }, 2, false);
    const [pmPay] = await db.insert(schema.ledgerPayments).values({
      status: "cleared", allocated: true, amount: "80.00", paymentType, ledgerEaId: pmEmpEa,
      dateCleared: new Date("2026-06-25T12:00:00"),
      details: { source: "s1-migration", s1Nid: 18464535, s1LedgerAllocated: "Yes" },
    }).returning();
    const w1Ea = await storage.ledger.ea.getOrCreate("worker", worker1, s1Account);
    await db.insert(schema.ledger).values({
      chargePlugin: "s1-import", chargePluginKey: `ar-${pmPay.id}-${worker1}`,
      amount: "-80.00", eaId: w1Ea.id, referenceType: "payment", referenceId: pmPay.id, statementYmd: "2026-06-25",
    });
    await stage("sirius_log", PARENT_PM, {
      field_sirius_category: v("smf:ehrs"), field_sirius_notes: v(`${PM_EMP_NID}/2026/7`),
      field_sirius_log_handler: [{ target_id: PM_EMP_NID }, { target_id: FEED_PM }],
      field_sirius_json: v(JSON.stringify({ allocate: { total: "80.00", workers: { [W1]: "80.00" } } })),
    });

    const runPm = await syncWithholdingAllocations({ dryRun: false });
    expect(runPm.rejects.counts).toEqual({});
    expect(runPm.verifyFailures).toBe(0);
    expect((runPm.detail.counts as any).rulingPaymentBeforePeriod).toBe(1);
    const pmRows = await allocations(migratedUploadWizardId(FEED_PM));
    expect(pmRows).toHaveLength(1);
    expect(pmRows[0].consumed_by_payment_id).toBe(pmPay.id);
  });
});
