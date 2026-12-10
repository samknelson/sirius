/**
 * S1 withheld amounts → BAO withholding allocations (operator ruling
 * 2026-12-03). Pure source reading and consumption inference, plus the run
 * loop the CLI wraps. Nothing here may print names or per-worker amounts.
 *
 * S1 holds one allocation per employer and month on the month's `smf:ehrs`
 * parent log: `allocate = { total, workers: { <worker nid>: <amount> } }`.
 * S1 never records which payment consumed it, so consumption is inferred
 * from migrated payments S1 marked allocated and their migrated worker
 * credits.
 */
import {
  s1WithholdingAllocations as target,
  type DesiredRow, type MigratedMainWizard, type PaymentEvidence, type StagedFeed, type StagedNode,
} from "../../../server/plugins/system/oneoff/plugins/s1-migration/withholding-allocations";
import { resolveBaoWithholdingAccount } from "../../../../../server/plugins/wizards/engine/types/bao-withholding-account";
import { mergeResolver, references, sourceJson } from "./file-candidates";
import { RejectLog } from "./loader-utils";
import { emptySummary, type SyncSummary } from "./sync";
import { toCents, centsToStr } from "./parity";

export const WITHHOLDING_LOADER = "s1-withholding-allocations";
export const MAIN_FEED_TYPE = "sirius_smf_feed_ehrs";
export const CORRECTION_FEED_TYPE = "sirius_smf_feed_ehrs_correction";
/** Reject classes this loader can raise. */
export const WITHHOLDING_REJECTS = [
  "worker_unmapped", "wizard_missing", "account_unresolved", "allocation_consumption_ambiguous",
  "allocation_invalid",
] as const;

export type ParsedAllocation =
  | { kind: "absent" }
  | { kind: "zero" }
  | { kind: "invalid" }
  | { kind: "allocation"; totalCents: number; workers: Array<{ workerNid: number; cents: number }> };

function money(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? toCents(v.toFixed(2)) : null;
  if (typeof v === "string") return toCents(v.replace(/[$,]/g, ""));
  return null;
}

/** Read `allocate` from a parent's JSON. Zero/missing totals are skipped. */
export function parseAllocation(parent: StagedNode): ParsedAllocation {
  let json: Record<string, any>;
  try { json = sourceJson(parent as any); } catch { return { kind: "invalid" }; }
  const allocate = json.allocate;
  if (allocate == null || typeof allocate !== "object") return { kind: "absent" };
  if (allocate.total == null || allocate.total === "") return { kind: "zero" };
  const totalCents = money(allocate.total);
  if (totalCents == null || totalCents < 0) return { kind: "invalid" };
  if (totalCents === 0) return { kind: "zero" };
  const raw = allocate.workers;
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return { kind: "invalid" };
  const workers: Array<{ workerNid: number; cents: number }> = [];
  for (const [key, value] of Object.entries(raw)) {
    const workerNid = Number(key);
    const cents = money(value);
    if (!Number.isSafeInteger(workerNid) || workerNid <= 0 || cents == null || cents < 0) return { kind: "invalid" };
    if (cents > 0) workers.push({ workerNid, cents }); // a zero amount stores no allocation
  }
  return { kind: "allocation", totalCents, workers };
}

export type Consumption =
  | { kind: "none" }
  | { kind: "exact"; paymentId: string }
  | { kind: "ambiguous"; exact: number; partial: number };

export type ExplicitConsumptionRuling =
  | { kind: "payment"; paymentS1Nid: number }
  | { kind: "exclude_payments"; parentNid: number; excludedPaymentS1Nids: readonly number[] };

/**
 * Operator ruling 2026-12-09 (proven by S1 payment notes in Q5):
 * Explicit pairings for the 14 identical-roster Event Center withholding months
 * that worker-vector matching alone cannot disambiguate.
 * - 13 paid months map to their proven S1 payment NID (verified fail-closed
 *   against employer, exact worker-credit vector, and non-consumption elsewhere).
 * - DreamWorks 2026-10 (parent 18915241) is genuinely unpaid; excluding the two
 *   earlier-month identical payments (Aug 18867144, Sep 18867360) lets it import
 *   as unconsumed while still matching automatically if a new Oct payment arrives.
 */
