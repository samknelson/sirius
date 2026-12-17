import { isDeepStrictEqual } from "node:util";
import { reconcileStatementAllocation } from "./lib/payment-statement-allocation";
import { isImportOnlyCheck } from "./lib/script-bootstrap";
import { s1Payments } from '../../server/plugins/system/oneoff/plugins/s1-migration/payments';
/**
 * T19 loader — S1 payment nodes → ledger_payments. Load-order step: after
 * T1/T3 (contacts/workers) and T7 (employers); BEFORE T18 (ledger charges)
 * so AR rows that reference payment nids resolve against id_map `payment`.
 *
 * Rules (03-transformations T19, 06 §4.18):
 *   - Source bundle `sirius_payment`. Writes go through
 *     storage.ledger.payments.create DIRECTLY — the request-flow module
 *     (PAYMENT_SAVED emit + charge-plugin replay) is bypassed on purpose:
 *     these are historical facts, and S1's allocations arrive separately as
 *     negative AR rows in T18. Payment charge plugins must never re-derive
 *     them, so cleared payments load with allocated=true.
 *   - status map (explicit, unmapped = fatal reject):
 *       Cleared  → cleared (date_cleared = date_created; S1 has no separate
 *                  cleared-date field)
 *       Canceled → canceled
 *       Failed   → error
 *       Pending  → draft
 *       Received → draft (date_received = date_created)
 *     allocated=true only for cleared (the only status allocation replay
 *     could ever touch); everything else false.
 *   - amount = abs(dollar_amt) — S2 payments are positive credits; negative
 *     S1 amounts are counted and flagged in details.s1NegativeAmount.
 *   - payment_type (NOT NULL in S2): S1 term tid → id_map `term` (T4) →
 *     options_ledger_payment_type. Type-less rows reject (payment_type_missing);
 *     there is deliberately NO fallback flag — if production turns out to hold
 *     genuinely type-less payments, that needs a conscious fund ruling, not a
 *     default. Payment-type/account currency parity is preflighted per row
 *     (currency_mismatch) because createForMigration skips the storage check.
 *   - datetime_created is the `site` convention (stored UTC) → parsed as a
 *     UTC instant into date_created.
 *   - payer nid resolves worker → shell-worker → contact → employer; the
 *     ledger_ea row is getOrCreate(entityType, entityId, account).
 *
 * SYNC (Task 295 — S1-wins dual-run reconciliation, RUNBOOK §10):
 *   - id_map entity `payment` carries consumed fingerprints (staged
 *     content_hash) at LOGIC_VERSION. Recheck allocation evidence even for
 *     matching fingerprints: AR participants and S2 edits can change independently.
 *   - Changed mapped rows are UPDATED in place via updateForMigration with
 *     every migration-owned field (status/allocated/amount/type/EA/details/
 *     dates); memo stays untouched (S2-side annotations survive). Fingerprints
 *     advance per page AFTER the row verifies.
 *   - Crash-repair provenance adoption stays: an unmapped row found by
 *     details.s1Nid re-enters id_map (no fingerprint) and is immediately
 *     reconciled as a changed row this run.
 *   - Deletion sweep: mapped payments whose staged source vanished are
 *     hard-deleted through storage (payments.delete also removes the
 *     payment's referencing ledger rows and emits their events so paid-state
 *     recompute re-queues — deliberate) and their mapping removed. Before
 *     the delete, the sweep drops the id_map `ledger-ar` mappings of any
 *     referencing s1-import `ar-*` rows the cascade is about to remove —
 *     otherwise those rows would keep a matching fingerprint and the next
 *     T18 run would fast-skip them as unchanged instead of recreating them.
 *     Mapping-drop happens FIRST for crash safety: mapping-gone-but-row-
 *     present converges via T18's adopt path, while row-gone-but-mapping-
 *     present would be a permanent hole. Still-staged AR rows then recreate
 *     on the T18 run that follows T19 in the sync order (no --force needed).
 *     Referencing s1-import rows with non-`ar-*` keys belong to other
 *     loaders (e.g. T16); they are counted in the sweep report for triage.
 *
 * Usage: npx tsx scripts/s1-migration/load-payments.ts \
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
import { ensureStagingSchema, recordRun } from "./lib/staging";
import { ensureIdMap, getMappings, putMapping, advanceFingerprints, deleteMapping } from "./lib/idmap";
import { RejectLog, pagedStaged, stagedCountOf, chunk, strOf, tidOf, targetNidOf, toYmd, parseUtcInstant, throttleStorageOpLogs } from "./lib/loader-utils";
import { makeProgressLogger } from "./lib/progress";
import { buildEntityResolver, ensureLedgerAccounts } from "./lib/resolvers";
import { AMOUNT_RE, PAYMENT_STATUS_MAP as STATUS_MAP, type S2PaymentStatus } from "./lib/parity";
import { financialReferenceNids, loadFinancialSourceIndex, rowsOf } from "./lib/financial-identity";
import { sameFinancialCoordinate } from "./lib/financial-identity-plan";
import { acquireMigrationSeedLock } from "./lib/migration-lock";
import { inventoryFinancialLinks, publicFinancialInventory } from "./lib/financial-link-inventory";
import { authorizeFinancialSyncLinks, isApprovedFinancialRebind } from "./lib/financial-sync-approval";
import { readPaymentStatementFields } from "./lib/s1-payment-fields";
import { preflightCategoryAccounts, targetAccountForCategory, isQualifyingCategoryMove } from "./lib/category-accounts";
import { s1OwnedLedgerRowSql } from "./lib/s1-charge-attribution";
import { EMPLOYER_PAYER_CORRECTED, isEmployerPayerCorrection } from "./lib/employer-payer-correction";
import { getClient, runInTransaction } from "../../../../server/storage/transaction-context";
import {
  type SyncFinding,
  classifyRow,
  parseForceReconcile,
  parseAllowedFindings,
  sweepDeletions,
  buildLoaderResult,
  emitLoaderResult,
  loaderExitCode,
  emptySummary,
} from "./lib/sync";

const LOADER = "t19-payments";
const BUNDLE = "sirius_payment";
const ENTITY = "payment";
const LOGIC_VERSION = 6; // Native statement allocations, including mapped payments.
const DRY_RUN = process.argv.includes("--dry-run");
const FORCE_RECONCILE = parseForceReconcile();
const ALLOWED_FINDINGS = parseAllowedFindings();
const ALLOWED_REJECTS: string[] = (() => {
  const i = process.argv.indexOf("--allow-rejects");
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1].split(",").map((s) => s.trim()).filter(Boolean) : [];
})();

/** All reasons are row-skipping (fatal for that payment). */
const FATAL_REASONS = [
  "status_missing",
  "status_unmapped",
  "amount_missing",
  "bad_amount",
  "date_missing",
  "bad_date",
  "account_ref_missing",
  "account_unensured",
  "payer_ref_missing",
  "payer_unmapped",
  "payment_type_missing",
  "payment_type_term_unmapped",
  "payment_type_option_missing",
  "currency_mismatch",
  "payment_create_failed",
  "payment_update_failed",
  "mapped_row_missing",
] as const;


