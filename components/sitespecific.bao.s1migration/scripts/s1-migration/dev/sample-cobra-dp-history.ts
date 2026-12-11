/**
 * READ-ONLY spot check for imported S1 COBRA and DP history (run after
 * load-cobra-cases on a database holding real S1 data, e.g. bao-stg).
 *
 * Prints, per sampled record, what S2 shows so an operator can compare it
 * with S1 by nid:
 * - COBRA: migrated cases (S1 election nid, worker S1 nid, stored status,
 *   live lifecycle decision, blockers, and per-month charge source/paid).
 * - DP: workers with imported S1 rows on the DP account, per month: source,
 *   whether the month is attributed to an election + partner (partner S1 nid)
 *   or shown as unattributed history, and paid/partial/unpaid.
 * Plus population counts (case statuses, DP months attributed vs not).
 *
 * Output carries S1 nids and aggregates only — never names. Writes nothing.
 *
 * Usage: npx tsx scripts/s1-migration/dev/sample-cobra-dp-history.ts [--sample 10] [--dp-nids 11432635,2922101,...]
 */
import { sql } from "drizzle-orm";
import { db, pool } from "../../../../../server/storage/db";
import { storage } from "../../../../../server/storage/database";
import {
  resolveCobraAccountId, evaluateCobraCasePayment, listCoveredPersonCases, todayYmdLocal,
} from "../../../../sitespecific.bao/server/modules/sitespecific/bao/cobra-payment-state";
import { computeDpPaymentState, resolveDpAccountId } from "../../../../sitespecific.bao/server/modules/sitespecific/bao/dp-payment-state";
import { attributeCobraMonth, cobraMonthSharedWithOtherCase } from "../../../../sitespecific.bao/shared/schema/sitespecific/bao/cobra-lifecycle";

const sampleArg = process.argv.indexOf("--sample");
const SAMPLE = sampleArg > 0 ? Math.max(1, Number(process.argv[sampleArg + 1]) || 10) : 10;
const dpNidsArg = process.argv.indexOf("--dp-nids");
const DP_NIDS = dpNidsArg > 0 && process.argv[dpNidsArg + 1]
  ? process.argv[dpNidsArg + 1].split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0)
  : [];

type Rows<T> = { rows: T[] };
const q = async <T>(query: ReturnType<typeof sql>) => ((await db.execute(query)) as unknown as Rows<T>).rows;

async function workerNids(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const rows = await q<{ s2_id: string; nids: string }>(sql`
    SELECT s2_id, string_agg(s1_id::text, '+' ORDER BY s1_id) AS nids
      FROM s1_staging.id_map WHERE entity = 'worker'
       AND s2_id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})
     GROUP BY s2_id`);
  for (const r of rows) out.set(r.s2_id, r.nids);
  return out;
}
const nidOf = (m: Map<string, string>, id: string | null) => (id ? m.get(id) ?? "unmapped" : "-");

