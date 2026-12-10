import { and, eq, inArray, sql as sqlRaw, sum } from "drizzle-orm";
import { ledger, ledgerEa } from "@shared/schema";
import { getClient } from "../../../../server/storage/transaction-context";
import type { CobraMonthEvidence } from "../../shared/schema/sitespecific/bao/cobra-lifecycle";
import { createCoverageEvidenceStorage, type BaoCoverageEvidenceStorage } from "./coverage-evidence";

type BalanceHistory = (entityType: string, entityId: string, accountIds: string[]) => Promise<boolean>;
type MonthlyHistory = { accountId: string; ym: string; balanceDelta: string; chargeTotal: string; hadNonzeroBalance: boolean };

export interface BaoLedgerStorage extends BaoCoverageEvidenceStorage {
  getCobraLifecycleEvidence(workerId: string, accountId: string, caseId: string): Promise<Array<CobraMonthEvidence & { importedChargeCents: number; importedPaymentCents: number }>>;
  getCobraStatementMonthEvidence(workerId: string, accountId: string, caseId: string, ym: string): Promise<{
    balanceCents: number;
    caseChargeCents: number;
    hasAllocation: boolean;
    importedChargeCents: number;
    importedPaymentCents: number;
  } | null>;
  getBaoEeAccountIdsByWorker(workerId: string): Promise<string[]>;
  getMonthlyAccountHistoryByEntityAndAccount(entityType: string, entityId: string, accountIds: string[], chargeConfigIds: string[]): Promise<MonthlyHistory[]>;
}