export const EXPLICIT_CONSUMPTION_RULINGS: Readonly<Record<string, ExplicitConsumptionRuling>> = {
  // DreamWorks (17299102): 2026-06/07/08 paid; 2026-10 unpaid (18867360 is Sep 2026).
  "17299102/2026-06": { kind: "payment", paymentS1Nid: 18464533 },
  "17299102/2026-07": { kind: "payment", paymentS1Nid: 18464527 },
  "17299102/2026-08": { kind: "payment", paymentS1Nid: 18867144 },
  "17299102/2026-10": { kind: "exclude_payments", parentNid: 18915241, excludedPaymentS1Nids: [18867144, 18867360] },
  // Sony Pictures (17301253): all 4 identical months paid.
  "17301253/2026-06": { kind: "payment", paymentS1Nid: 18166624 },
  "17301253/2026-07": { kind: "payment", paymentS1Nid: 18464963 },
  "17301253/2026-08": { kind: "payment", paymentS1Nid: 18464965 },
  "17301253/2026-09": { kind: "payment", paymentS1Nid: 18867654 },
  // Paramount (17302790): both identical months paid.
  "17302790/2026-07": { kind: "payment", paymentS1Nid: 18464535 },
  "17302790/2026-08": { kind: "payment", paymentS1Nid: 18867859 },
  // SoFi (6632928): both identical months paid.
  "6632928/2025-09": { kind: "payment", paymentS1Nid: 16962071 },
  "6632928/2025-10": { kind: "payment", paymentS1Nid: 16962024 },
  // Los Alamitos (8865844): both identical months paid.
  "8865844/2026-06": { kind: "payment", paymentS1Nid: 17952979 },
  "8865844/2026-07": { kind: "payment", paymentS1Nid: 18161566 },
};

export function rulingKey(key: ParentKey | null): string | null {
  return key ? `${key.employerNid}/${key.year}-${String(key.month).padStart(2, "0")}` : null;
}

function isExactWorkerMatch(p: PaymentEvidence, desired: Map<string, number>): boolean {
  return p.unresolvedWorkerEntries === 0 && p.workers.size === desired.size &&
    [...desired].every(([w, c]) => p.workers.get(w) === c);
}

export interface ConsumptionStats {
  paymentsSkippedBeforePeriod: number;
  rulingPaymentBeforePeriod: number;
}