async function cobra(today: string) {
  console.log("\n=== COBRA: migrated cases ===");
  const counts = await q<{ status: string; payment_status: string | null; n: number }>(sql`
    SELECT s.name AS status, c.payment_status, count(*)::int AS n
      FROM sitespecific_bao_cobra_cases c JOIN options_bao_cobra_status s ON s.id = c.status_id
     WHERE c.source = 'migrated' GROUP BY 1, 2 ORDER BY 1, 2`);
  console.table(counts);
  const elections = await q<{ n: number; linked: number }>(sql`
    SELECT count(*)::int AS n, count(NULLIF(data->>'cobraCaseId', ''))::int AS linked
      FROM worker_trust_elections WHERE enrollment_type = 'cobra' AND data->>'source' = 's1-migration'`);
  console.log("S1 COBRA elections / linked to a case:", elections[0]);

  const accountId = await resolveCobraAccountId();
  if (!accountId) { console.log("No COBRA billing account configured — payment checks skipped."); return; }

  // Stratified sample: open, closed, and cases that have imported rows.
  const sample = await q<{ id: string; bucket: string }>(sql`
    (SELECT id, 'open' AS bucket FROM sitespecific_bao_cobra_cases c
      WHERE source = 'migrated' AND (max_period_ymd IS NULL OR max_period_ymd >= ${today}::date)
      ORDER BY md5(id) LIMIT ${SAMPLE})
    UNION ALL
    (SELECT id, 'closed' FROM sitespecific_bao_cobra_cases
      WHERE source = 'migrated' AND max_period_ymd < ${today}::date ORDER BY md5(id) LIMIT ${SAMPLE})`);
  let mismatched = 0;
  for (const { id, bucket } of sample) {
    const c = await storage.baoCobraCases.get(id);
    if (!c) continue;
    const d = (c.data ?? {}) as { s1Nid?: number };
    const nids = await workerNids([c.coveredPersonWorkerId]);
    const status = (await q<{ name: string }>(sql`SELECT name FROM options_bao_cobra_status WHERE id = ${c.statusId}`))[0]?.name;
    const decision = await evaluateCobraCasePayment(c, today, accountId);
    const personCases = await listCoveredPersonCases(c.coveredPersonWorkerId);
    const startYm = c.cobraEffectiveYmd.slice(0, 7);
    const endYm = [today, c.maxPeriodYmd].filter((v): v is string => Boolean(v)).sort()[0].slice(0, 7);
    const months = (await storage.baoLedger.getCobraLifecycleEvidence(c.coveredPersonWorkerId, accountId, c.id))
      .filter((m) => m.ym >= startYm && m.ym <= endYm)
      .map((m) => attributeCobraMonth({
        ym: m.ym, nativeChargeCents: m.caseChargeCents, nativePaymentCents: m.paymentCents,
        importedChargeCents: m.importedChargeCents ?? 0, importedPaymentCents: m.importedPaymentCents ?? 0,
        hasOtherNativeObligation: m.hasOtherObligation === true,
      }, cobraMonthSharedWithOtherCase(personCases, c.id, m.ym)));
    const expectedClosed = c.maxPeriodYmd != null && c.maxPeriodYmd < today;
    const statusOk = expectedClosed ? status === "Closed" : status !== "Closed";
    if (!statusOk) mismatched++;
    console.log(`\n[${bucket}] election nid ${d.s1Nid ?? "?"} | worker nid ${nidOf(nids, c.coveredPersonWorkerId)}` +
      ` | ${c.cobraEffectiveYmd} → ${c.maxPeriodYmd ?? "open"} | stored: ${status}/${c.paymentStatus ?? "-"}` +
      ` | live: ${decision.status ?? "-"}/${decision.paymentStatus ?? "-"} | owed $${decision.balance}` +
      `${statusOk ? "" : " | !! open/closed disagrees with election end"}`);
    if (decision.blockers.length) console.log("  blockers:", decision.blockers.join("; "));
    const shown = months.filter((m) => m.caseChargeCents || m.paymentCents || m.ignoredImportedChargeCents);
    console.log("  months (ym src charge paid ignoredS1):", shown.length ? "" : "none with money");
    for (const m of shown) {
      const paid = m.caseChargeCents > 0 && m.paymentCents >= m.caseChargeCents ? "PAID" : m.caseChargeCents > 0 ? "UNPAID" : "";
      console.log(`    ${m.ym} ${m.chargeSource} ${(m.caseChargeCents / 100).toFixed(2)} ${(m.paymentCents / 100).toFixed(2)}` +
        ` ${(m.ignoredImportedChargeCents / 100).toFixed(2)} ${paid}${m.hasOtherObligation ? " AMBIGUOUS" : ""}`);
    }
  }
  console.log(`\nCOBRA sample: ${sample.length} cases, ${mismatched} open/closed mismatches.`);
}

