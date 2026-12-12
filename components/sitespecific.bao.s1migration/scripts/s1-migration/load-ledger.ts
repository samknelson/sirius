import { isImportOnlyCheck } from "./lib/script-bootstrap";
/**
 * T18 loader — S1 raw AR ledger (sirius_ledger_ar table, staged as
 * s1_staging.raw_ledger_ar) → ledger entries. Load-order step: after T19
 * (payments) so AR rows referencing payment nids resolve via id_map.
 *
 * Rules (03-transformations T18, 06 §4.18):
 *   - Historical FACTS: chargePlugin='s1-import', chargePluginKey=
 *     'ar-<ledger_id>' — the (plugin,key) UNIQUE gives natural idempotency
 *     and no charge plugin ever re-derives these rows. Charge-plugin
 *     execution is additionally suppressed for the whole run.
 *   - Sign convention migrates AS-IS: positive = charges, negative =
 *     payment allocations/credits (S1 allocations arrive as negative rows;
 *     T19 loads the payments themselves with allocated=true).
 *   - Production AR is 100% Cleared (§4.18 Q19). Any other status is a
 *     fatal reject (non_cleared_status) — the synthetic dev DB contains a
 *     few Pending rows, allow them explicitly in dev runs only.
 *   - amount: staged verbatim decimal string, loaded unparsed (never
 *     floated); date = ledger_ts epoch instant; statement_ymd = first of
 *     the epoch's month in America/Los_Angeles (fund-local months).
 *   - account nid → T18a account map (id_map → adopt-by-name → create).
 *   - participant nid → worker → shell-worker → contact → employer (EA
 *     getOrCreate). Contact-typed EAs are counted for review.
 *   - reference nid → best-effort resolve across id_map entities
 *     (wb→wmb anchor, election, payment, worker, relation, employer,
 *     shell-worker/contact) using the RUNTIME reference-type vocabulary
 *     ('payment', 'wmb', …); unresolved keeps referenceType='s1-unknown'
 *     with the raw nid — data.s1ReferenceNid preserves it either way.
 *   - memo/key/json staged → memo column + data provenance (verbatim).
 *
 * SYNC (Task 295 — S1-wins dual-run reconciliation, RUNBOOK §10):
 *   - Identity: id_map entity 'ledger-ar' keyed by ledger_id; the row itself
 *     is found via chargePluginKey 'ar-<ledger_id>' (the durable identity —
 *     mapping s2_id is informational and self-heals when stale).
 *   - Unchanged rows (consumed fingerprint == staged content_hash at this
 *     LOGIC_VERSION) fast-skip all storage work; they still tally into the
 *     per-account verify expectation.
 *   - Changed rows update the existing entry IN PLACE through storage
 *     (amount/EA/reference/date/memo/data/statementYmd), under suppression.
 *   - Unmapped-but-existing rows (loaded before sync) are ADOPTED: rebuilt
 *     values are content-compared against the DB row — equal inserts only
 *     the mapping (bulk), different means S1 wins and the row is updated.
 *   - Deletion sweep: reverse keyset scan of ALL s1-import 'ar-*' rows;
 *     any key whose ledger_id is no longer staged as Cleared (deleted in S1
 *     OR status moved off Cleared) is hard-deleted through storage + its
 *     mapping removed. Foreign s1-import keys (other loaders' prefixes) are
 *     counted and left alone; unparsable keys are parity's problem.
 *   - A staged row that REJECTS this run (e.g. bad_amount after an S1 edit)
 *     while its S2 row exists is NOT deleted (still staged-Cleared) and NOT
 *     expected → the per-account verify fails LOUD. That's deliberate:
 *     reject-class churn on money rows needs operator triage, not silent
 *     convergence.
 *
 * Verification: per-account count + sum (cents-exact) of every RESOLVED
 * staged row vs the DB's s1-import entries for that account (post-sweep).
 * Aggregates only — this is the N6 balance-parity building block.
 * Fingerprints for updated rows advance only after verify passes (creates/
 * adopts stamp at mapping-insert per putMapping convention).
 *
 * Usage: npx tsx scripts/s1-migration/load-ledger.ts \
 *          [--dry-run] [--allow-rejects r1,r2] [--force-reconcile]
 * Output is aggregate counts only (no PII).
 */
import { storage } from "../../../../server/storage/database";
import { getEnvironmentVariable } from "./lib/script-env";
import {
  withNotificationsSuppressed,
  withChargePluginsSuppressed,
} from "../../../../server/middleware/request-context";
import { db, pool as pgPool } from "../../../../server/storage/db";
import { drainStorageSideEffects } from "../../../../server/storage/drain-storage-side-effects";
import { sql } from "drizzle-orm";
import { ensureStagingSchema, recordRun, pagedRawLedger, stagedRawLedgerCount, ensureRawLedgerTable, stagedFieldValues } from "./lib/staging";
import {
  STATEMENT_MONTH_FIELD, STATEMENT_DEFER_FIELD, PAYMENT_CATEGORY_FIELD,
  assertValidStagedLedgerJson,
  readPaymentStatementFields, readLedgerJsonCategory, readLedgerJsonPlugin, resolveEntryCategory, accountCategoryForEntry,
  paymentStatementFingerprint, statementYmdOfMonth, parseStatementMonth, type S1PaymentStatementFields,
} from "./lib/s1-payment-fields";
import {
  preflightCategoryAccounts,
  resolveUniqueEnabledEchpConfig,
  resolveEnabledHourlyConfigs,
  resolveUniqueEnabledEeContributionConfig,
  targetAccountForCategory,
  isQualifyingCategoryMove,
} from "./lib/category-accounts";
import {
  S1_IMPORT_PLUGIN,
  S1_ECHP_PLUGIN_TYPE_ID,
  S2_ECHP_CHARGE_PLUGIN_ID,
  S1_ECHP_ATTRIBUTION_RULE,
  S1_HOURLY_PLUGIN_TYPE_ID,
  S2_HOURLY_CHARGE_PLUGIN_ID,
  S1_HOURLY_ATTRIBUTION_RULE,
  S1_HOURLY_HWP_ATTRIBUTION_RULE,
  S1_EE_CONTRIB_PLUGIN_TYPE_ID,
  S2_EE_CONTRIB_CHARGE_PLUGIN_ID,
  S1_EE_CONTRIB_ATTRIBUTION_RULE,
  S1_EE_CONTRIB_BENEFIT_BY_UUID,
  s1OwnedLedgerRowSql,
  s1OwnedLedgerArSql,
  s1BillingUnitKey,
  parseS1EeContributionKey,
  S1UnitConsistencyTracker,
  resolveEchpChargeAttribution,
  resolveHourlyChargeAttribution,
  resolveEeContributionChargeAttribution,
  type EeContributionAttributionMetadata,
} from "./lib/s1-charge-attribution";
import { createPolicyResolutionCache } from "../../../../server/services/policy-resolution";
import { resolveGrantingWorkerPolicyAsOf } from "../../../trust.elections/server/services/policy-resolution";
import { EMPLOYER_PAYER_CORRECTED, isEmployerPayerCorrection } from "./lib/employer-payer-correction";
import { ensureIdMap, getMappings, putMappings, deleteMapping, remapMapping, advanceFingerprints, clearFingerprints, type MappingInfo } from "./lib/idmap";
import { RejectLog, LOADER_PAGE_SIZE, chunk, throttleStorageOpLogs } from "./lib/loader-utils";
import { makeProgressLogger } from "./lib/progress";
import { buildEntityResolver, ensureLedgerAccounts, laStatementYmd } from "./lib/resolvers";
import { AMOUNT_RE, toCents as parseCents, centsToStr } from "./lib/parity";
import { loadFinancialSourceIndex } from "./lib/financial-identity";
import { sameFinancialCoordinate } from "./lib/financial-identity-plan";
import { acquireMigrationSeedLock } from "./lib/migration-lock";
import { inventoryFinancialLinks, publicFinancialInventory } from "./lib/financial-link-inventory";
import { authorizeFinancialSyncLinks, isApprovedFinancialRebind } from "./lib/financial-sync-approval";
import {
  type SyncFinding,
  canonicalJson,
  combineFingerprints,
  classifyRow,
  parseForceReconcile,
  parseAllowedFindings,
  buildLoaderResult,
  emitLoaderResult,
  loaderExitCode,
  emptySummary,
} from "./lib/sync";