export function periodStartYmd(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/**
 * A payment is relevant to a month when it is the same employer's, has
 * migrated worker credits, and either its credits match the month's workers
 * exactly, or its amount / credited total equals the month's header total or
 * worker sum (S1 only lets staff pick an upload whose total equals the
 * payment; header and worker sums can disagree in S1).
 *
 * Operator ruling 2026-12-09 (proven by S1 payment notes):
 * - A unique exact worker-vector match beats coincidental same-total partial
 *   matches from other months (unless an unheld partial has unresolved worker
 *   entries, which could hide a second exact match).
 * - A partial match already consumed by another upload (`consumingWizards`
 *   contains a wizard other than `wizardId`) does not block an unconsumed month.
 * - Explicit operator-ruled pairings (`EXPLICIT_CONSUMPTION_RULINGS`) resolve
 *   the 14 identical-roster Event Center months while still failing closed if
 *   the named payment is missing, held elsewhere, or no longer matches the
 *   month's exact worker-credit vector.
 * - Period date floor: because withholding is collected from a month's
 *   paychecks, any candidate payment dated strictly before the first day of
 *   the month's work period (`paidOn != null && paidOn < periodStart`) is
 *   excluded from non-`kind: "payment"` consumption matching. Payments with
 *   no date (`paidOn == null`) are never skipped (fail closed). Explicit
 *   `kind: "payment"` rulings still apply even if the named payment predates
 *   `periodStart`, recording the occurrence in `rulingPaymentBeforePeriod`.
 */
export function classifyConsumption(
  employerId: string, wizardId: string, totals: number[], desired: Map<string, number>, payments: PaymentEvidence[],
  ruling?: ExplicitConsumptionRuling, parentNid?: number, periodStart?: string, stats?: ConsumptionStats,
): Consumption {
  if (ruling?.kind === "payment") {
    const matched = payments.filter(p => p.employerId === employerId && p.s1Nid === ruling.paymentS1Nid);
    if (matched.length === 1) {
      const p = matched[0];
      const heldByOther = [...p.consumingWizards].some(w => w !== wizardId);
      if (!heldByOther && isExactWorkerMatch(p, desired)) {
        if (periodStart && p.paidOn != null && p.paidOn < periodStart && stats) {
          stats.rulingPaymentBeforePeriod++;
        }
        return { kind: "exact", paymentId: p.paymentId };
      }
    }
    return { kind: "ambiguous", exact: matched.length, partial: 0 };
  }
  const excludedNids = ruling?.kind === "exclude_payments" && parentNid === ruling.parentNid
    ? new Set(ruling.excludedPaymentS1Nids)
    : null;
  const exact: string[] = [];
  let partial = 0;
  let unresolvedPartial = 0;
  for (const p of payments) {
    if (p.employerId !== employerId) continue;
    if (excludedNids && p.s1Nid != null && excludedNids.has(p.s1Nid)) continue;
    if (p.workers.size === 0 && p.unresolvedWorkerEntries === 0) continue;
    if (periodStart && p.paidOn != null && p.paidOn < periodStart) {
      if (stats) stats.paymentsSkippedBeforePeriod++;
      continue;
    }
    const credited = [...p.workers.values()].reduce((a, b) => a + b, 0);
    if (isExactWorkerMatch(p, desired)) { exact.push(p.paymentId); continue; }
    const heldByOther = [...p.consumingWizards].some(w => w !== wizardId);
    if (heldByOther) continue;
    if (totals.includes(p.amountCents) || totals.includes(credited)) {
      partial++;
      if (p.unresolvedWorkerEntries > 0) unresolvedPartial++;
    }
  }
  if (exact.length === 0 && partial === 0) return { kind: "none" };
  if (exact.length === 1 && unresolvedPartial === 0) return { kind: "exact", paymentId: exact[0] };
  return { kind: "ambiguous", exact: exact.length, partial };
}

export interface ParentKey { employerNid: number; year: number; month: number }
export function parentKey(parent: StagedNode): ParentKey | null {
  const notes = parent.fields.field_sirius_notes;
  const first = Array.isArray(notes) ? notes[0] : notes;
  const value = first && typeof first === "object" ? (first as any).value : first;
  const m = typeof value === "string" ? /^([1-9]\d*)\/([12]\d{3})\/(0?[1-9]|1[0-2])$/.exec(value.trim()) : null;
  return m ? { employerNid: Number(m[1]), year: Number(m[2]), month: Number(m[3]) } : null;
}

export interface SyncRun {
  summary: SyncSummary;
  rejects: RejectLog;
  verifyFailures: number;
  detail: Record<string, unknown>;
}

/** The whole reconciling pass. `dryRun` writes nothing (no EAs, no rows). */
export async function syncWithholdingAllocations(opts: { dryRun: boolean }): Promise<SyncRun> {
  const { dryRun } = opts;
  await target.prerequisites();
  const { parents, mergeLogs } = await target.sourceNodes();
  const resolveMerge = mergeResolver(mergeLogs as any);
  const handlerNids = [...new Set(parents.flatMap(p => references(p.fields.field_sirius_log_handler)))];
  const [feeds, wizards, workers, payments, ecEmployers] = await Promise.all([
    target.feeds(handlerNids), target.mainWizards(), target.workerMappings(), target.paymentEvidence(),
    target.eventCenterEmployers(),
  ]);
  const summary = emptySummary(), rejects = new RejectLog();
  const counts = {
    parentsWithAllocate: parents.length, nonEventCenterSkipped: 0, zeroTotal: 0, allocationPossiblyWiped: 0,
    monthsPlanned: 0, monthsWritten: 0, monthsHandedOff: 0, monthsConsumedKept: 0,
    consumedKeptDiffers: 0, consumedInferred: 0, explicitRulingsApplied: 0, unconsumed: 0, eaMissingInDryRun: 0,
    paymentsSkippedBeforePeriod: 0, monthsResolvedByDateFloor: 0, rulingPaymentBeforePeriod: 0,
    workersMerged: 0, totalMismatch: 0, monthsEmptied: 0, staleRowsKept: 0, rowsCreated: 0, rowsUpdated: 0, rowsUnchanged: 0, rowsDeleted: 0,
  };
  let totalCents = 0, verifyFailures = 0;
  const accountByEmployer = new Map<string, Awaited<ReturnType<typeof resolveBaoWithholdingAccount>>>();

  interface Candidate {
    parentNid: number; wizard: MigratedMainWizard; totalCents: number;
    rows: DesiredRow[]; byWorker: Map<string, number>; consumption: Consumption;
    resolvedByDateFloor: boolean;
  }
  const candidates: Candidate[] = [];
  const wizardClaims = new Map<string, number>();
  const rowsByParent = await target.loaderRowsByParent();
  const emptyPlans: Array<{ parentNid: number; wizardId: string }> = [];
  const plannedParents: Array<{ parent: StagedNode; allocation: Extract<ParsedAllocation, { kind: "allocation" }>; wizard: MigratedMainWizard }> = [];

  for (const parent of parents) {
    const handlers = references(parent.fields.field_sirius_log_handler);
    const handlerFeeds = handlers.map(n => feeds.get(n)).filter((f): f is StagedFeed => !!f);
    const mains = handlerFeeds.filter(f => f.type === MAIN_FEED_TYPE);
    const mainWizards = mains.map(f => wizards.get(f.nid)).filter((w): w is MigratedMainWizard => !!w);
    const pKey = parentKey(parent);
    // Operator ruling 2026-12-09: only Event Center employers do contribution
    // withholding. Non-Event-Center parents (e.g. Hospitality employer-hourly
    // allocate blocks) are skipped before parsing, and any previously imported
    // unconsumed rows for them converge to empty.
    const isEventCenter = mainWizards.length > 0
      ? mainWizards.some(w => ecEmployers.byEmployerId.has(w.employerId))
      : (pKey != null && ecEmployers.byEmployerNid.has(pKey.employerNid));
    if (!isEventCenter) {
      counts.nonEventCenterSkipped++;
      for (const wizardId of rowsByParent.get(parent.nid) ?? []) emptyPlans.push({ parentNid: parent.nid, wizardId });
      continue;
    }
    const allocation = parseAllocation(parent);
    if (allocation.kind === "invalid") { rejects.add("allocation_invalid", { parentNid: parent.nid }, parent.nid); continue; }
    if (allocation.kind === "absent" || allocation.kind === "zero") {
      if (allocation.kind === "absent") counts.parentsWithAllocate--;
      else {
        counts.zeroTotal++;
        if (handlerFeeds.some(f => f.type === CORRECTION_FEED_TYPE && f.status === "complete")) counts.allocationPossiblyWiped++;
      }
      // Nothing to import — but rows an earlier run wrote for this parent are
      // now stale and must converge to empty (consumed/handed-off kept).
      for (const wizardId of rowsByParent.get(parent.nid) ?? []) emptyPlans.push({ parentNid: parent.nid, wizardId });
      continue;
    }
    if (mainWizards.length !== 1) {
      rejects.add("wizard_missing", { parentNid: parent.nid, mainUploads: mains.length, migrated: mainWizards.length }, parent.nid);
      continue;
    }
    const wizard = mainWizards[0];
    wizardClaims.set(wizard.id, (wizardClaims.get(wizard.id) ?? 0) + 1);
    plannedParents.push({ parent, allocation, wizard });
    // Rows an earlier run wrote for this parent on a different upload are stale.
    for (const wizardId of rowsByParent.get(parent.nid) ?? []) {
      if (wizardId !== wizard.id) emptyPlans.push({ parentNid: parent.nid, wizardId });
    }
  }

  for (const { parent, allocation, wizard } of plannedParents) {
    if ((wizardClaims.get(wizard.id) ?? 0) > 1) {
      rejects.add("wizard_missing", { parentNid: parent.nid, sharedWizard: true }, parent.nid);
      continue;
    }
    let account = accountByEmployer.get(wizard.employerId);
    if (!account) {
      account = await resolveBaoWithholdingAccount(wizard.employerId);
      accountByEmployer.set(wizard.employerId, account);
    }
    if (!account.ok) {
      rejects.add("account_unresolved", { parentNid: parent.nid, reason: account.reason }, parent.nid);
      continue;
    }
    const sum = allocation.workers.reduce((a, w) => a + w.cents, 0);
    if (sum !== allocation.totalCents) counts.totalMismatch++;
    const byWorker = new Map<string, number>();
    const workerNidOf = new Map<string, number>();
    const unmapped: number[] = [];
    for (const w of allocation.workers) {
      const merged = resolveMerge(w.workerNid);
      const workerId = merged === undefined ? undefined : workers.get(merged);
      if (!workerId) { unmapped.push(w.workerNid); continue; }
      if (merged !== w.workerNid) counts.workersMerged++;
      byWorker.set(workerId, (byWorker.get(workerId) ?? 0) + w.cents);
      if (!workerNidOf.has(workerId) || merged === w.workerNid) workerNidOf.set(workerId, w.workerNid);
    }
    if (unmapped.length) {
      // A month is written whole or not at all: partial rows would misstate the allocation.
      for (const workerNid of unmapped) rejects.add("worker_unmapped", { parentNid: parent.nid, workerNid }, parent.nid);
      continue;
    }
    const rows: DesiredRow[] = [];
    for (const [workerId, cents] of byWorker) {
      const ea = await target.workerEa(workerId, account.accountId, dryRun);
      if (!ea) counts.eaMissingInDryRun++;
      rows.push({ workerId, workerEaId: ea ?? `dry-run:${workerId}`, amount: centsToStr(cents),
        parentNid: parent.nid, workerNid: workerNidOf.get(workerId)! });
    }
    const rKey = rulingKey(parentKey(parent));
    const ruling = rKey ? EXPLICIT_CONSUMPTION_RULINGS[rKey] : undefined;
    if (ruling) counts.explicitRulingsApplied++;
    const periodStart = periodStartYmd(wizard.year, wizard.month);
    const monthStats: ConsumptionStats = { paymentsSkippedBeforePeriod: 0, rulingPaymentBeforePeriod: 0 };
    const consumption = classifyConsumption(
      wizard.employerId, wizard.id, [allocation.totalCents, sum], byWorker, payments, ruling, parent.nid,
      periodStart, monthStats,
    );
    counts.paymentsSkippedBeforePeriod += monthStats.paymentsSkippedBeforePeriod;
    counts.rulingPaymentBeforePeriod += monthStats.rulingPaymentBeforePeriod;
    let resolvedByDateFloor = false;
    if (monthStats.paymentsSkippedBeforePeriod > 0 && consumption.kind !== "ambiguous") {
      const withoutFloor = classifyConsumption(
        wizard.employerId, wizard.id, [allocation.totalCents, sum], byWorker, payments, ruling, parent.nid,
      );
      if (withoutFloor.kind === "ambiguous") resolvedByDateFloor = true;
    }
    candidates.push({
      parentNid: parent.nid, wizard, totalCents: allocation.totalCents, rows, byWorker, consumption,
      resolvedByDateFloor,
    });
  }

  // A payment can fund only one month: an exact match claimed by several
  // months, or already holding another upload, is ambiguous for each.
  const exactClaims = new Map<string, number>();
  for (const c of candidates) if (c.consumption.kind === "exact") {
    exactClaims.set(c.consumption.paymentId, (exactClaims.get(c.consumption.paymentId) ?? 0) + 1);
  }
  const heldElsewhere = (paymentId: string, wizardId: string) =>
    [...(payments.find(p => p.paymentId === paymentId)?.consumingWizards ?? [])].some(w => w !== wizardId);

  for (const c of candidates) {
    const consumption = c.consumption;
    if (consumption.kind === "ambiguous" || (consumption.kind === "exact" &&
        (exactClaims.get(consumption.paymentId)! > 1 || heldElsewhere(consumption.paymentId, c.wizard.id)))) {
      rejects.add("allocation_consumption_ambiguous", { parentNid: c.parentNid }, c.parentNid);
      continue;
    }
    if (c.resolvedByDateFloor) counts.monthsResolvedByDateFloor++;
    counts.monthsPlanned++;
    try {
      const outcome = await target.reconcileMonth({
        parentNid: c.parentNid, wizard: c.wizard, rows: c.rows,
        consumedByPaymentId: consumption.kind === "exact" ? consumption.paymentId : null,
      }, dryRun);
      if (outcome.kind === "handed_off") { counts.monthsHandedOff++; summary.reportOnly++; continue; }
      if (outcome.kind === "wizard_gone") {
        rejects.add("wizard_missing", { parentNid: c.parentNid, vanished: true }, c.parentNid); continue;
      }
      if (outcome.kind === "consumed_kept") {
        counts.monthsConsumedKept++; summary.unchanged++;
        if (outcome.differs) counts.consumedKeptDiffers++;
        continue;
      }
      counts.monthsWritten++;
      counts.rowsCreated += outcome.created; counts.rowsUpdated += outcome.updated;
      counts.rowsUnchanged += outcome.unchanged; counts.rowsDeleted += outcome.deleted;
      if (outcome.consumedSet) counts.consumedInferred++; else counts.unconsumed++;
      totalCents += c.totalCents;
      const changed = outcome.created + outcome.updated + outcome.deleted + (outcome.consumedSet ? 1 : 0);
      if (outcome.created === c.rows.length && outcome.updated === 0 && outcome.deleted === 0 && c.rows.length) summary.created++;
      else if (changed > 0) summary.updated++;
      else summary.unchanged++;
    } catch (error) {
      const known = error instanceof Error && error.message === "destination_verification_failed";
      rejects.add(known ? "destination_verification_failed" : "write_or_read_failed", { parentNid: c.parentNid }, c.parentNid);
      verifyFailures++;
    }
  }
  const wizardById = new Map([...wizards.values()].map(w => [w.id, w]));
  for (const e of emptyPlans) {
    const wizard = wizardById.get(e.wizardId);
    if (!wizard || wizardClaims.has(e.wizardId)) {
      // Owned elsewhere or no longer a migrated main upload: never guess, block.
      counts.staleRowsKept++;
      rejects.add("wizard_missing", { parentNid: e.parentNid, staleRows: true }, e.parentNid);
      continue;
    }
    try {
      const outcome = await target.reconcileMonth({ parentNid: e.parentNid, wizard, rows: [], consumedByPaymentId: null }, dryRun);
      if (outcome.kind === "handed_off") { counts.monthsHandedOff++; counts.staleRowsKept++; summary.reportOnly++; continue; }
      if (outcome.kind === "wizard_gone") {
        rejects.add("wizard_missing", { parentNid: e.parentNid, vanished: true }, e.parentNid); continue;
      }
      if (outcome.kind === "consumed_kept") {
        counts.monthsConsumedKept++; counts.staleRowsKept++;
        if (outcome.differs) counts.consumedKeptDiffers++;
        summary.unchanged++; continue;
      }
      counts.rowsDeleted += outcome.deleted;
      if (outcome.deleted > 0) { counts.monthsEmptied++; summary.deleted++; }
    } catch (error) {
      const known = error instanceof Error && error.message === "destination_verification_failed";
      rejects.add(known ? "destination_verification_failed" : "write_or_read_failed", { parentNid: e.parentNid }, e.parentNid);
      verifyFailures++;
    }
  }
  const orphanedParents = await target.orphanedRowCount(new Set(parents.map(p => p.nid)));
  // Rows whose S1 parent vanished from staging are kept but block, as for
  // vanished upload feeds: never delete on missing evidence.
  verifyFailures += orphanedParents;
  return {
    summary, rejects, verifyFailures,
    detail: {
      counts, orphanedParents, mergeLogInvalid: resolveMerge.invalidLogs,
      runTotal: centsToStr(totalCents),
      consumptionInference: "exact-migrated-payment-match", ledgerEntriesCreated: 0,
      verification: dryRun ? "plan-only" : "transactional-per-month",
    },
  };
}