async function dp() {
  console.log("\n=== DP: workers with imported S1 history ===");
  const accountId = await resolveDpAccountId();
  if (!accountId) { console.log("No DP billing account configured — DP checks skipped."); return; }
  const pop = await q<{ workers: number; months: number }>(sql`
    SELECT count(DISTINCT ea.entity_id)::int AS workers,
           count(DISTINCT (ea.entity_id, to_char(l.statement_ymd, 'YYYY-MM')))::int AS months
      FROM ledger_ea ea JOIN ledger l ON l.ea_id = ea.id
     WHERE ea.entity_type = 'worker' AND ea.account_id = ${accountId}
       AND l.charge_plugin = 's1-import' AND l.statement_ymd IS NOT NULL`);
  console.log("Workers / worker-months with imported rows on the DP account:", pop[0]);
  const workers = DP_NIDS.length > 0
    ? await q<{ worker_id: string }>(sql`
        SELECT DISTINCT s2_id AS worker_id
          FROM s1_staging.id_map
         WHERE entity = 'worker' AND s1_id IN (${sql.join(DP_NIDS.map((n) => sql`${n}`), sql`, `)})
         ORDER BY s2_id`)
    : await q<{ worker_id: string }>(sql`
        SELECT DISTINCT ea.entity_id AS worker_id, md5(ea.entity_id) AS k
          FROM ledger_ea ea
          JOIN ledger l ON l.ea_id = ea.id
          LEFT JOIN ledger_payments p ON l.reference_type = 'payment' AND p.id = l.reference_id
          LEFT JOIN options_ledger_payment_type pt ON pt.id = p.payment_type
         WHERE ea.entity_type = 'worker' AND ea.account_id = ${accountId}
           AND l.charge_plugin = 's1-import'
           AND (l.reference_type IS DISTINCT FROM 'payment'
                OR l.amount > 0
                OR pt.direction = 'charge')
         ORDER BY k LIMIT ${SAMPLE * 2}`);
  let attributed = 0; let unattributed = 0;
  for (const { worker_id } of workers) {
    const state = await computeDpPaymentState(worker_id);
    if (!state) continue;
    const partnerIds = state.months.map((m) => m.dpWorkerId).filter((v): v is string => Boolean(v));
    const nids = await workerNids([worker_id, ...partnerIds]);
    const electionNids = new Map<string, string>();
    const eIds = [...new Set(state.months.map((m) => m.electionId).filter((v): v is string => Boolean(v)))];
    if (eIds.length) {
      for (const r of await q<{ id: string; nid: string | null }>(sql`
        SELECT id, data->>'s1Nid' AS nid FROM worker_trust_elections
         WHERE id IN (${sql.join(eIds.map((i) => sql`${i}`), sql`, `)})`)) electionNids.set(r.id, r.nid ?? "native");
    }
    console.log(`\nworker nid ${nidOf(nids, worker_id)} | owed $${state.balance} (ledger $${state.ledgerBalance}, ignored S1 $${state.ignoredImportedCharges})`);
    for (const m of state.months) {
      if (m.source === "s1-import") (m.electionId ? attributed++ : unattributed++);
      const who = m.electionId
        ? `election nid ${electionNids.get(m.electionId) ?? "?"} partner nid ${nidOf(nids, m.dpWorkerId)}`
        : "UNATTRIBUTED history";
      console.log(`    ${m.month} ${m.source} charge ${m.netCharge} paid ${m.paidAmount} ${m.status} — ${who}`);
    }
  }
  console.log(`\nDP sample: ${workers.length} workers; imported months attributed ${attributed}, unattributed ${unattributed}.`);
}

async function main() {
  const db0 = await q<{ db: string }>(sql`SELECT current_database() AS db`);
  console.log(`Read-only sample against database "${db0[0].db}", sample size ${SAMPLE}.`);
  const today = todayYmdLocal();
  await cobra(today);
  await dp();
}

main().catch((e: unknown) => {
  console.error("Sample aborted:", e instanceof Error ? e.message.split("\n")[0] : "unknown error");
  process.exitCode = 1;
}).finally(() => pool.end());