const LOADER = "t18-ledger";
const ENTITY = "ledger-ar";
const LOGIC_VERSION = 9; // Attribute proven S1 ECHP, Employer Contributions hourly, HWP hourly, and Employee Contribution charges to native S2 plugins.
const CHARGE_PLUGIN = S1_IMPORT_PLUGIN;
const KEY_RE = /^ar-(\d+)$/;
const DRY_RUN = process.argv.includes("--dry-run");
const FORCE_RECONCILE = parseForceReconcile();
const ALLOWED_FINDINGS = parseAllowedFindings();
const ALLOWED_REJECTS: string[] = (() => {
  const i = process.argv.indexOf("--allow-rejects");
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1].split(",").map((s) => s.trim()).filter(Boolean) : [];
})();

/** All reasons are row-skipping (fatal for that AR row). */
const FATAL_REASONS = [
  "non_cleared_status",
  "amount_missing",
  "bad_amount",
  "ts_missing",
  "account_ref_missing",
  "account_unensured",
  "participant_ref_missing",
  "participant_unmapped",
  "entry_create_failed",
  "entry_update_failed",
] as const;

/** "-6421.35" → integer cents. Inputs are AMOUNT_RE-validated (or DB numeric
 * text) so a null parse is impossible; shared exact math lives in lib/parity. */
const toCents = (amount: string): number => parseCents(amount) ?? 0;

/** Reference resolution priority (first id_map hit wins; nids are unique per
 * node so overlaps only exist for shell-worker vs contact, resolved worker-
 * first like participants). */
const REFERENCE_ENTITIES: Array<{ entity: string; referenceType: string }> = [
  // Runtime vocabulary: charge plugins write referenceType "wmb" for
  // worker-month-benefit rows and "payment" for payment allocations; every
  // consumer (payment history, transaction views, statement/invoice
  // classification) matches those exact strings. Migration-only names like
  // "ledger_payment"/"trust_wmb" leave imported rows invisible to them —
  // scripts/oneoffs/repair-s1-import-reference-types.ts repairs rows loaded
  // before this alignment.
  { entity: "wb", referenceType: "wmb" },
  { entity: "election", referenceType: "worker_trust_election" },
  { entity: "payment", referenceType: "payment" },
  // Pay-period crosswalk maintained by t20-hours (Task 414): S1 hours-charge
  // AR rows reference sirius_payperiod nids; the crosswalk resolves them to
  // the monthly worker_hours row those payperiods aggregated into. Runtime
  // vocabulary is "hour" — the same referenceType the bao-hourly charge
  // plugin writes — so consumers (transaction views, plugin reconciliation)
  // see imported hour charges exactly like native ones. REQUIRES the fleet
  // order payments → hours → ledger (sync-config asserts it).
  { entity: "payperiod", referenceType: "hour" },
  { entity: "worker", referenceType: "worker" },
  { entity: "shell-worker", referenceType: "worker" },
  { entity: "relation", referenceType: "worker_relation" },
  { entity: "employer", referenceType: "employer" },
  { entity: "contact", referenceType: "contact" },
];

/** Existing S2 S1-owned row content needed for adopt-compare and updates. */
interface ExistingRow {
  id: string;
  key: string;
  chargePlugin: string;
  chargePluginConfigId: string | null;
  amountCents: number;
  memo: string | null;
  eaId: string;
  statementYmd: string | null;
  dateEpoch: number | null;
  referenceType: string | null;
  referenceId: string | null;
  data: unknown;
  entityType: string;
  entityId: string;
  accountId: string;
}

async function fetchExistingByKeys(keys: string[]): Promise<Map<string, ExistingRow>> {
  const out = new Map<string, ExistingRow>();
  for (const batch of chunk(keys, 500)) {
    if (batch.length === 0) continue;
    const res = (await db.execute(sql`
       SELECT l.id, charge_plugin_key AS key, l.charge_plugin, l.charge_plugin_config_id,
              amount::text AS amount, memo, ea_id,
              statement_ymd, extract(epoch FROM date)::bigint AS date_epoch,
              reference_type, reference_id, l.data, ea.entity_type, ea.entity_id, ea.account_id
         FROM ledger l LEFT JOIN ledger_ea ea ON ea.id = l.ea_id
       WHERE ${s1OwnedLedgerRowSql("l")}
         AND l.charge_plugin_key IN (${sql.join(batch.map((k) => sql`${k}`), sql`, `)})
    `)) as unknown as {
      rows: Array<{
        id: string; key: string; charge_plugin: string; charge_plugin_config_id: string | null;
        amount: string; memo: string | null; ea_id: string;
        statement_ymd: string | null; date_epoch: string | number | null;
        reference_type: string | null; reference_id: string | null; data: unknown;
        entity_type: string; entity_id: string; account_id: string;
      }>;
    };
    for (const r of res.rows) {
      if (out.has(r.key)) {
        throw new Error("Duplicate S1 ledger provenance row for key; review before sync");
      }
      out.set(r.key, {
        id: r.id,
        key: r.key,
        chargePlugin: r.charge_plugin,
        chargePluginConfigId: r.charge_plugin_config_id ?? null,
        amountCents: toCents(r.amount),
        memo: r.memo ?? null,
        eaId: r.ea_id,
        statementYmd: r.statement_ymd ?? null,
        dateEpoch: r.date_epoch == null ? null : Number(r.date_epoch),
        referenceType: r.reference_type ?? null,
        referenceId: r.reference_id ?? null,
        data: r.data,
        entityType: r.entity_type, entityId: r.entity_id, accountId: r.account_id,
      });
    }
  }
  return out;
}

/**
 * Data comparison for skip-if-equal: `s1StatementMonthSource: "ts"` is the
 * implicit default, so a row lacking the key is NOT rewritten just to gain it
 * (production has ~550k AR rows; only rows whose month/account/category/defer
 * actually change are written). Any real write stamps it explicitly.
 */
function comparableData(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data ?? null;
  const { s1StatementMonthSource, ...rest } = data as Record<string, unknown>;
  return s1StatementMonthSource === "ts" || s1StatementMonthSource === undefined ? rest : { ...rest, s1StatementMonthSource };
}

/**
 * Post-sweep checks (aggregates only):
 *  - every s1-import row referencing a staged payment with a VALID S1 month
 *    has statement_ymd = that month's first day;
 *  - no s1-import row's ledger.date differs from its staged ledger_ts;
 *  - rows from the S1 category account sit only on the four target accounts
 *    and their total equals the S1 category account's routed total.
 */
async function verifyStatementMonthsAndCategories(
  routing: Awaited<ReturnType<typeof preflightCategoryAccounts>>,
  categoryTotal: { count: number; cents: number },
) {
  let statementMonthMismatches = 0;
  let checkedPaymentRows = 0;
  let lastId = "";
  for (;;) {
    const res = (await db.execute(sql`
      SELECT l.id, l.statement_ymd::text AS statement_ymd, r.fields->${STATEMENT_MONTH_FIELD} AS month
        FROM ledger l
        JOIN s1_staging.records r
          ON r.bundle = 'sirius_payment' AND r.nid = (l.data->>'s1ReferenceNid')::bigint
       WHERE ${s1OwnedLedgerArSql("l")}
         AND l.data->>'s1ReferenceNid' ~ '^[0-9]+$'
         AND r.fields ? ${STATEMENT_MONTH_FIELD}
         AND l.id > ${lastId}
       ORDER BY l.id LIMIT 5000
    `)) as unknown as { rows: Array<{ id: string; statement_ymd: string | null; month: unknown }> };
    for (const row of res.rows) {
      const { month } = parseStatementMonth(row.month);
      if (!month) continue;
      checkedPaymentRows++;
      if ((row.statement_ymd ?? "").slice(0, 10) !== statementYmdOfMonth(month)) statementMonthMismatches++;
    }
    if (res.rows.length < 5000) break;
    lastId = res.rows[res.rows.length - 1].id;
  }
  const dateRes = (await db.execute(sql`
    SELECT count(*)::int AS n
      FROM ledger l JOIN s1_staging.raw_ledger_ar r ON l.charge_plugin_key = 'ar-' || r.ledger_id::text
     WHERE ${s1OwnedLedgerArSql("l")}
       AND r.ledger_ts IS NOT NULL AND extract(epoch FROM l.date)::bigint <> r.ledger_ts::bigint
  `)) as unknown as { rows: Array<{ n: number }> };
  const dateMismatches = Number(dateRes.rows[0]?.n ?? 0);
  const catRes = (await db.execute(sql`
    SELECT ea.account_id, count(*)::int AS n, coalesce(sum(l.amount), 0)::text AS total
      FROM ledger l
      JOIN ledger_ea ea ON ea.id = l.ea_id
      JOIN s1_staging.raw_ledger_ar r ON l.charge_plugin_key = 'ar-' || r.ledger_id::text
     WHERE ${s1OwnedLedgerArSql("l")} AND r.ledger_account = ${routing.s1AccountNid}
     GROUP BY ea.account_id
  `)) as unknown as { rows: Array<{ account_id: string; n: number; total: string }> };
  const targetIds = new Set(Object.values(routing.targets));
  let loadedCount = 0;
  let loadedCents = 0;
  let categoryAccountsOutsideTargets = 0;
  for (const row of catRes.rows) {
    if (!targetIds.has(row.account_id)) categoryAccountsOutsideTargets++;
    loadedCount += Number(row.n);
    loadedCents += toCents(row.total);
  }
  const categoryTotalOk = loadedCount === categoryTotal.count && loadedCents === categoryTotal.cents;
  return {
    checkedPaymentRows,
    statementMonthMismatches,
    dateMismatches,
    categoryAccountsOutsideTargets,
    categoryTotalOk,
    categoryAccountTotal: {
      expectedCount: categoryTotal.count, loadedCount,
      expectedSum: centsToStr(categoryTotal.cents), loadedSum: centsToStr(loadedCents),
    },
  };
}

