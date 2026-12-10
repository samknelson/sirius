import { storage } from "../../../../../../server/storage/database";
import {
  toChargeConfig,
  pickFirstByAccountOrder,
} from "../../../../../../server/plugins/ledger/charge/charge-config-resolution";
import type { Ledger, WorkerTrustElection } from "@shared/schema";
import type { WorkerRelation } from "@shared/schema";

/** Same pattern the DP charge plugin uses (not imported: importing the
 * plugin module registers it as a side effect). */
const DP_RELATION_TYPE_NAME_PATTERN = "%domestic partner%";

export const DP_CHARGE_PLUGIN_ID = "sitespecific-bao-dp";

/**
 * Resolve the ledger account DP member charges are billed to (the "Health Fund -
 * DP" account in production): the account on the first enabled global config
 * of the DP charge plugin (legacy account-nulls-last/id ordering). Never
 * hardcoded. Null when the plugin has no enabled global config or the config
 * has no account.
 */
export async function resolveDpAccountId(): Promise<string | null> {
  const config = await resolveDpChargeConfig();
  return config?.account ?? null;
}

/** The first enabled global DP charge plugin config, or null. */
export async function resolveDpChargeConfig(): Promise<{
  id: string;
  account: string | null;
} | null> {
  const configs = (
    await storage.pluginConfigs.search("charge", {
      pluginId: DP_CHARGE_PLUGIN_ID,
      enabled: true,
      scope: "global",
    })
  ).map(toChargeConfig);
  const config = pickFirstByAccountOrder(configs);
  return config ? { id: config.id, account: config.account ?? null } : null;
}

export type DpMonthPaymentStatus = "paid" | "partial" | "unpaid";

export interface DpChargeMonthStatus {
  /** Coverage month, YYYY-MM. */
  month: string;
  /** Null only for imported S1 months that match no single election + DP. */
  electionId: string | null;
  dpRelationshipId: string | null;
  /** `s1-import`: migrated S1 history attributed by month (see below). */
  source: "native" | "s1-import";
  /** The DP dependent's worker id, when recorded on the entry. */
  dpWorkerId: string | null;
  /** Net posted member charge for this (DP, month): base + adjustments. */
  netCharge: string;
  /** Portion of the net charge covered by payments (FIFO by month). */
  paidAmount: string;
  status: DpMonthPaymentStatus;
}

export interface DpPaymentStateResult {
  accountId: string;
  configId: string;
  /** Amount owed (positive) or credit: the ledger balance minus imported S1
   * charges ignored because a native charge bills the same month. */
  balance: string;
  /** Raw signed DP account balance, ignored imported charges included. */
  ledgerBalance: string;
  /** Total of all net posted DP charges. */
  totalCharges: string;
  /** Total credited against charges (totalCharges - balance, floored at 0). */
  totalPaid: string;
  /** Per (DP, month) charge rows in chronological order. */
  months: DpChargeMonthStatus[];
  /** Imported S1 charges ignored because a native DP charge bills the month. */
  ignoredImportedCharges: string;
}

/** True only when charge entries survive reversal for a DP coverage month. */
export function hasPostedDpCharge(
  month: DpChargeMonthStatus | undefined,
): boolean {
  return month !== undefined
    && Number.isFinite(Number(month.netCharge))
    && Number(month.netCharge) >= 0.005;
}

interface DpPaymentCalculationInput {
  accountId: string;
  configId: string;
  balance: number;
  elections: WorkerTrustElection[];
  entriesByElection: ReadonlyMap<string, readonly Ledger[]>;
  /** Net migrated S1 non-payment amounts on the DP account, per month. */
  importedMonths?: ReadonlyArray<{ ym: string; cents: number }>;
  /** The subscriber's domestic-partner relations (either side). */
  dpRelations?: ReadonlyArray<WorkerRelation>;
  workerId?: string;
}

const coversYm = (startYmd: string | null, endYmd: string | null, ym: string) =>
  (!startYmd || startYmd.slice(0, 7) <= ym) && (!endYmd || endYmd.slice(0, 7) >= ym);