export function createBaoLedgerStorage(hasNonzeroBalanceHistory: BalanceHistory): BaoLedgerStorage {
  return {
    ...createCoverageEvidenceStorage(),
    async getCobraStatementMonthEvidence(workerId, accountId, caseId, ym) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) {
        throw new Error("COBRA statement month must be YYYY-MM");
      }
      const [year, month] = ym.split("-").map(Number);
      const nextYm = month === 12
        ? `${year + 1}-01`
        : `${year}-${String(month + 1).padStart(2, "0")}`;
      const client = getClient();
      // Bound the scan by EA and statement date; sum ALL entries for the
      // month's balance, but only this case's net premium proves a charge.
      // A reversed premium (base + offsets = 0) is not a live charge.
      const result = await client.execute(sqlRaw`
        SELECT
          SUM(l.amount * 100)::bigint AS balance_cents,
          SUM(CASE WHEN l.charge_plugin = 'sitespecific-bao-cobra'
                       AND l.reference_type IN ('cobra_case', 'cobra_case_adjustment')
                       AND l.reference_id = ${caseId}
                   THEN l.amount * 100 ELSE 0 END)::bigint AS case_charge_cents,
          BOOL_OR(l.charge_plugin = 'sitespecific-bao-cobra'
                  AND l.reference_type = 'cobra_case'
                  AND l.reference_id = ${caseId}
                  AND l.amount > 0) AS has_base_charge,
          BOOL_OR(l.charge_plugin = 'payment-simple-allocation'
                  AND l.reference_type = 'payment'
                  AND l.amount < 0
                  AND NULLIF(l.data->>'allocationId', '') IS NOT NULL) AS has_allocation,
          SUM(CASE WHEN l.charge_plugin = 's1-import'
                    AND (l.reference_type IS DISTINCT FROM 'payment'
                         OR l.amount > 0
                         OR pt.direction = 'charge')
                   THEN l.amount * 100 ELSE 0 END)::bigint AS imported_charge_cents,
          SUM(CASE WHEN l.charge_plugin = 's1-import'
                    AND l.reference_type = 'payment'
                    AND l.amount < 0
                    AND pt.direction IS DISTINCT FROM 'charge'
                   THEN -l.amount * 100 ELSE 0 END)::bigint AS imported_payment_cents
        FROM ledger_ea ea
        JOIN ledger l ON l.ea_id = ea.id
          AND l.statement_ymd >= ${`${ym}-01`}::date
          AND l.statement_ymd < ${`${nextYm}-01`}::date
        LEFT JOIN ledger_payments p ON l.reference_type = 'payment' AND p.id = l.reference_id
        LEFT JOIN options_ledger_payment_type pt ON pt.id = p.payment_type
        WHERE ea.entity_type = 'worker'
          AND ea.entity_id = ${workerId}
          AND ea.account_id = ${accountId}
      `);
      const row = result.rows[0] as {
        balance_cents: string | null;
        case_charge_cents: string | null;
        has_base_charge: boolean | null;
        has_allocation: boolean | null;
        imported_charge_cents: string | null;
        imported_payment_cents: string | null;
      } | undefined;
      if (!row?.balance_cents) return null;
      return {
        balanceCents: Number(row.balance_cents),
        caseChargeCents: row.has_base_charge ? Number(row.case_charge_cents) : 0,
        hasAllocation: row.has_allocation === true,
        importedChargeCents: Number(row.imported_charge_cents ?? 0),
        importedPaymentCents: Number(row.imported_payment_cents ?? 0),
      };
    },

    async getCobraLifecycleEvidence(workerId, accountId, caseId) {
      const result = await getClient().execute(sqlRaw`
        SELECT to_char(l.statement_ymd, 'YYYY-MM') AS ym,
          SUM(CASE WHEN l.charge_plugin = 'sitespecific-bao-cobra'
                    AND l.reference_type IN ('cobra_case', 'cobra_case_adjustment')
                    AND l.reference_id = ${caseId}
                   THEN l.amount * 100 ELSE 0 END)::bigint AS charge_cents,
          BOOL_OR(l.charge_plugin = 'sitespecific-bao-cobra'
                  AND l.reference_type = 'cobra_case'
                  AND l.reference_id = ${caseId} AND l.amount > 0) AS has_base,
          BOOL_OR(l.amount > 0 AND l.charge_plugin IS DISTINCT FROM 's1-import' AND NOT COALESCE((
            l.charge_plugin = 'sitespecific-bao-cobra'
            AND l.reference_type IN ('cobra_case', 'cobra_case_adjustment')
            AND l.reference_id IS NOT DISTINCT FROM ${caseId}
          ), false)) AS has_other_obligation,
          SUM(CASE WHEN l.charge_plugin = 'payment-simple-allocation'
                    AND l.reference_type = 'payment' AND l.amount < 0
                    AND NULLIF(l.data->>'allocationId', '') IS NOT NULL
                    AND p.status = 'cleared' AND pt.direction = 'credit'
                   THEN -l.amount * 100 ELSE 0 END)::bigint AS payment_cents,
          SUM(CASE WHEN l.charge_plugin = 's1-import'
                    AND (l.reference_type IS DISTINCT FROM 'payment'
                         OR l.amount > 0
                         OR pt.direction = 'charge')
                   THEN l.amount * 100 ELSE 0 END)::bigint AS imported_charge_cents,
          SUM(CASE WHEN l.charge_plugin = 's1-import'
                    AND l.reference_type = 'payment'
                    AND l.amount < 0
                    AND pt.direction IS DISTINCT FROM 'charge'
                   THEN -l.amount * 100 ELSE 0 END)::bigint AS imported_payment_cents
        FROM ledger_ea ea JOIN ledger l ON l.ea_id = ea.id
        LEFT JOIN ledger_payments p ON l.reference_type = 'payment' AND p.id = l.reference_id
        LEFT JOIN options_ledger_payment_type pt ON pt.id = p.payment_type
        WHERE ea.entity_type = 'worker' AND ea.entity_id = ${workerId}
          AND ea.account_id = ${accountId} AND l.statement_ymd IS NOT NULL
        GROUP BY to_char(l.statement_ymd, 'YYYY-MM')
        ORDER BY ym
      `);
      return (result.rows as unknown as Array<{
        ym: string; charge_cents: string; has_base: boolean; payment_cents: string; has_other_obligation: boolean;
        imported_charge_cents: string; imported_payment_cents: string;
      }>).map((row) => ({
        ym: row.ym,
        caseChargeCents: row.has_base ? Number(row.charge_cents) : 0,
        paymentCents: Number(row.payment_cents),
        hasOtherObligation: row.has_other_obligation === true,
        importedChargeCents: Number(row.imported_charge_cents ?? 0),
        importedPaymentCents: Number(row.imported_payment_cents ?? 0),
      }));
    },

    async getBaoEeAccountIdsByWorker(workerId) {
      const rows = await getClient()
        .selectDistinct({ accountId: ledgerEa.accountId })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .where(and(
          eq(ledgerEa.entityType, "worker"),
          eq(ledgerEa.entityId, workerId),
          eq(ledger.chargePlugin, "sitespecific-bao-ee-contribution"),
        ));
      return rows.map(row => row.accountId);
    },

    async getMonthlyAccountHistoryByEntityAndAccount(entityType, entityId, accountIds, chargeConfigIds) {
      if (accountIds.length === 0) return [];
      const client = getClient();
      const ymExpr = sqlRaw<string>`to_char(${ledger.statementYmd}, 'YYYY-MM')`;
      // Posted plugin identity, not today's (possibly deleted) config list,
      // classifies historical charges.
      const isBaoEeCharge = sqlRaw`${ledger.chargePlugin} = 'sitespecific-bao-ee-contribution'`;
      const rows = await client
        .select({
          accountId: ledgerEa.accountId,
          ym: ymExpr,
          balanceDelta: sum(ledger.amount),
          chargeTotal: sum(sqlRaw`CASE
            WHEN ${isBaoEeCharge}
              AND ${ledger.referenceType} IS DISTINCT FROM 'payment'
              AND ${ledger.chargePlugin} <> 'payment-simple-allocation'
            THEN ${ledger.amount}
            ELSE 0::numeric
          END`),
        })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .where(and(
          eq(ledgerEa.entityType, entityType),
          eq(ledgerEa.entityId, entityId),
          inArray(ledgerEa.accountId, accountIds),
        ))
        .groupBy(ledgerEa.accountId, ymExpr);
      // Monthly netting alone loses evidence of a charge paid in the same month.
      const hadNonzeroBalance = await hasNonzeroBalanceHistory(entityType, entityId, accountIds);
      return rows.map(row => ({
        accountId: row.accountId,
        ym: row.ym,
        balanceDelta: row.balanceDelta === null ? "0" : String(row.balanceDelta),
        chargeTotal: row.chargeTotal === null ? "0" : String(row.chargeTotal),
        hadNonzeroBalance,
      }));
    },
  };
}