async function main() {
  const startedAt = new Date();
  await throttleStorageOpLogs();
  const migrationLock = await acquireMigrationSeedLock(pgPool);
  await ensureStagingSchema();
  await ensureRawLedgerTable();
  await ensureIdMap();

  const detail: Record<string, unknown> = {};
  const rejects = new RejectLog();
  const summary = emptySummary();
  const financialSource = await loadFinancialSourceIndex();

  detail.staged = await stagedRawLedgerCount();
  const byStatus: Record<string, number> = {};

  // throttle per-row storage-op logging + heartbeat (aggregates only)
  const progress = makeProgressLogger(LOADER, detail.staged as number);
  progress.phase("pre-scan");

  // ---- category account preflight (R2) — before ANY write, dry runs too.
  const preflightAccounts = await ensureLedgerAccounts(LOADER, true);
  const routing = await preflightCategoryAccounts(preflightAccounts.map);
  detail.categoryRouting = { s1AccountNid: routing.s1AccountNid, targets: routing.targets };
  // Resolve unique enabled charge configs (fail-closed: 0 or >1 keeps rows on s1-import).
  const [echpConfigResolution, hourlyConfigsResolution, eeConfigResolution] = await Promise.all([
    resolveUniqueEnabledEchpConfig(),
    resolveEnabledHourlyConfigs(preflightAccounts.map),
    resolveUniqueEnabledEeContributionConfig(),
  ]);
  const eeBenefitS1Nids = Object.values(S1_EE_CONTRIB_BENEFIT_BY_UUID);
  const eeBenefitMappings = await getMappings("benefit", eeBenefitS1Nids);
  const eeBenefitMap = new Map<number, string>();
  for (const [nid, info] of eeBenefitMappings) eeBenefitMap.set(nid, info.s2Id);
  const eePolicyCache = createPolicyResolutionCache();

  // Whole-unit consistency pre-scan: S1 billing unit is (participant, account,
  // key) regardless of plugin. Any Cleared unit whose rows do not all share a
  // single uniform eligible signature stays `s1-import` as a whole unit.
  const unitTracker = new S1UnitConsistencyTracker();
  for await (const prePage of pagedRawLedger(LOADER_PAGE_SIZE)) {
    for (const r of prePage) {
      assertValidStagedLedgerJson(r.json);
      unitTracker.observe(r);
    }
  }
  const mixedS1Units = unitTracker.finalizeMixedUnits();

  // Approval evidence is audited with the same category routing the writes use.
  const approvedLinks = await authorizeFinancialSyncLinks("ar", process.argv, routing);

  // ---- accounts (T18a: id_map → adopt-by-name → create) ----
  const accounts = await ensureLedgerAccounts(LOADER, DRY_RUN);
  detail.accounts = {
    staged: accounts.stagedAccounts,
    viaIdMap: accounts.viaIdMap,
    adoptedByName: accounts.adoptedByName,
    created: accounts.created,
    failed: accounts.failed.size,
  };

  // ---- global counters (accumulated across pages) ----
  let adopted = 0; // content-equal pre-sync rows that only gained a mapping
  let recreatedMissing = 0; // mapped rows whose S2 row vanished — recreated
  let participantContactEAs = 0;
  let positiveRows = 0;
  let negativeRows = 0;
  let staleFingerprintRows = 0; // staged rows with NULL content_hash (pre-sync staging)
  const refTypeCounts: Record<string, number> = {};
  const eaCache = new Map<string, string>();
  // expected per-account tallies (resolved rows only) for the verify pass
  const expected = new Map<string, { count: number; cents: number }>();
  // fingerprints to advance AFTER verify passes (updated rows only — creates
  // and adopts stamp at mapping-insert time)
  const pendingAdvance: Array<{ s1Id: number; fingerprint: string | null }> = [];
  let pages = 0;
  // S1 statement month / category (R1/R2) counters — aggregates only.
  const findings: SyncFinding[] = [];
  const statementMonthSources = { payment: 0, ts: 0 };
  let deferredRows = 0;
  let paymentMonthInvalidRows = 0; // referenced payment carries an invalid month (T19 reports the finding)
  let ledgerJsonUnparsed = 0;
  let categoryConflicts = 0;
  let skippedEqual = 0; // mapped rows re-evaluated (bump / payment change) whose desired content already matched
  const unknownCategoryValues: Record<string, number> = {};
  const statementMonthMoves = { worker: 0, employer: 0, other: 0 };
  const categoryAccountMoves: Record<string, number> = {};
  const employerPayerMoves = { count: 0, cents: 0 };
  // category-account rows by routed bucket (cents-exact) + conserved total
  const categoryExpected = new Map<string, { count: number; cents: number }>();
  const categoryTotal = { count: 0, cents: 0 };
  // Backfill burndown: uncategorized rows on the S1 category account, split by
  // charges (no referenced payment) vs payment allocations (aggregates only).
  const uncategorizedOnCategoryAccount = {
    charges: { count: 0, cents: 0 },
    payments: { count: 0, cents: 0 },
  };
  const echpAttributionCounts = {
    attributed: 0,
    upgradedInPlace: 0,
    unattributedByReason: {} as Record<string, number>,
  };
  const hourlyAttributionCounts = {
    attributed: 0,
    erAttributed: 0,
    hwpAttributed: 0,
    upgradedInPlace: 0,
    unattributedByReason: {} as Record<string, number>,
    unitsAttributed: new Set<string>(),
    unitsHeldMixed: new Set<string>(),
  };
  const eeAttributionCounts = {
    attributed: 0,
    upgradedInPlace: 0,
    unattributedByReason: {} as Record<string, number>,
    unitsAttributed: new Set<string>(),
    unitsHeldMixed: new Set<string>(),
  };

  // ---- degraded-reference heal pre-pass. Rows loaded while their reference
  // target was unmapped carry referenceType='s1-unknown' (nid preserved in
  // data.s1ReferenceNid). Fingerprints capture source content only, so a
  // late-arriving mapping (payment deleted-then-restored in S1, extraction
  // recovery) would otherwise never re-resolve — the fast path would skip
  // the unchanged row forever. Each run re-checks the degraded set (small:
  // dominated by refs to S1-deleted nodes) and clears the ledger-ar
  // fingerprint of rows whose nid NOW resolves; the main loop below then
  // reclassifies them as changed and the standard update path rewrites the
  // reference. Still-unresolvable rows are left alone — no repeat writes.
  let refHealDegraded = 0;
  let refHealCleared = 0;
  let refHealHourDrift = 0;
  if (!DRY_RUN) {
    progress.phase("ref-heal");
    const degraded: Array<{ ledgerId: number; refNid: number }> = [];
    let lastKey = "";
    for (;;) {
      const res = (await db.execute(sql`
        SELECT charge_plugin_key AS k, (data->>'s1ReferenceNid')::bigint AS ref_nid
          FROM ledger
         WHERE ${s1OwnedLedgerArSql()} AND reference_type = 's1-unknown'
           AND data->>'s1ReferenceNid' IS NOT NULL
           AND charge_plugin_key > ${lastKey}
         ORDER BY charge_plugin_key LIMIT 5000
      `)) as unknown as { rows: Array<{ k: string; ref_nid: string | number }> };
      for (const row of res.rows) degraded.push({ ledgerId: Number(row.k.slice(3)), refNid: Number(row.ref_nid) });
      if (res.rows.length < 5000) break;
      lastKey = res.rows[res.rows.length - 1].k;
    }
    refHealDegraded = degraded.length;
    if (degraded.length > 0) {
      const resolvable = new Set<number>();
      for (const batch of chunk([...new Set(degraded.map((d) => d.refNid))], 500)) {
        for (const { entity } of REFERENCE_ENTITIES) {
          const m = await getMappings(entity, batch);
          for (const nid of batch) if (m.has(nid)) resolvable.add(nid);
        }
      }
      const healIds = degraded.filter((d) => resolvable.has(d.refNid)).map((d) => d.ledgerId);
      if (healIds.length > 0) {
        await clearFingerprints(ENTITY, healIds);
        refHealCleared = healIds.length;
      }
    }

    // ---- drifted hour-link heal (Task 414). A payperiod retargeted to a
    // different month (crosswalk repointed) or deleted in S1 (mapping
    // retired) changes the AR row's correct reference WITHOUT changing its
    // source content, so the fingerprint fast path would keep the stale
    // 'hour' link forever — pointing at an old/deleted worker_hours row and
    // hiding the imported base from the BAO plugin on the new row. Re-check
    // every hour-linked ar-* row against the CURRENT payperiod crosswalk and
    // clear fingerprints where the target differs or vanished; the main loop
    // then rewrites the reference (or degrades it back to 's1-unknown')
    // through the standard update path. Scoped to payperiod-provenance rows
    // only (data.s1ReferenceNid + referenceType='hour').
    const hourLinked: Array<{ ledgerId: number; refNid: number; refId: string }> = [];
    let lastHourKey = "";
    for (;;) {
      const res = (await db.execute(sql`
        SELECT charge_plugin_key AS k, (data->>'s1ReferenceNid')::bigint AS ref_nid, reference_id AS ref_id
          FROM ledger
         WHERE ${s1OwnedLedgerArSql()} AND reference_type = 'hour'
           AND data->>'s1ReferenceNid' IS NOT NULL
           AND charge_plugin_key > ${lastHourKey}
         ORDER BY charge_plugin_key LIMIT 5000
      `)) as unknown as { rows: Array<{ k: string; ref_nid: string | number; ref_id: string }> };
      for (const row of res.rows) {
        hourLinked.push({ ledgerId: Number(row.k.slice(3)), refNid: Number(row.ref_nid), refId: String(row.ref_id) });
      }
      if (res.rows.length < 5000) break;
      lastHourKey = res.rows[res.rows.length - 1].k;
    }
    if (hourLinked.length > 0) {
      const currentTarget = new Map<number, string>();
      for (const batch of chunk([...new Set(hourLinked.map((d) => d.refNid))], 500)) {
        const m = await getMappings("payperiod", batch);
        for (const [nid, info] of m) currentTarget.set(nid, info.s2Id);
      }
      const driftedIds = hourLinked
        .filter((d) => currentTarget.get(d.refNid) !== d.refId) // repointed OR retired
        .map((d) => d.ledgerId);
      if (driftedIds.length > 0) {
        await clearFingerprints(ENTITY, driftedIds);
        refHealHourDrift = driftedIds.length;
      }
    }
  }

  // ---- keyset-paged pipeline. Staged AR rows, participant/reference id_map
  // lookups, ledger-ar sync classification and the batched content fetch are
  // all page-bounded. Unchanged rows cost zero row-level queries — the page
  // maps (participants, references, mappings) are the only steady-state work.
  for await (const staged of pagedRawLedger(LOADER_PAGE_SIZE)) {
    pages++;
    progress.phase(null);
    for (const r of staged) byStatus[r.status ?? "NULL"] = (byStatus[r.status ?? "NULL"] ?? 0) + 1;

    // ---- per-page participant + reference resolution maps ----
    const participantNids = staged.map((r) => r.participant).filter((n): n is number => n != null);
    const resolveEntity = await buildEntityResolver(participantNids, financialSource);

    const refNids = [...new Set(staged.map((r) => r.reference).filter((n): n is number => n != null))];
    const refMaps = new Map<string, Map<number, { s2Id: string; stub: boolean }>>();
    await Promise.all(
      REFERENCE_ENTITIES.map(async ({ entity }) => {
        refMaps.set(entity, await getMappings(entity, refNids));
      }),
    );
    const resolveReference = (nid: number): { referenceType: string; referenceId: string } => {
      for (const { entity, referenceType } of REFERENCE_ENTITIES) {
        const hit = refMaps.get(entity)?.get(nid);
        if (hit) return { referenceType, referenceId: hit.s2Id };
      }
      return { referenceType: "s1-unknown", referenceId: String(nid) };
    };

    // ---- referenced sirius_payment statement fields (shared read rule).
    // A payment's month/defer/category can change without the AR row changing,
    // so they join the fingerprint below.
    const paymentPayloads = await stagedFieldValues(
      "sirius_payment", refNids, [STATEMENT_MONTH_FIELD, STATEMENT_DEFER_FIELD, PAYMENT_CATEGORY_FIELD],
    );
    const paymentFields = new Map<number, S1PaymentStatementFields>();
    for (const [nid, fields] of paymentPayloads) paymentFields.set(nid, readPaymentStatementFields(fields));
    const fingerprintOf = (r: { contentHash?: string | null; reference: number | null }): string | null => {
      if (r.contentHash == null) return null;
      const pf = r.reference != null ? paymentFields.get(r.reference) : undefined;
      if (!pf) return r.contentHash;
      return combineFingerprints([["row", r.contentHash], ["payment", paymentStatementFingerprint(pf)]]);
    };

    // ---- sync classification (page-batched) ----
    const mappings: Map<number, MappingInfo> = await getMappings(ENTITY, staged.map((r) => r.ledgerId));
    const dispositions = new Map<number, "new" | "changed" | "unchanged">();
    const fingerprints = new Map<number, string | null>();
    for (const r of staged) {
      const fp = fingerprintOf(r);
      fingerprints.set(r.ledgerId, fp);
      dispositions.set(
        r.ledgerId,
        classifyRow(mappings.get(r.ledgerId), fp, LOGIC_VERSION, FORCE_RECONCILE),
      );
      if (r.contentHash == null) staleFingerprintRows++;
    }

    // ---- batched existing-row fetch — only rows that may need storage work
    // (everything except the unchanged fast path) ----
    // Source hashes cannot prove related mappings or destination ownership.
    const keysNeedingRow = staged.map((r) => `ar-${r.ledgerId}`);
    const existingRows = await fetchExistingByKeys(keysNeedingRow);

    // ---- per-page EE contribution subscriber/contact cross-check maps ----
    // Only queried when this page actually contains `monthly_benefit` rows.
    const eeKeyWorkerNids = new Set<number>();
    const eeParticipantNids = new Set<number>();
    for (const r of staged) {
      if ((r.status ?? "").trim().toLowerCase() !== "cleared") continue;
      if (!r.json || !r.json.includes(S1_EE_CONTRIB_PLUGIN_TYPE_ID)) continue;
      const pm = readLedgerJsonPlugin(r.json);
      if (pm.plugin?.typeId !== S1_EE_CONTRIB_PLUGIN_TYPE_ID) continue;
      const parsed = parseS1EeContributionKey(r.key);
      if (parsed) eeKeyWorkerNids.add(parsed.workerNid);
      if (r.participant != null) eeParticipantNids.add(r.participant);
    }
    const eeWorkerMap =
      eeKeyWorkerNids.size > 0 ? await getMappings("worker", [...eeKeyWorkerNids]) : new Map<number, MappingInfo>();
    const eeContactMap =
      eeParticipantNids.size > 0 ? await getMappings("contact", [...eeParticipantNids]) : new Map<number, MappingInfo>();
    const eeWorkerContactMap = new Map<string, string>();
    if (eeWorkerMap.size > 0) {
      const s2WorkerIds = [...new Set([...eeWorkerMap.values()].map((m) => m.s2Id))];
      for (const batch of chunk(s2WorkerIds, 500)) {
        const wRes = (await db.execute(sql`
          SELECT id, contact_id FROM workers
           WHERE id IN (${sql.join(batch.map((wid) => sql`${wid}`), sql`, `)})
        `)) as unknown as { rows: Array<{ id: string; contact_id: string | null }> };
        for (const w of wRes.rows) {
          if (w.contact_id) eeWorkerContactMap.set(w.id, w.contact_id);
        }
      }
    }

    // page-local mapping inserts, bulk-flushed at page end
    const newMappings: Array<{ s1Id: number; s2Id: string; fingerprint: string | null }> = [];

    for (const r of staged) {
    progress.add(1);
    const id = r.ledgerId;
    // Fail closed on coerced "[object Object]" or non-string ledger_json
    // anywhere in s1_staging.raw_ledger_ar before any row is skipped or written.
    assertValidStagedLedgerJson(r.json);

    if ((r.status ?? "").trim().toLowerCase() !== "cleared") {
      rejects.add("non_cleared_status", { ledgerId: id, status: r.status }, id);
      continue;
    }
    if (r.amount == null || r.amount.trim() === "") {
      rejects.add("amount_missing", { ledgerId: id }, id);
      continue;
    }
    const amount = r.amount.trim();
    if (!AMOUNT_RE.test(amount)) {
      rejects.add("bad_amount", { ledgerId: id }, id);
      continue;
    }
    if (r.ts == null) {
      rejects.add("ts_missing", { ledgerId: id }, id);
      continue;
    }
    const tsEpoch = r.ts; // capture post-guard: narrowing doesn't survive into the closure below
    if (r.account == null) {
      rejects.add("account_ref_missing", { ledgerId: id }, id);
      continue;
    }
    const s1AccountId = accounts.map.get(r.account);
    if (!s1AccountId) {
      rejects.add("account_unensured", { ledgerId: id, accountNid: r.account, reason: accounts.failed.get(r.account) ?? "unstaged" }, id);
      continue;
    }
    if (r.participant == null) {
      rejects.add("participant_ref_missing", { ledgerId: id }, id);
      continue;
    }
    const entity = resolveEntity(r.participant);
    if (!entity) {
      rejects.add("participant_unmapped", { ledgerId: id, participantNid: r.participant }, id);
      continue;
    }
    if (entity.entityType === "contact") participantContactEAs++;

    const cents = toCents(amount);
    if (cents >= 0) positiveRows++;
    else negativeRows++;

    const ref = r.reference != null ? resolveReference(r.reference) : null;
    if (ref) refTypeCounts[ref.referenceType] = (refTypeCounts[ref.referenceType] ?? 0) + 1;

    // ---- S1 statement month (R1): only statement_ymd follows the referenced
    // payment's valid month (substring, no zone shift); ledger.date never moves.
    const pf = r.reference != null ? paymentFields.get(r.reference) : undefined;
    const fp = fingerprints.get(id) ?? null;
    if (pf?.monthInvalid) paymentMonthInvalidRows++;
    const statementYmd = pf?.month ? statementYmdOfMonth(pf.month) : laStatementYmd(tsEpoch);
    if (pf?.month) statementMonthSources.payment++;
    else statementMonthSources.ts++;
    if (pf?.deferred) deferredRows++;

    // ---- category (S1 read rule) + account routing (R2) — only rows on the
    // S1 category account move; a row referencing a payment follows the
    // payment's category so allocation and payment never split apart.
    const onCategoryAccount = r.account === routing.s1AccountNid;
    let accountId = s1AccountId;
    let entryCategory: string | null = null;
    let accountCategory: string | null = null;
    let bucket: string | null = null;
    if (onCategoryAccount) {
      const stamp = readLedgerJsonCategory(r.json);
      if (stamp.unparsed) {
        ledgerJsonUnparsed++;
        findings.push({ kind: "ledger_json_unparsed", entity: ENTITY, s1Id: id });
      }
      entryCategory = resolveEntryCategory(stamp.category, pf?.category ?? null);
      const acct = accountCategoryForEntry({
        stamp: stamp.category,
        referencesPayment: !!pf,
        paymentCategory: pf?.category ?? null,
      });
      if (acct.conflict) {
        categoryConflicts++;
        findings.push({ kind: "category_conflict", entity: ENTITY, s1Id: id });
      }
      accountCategory = acct.category;
      const route = targetAccountForCategory(routing, accountCategory);
      if (route.unknown && accountCategory) {
        unknownCategoryValues[accountCategory] = (unknownCategoryValues[accountCategory] ?? 0) + 1;
        findings.push({ kind: "category_unknown", entity: ENTITY, s1Id: id, detail: { category: accountCategory } });
      }
      accountId = route.accountId;
      bucket = route.bucket;
    }

    const pluginMeta = readLedgerJsonPlugin(r.json);
    const s1PluginTypeId = pluginMeta.plugin?.typeId ?? null;
    const s1PluginUuid = pluginMeta.plugin?.uuid ?? null;
    const unitKey = s1BillingUnitKey(r.participant, r.account, r.key);
    const isMixedUnit = unitKey != null && mixedS1Units.has(unitKey);

    let attribution: {
      chargePlugin: string;
      chargePluginConfigId: string | null;
      attributed: boolean;
      family: "echp" | "hourly" | "ee_contribution" | null;
      rule: string | null;
      referenceTypeOverride?: string;
      referenceIdOverride?: string;
      eeMetadata?: EeContributionAttributionMetadata;
    } = {
      chargePlugin: S1_IMPORT_PLUGIN,
      chargePluginConfigId: null,
      attributed: false,
      family: null,
      rule: null,
    };

    if (s1PluginTypeId === S1_ECHP_PLUGIN_TYPE_ID) {
      const d = resolveEchpChargeAttribution({
        s1PluginTypeId,
        entityType: entity.entityType,
        referenceType: ref?.referenceType ?? null,
        referenceId: ref?.referenceId ?? null,
        accountId,
        echpAccountId: routing.targets.ee_hours_purchase,
        echpConfig: echpConfigResolution.config,
      });
      if (d.attributed) {
        echpAttributionCounts.attributed++;
        attribution = {
          chargePlugin: d.chargePlugin,
          chargePluginConfigId: d.chargePluginConfigId,
          attributed: true,
          family: "echp",
          rule: S1_ECHP_ATTRIBUTION_RULE,
        };
      } else {
        echpAttributionCounts.unattributedByReason[d.reason] =
          (echpAttributionCounts.unattributedByReason[d.reason] ?? 0) + 1;
      }
    } else if (s1PluginTypeId === S1_HOURLY_PLUGIN_TYPE_ID) {
      const d = resolveHourlyChargeAttribution({
        s1PluginTypeId,
        s1PluginUuid,
        unitKey,
        isMixedUnit,
        entityType: entity.entityType,
        referenceType: ref?.referenceType ?? null,
        referenceId: ref?.referenceId ?? null,
        accountId,
        hourlyConfig: hourlyConfigsResolution.er,
        hwpHourlyConfig: hourlyConfigsResolution.hwp,
      });
      if (d.attributed) {
        hourlyAttributionCounts.attributed++;
        if (d.hourlyFamily === "hwp") hourlyAttributionCounts.hwpAttributed++;
        else hourlyAttributionCounts.erAttributed++;
        if (unitKey) hourlyAttributionCounts.unitsAttributed.add(unitKey);
        attribution = {
          chargePlugin: d.chargePlugin,
          chargePluginConfigId: d.chargePluginConfigId,
          attributed: true,
          family: "hourly",
          rule: d.hourlyFamily === "hwp" ? S1_HOURLY_HWP_ATTRIBUTION_RULE : S1_HOURLY_ATTRIBUTION_RULE,
        };
      } else {
        hourlyAttributionCounts.unattributedByReason[d.reason] =
          (hourlyAttributionCounts.unattributedByReason[d.reason] ?? 0) + 1;
        if (d.reason === "mixed_s1_unit" && unitKey) {
          hourlyAttributionCounts.unitsHeldMixed.add(unitKey);
        }
      }
    } else if (s1PluginTypeId === S1_EE_CONTRIB_PLUGIN_TYPE_ID) {
      const parsedKey = parseS1EeContributionKey(r.key);
      const subscriberWorkerId = parsedKey ? (eeWorkerMap.get(parsedKey.workerNid)?.s2Id ?? null) : null;
      const subscriberContactId = subscriberWorkerId ? (eeWorkerContactMap.get(subscriberWorkerId) ?? null) : null;
      const participantContactId = eeContactMap.get(r.participant)?.s2Id ?? null;
      const s1BenefitNid = s1PluginUuid ? S1_EE_CONTRIB_BENEFIT_BY_UUID[s1PluginUuid] : undefined;
      const benefitId = s1BenefitNid != null ? (eeBenefitMap.get(s1BenefitNid) ?? null) : null;

      // Only query granting policy when all cheaper preconditions already pass.
      let policyId: string | null = null;
      let policyStatus: "resolved" | "ambiguous" | "none" = "none";
      if (
        s1BenefitNid != null &&
        unitKey &&
        !isMixedUnit &&
        parsedKey &&
        entity.entityType === "worker" &&
        accountId === routing.targets.ee_contribution &&
        eeConfigResolution.config &&
        eeConfigResolution.config.accountId === routing.targets.ee_contribution &&
        subscriberWorkerId &&
        subscriberWorkerId === entity.entityId &&
        subscriberContactId &&
        participantContactId &&
        subscriberContactId === participantContactId &&
        benefitId
      ) {
        const policyResult = await resolveGrantingWorkerPolicyAsOf(
          storage,
          subscriberWorkerId,
          `${parsedKey.billingMonth}-01`,
          eePolicyCache,
        );
        if (policyResult.policy) {
          policyId = policyResult.policy.id;
          policyStatus = "resolved";
        } else if (policyResult.resolutionStatus === "ambiguous") {
          policyStatus = "ambiguous";
        }
      }

      const d = resolveEeContributionChargeAttribution({
        s1PluginTypeId,
        s1PluginUuid,
        unitKey,
        isMixedUnit,
        parsedKey,
        entityType: entity.entityType,
        entityId: entity.entityId,
        accountId,
        eeContributionAccountId: routing.targets.ee_contribution,
        eeContributionConfig: eeConfigResolution.config,
        subscriberWorkerId,
        subscriberContactId,
        participantContactId,
        benefitId,
        policyId,
        policyStatus,
        amount,
      });
      if (d.attributed) {
        eeAttributionCounts.attributed++;
        if (unitKey) eeAttributionCounts.unitsAttributed.add(unitKey);
        attribution = {
          chargePlugin: d.chargePlugin,
          chargePluginConfigId: d.chargePluginConfigId,
          attributed: true,
          family: "ee_contribution",
          rule: S1_EE_CONTRIB_ATTRIBUTION_RULE,
          referenceTypeOverride: d.referenceType,
          referenceIdOverride: d.referenceId,
          eeMetadata: d.metadata,
        };
      } else {
        eeAttributionCounts.unattributedByReason[d.reason] =
          (eeAttributionCounts.unattributedByReason[d.reason] ?? 0) + 1;
        if (d.reason === "mixed_s1_unit" && unitKey) {
          eeAttributionCounts.unitsHeldMixed.add(unitKey);
        }
      }
    }

    const desiredReferenceType = attribution.referenceTypeOverride ?? ref?.referenceType ?? null;
    const desiredReferenceId = attribution.referenceIdOverride ?? ref?.referenceId ?? null;

    const chargePluginKey = `ar-${id}`;
    const existingTarget = existingRows.get(chargePluginKey);
    if (existingTarget) {
      const provenance = existingTarget.data as Record<string, unknown> | null;
      if (provenance?.source !== "s1-migration" || Number(provenance?.s1LedgerId) !== id) {
        throw new Error("Ledger provenance conflict; review before sync");
      }
    }
    const attributionDrift =
      !!existingTarget &&
      (existingTarget.chargePlugin !== attribution.chargePlugin ||
        (existingTarget.chargePluginConfigId ?? null) !== attribution.chargePluginConfigId ||
        (existingTarget.referenceType ?? null) !== desiredReferenceType ||
        (existingTarget.referenceId ?? null) !== desiredReferenceId);
    const identityDrift = !!existingTarget && !sameFinancialCoordinate(entity, accountId, existingTarget);
    // Category move (same payer, S1 category account, EXACT mapped target for
    // the current category) is approved by the routing; anything else still
    // needs the reviewed --approve-financial-links evidence.
    const categoryMove = !!existingTarget && identityDrift && isQualifyingCategoryMove({
      routing, s1AccountNid: r.account, category: accountCategory,
      sameEntity: existingTarget.entityType === entity.entityType && existingTarget.entityId === entity.entityId,
      newAccountId: accountId, oldAccountId: existingTarget.accountId,
    });
    // Employer payer correction (2026-12-09 ruling: S1 is the source of
    // truth): the AR row (e.g. a payment's allocation) moved between
    // employers in S1. Worker/contact payers still need the reviewed path.
    const employerPayerMove = !!existingTarget && identityDrift && !categoryMove && isEmployerPayerCorrection({
      routing, s1AccountNid: r.account, category: accountCategory,
      oldEntity: existingTarget, newEntity: entity, oldAccountId: existingTarget.accountId, newAccountId: accountId,
    });
    if (existingTarget && identityDrift && !categoryMove && !employerPayerMove && !isApprovedFinancialRebind(approvedLinks, existingTarget.id, existingTarget.eaId, entity, accountId)) {
      // Historical rebinds need deterministic dry-run evidence approval,
      // even when --force-reconcile or a version bump selected the row.
      if (!DRY_RUN) throw new Error("Historical financial identity drift: review repair-financial-links dry run before wet sync");
      rejects.add("historical_identity_repair_required", { ledgerId: id }, id);
      continue;
    }
    const disposition = identityDrift || attributionDrift || !existingTarget && dispositions.get(id) === "unchanged"
      ? "changed" : dispositions.get(id)!;
    const mapping = mappings.get(id);

    // Track expectation regardless of path — verify compares the DB's
    // s1-import aggregate per account to the full resolved set (post-sweep).
    const agg = expected.get(accountId) ?? { count: 0, cents: 0 };
    agg.count++;
    agg.cents += cents;
    expected.set(accountId, agg);
    if (bucket) {
      const c = categoryExpected.get(bucket) ?? { count: 0, cents: 0 };
      c.count++; c.cents += cents;
      categoryExpected.set(bucket, c);
      categoryTotal.count++; categoryTotal.cents += cents;
    }
    const uncategorizedKind = onCategoryAccount && accountCategory == null
      ? (pf ? "payments" : "charges")
      : null;
    if (uncategorizedKind) {
      uncategorizedOnCategoryAccount[uncategorizedKind].count++;
      uncategorizedOnCategoryAccount[uncategorizedKind].cents += cents;
    }
    if (existingTarget && disposition !== "unchanged") {
      // Size of the change before any write (reported in --dry-run too).
      if ((existingTarget.statementYmd ?? null) !== statementYmd) {
        const k = existingTarget.entityType === "worker" ? "worker" : existingTarget.entityType === "employer" ? "employer" : "other";
        statementMonthMoves[k]++;
      }
      if (bucket && (categoryMove || employerPayerMove && existingTarget.accountId !== accountId)) {
        categoryAccountMoves[bucket] = (categoryAccountMoves[bucket] ?? 0) + 1;
      }
      if (employerPayerMove) {
        employerPayerMoves.count++;
        employerPayerMoves.cents += cents;
        findings.push({ kind: EMPLOYER_PAYER_CORRECTED, entity: ENTITY, s1Id: id, s2Id: existingTarget.id,
          detail: { fromEmployer: existingTarget.entityId, toEmployer: entity.entityId, amount: centsToStr(cents) } });
      }
    }

    if (disposition === "unchanged") {
      summary.unchanged++;
      continue;
    }

    if (DRY_RUN) {
      // Classification-only counters; no EA resolution, no content compare.
      const existing = existingRows.get(chargePluginKey);
      if (mapping) summary.updated++;
      else if (existing) adopted++; // would adopt-or-update (content not compared in dry-run)
      else summary.created++;
      continue;
    }

    try {
      const existing = existingRows.get(chargePluginKey);
      const eaKey = `${entity.entityType}|${entity.entityId}|${accountId}`;
      let eaId = eaCache.get(eaKey);
      if (!eaId) {
        const ea = await storage.ledger.ea.getOrCreate(entity.entityType, entity.entityId, accountId);
        if (!ea.id || !sameFinancialCoordinate(entity, accountId, ea)) throw new Error("Canonical EA disagrees");
        eaId = ea.id;
        eaCache.set(eaKey, ea.id);
      }
      const data: Record<string, unknown> = { source: "s1-migration", s1LedgerId: id };
      if (r.key) data.s1Key = r.key;
      if (r.reference != null) data.s1ReferenceNid = r.reference;
      if (r.json && r.json.trim() !== "") data.s1Json = r.json;
      data.s1StatementMonthSource = pf?.month ? "payment" : "ts";
      if (pf?.deferred) data.s1StatementDefer = true;
      if (entryCategory) data.s1Category = entryCategory;
      if (attribution.attributed) {
        data.s1PluginTypeId = s1PluginTypeId;
        if (s1PluginUuid) data.s1PluginUuid = s1PluginUuid;
        data.s1AttributionRule = attribution.rule;
        if (attribution.eeMetadata) {
          data.subscriberWorkerId = attribution.eeMetadata.subscriberWorkerId;
          data.policyId = attribution.eeMetadata.policyId;
          data.benefitId = attribution.eeMetadata.benefitId;
          data.billingMonth = attribution.eeMetadata.billingMonth;
          data.rate = attribution.eeMetadata.rate;
          data.policySource = attribution.eeMetadata.policySource;
        }
      }

      const desired = {
        chargePlugin: attribution.chargePlugin,
        chargePluginConfigId: attribution.chargePluginConfigId,
        amount,
        eaId: eaId!,
        referenceType: desiredReferenceType,
        referenceId: desiredReferenceId,
        date: new Date(tsEpoch * 1000),
        memo: r.memo,
        data,
        statementYmd,
      };

      if (!existing) {
        // New in S1 — or a mapped row whose S2 row vanished (self-heal).
        const row = await withNotificationsSuppressed(() =>
          withChargePluginsSuppressed(() =>
            storage.ledger.entries.create({
              chargePluginKey,
              ...desired,
            }),
          ),
        );
        if (mapping) {
          recreatedMissing++;
          await remapMapping(ENTITY, id, row.id, LOADER);
          pendingAdvance.push({ s1Id: id, fingerprint: fp });
        } else {
          newMappings.push({ s1Id: id, s2Id: row.id, fingerprint: fp });
        }
        summary.created++;
        continue;
      }

      // Row exists. Adopt-compare (unmapped) or S1-wins update (changed).
      const contentEqual =
        existing.chargePlugin === desired.chargePlugin &&
        (existing.chargePluginConfigId ?? null) === desired.chargePluginConfigId &&
        existing.amountCents === cents &&
        (existing.memo ?? null) === (r.memo ?? null) &&
        existing.eaId === desired.eaId &&
        (existing.statementYmd ?? null) === desired.statementYmd &&
        existing.dateEpoch === tsEpoch &&
        (existing.referenceType ?? null) === desired.referenceType &&
        (existing.referenceId ?? null) === desired.referenceId &&
        canonicalJson(comparableData(existing.data)) === canonicalJson(comparableData(data));

      if (!mapping && contentEqual) {
        // Pre-sync row already in the desired state — mapping only.
        newMappings.push({ s1Id: id, s2Id: existing.id, fingerprint: fp });
        adopted++;
        continue;
      }
      if (mapping && contentEqual) {
        // Re-evaluated (logic bump / payment field change) but nothing
        // differs: no write, no ledger events — just advance the fingerprint.
        if (mapping.s2Id !== existing.id) await remapMapping(ENTITY, id, existing.id, LOADER);
        pendingAdvance.push({ s1Id: id, fingerprint: fp });
        skippedEqual++;
        summary.unchanged++;
        continue;
      }

      const updated = await withNotificationsSuppressed(() =>
        withChargePluginsSuppressed(() => storage.ledger.entries.update(existing.id, desired)),
      );
      if (!updated) throw new Error("update returned no row");
      if (existing.chargePlugin === CHARGE_PLUGIN && desired.chargePlugin === S2_ECHP_CHARGE_PLUGIN_ID) {
        echpAttributionCounts.upgradedInPlace++;
      } else if (existing.chargePlugin === CHARGE_PLUGIN && desired.chargePlugin === S2_HOURLY_CHARGE_PLUGIN_ID) {
        hourlyAttributionCounts.upgradedInPlace++;
      } else if (existing.chargePlugin === CHARGE_PLUGIN && desired.chargePlugin === S2_EE_CONTRIB_CHARGE_PLUGIN_ID) {
        eeAttributionCounts.upgradedInPlace++;
      }
      if (mapping) {
        if (mapping.s2Id !== existing.id) await remapMapping(ENTITY, id, existing.id, LOADER);
        pendingAdvance.push({ s1Id: id, fingerprint: fp });
      } else {
        newMappings.push({ s1Id: id, s2Id: existing.id, fingerprint: fp });
      }
      summary.updated++;
    } catch {
      // Which write failed: an existing row means the update path, otherwise
      // the create path (including mapped-but-vanished recreates).
      const reason = existingRows.has(chargePluginKey) ? "entry_update_failed" : "entry_create_failed";
      rejects.add(reason, { ledgerId: id }, id);
      if (attribution.attributed) {
        if (attribution.family === "echp") echpAttributionCounts.attributed--;
        else if (attribution.family === "hourly") hourlyAttributionCounts.attributed--;
        else if (attribution.family === "ee_contribution") eeAttributionCounts.attributed--;
      }
      // remove from expectation — the row did not land
      const back = expected.get(accountId)!;
      back.count--;
      back.cents -= cents;
      if (bucket) {
        const c = categoryExpected.get(bucket)!;
        c.count--; c.cents -= cents;
        categoryTotal.count--; categoryTotal.cents -= cents;
      }
      if (uncategorizedKind) {
        uncategorizedOnCategoryAccount[uncategorizedKind].count--;
        uncategorizedOnCategoryAccount[uncategorizedKind].cents -= cents;
      }
    }
    }

    if (!DRY_RUN && newMappings.length > 0) {
      await putMappings(ENTITY, newMappings, { loader: LOADER, logicVersion: LOGIC_VERSION });
    }
  }

  detail.pages = pages;
  detail.stagedByStatus = byStatus;
  detail.adopted = adopted;
  detail.recreatedMissing = recreatedMissing;
  detail.staleFingerprintRows = staleFingerprintRows;
  detail.refHeal = { degraded: refHealDegraded, cleared: refHealCleared, hourDrift: refHealHourDrift };
  detail.positiveRows = positiveRows;
  detail.negativeRows = negativeRows;
  detail.participantContactEAs = participantContactEAs;
  detail.referenceTypes = refTypeCounts;
  detail.statementMonth = {
    sources: statementMonthSources,
    deferredRows,
    paymentMonthInvalidRows,
    moves: statementMonthMoves,
  };
  detail.categories = {
    byBucket: Object.fromEntries([...categoryExpected].map(([k, v]) => [k, { count: v.count, sum: centsToStr(v.cents) }])),
    categoryAccountTotal: { count: categoryTotal.count, sum: centsToStr(categoryTotal.cents) },
    uncategorizedOnCategoryAccount: {
      charges: {
        count: uncategorizedOnCategoryAccount.charges.count,
        sum: centsToStr(uncategorizedOnCategoryAccount.charges.cents),
      },
      payments: {
        count: uncategorizedOnCategoryAccount.payments.count,
        sum: centsToStr(uncategorizedOnCategoryAccount.payments.cents),
      },
    },
    unknownCategoryValues,
    conflicts: categoryConflicts,
    ledgerJsonUnparsed,
  };
  detail.statementMonthMoves = statementMonthMoves;
  detail.categoryAccountMoves = categoryAccountMoves;
  detail.employerPayerMoves = { count: employerPayerMoves.count, total: centsToStr(employerPayerMoves.cents) };
  detail.echpAttribution = {
    configResolved: echpConfigResolution.config != null,
    configAmbiguous: echpConfigResolution.ambiguous,
    enabledConfigCount: echpConfigResolution.enabledCount,
    attributed: echpAttributionCounts.attributed,
    upgradedInPlace: echpAttributionCounts.upgradedInPlace,
    unattributedByReason: echpAttributionCounts.unattributedByReason,
  };
  detail.hourlyAttribution = {
    configResolved: hourlyConfigsResolution.er != null,
    hwpConfigResolved: hourlyConfigsResolution.hwp != null,
    configAmbiguous: hourlyConfigsResolution.ambiguousAccounts.length > 0,
    ambiguousAccounts: hourlyConfigsResolution.ambiguousAccounts,
    enabledConfigCount: hourlyConfigsResolution.enabledCount,
    attributed: hourlyAttributionCounts.attributed,
    erAttributed: hourlyAttributionCounts.erAttributed,
    hwpAttributed: hourlyAttributionCounts.hwpAttributed,
    upgradedInPlace: hourlyAttributionCounts.upgradedInPlace,
    unattributedByReason: hourlyAttributionCounts.unattributedByReason,
    unitsAttributed: hourlyAttributionCounts.unitsAttributed.size,
    unitsHeldMixed: hourlyAttributionCounts.unitsHeldMixed.size,
  };
  detail.eeContributionAttribution = {
    configResolved: eeConfigResolution.config != null,
    configAmbiguous: eeConfigResolution.ambiguous,
    enabledConfigCount: eeConfigResolution.enabledCount,
    attributed: eeAttributionCounts.attributed,
    upgradedInPlace: eeAttributionCounts.upgradedInPlace,
    unattributedByReason: eeAttributionCounts.unattributedByReason,
    unitsAttributed: eeAttributionCounts.unitsAttributed.size,
    unitsHeldMixed: eeAttributionCounts.unitsHeldMixed.size,
  };
  detail.skippedEqual = skippedEqual;

  // ---- deletion sweep: reverse scan of S2 S1-owned 'ar-*' rows against the
  // staged Cleared set. Runs BEFORE verify so per-account aggregates reflect
  // the post-sweep state. NOT sweepDeletions(): pre-sync rows have no id_map
  // entry, and status-flips-off-Cleared must sweep even though the staged row
  // still exists — the charge-plugin key IS the identity here.
  progress.phase("sweep");
  const sweep = { candidates: 0, deleted: 0, alreadyGone: 0, foreignKeys: 0, unparsableKeys: 0 };
  {
    let lastId = "";
    for (;;) {
      const res = (await db.execute(sql`
        SELECT id, charge_plugin, charge_plugin_key AS key FROM ledger
         WHERE ${s1OwnedLedgerRowSql()} AND id > ${lastId}
         ORDER BY id LIMIT 5000
      `)) as unknown as { rows: Array<{ id: string; charge_plugin: string; key: string | null }> };
      if (res.rows.length === 0) break;
      lastId = res.rows[res.rows.length - 1].id;

      const parsed: Array<{ chargePlugin: string; key: string; ledgerId: number }> = [];
      for (const row of res.rows) {
        const m = row.key == null ? null : KEY_RE.exec(row.key);
        if (!m) {
          if (row.key != null && row.key !== "" && !row.key.startsWith("ar-")) sweep.foreignKeys++;
          else sweep.unparsableKeys++;
          continue;
        }
        parsed.push({ chargePlugin: row.charge_plugin, key: row.key!, ledgerId: Number(m[1]) });
      }

      for (const batch of chunk(parsed, 500)) {
        if (batch.length === 0) continue;
        const staged = (await db.execute(sql`
          SELECT ledger_id FROM s1_staging.raw_ledger_ar
           WHERE ledger_id IN (${sql.join(batch.map((b) => sql`${b.ledgerId}`), sql`, `)})
             AND lower(trim(coalesce(ledger_status, ''))) = 'cleared'
        `)) as unknown as { rows: Array<{ ledger_id: string | number }> };
        const present = new Set(staged.rows.map((s) => Number(s.ledger_id)));
        for (const b of batch) {
          if (present.has(b.ledgerId)) continue;
          sweep.candidates++;
          if (DRY_RUN) continue;
          const gone = await withNotificationsSuppressed(() =>
            withChargePluginsSuppressed(() =>
              storage.ledger.entries.deleteByChargePluginKey(b.chargePlugin, b.key),
            ),
          );
          if (gone) sweep.deleted++;
          else sweep.alreadyGone++;
          await deleteMapping(ENTITY, b.ledgerId);
        }
      }
      if (res.rows.length < 5000) break;
    }
  }
  summary.deleted = sweep.deleted;
  detail.sweep = sweep;

  // ---- verify pass: per-account count + cents-exact sum parity ----
  progress.phase("verify");
  let verifyFailures = 0;
  const perAccount: Array<Record<string, unknown>> = [];
  if (!DRY_RUN) {
    const loaded = (
      (await db.execute(sql`
        SELECT ea.account_id AS account_id, count(*)::int AS n,
               coalesce(sum(l.amount), 0)::text AS total
          FROM ledger l JOIN ledger_ea ea ON ea.id = l.ea_id
         WHERE ${s1OwnedLedgerRowSql("l")}
         GROUP BY ea.account_id
      `)) as unknown as { rows: Array<{ account_id: string; n: number; total: string }> }
    ).rows;
    const loadedByAccount = new Map(loaded.map((r) => [r.account_id, r]));
    const allAccountIds = new Set([...expected.keys(), ...loadedByAccount.keys()]);
    for (const accountId of allAccountIds) {
      const want = expected.get(accountId) ?? { count: 0, cents: 0 };
      const got = loadedByAccount.get(accountId);
      const gotCount = got?.n ?? 0;
      const gotCents = got ? toCents(got.total) : 0;
      const ok = gotCount === want.count && gotCents === want.cents;
      if (!ok) verifyFailures++;
      perAccount.push({
        accountId,
        expectedCount: want.count,
        loadedCount: gotCount,
        expectedSum: centsToStr(want.cents),
        loadedSum: centsToStr(gotCents),
        ok,
      });
    }
  }
  detail.perAccount = perAccount;

  // ---- R1/R2 verification (wet runs, post-sweep) ----
  if (!DRY_RUN) {
    const extra = await verifyStatementMonthsAndCategories(routing, categoryTotal);
    detail.statementCategoryVerify = extra;
    verifyFailures += extra.statementMonthMismatches + extra.dateMismatches + (extra.categoryTotalOk ? 0 : 1)
      + extra.categoryAccountsOutsideTargets;
  }
  if (!DRY_RUN) {
    const identity = await inventoryFinancialLinks("current-local-staging", { streams: ["ar"], retainRebinds: false, routing });
    detail.financialIdentity = publicFinancialInventory(identity);
    verifyFailures += identity.blocked + identity.mismatched + (identity.counts.attribution_mismatches ?? 0);
  }

  // ---- advance fingerprints for updated rows — only when verify passed.
  // The aggregate verify cannot attribute a failure to specific rows, so on
  // any failure NOTHING advances and the next run reconciles them again.
  if (!DRY_RUN && verifyFailures === 0 && pendingAdvance.length > 0) {
    await advanceFingerprints(ENTITY, pendingAdvance, LOGIC_VERSION);
  }
  detail.fingerprintsAdvanced = DRY_RUN || verifyFailures > 0 ? 0 : pendingAdvance.length;
  progress.stop();

  detail.rejectSamples = rejects.samples;

  const result = buildLoaderResult({
    loader: LOADER,
    logicVersion: LOGIC_VERSION,
    dryRun: DRY_RUN,
    forceReconcile: FORCE_RECONCILE,
    summary,
    rejects,
    allowedRejects: ALLOWED_REJECTS,
    verifyFailures,
    findings,
    allowedFindings: ALLOWED_FINDINGS,
    detail,
  });
  emitLoaderResult(result);
  if (!DRY_RUN) await recordRun(startedAt, { loader: LOADER, allowedRejects: ALLOWED_REJECTS, forceReconcile: FORCE_RECONCILE }, result as unknown as Record<string, unknown>);

  await drainStorageSideEffects();
  if (migrationLock) { await migrationLock.query("SELECT pg_advisory_unlock(727001)"); migrationLock.release(); }
  await pgPool.end();
  const code = loaderExitCode(result);
  if (code !== 0 && result.rejectGate.status === "fail") {
    console.error(
      `FAIL: reject reason(s) not allowed for this run: ${result.rejectGate.disallowed.map((d) => `${d.reason}=${d.count}`).join(", ")}. ` +
        `Every expected reject class must be explicitly allowed via --allow-rejects.`,
    );
  }
  process.exit(code);
}

if (isImportOnlyCheck()) process.exit(0);
main().catch((err) => {
  // HIPAA: never echo raw driver/storage errors (they can embed row values).
  // S1_MIGRATION_DEBUG=1 restores full errors for local debugging.
    if (getEnvironmentVariable("S1_MIGRATION_DEBUG") === "1") console.error(err);
  else if (err instanceof Error) console.error(`FATAL ${err.constructor.name}: ${String(err.message).split("\n")[0]}`);
  else console.error("FATAL: unknown_error");
  process.exit(1);
});