/**
 * The single (election, DP relationship) covering an imported month, or null
 * when none or several do. Elections must be the subscriber's own and list
 * the DP relationship; both must cover the month.
 */
function attributeImportedDpMonth(
  ym: string,
  workerId: string | undefined,
  elections: readonly WorkerTrustElection[],
  dpRelations: readonly WorkerRelation[],
): { electionId: string; dpRelationshipId: string; dpWorkerId: string | null } | null {
  const matches: Array<{ electionId: string; dpRelationshipId: string; dpWorkerId: string | null }> = [];
  for (const election of elections) {
    if (workerId && election.workerId !== workerId) continue;
    if (!coversYm(election.startYmd, election.endYmd ?? null, ym)) continue;
    for (const rel of dpRelations) {
      if (!(election.relationshipIds ?? []).includes(rel.id)) continue;
      if (!coversYm(rel.startYmd ?? null, rel.endYmd ?? null, ym)) continue;
      matches.push({
        electionId: election.id,
        dpRelationshipId: rel.id,
        dpWorkerId: rel.worker1 === election.workerId ? rel.worker2 : rel.worker1,
      });
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Pure FIFO calculation shared by the single and batch loaders. Elections
 * and each election's entries are consumed in loader order, preserving the
 * existing tie order when multiple rows have the same billing month.
 *
 * Imported S1 history (agreed rule, Dec 2026): a positive net imported
 * charge month counts as a DP charge month unless a native DP charge bills
 * that month — then the imported charge is ignored for status and removed
 * from the balance used for FIFO, so the month is never owed twice. An
 * imported month is attributed to the single covering (election, DP); when
 * none or several cover it, it is listed with null ids (still part of the
 * oldest-first payment order, never matched by per-partner consumers).
 */
export function calculateDpPaymentState({
  accountId,
  configId,
  balance,
  elections,
  entriesByElection,
  importedMonths = [],
  dpRelations = [],
  workerId,
}: DpPaymentCalculationInput): DpPaymentStateResult {
  const byKey = new Map<
    string,
    {
      month: string;
      electionId: string | null;
      dpRelationshipId: string | null;
      dpWorkerId: string | null;
      source: "native" | "s1-import";
      net: number;
    }
  >();
  for (const election of elections) {
    for (const entry of entriesByElection.get(election.id) ?? []) {
      const meta = entry.data as {
        billingMonth?: string;
        dpRelationshipId?: string;
        dpWorkerId?: string;
      } | null;
      if (!meta?.billingMonth || !meta.dpRelationshipId) continue;
      const key = `${election.id}:${meta.dpRelationshipId}:${meta.billingMonth}`;
      const row = byKey.get(key) ?? {
        month: meta.billingMonth,
        electionId: election.id,
        dpRelationshipId: meta.dpRelationshipId,
        dpWorkerId: meta.dpWorkerId ?? null,
        source: "native" as const,
        net: 0,
      };
      row.net += parseFloat(entry.amount);
      if (!row.dpWorkerId && meta.dpWorkerId) row.dpWorkerId = meta.dpWorkerId;
      byKey.set(key, row);
    }
  }

  const nativeRows = Array.from(byKey.values())
    .map((r) => ({ ...r, net: Number(r.net.toFixed(2)) }))
    .filter((r) => Math.abs(r.net) >= 0.005);
  const nativeChargeMonths = new Set(nativeRows.filter((r) => r.net >= 0.005).map((r) => r.month));
  let ignoredImportedCents = 0;
  const importedRows: typeof nativeRows = [];
  for (const imported of importedMonths) {
    if (imported.cents <= 0) continue; // net credits stay in the balance only
    if (nativeChargeMonths.has(imported.ym)) {
      ignoredImportedCents += imported.cents;
      continue;
    }
    const owner = attributeImportedDpMonth(imported.ym, workerId, elections, dpRelations);
    importedRows.push({
      month: imported.ym,
      electionId: owner?.electionId ?? null,
      dpRelationshipId: owner?.dpRelationshipId ?? null,
      dpWorkerId: owner?.dpWorkerId ?? null,
      source: "s1-import",
      net: imported.cents / 100,
    });
  }
  // Stable sort keeps native rows ahead of imported rows within a month.
  const rows = [...nativeRows, ...importedRows]
    .sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));

  const effectiveBalance = Number((balance - ignoredImportedCents / 100).toFixed(2));
  const totalCharges = rows.reduce((sum, r) => sum + r.net, 0);
  const totalPaid = Math.max(0, Number((totalCharges - effectiveBalance).toFixed(2)));

  let remainingPaid = totalPaid;
  const months: DpChargeMonthStatus[] = rows.map((r) => {
    const applied = Math.min(Math.max(remainingPaid, 0), r.net);
    remainingPaid = Number((remainingPaid - applied).toFixed(2));
    const status: DpMonthPaymentStatus =
      applied >= r.net - 0.005 ? "paid" : applied > 0.005 ? "partial" : "unpaid";
    return {
      month: r.month,
      electionId: r.electionId,
      dpRelationshipId: r.dpRelationshipId,
      dpWorkerId: r.dpWorkerId,
      source: r.source,
      netCharge: r.net.toFixed(2),
      paidAmount: applied.toFixed(2),
      status,
    };
  });

  return {
    accountId,
    configId,
    balance: effectiveBalance.toFixed(2),
    ledgerBalance: balance.toFixed(2),
    totalCharges: totalCharges.toFixed(2),
    totalPaid: totalPaid.toFixed(2),
    months,
    ignoredImportedCharges: (ignoredImportedCents / 100).toFixed(2),
  };
}

/**
 * Compute the per-month DP member charge / paid / balance state for a worker
 * from the worker's DP ledger account. Returns null when no DP billing
 * account is configured — callers must treat that as "payment state
 * unknown". Confirmed no-charge months never post an entry, so they do not
 * appear here and contribute nothing to the balance.
 *
 * Payment attribution: payments on the account are not allocated to specific
 * months in the ledger, so months are marked paid FIFO (oldest month first)
 * from the account's total credited amount. NOTE (unconfirmed business
 * rules): payment due dates, grace periods, and overpayment/refund treatment
 * are deliberately not modeled here.
 */
export async function computeDpPaymentState(
  workerId: string,
): Promise<DpPaymentStateResult | null> {
  const config = await resolveDpChargeConfig();
  if (!config?.account) return null;
  const accountId = config.account;

  // Balance on the DP account (positive = owed).
  const balances = await storage.ledger.entries.getBalancesByEntityAndAccount(
    "worker",
    [workerId],
    [accountId],
  );
  const balance = Number(balances[0]?.total ?? "0");

  // Net charge per (election, DP, month) from this config's entries across
  // the worker's elections.
  const elections = await storage.workerTrustElections.listByWorker(workerId);
  const entriesByElection = new Map<string, Ledger[]>();
  for (const election of elections) {
    const entries = await storage.ledger.entries.getByReferenceAndConfig(
      election.id,
      config.id,
    );
    entriesByElection.set(election.id, entries);
  }

  const importedMonths = await storage.ledger.entries.getS1ImportedChargesByMonth([workerId], accountId);
  // Relations matter only for attributing imported months.
  const dpRelations = importedMonths.length
    ? await storage.workerRelations.searchWorkerRelations({
      workerId,
      relationTypeNameILike: DP_RELATION_TYPE_NAME_PATTERN,
    })
    : [];

  return calculateDpPaymentState({
    accountId,
    configId: config.id,
    balance,
    elections,
    entriesByElection,
    importedMonths,
    dpRelations,
    workerId,
  });
}

/**
 * Compute DP payment states with bulk reads, bounded in chunks for very large
 * populations. The result contains each distinct requested worker id. When no DP
 * billing account is configured, each value is null.
 */
export async function computeDpPaymentStates(
  workerIds: string[],
): Promise<Map<string, DpPaymentStateResult | null>> {
  const uniqueWorkerIds = Array.from(new Set(workerIds));
  const result = new Map<string, DpPaymentStateResult | null>();
  if (uniqueWorkerIds.length === 0) return result;

  const config = await resolveDpChargeConfig();
  if (!config?.account) {
    for (const workerId of uniqueWorkerIds) result.set(workerId, null);
    return result;
  }

  const accountId = config.account;
  const balances: Array<{ entityId: string; accountId: string; total: string }> = [];
  const elections: WorkerTrustElection[] = [];
  const imported: Array<{ workerId: string; ym: string; cents: number }> = [];
  const relations: WorkerRelation[] = [];
  // These existing storage methods bind one parameter per worker. Bound the
  // input without splitting any worker's history across separate calculations.
  for (let offset = 0; offset < uniqueWorkerIds.length; offset += 5_000) {
    const chunk = uniqueWorkerIds.slice(offset, offset + 5_000);
    const [chunkBalances, chunkElections, chunkImported] = await Promise.all([
      storage.ledger.entries.getBalancesByEntityAndAccount(
        "worker", chunk, [accountId],
      ),
      // listByWorker delegates to this exact sort, preserving per-worker order.
      storage.workerTrustElections.search({ workerIds: chunk, sort: "startDesc" }),
      storage.ledger.entries.getS1ImportedChargesByMonth(chunk, accountId),
    ]);
    for (const balance of chunkBalances) balances.push(balance);
    for (const election of chunkElections) elections.push(election);
    for (const row of chunkImported) imported.push(row);
    // Relations matter only for attributing imported months.
    const importedWorkers = Array.from(new Set(chunkImported.map((row) => row.workerId)));
    if (importedWorkers.length) {
      for (const rel of await storage.workerRelations.searchWorkerRelations({
        eitherWorkerIds: importedWorkers,
        relationTypeNameILike: DP_RELATION_TYPE_NAME_PATTERN,
      })) relations.push(rel);
    }
  }

  const electionIds = elections.map((election) => election.id);
  const bulkEntries =
    await storage.ledger.entries.getByReferencesAndConfig(electionIds, config.id);
  const entriesByElection = new Map<string, Ledger[]>(
    electionIds.map((electionId) => [electionId, []]),
  );
  for (const entry of bulkEntries) {
    if (entry.referenceId) entriesByElection.get(entry.referenceId)?.push(entry);
  }

  const balanceByWorker = new Map(
    balances.map((row) => [row.entityId, Number(row.total)]),
  );
  const electionsByWorker = new Map<string, WorkerTrustElection[]>(
    uniqueWorkerIds.map((workerId) => [workerId, []]),
  );
  for (const election of elections) {
    electionsByWorker.get(election.workerId)?.push(election);
  }

  const importedByWorker = new Map<string, Array<{ ym: string; cents: number }>>();
  for (const row of imported) {
    const list = importedByWorker.get(row.workerId) ?? [];
    list.push({ ym: row.ym, cents: row.cents });
    importedByWorker.set(row.workerId, list);
  }
  const relationsByWorker = new Map<string, WorkerRelation[]>();
  for (const rel of relations) {
    for (const side of new Set([rel.worker1, rel.worker2])) {
      const list = relationsByWorker.get(side) ?? [];
      list.push(rel);
      relationsByWorker.set(side, list);
    }
  }

  for (const workerId of uniqueWorkerIds) {
    result.set(
      workerId,
      calculateDpPaymentState({
        accountId,
        configId: config.id,
        balance: balanceByWorker.get(workerId) ?? 0,
        elections: electionsByWorker.get(workerId) ?? [],
        entriesByElection,
        importedMonths: importedByWorker.get(workerId) ?? [],
        dpRelations: relationsByWorker.get(workerId) ?? [],
        workerId,
      }),
    );
  }
  return result;
}