async function main() {
  const startedAt = new Date();
  await throttleStorageOpLogs();
  const migrationLock = await acquireMigrationSeedLock(pgPool);
  await ensureStagingSchema();
  await ensureIdMap();

  const detail: Record<string, unknown> = {};
  const rejects = new RejectLog();
  const summary = emptySummary();
  const financialSource = await loadFinancialSourceIndex();
  detail.staged = await stagedCountOf(BUNDLE);

  // heartbeat: aggregates only (counts/elapsed/rate — never row contents)
  const progress = makeProgressLogger(LOADER, detail.staged as number);
  progress.phase("pre-scan");

  // ---- category account preflight (R2) — before ANY write, dry runs too.
  // Reads the S1→S2 account map without creating anything.
  const routing = await preflightCategoryAccounts((await ensureLedgerAccounts(LOADER, true)).map);
  detail.categoryRouting = { s1AccountNid: routing.s1AccountNid, targets: routing.targets };
  // Approval evidence is audited with the same category routing the writes use.
  const approvedLinks = await authorizeFinancialSyncLinks("payment", process.argv, routing);

  // ---- accounts (T18a shared policy: id_map → adopt by name → create) ----
  const accounts = await ensureLedgerAccounts(LOADER, DRY_RUN);
  detail.accounts = {
    staged: accounts.stagedAccounts,
    viaIdMap: accounts.viaIdMap,
    adoptedByName: accounts.adoptedByName,
    created: accounts.created,
    failed: accounts.failed.size,
  };

  // ---- payment-type options ----
  const optionRows = (
    (await db.execute(sql`SELECT id, name, currency_code FROM options_ledger_payment_type`)) as unknown as {
      rows: Array<{ id: string; name: string; currency_code: string }>;
    }
  ).rows;
  const optionIds = new Set(optionRows.map((r) => r.id));
  const typeCurrency = new Map(optionRows.map((r) => [r.id, r.currency_code] as const));

  // Crash-repair provenance: a payment created before its putMapping landed is
  // re-found by its stashed s1Nid and re-adopted into id_map instead of duplicated.
  const provenanceRes = await db.execute(sql`
    SELECT id, details->>'s1Nid' AS nid FROM ledger_payments
    WHERE details->>'source' = 's1-migration' AND details->>'s1Nid' IS NOT NULL
  `);
  const provenanceByNid = new Map<number, string>();
  for (const r of (provenanceRes as unknown as { rows: Array<{ id: string; nid: string }> }).rows) {
    const n = Number(r.nid);
    if (Number.isFinite(n)) {
      if (provenanceByNid.has(n)) throw new Error("Duplicate migration payment provenance; review before sync");
      provenanceByNid.set(n, r.id);
    }
  }

  // Currency preflight map — replaces the storage create() cross-check that
  // createForMigration/updateForMigration deliberately skip.
  const acctCurrencyRes = await db.execute(sql`SELECT id, currency_code FROM ledger_accounts`);
  const acctCurrency = new Map(
    (acctCurrencyRes as unknown as { rows: Array<{ id: string; currency_code: string }> }).rows.map(
      (r) => [r.id, r.currency_code] as const,
    ),
  );

  // ---- global counters (accumulated across pages) ----
  let adoptedByProvenance = 0;
  let negativeAmounts = 0;
  let payerContactEAs = 0;
  let staleFingerprintRows = 0; // staged rows with NULL content_hash (pre-sync staging)
  let verifyFailures = 0;
  let fingerprintsAdvanced = 0;
  const verifySamples: Array<Record<string, unknown>> = [];
  const findings: SyncFinding[] = [];
  const statementAllocations = { added: 0, changed: 0, removed: 0, unchanged: 0, absent: 0, preserved: 0, conflicts: 0 };
  // T19 precedes T18. Use staged participants, not possibly stale destination
  // links. One grouped scan avoids a full raw-table scan per payment page.
  const participants = new Map<number, number | null>();
  for (const r of rowsOf<{ nid: string; participant: string | null }>(await db.execute(sql`
    SELECT ledger_reference AS nid,
      CASE WHEN count(ledger_participant) = count(*) AND min(ledger_participant) = max(ledger_participant)
        THEN min(ledger_participant) END AS participant
    FROM s1_staging.raw_ledger_ar
    WHERE ledger_reference IS NOT NULL AND lower(trim(ledger_status)) = 'cleared'
      AND EXISTS (SELECT 1 FROM s1_staging.records p WHERE p.bundle = 'sirius_payment' AND p.nid = ledger_reference)
    GROUP BY ledger_reference
  `))) participants.set(Number(r.nid), r.participant == null ? null : Number(r.participant));
  const statementMonths = { withMonth: 0, deferred: 0, neither: 0, invalid: 0 };
  const byCategory: Record<string, number> = {};
  const unknownCategoryValues: Record<string, number> = {};
  const categoryAccountMoves: Record<string, number> = {};
  const employerPayerMoves = { count: 0, cents: 0 };
  let employerPayerEntriesMoved = 0;
  const perStatus: Record<string, number> = {};
  const eaCache = new Map<string, string>();
  let pages = 0;

  // ---- keyset-paged pipeline: classify → resolve → write → verify →
  // advance per page. Staged rows, id_map lookups and verification reads are
  // page-bounded. Unchanged mapped rows skip writes but still verify.
  for await (const staged of pagedStaged(BUNDLE)) {
    pages++;
    progress.phase(null);

    // ---- per-page bulk id_map lookups ----
    const typeTids: number[] = [];
    const payerNids: number[] = [];
    for (const s of staged) {
      const t = tidOf(s.fields, "field_sirius_payment_type");
      if (t != null) typeTids.push(t);
      const p = targetNidOf(s.fields, "field_sirius_payer");
      if (p != null) payerNids.push(p);
      const linked = participants.get(s.nid);
      if (linked != null) payerNids.push(linked);
    }
    const [termMap, paymentMap] = await Promise.all([
      getMappings("term", typeTids),
      getMappings(ENTITY, staged.map((s) => s.nid)),
    ]);
    const resolveEntity = await buildEntityResolver(payerNids, financialSource);
    const targetIds = [...new Set(staged.map((s) => paymentMap.get(s.nid)?.s2Id ?? provenanceByNid.get(s.nid)).filter((v): v is string => !!v))];
    const currentTargets = new Map<string, { id: string; entityType: string; entityId: string; accountId: string; ledgerEaId: string; source: string; sourceNid: string; details: Record<string, unknown> }>();
    for (const batch of chunk(targetIds, 500)) {
      for (const row of rowsOf<{ id: string; entityType: string; entityId: string; accountId: string; ledgerEaId: string; source: string; sourceNid: string; details: Record<string, unknown> }>(await db.execute(sql`
        SELECT p.id, p.details, ea.entity_type AS "entityType", ea.entity_id AS "entityId",
          ea.account_id AS "accountId", p.ledger_ea_id AS "ledgerEaId",
          p.details->>'source' AS source, p.details->>'s1Nid' AS "sourceNid"
        FROM ledger_payments p LEFT JOIN ledger_ea ea ON ea.id = p.ledger_ea_id
        WHERE p.id IN (${sql.join(batch.map((id) => sql`${id}`), sql`, `)})
      `))) currentTargets.set(row.id, row);
    }

    const expectations: Array<{
      nid: number;
      s2Id: string;
      amount: string;
      status: S2PaymentStatus;
      allocated: boolean;
      ledgerEaId: string;
      details: Record<string, unknown>;
      dateCreated: Date;
      dateReceived: Date | null;
      dateCleared: Date | null;
    }> = [];
    // fingerprints advanced after the page verify, minus failed rows
    const pendingAdvance: Array<{ s1Id: number; fingerprint: string | null }> = [];

    for (const s of staged) {
    progress.add(1);
    const nid = s.nid;
    const f = s.fields;
    if (s.contentHash == null) staleFingerprintRows++;

    const statusRaw = strOf(f, "field_sirius_payment_status");
    if (!statusRaw) {
      rejects.add("status_missing", { nid }, nid);
      continue;
    }
    const mapped = STATUS_MAP[statusRaw.trim().toLowerCase()];
    if (!mapped) {
      rejects.add("status_unmapped", { nid, status: statusRaw }, nid);
      continue;
    }

    const amtRaw = strOf(f, "field_sirius_dollar_amt");
    if (!amtRaw) {
      rejects.add("amount_missing", { nid }, nid);
      continue;
    }
    if (!AMOUNT_RE.test(amtRaw.trim())) {
      rejects.add("bad_amount", { nid }, nid);
      continue;
    }
    const isNegative = amtRaw.trim().startsWith("-");
    const amount = isNegative ? amtRaw.trim().slice(1) : amtRaw.trim();
    if (isNegative) negativeAmounts++;

    const dtRaw = strOf(f, "field_sirius_datetime_created");
    if (!dtRaw) {
      rejects.add("date_missing", { nid }, nid);
      continue;
    }
    const dateCreated = parseUtcInstant(dtRaw);
    if (!dateCreated) {
      rejects.add("bad_date", { nid }, nid);
      continue;
    }

    const accountNid = targetNidOf(f, "field_sirius_ledger_account");
    if (accountNid == null) {
      rejects.add("account_ref_missing", { nid }, nid);
      continue;
    }
    const s1AccountId = accounts.map.get(accountNid);
    if (!s1AccountId) {
      rejects.add("account_unensured", { nid, accountNid, reason: accounts.failed.get(accountNid) ?? "unstaged" }, nid);
      continue;
    }
    // S1 statement fields (shared read rule) + category account routing (R2):
    // only payments on the S1 category account move; uncategorized/unknown
    // stay on Employee Contributions. Dates are never derived from these (R1).
    const stmt = readPaymentStatementFields(f);
    const onCategoryAccount = accountNid === routing.s1AccountNid;
    const route = onCategoryAccount ? targetAccountForCategory(routing, stmt.category) : null;
    const accountId = route ? route.accountId : s1AccountId;

    const payerRefs = financialReferenceNids(f.field_sirius_payer);
    const payerNid = payerRefs.length === 1 ? payerRefs[0] : null;
    if (payerNid == null) {
      rejects.add("payer_ref_missing", { nid }, nid);
      continue;
    }
    const entity = resolveEntity(payerNid);
    if (!entity) {
      rejects.add("payer_unmapped", { nid, payerNid }, nid);
      continue;
    }
    if (entity.entityType === "contact") payerContactEAs++;

    const typeTid = tidOf(f, "field_sirius_payment_type");
    if (typeTid == null) {
      rejects.add("payment_type_missing", { nid }, nid);
      continue;
    }
    const paymentTypeId = termMap.get(typeTid)?.s2Id;
    if (!paymentTypeId) {
      rejects.add("payment_type_term_unmapped", { nid, tid: typeTid }, nid);
      continue;
    }
    if (!optionIds.has(paymentTypeId)) {
      rejects.add("payment_type_option_missing", { nid, tid: typeTid }, nid);
      continue;
    }

    // Currency preflight (see map above): a historical payment whose type and
    // account disagree on currency must be a counted reject, never a silent write.
    if (typeCurrency.get(paymentTypeId) !== acctCurrency.get(accountId)) {
      rejects.add("currency_mismatch", { nid, tid: typeTid }, nid);
      continue;
    }

    perStatus[mapped.status] = (perStatus[mapped.status] ?? 0) + 1;
    if (stmt.month) statementMonths.withMonth++;
    else if (stmt.deferred) statementMonths.deferred++;
    else statementMonths.neither++;
    if (stmt.monthInvalid) {
      statementMonths.invalid++;
      findings.push({ kind: "statement_month_invalid", entity: ENTITY, s1Id: nid });
    }
    if (stmt.category) byCategory[stmt.category] = (byCategory[stmt.category] ?? 0) + 1;
    if (route?.unknown && stmt.category) {
      unknownCategoryValues[stmt.category] = (unknownCategoryValues[stmt.category] ?? 0) + 1;
      findings.push({ kind: "category_unknown", entity: ENTITY, s1Id: nid, detail: { category: stmt.category } });
    }
    const expectedDetails: { s1StatementMonth?: string; s1StatementDefer?: true; s1Category?: string } = {};
    if (stmt.month) expectedDetails.s1StatementMonth = stmt.month;
    if (stmt.deferred) expectedDetails.s1StatementDefer = true;
    if (stmt.category) expectedDetails.s1Category = stmt.category;
    const expectedDates = {
      dateCreated,
      dateReceived: mapped.setReceived ? dateCreated : null,
      dateCleared: mapped.setCleared ? dateCreated : null,
    };

    // ---- sync classification ----
    const mapping = paymentMap.get(nid);
    const disposition = classifyRow(mapping, s.contentHash ?? null, LOGIC_VERSION, FORCE_RECONCILE);
    const existingId = mapping?.s2Id ?? provenanceByNid.get(nid);
    const current = existingId ? currentTargets.get(existingId) : undefined;
    if (current && (current.source !== "s1-migration" || current.sourceNid !== String(nid))) {
      throw new Error("Payment mapping ownership conflict; review before sync");
    }
    const identityDrift = !!current && !sameFinancialCoordinate(entity, accountId, current);
    // A category move (same payer, S1 category account, EXACT mapped target
    // for the current routing category) is approved by the routing itself;
    // every other account/payer change still needs the reviewed approval.
    const categoryMove = !!current && identityDrift && isQualifyingCategoryMove({
      routing, s1AccountNid: accountNid, category: stmt.category,
      sameEntity: current.entityType === entity.entityType && current.entityId === entity.entityId,
      newAccountId: accountId, oldAccountId: current.accountId,
    });
    // Employer payer correction (2026-12-09 ruling: S1 is the source of
    // truth): S1 moved the payment between employers (incl. the PAYMENTS
    // PENDING placeholder). Workers/contacts still need the reviewed path.
    const employerPayerMove = !!current && identityDrift && !categoryMove && isEmployerPayerCorrection({
      routing, s1AccountNid: accountNid, category: stmt.category,
      oldEntity: current, newEntity: entity, oldAccountId: current.accountId, newAccountId: accountId,
    });
    if (current && identityDrift && !categoryMove && !employerPayerMove && !isApprovedFinancialRebind(approvedLinks, current.id, current.ledgerEaId, entity, accountId)) {
      if (!DRY_RUN) throw new Error("Historical financial identity drift: review repair-financial-links dry run before wet sync");
      rejects.add("historical_identity_repair_required", { nid }, nid);
      continue;
    }
    if (route && current && (categoryMove || employerPayerMove && current.accountId !== accountId)) {
      categoryAccountMoves[route.bucket] = (categoryAccountMoves[route.bucket] ?? 0) + 1;
    }
    if (employerPayerMove && current) {
      employerPayerMoves.count++;
      employerPayerMoves.cents += Math.round(Number(amount) * 100);
      findings.push({ kind: EMPLOYER_PAYER_CORRECTED, entity: ENTITY, s1Id: nid, s2Id: current.id,
        detail: { fromEmployer: current.entityId, toEmployer: entity.entityId, amount } });
    }

    const linked = participants.get(nid);
    const participant = linked == null ? null : resolveEntity(linked);
    const ambiguous = !!stmt.month && linked !== undefined && (!participant ||
      participant.entityType !== entity.entityType || participant.entityId !== entity.entityId);
    const plan = (eaId: string) => {
      const result = reconcileStatementAllocation(current?.details ?? {}, stmt.month, amount, eaId, ambiguous);
      const { details } = result;
      Object.assign(details, { source: "s1-migration", s1Nid: nid });
      const check = strOf(f, "field_sirius_check_number");
      if (check) details.s1CheckNumber = check;
      const merchant = strOf(f, "field_sirius_merchant_name");
      if (merchant) details.s1MerchantName = merchant;
      const alloc = strOf(f, "field_sirius_ledger_allocated");
      if (alloc) details.s1LedgerAllocated = alloc;
      if (isNegative) details.s1NegativeAmount = true;
      Object.assign(details, expectedDetails);

      return result;
    };
    // New and moving EAs need no database write for dry-run classification.
    const preview = plan(current && !identityDrift ? current.ledgerEaId : "");
    statementAllocations[preview.action]++;
    if (preview.conflict) {
      statementAllocations.conflicts++;
      findings.push({ kind: "statement_allocation_conflict", entity: ENTITY, s1Id: nid, s2Id: current?.id });
    }
    if (disposition === "unchanged" && current && !identityDrift && isDeepStrictEqual(current.details, preview.details)) {
      summary.unchanged++;
      expectations.push({ nid, s2Id: current.id, amount, status: mapped.status,
        allocated: mapped.status === "cleared", ledgerEaId: current.ledgerEaId,
        details: preview.details, ...expectedDates });
      continue;
    }

    // crash-repair: row exists (provenance) but id_map lost the mapping —
    // adopt the mapping (no fingerprint) and reconcile it as changed NOW.
    let targetId = mapping?.s2Id;
    let viaProvenance = false;
    if (!targetId) {
      const orphanId = provenanceByNid.get(nid);
      if (orphanId) {
        viaProvenance = true;
        targetId = DRY_RUN ? orphanId : await putMapping(ENTITY, nid, orphanId, { stub: false, loader: LOADER });
        adoptedByProvenance++;
      }
    }

    if (DRY_RUN) {
      if (targetId) summary.updated++;
      else summary.created++;
      continue;
    }

    try {
      const eaKey = `${entity.entityType}|${entity.entityId}|${accountId}`;
      let eaId = eaCache.get(eaKey);
      if (!eaId) {
        const ea = await storage.ledger.ea.getOrCreate(entity.entityType, entity.entityId, accountId);
        if (!ea.id || !sameFinancialCoordinate(entity, accountId, ea)) throw new Error("Canonical EA disagrees");
        eaId = ea.id;
        eaCache.set(eaKey, ea.id);
      }
      const details = current?.ledgerEaId === eaId && !identityDrift ? preview.details : plan(eaId).details;
      const verificationDetails = structuredClone(details);
      const allocated = mapped.status === "cleared";

      if (targetId) {
        // S1 wins: rewrite every migration-owned field on the mapped row.
        // memo is deliberately NOT touched (S2-side annotations survive).
        // An employer payer correction moves the payment AND any S2 entries
        // it created on the old employer's EA (link-only, like the reviewed
        // repair: no allocation replay, amounts/dates untouched) in ONE
        // transaction. S1's own AR allocation rows (`ar-*`) belong to T18,
        // which follows the same correction on its run.
        const oldEaId = employerPayerMove && current ? current.ledgerEaId : null;
        const write = async () => {
          // A changed allocation decision alone does not authorize rewriting
          // other S2 payment fields on an otherwise unchanged source row.
          const onlyDetails = disposition === "unchanged" && current && !identityDrift;
          const updated = await s1Payments.updateForMigration(targetId!, onlyDetails ? { details } : {
            status: mapped.status,
            allocated,
            amount,
            paymentType: paymentTypeId!,
            ledgerEaId: eaId!,
            details,
            ...expectedDates,
          }, current?.details);
          if (updated && oldEaId && oldEaId !== eaId) {
            const created = rowsOf<{ id: string }>(await getClient().execute(sql`
              SELECT id FROM ledger
               WHERE reference_type = 'payment' AND reference_id = ${targetId!}
                 AND ea_id = ${oldEaId} AND NOT (${s1OwnedLedgerRowSql()})
            `));
            for (const entry of created) {
              if (!await storage.ledger.entries.update(entry.id, { eaId: eaId! })) {
                throw new Error("Payment entry vanished during employer payer correction");
              }
              employerPayerEntriesMoved++;
            }
          }
          return updated;
        };
        const row = await withNotificationsSuppressed(() =>
          withChargePluginsSuppressed(() => (oldEaId ? runInTransaction(write) : write())),
        );
        if (!row) {
          // Mapping (or provenance) points at a vanished row — operator
          // repairs id_map; never silently re-create under a stale mapping.
          rejects.add("mapped_row_missing", { nid }, nid);
          continue;
        }
        summary.updated++;
        expectations.push({ nid, s2Id: row.id, amount, status: mapped.status, allocated, ledgerEaId: eaId!,
          details: verificationDetails, ...expectedDates });
        pendingAdvance.push({ s1Id: nid, fingerprint: s.contentHash ?? null });
        if (viaProvenance) { /* counted above */ }
        continue;
      }

      const row = await withNotificationsSuppressed(() =>
        withChargePluginsSuppressed(() =>
          s1Payments.createForMigration({
            status: mapped.status,
            allocated,
            amount,
            paymentType: paymentTypeId!,
            ledgerEaId: eaId!,
            details,
            ...expectedDates,
            memo: null,
          }),
        ),
      );
      const winner = await putMapping(ENTITY, nid, row.id, {
        stub: false,
        loader: LOADER,
      });
      pendingAdvance.push({ s1Id: nid, fingerprint: s.contentHash ?? null });
      summary.created++;
      expectations.push({ nid, s2Id: winner, amount, status: mapped.status, allocated, ledgerEaId: eaId,
        details: verificationDetails, ...expectedDates });
    } catch {
      rejects.add(targetId ? "payment_update_failed" : "payment_create_failed", { nid }, nid);
    }
    }

    // ---- verify pass (page-scoped): exact row equality for every row this
    // run wrote (created, updated, provenance-adopted) ----
    progress.phase("verify", expectations.length);
    const failedNids = new Set<number>();
    for (const batch of chunk(expectations, 200)) {
      progress.add(batch.length);
      const rows = await storage.ledger.payments.getByIds(batch.map((e) => e.s2Id));
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const ex of batch) {
        const row = byId.get(ex.s2Id);
        const mismatches: string[] = [];
        if (!row) {
          mismatches.push("row_missing");
        } else {
          if (Number(row.amount) !== Number(ex.amount)) mismatches.push("amount");
          if (row.status !== ex.status) mismatches.push("status");
          if (row.allocated !== ex.allocated) mismatches.push("allocated");
          if (row.ledgerEaId !== ex.ledgerEaId) mismatches.push("ledgerEaId");
          const d = (row.details ?? {}) as Record<string, unknown>;
          if (!isDeepStrictEqual(d, ex.details)) mismatches.push("details");
          // R1: the statement month never reaches a date column (creation
          // time lives in record history, not a ledger_payments column).
          const sameInstant = (a: unknown, b: Date | null) =>
            a == null ? b == null : b != null && new Date(a as string | Date).getTime() === b.getTime();
          if (!sameInstant(row.dateReceived, ex.dateReceived)) mismatches.push("dateReceived");
          if (!sameInstant(row.dateCleared, ex.dateCleared)) mismatches.push("dateCleared");
        }
        if (mismatches.length > 0) {
          verifyFailures++;
          failedNids.add(ex.nid);
          if (verifySamples.length < 25) verifySamples.push({ nid: ex.nid, fields: mismatches });
        }
      }
    }

    // ---- advance fingerprints for verified creates and updates only ----
    if (!DRY_RUN) {
      const ok = pendingAdvance.filter((p) => !failedNids.has(p.s1Id));
      if (ok.length > 0) {
        await advanceFingerprints(ENTITY, ok, LOGIC_VERSION);
        fingerprintsAdvanced += ok.length;
      }
    }
  }

  // ---- deletion sweep: mapped payments whose staged source vanished.
  // payments.delete also removes the payment's referencing ledger rows and
  // emits their delete events (paid-state recompute re-queues). Cascaded
  // s1-import `ar-*` rows must ALSO lose their id_map `ledger-ar` mappings
  // (dropped BEFORE the delete — crash-safe direction), or the next T18 run
  // would fast-skip the still-staged AR rows as unchanged and never recreate
  // them. With the mappings gone, the T18 run after T19 recreates them via
  // its standard new-row/adopt path — no --force-reconcile required.
  progress.phase("sweep");
  let cascadedArMappingsDropped = 0;
  let foreignS1ImportCascades = 0;
  const foreignCascadeSampleKeys: string[] = [];
  const sweep = await sweepDeletions({
    entity: ENTITY,
    loaders: [LOADER],
    sourceSql: sql`SELECT nid AS s1_id FROM s1_staging.records WHERE bundle = ${BUNDLE}`,
    dryRun: DRY_RUN,
    policy: async (c) => ({
      action: "delete",
      apply: async () => {
        const refRows = (await db.execute(sql`
          SELECT charge_plugin_key FROM ledger
           WHERE reference_type = 'payment' AND reference_id = ${c.s2Id}
             AND ${s1OwnedLedgerRowSql()}
        `)) as unknown as { rows: Array<{ charge_plugin_key: string | null }> };
        for (const r of refRows.rows) {
          const key = r.charge_plugin_key ?? "";
          const m = /^ar-(\d+)$/.exec(key);
          if (m) {
            await deleteMapping("ledger-ar", Number(m[1]));
            cascadedArMappingsDropped++;
          } else {
            foreignS1ImportCascades++;
            if (foreignCascadeSampleKeys.length < 5) foreignCascadeSampleKeys.push(key);
          }
        }
        await withNotificationsSuppressed(() =>
          withChargePluginsSuppressed(() => storage.ledger.payments.delete(c.s2Id)),
        );
      },
    }),
  });
  summary.deleted = sweep.deleted;
  detail.sweep = {
    candidates: sweep.candidates,
    deleted: sweep.deleted,
    alreadyHandled: sweep.alreadyHandled,
    cascadedArMappingsDropped,
    foreignS1ImportCascades,
    ...(foreignCascadeSampleKeys.length > 0 ? { foreignCascadeSampleKeys } : {}),
  };
  progress.stop();

  detail.pages = pages;
  detail.adoptedByProvenance = adoptedByProvenance;
  detail.perStatus = perStatus;
  detail.negativeAmounts = negativeAmounts;
  detail.payerContactEAs = payerContactEAs;
  detail.staleFingerprintRows = staleFingerprintRows;
  detail.fingerprintsAdvanced = fingerprintsAdvanced;
  detail.statementAllocations = statementAllocations;
  detail.statementMonths = statementMonths;
  detail.byCategory = byCategory;
  detail.unknownCategoryValues = unknownCategoryValues;
  detail.categoryAccountMoves = categoryAccountMoves;
  detail.employerPayerMoves = { count: employerPayerMoves.count, total: (employerPayerMoves.cents / 100).toFixed(2),
    ...(DRY_RUN ? {} : { paymentEntriesMoved: employerPayerEntriesMoved }) };

  // ---- per-account aggregate parity (loaded s1 payments vs staged) ----
  const loadedAgg = (
    (await db.execute(sql`
      SELECT ea.account_id AS account_id, count(*)::int AS n, coalesce(sum(p.amount), 0)::text AS total
        FROM ledger_payments p JOIN ledger_ea ea ON ea.id = p.ledger_ea_id
       WHERE p.details->>'source' = 's1-migration'
       GROUP BY ea.account_id ORDER BY ea.account_id
    `)) as unknown as { rows: Array<{ account_id: string; n: number; total: string }> }
  ).rows;
  detail.loadedPerAccount = loadedAgg;
  if (!DRY_RUN) {
    const identity = await inventoryFinancialLinks("current-local-staging", { streams: ["payment"], retainRebinds: false, routing });
    detail.financialIdentity = publicFinancialInventory(identity);
    verifyFailures += identity.blocked + identity.mismatched + (identity.counts.attribution_mismatches ?? 0);
  }

  detail.rejectSamples = rejects.samples;
  if (verifySamples.length > 0) detail.verifyFailureSamples = verifySamples;

  const result = buildLoaderResult({
    loader: LOADER,
    logicVersion: LOGIC_VERSION,
    dryRun: DRY_RUN,
    forceReconcile: FORCE_RECONCILE,
    summary,
    rejects,
    allowedRejects: ALLOWED_REJECTS,
    verifyFailures,
    findings: [...sweep.findings, ...findings],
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
