import { createNoopValidator } from './utils/validation';
import { publicPayment } from "@shared/ledger/payment-lifecycle";
import { getClient, onAfterCommit, runInTransaction } from './transaction-context';
import { checkoutMinor, type CheckoutCreditTransfer } from "@shared/ledger/checkout-selection";
import { eventBus, EventType } from "../services/event-bus";
import { logger } from "../logger";
import { entityMetadata, ledgerAccounts, ledgerEa, ledgerPayments, ledger, employers, workers, contacts, trustProviders, optionsLedgerPaymentType } from "@shared/schema";
import { ledgerPaymentBatches, ledgerPaymentBatchAssignments } from "@shared/schema/ledger/payment-batch/schema";
import type { LedgerPaymentBatch, InsertLedgerPaymentBatch, LedgerPaymentBatchAssignment } from "@shared/schema/ledger/payment-batch/schema";
import type { LedgerAccount, InsertLedgerAccount, SelectLedgerEa, InsertLedgerEa, LedgerPayment, InsertLedgerPayment, LedgerPaymentWithCreatedDate, LedgerPaymentWithEntity, Ledger, InsertLedger } from "@shared/schema";
import { eq, and, desc, asc, sql as sqlRaw, sum, min, max, count, inArray, notInArray, gte, lte, lt, ilike } from "drizzle-orm";
import { alias as pgAlias } from "drizzle-orm/pg-core";
import { defineLoggingConfig, withStorageLogging, type StorageLoggingConfig } from "./middleware/logging";
import { formatAmount, getCurrency } from "@shared/currency";
import { dateToYmd, ymdToDateForPicker, isValidYmd } from "@shared/utils/date";
import { updateLedgerEaSchema, updateLedgerAccountSchema, type UpdateLedgerEa, type UpdateLedgerAccount } from "@shared/schema";
import { assertUnchangedLedgerIdentity, EA_IDENTITY_FIELDS, ACCOUNT_IDENTITY_FIELDS, EA_IDENTITY_MESSAGE, ACCOUNT_CURRENCY_MESSAGE } from "@shared/ledger/immutable-identity";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

/** Ledger payment lists read their creation time from entity metadata. */
export type LedgerEaWithBalance = SelectLedgerEa & { balance: string };

export interface LedgerEaWithAccount {
  eaId: string;
  entityId: string;
  accountId: string;
  accountName: string | null;
}

export interface LedgerEaStorage {
  getAll(): Promise<SelectLedgerEa[]>;
  get(id: string): Promise<SelectLedgerEa | undefined>;
  getByEntity(entityType: string, entityId: string): Promise<SelectLedgerEa[]>;
  getByEntityIdsWithAccount(entityType: string, entityIds: string[]): Promise<LedgerEaWithAccount[]>;
  getByEntityWithBalance(entityType: string, entityId: string): Promise<LedgerEaWithBalance[]>;
  getByEntityAndAccount(entityType: string, entityId: string, accountId: string): Promise<SelectLedgerEa | undefined>;
  getOrCreate(entityType: string, entityId: string, accountId: string): Promise<SelectLedgerEa>;
  getBalance(id: string): Promise<string>;
  create(entry: InsertLedgerEa): Promise<SelectLedgerEa>;
  update(id: string, entry: UpdateLedgerEa): Promise<SelectLedgerEa | undefined>;
  delete(id: string): Promise<boolean>;
}

export interface LedgerPaymentTypeRow {
  id: string;
  name: string;
  category: string;
}

export interface LedgerPaymentTypeStorage {
  getByIds(ids: string[]): Promise<LedgerPaymentTypeRow[]>;
}

/** One row of the staff "Payments deferred from S1" list. */
export interface S1DeferredPaymentRow {
  id: string;
  amount: string;
  status: string;
  dateReceived: Date | null;
  dateCleared: Date | null;
  createdDate: Date | null;
  entityType: string;
  entityId: string;
  entityName: string | null;
  accountId: string;
  accountName: string;
  currencyCode: string;
  s1Category: string | null;
}

export interface LedgerPaymentStorage {
  getAll(): Promise<LedgerPayment[]>;
  get(id: string): Promise<(LedgerPayment & { dateCreated: Date | null }) | undefined>;
  getByIds(ids: string[]): Promise<LedgerPayment[]>;
  /**
   * Payments for one EA, as the EA payments list reads them: each row carries
   * the creation date the list shows, sorts and date-filters on, joined from
   * the entity_metadata created_date column.
   */
  getByLedgerEaId(ledgerEaId: string): Promise<LedgerPaymentWithCreatedDate[]>;
  getByAccountIdWithEntity(accountId: string): Promise<LedgerPaymentWithEntity[]>;
  /**
   * Payments S1 marked "Defer to S2" with no statement month (migration
   * `details.s1StatementDefer`), for the staff deferred list: payer, account,
   * amount and the payment's dates. Read-only; newest first.
   */
  getS1Deferred(): Promise<S1DeferredPaymentRow[]>;
  getByAccountIdWithEntityPaginated(
    accountId: string, 
    limit: number, 
    offset: number
  ): Promise<{ data: LedgerPaymentWithEntity[]; total: number }>;
  create(payment: InsertLedgerPayment): Promise<LedgerPayment>;
  update(id: string, payment: Partial<InsertLedgerPayment>): Promise<LedgerPayment | undefined>;
  /** Only the provider settlement path may move a linked online payment. */
  settleOnline(id: string, status: "cleared" | "canceled" | "error", clearedAt?: Date): Promise<LedgerPayment | undefined>;
  delete(id: string): Promise<boolean>;
}

export type TransactionFilter = 
  | { accountId: string } 
  | { eaId: string } 
  | { referenceType: string; referenceId: string };

/**
 * Optional view filters applied server-side on top of a TransactionFilter
 * scope, so pagination totals/pages and exports reflect the whole filtered
 * dataset (not just the visible page). amountMin/amountMax are decimal
 * strings compared numerically against ledger.amount.
 */
export interface TransactionViewFilters {
  entityType?: string;
  entityName?: string;
  memo?: string;
  amountMin?: string;
  amountMax?: string;
  dateFrom?: Date;
  dateTo?: Date;
}

export interface LedgerEntryFilter {
  chargePlugins?: string[];
  dateFrom?: Date;
  dateTo?: Date;
}

export interface LedgerEntryStorage {
  /** Exact, per-EA running balance evidence; rejects failed or unreadable reads. */
  hasNonzeroBalanceHistory(entityType: string, entityId: string, accountIds: string[]): Promise<boolean>;
  /** Native evidence in the CobraMonthEvidence fields (payments = native
   * cleared allocations; other obligations exclude migrated S1 rows), plus
   * the month's migrated S1 amounts for case attribution. */
  getCobraLifecycleEvidence(workerId: string, accountId: string, caseId: string): Promise<Array<
    import("@shared/schema/sitespecific/bao/cobra-lifecycle").CobraMonthEvidence & {
      importedChargeCents: number;
      importedPaymentCents: number;
    }
  >>;
  /** Zero-sum statement credit attribution, atomic and keyed to the immutable attempt. */
  applyCheckoutCreditTransfers(attemptId: string, eaId: string, transfers: CheckoutCreditTransfer[]): Promise<void>;
  getAll(): Promise<Ledger[]>;
  get(id: string): Promise<Ledger | undefined>;
  getByEaId(eaId: string): Promise<Ledger[]>;
  /** Posted COBRA evidence on one worker/account/statement month. Money is integer cents. */
  getCobraStatementMonthEvidence(workerId: string, accountId: string, caseId: string, ym: string): Promise<{
    balanceCents: number;
    caseChargeCents: number;
    hasAllocation: boolean;
    /** Net migrated S1 (`s1-import`) charge rows in the month (non-payment, positive payment-referenced, or charge-directed payment rows). */
    importedChargeCents: number;
    /** Net migrated S1 credit-payment rows in the month (negative non-charge payment rows). */
    importedPaymentCents: number;
  } | null>;
  /**
   * Net migrated S1 (`s1-import`) non-payment amounts per worker and
   * statement month on one account. Money is integer cents.
   */
  getS1ImportedChargesByMonth(workerIds: string[], accountId: string): Promise<Array<{
    workerId: string;
    ym: string;
    cents: number;
  }>>;
  /**
   * Worker/month pairs on the DP account that carry BOTH a positive native
   * DP charge net (this charge config) and a positive migrated S1 charge net
   * — i.e. the month was billed twice. Read-only, for staff review; money is
   * integer cents.
   */
  listDpS1DuplicateMonths(accountId: string, configId: string): Promise<Array<{
    workerId: string;
    ym: string;
    nativeCents: number;
    importedCents: number;
  }>>;
  getOutstandingStatementMonths(
    eaId: string,
    excluded: { year: number; month: number },
  ): Promise<{ count: number; months: Array<{ year: number; month: number }> }>;
  getBalancesByEaIds(eaIds: string[]): Promise<Map<string, string>>;
  getBalancesByEntityAndAccount(entityType: string, entityIds: string[], accountIds: string[]): Promise<Array<{ entityId: string; accountId: string; total: string }>>;
  getMonthlyDeltasByEntityAndAccount(entityType: string, entityIds: string[], accountIds: string[], monthKeys: string[]): Promise<Array<{ entityId: string; ym: string; total: string }>>;
  /** Monthly posted account net and non-payment charge net, kept per account for historical balance checks. */
  getMonthlyAccountHistoryByEntityAndAccount(
    entityType: string,
    entityId: string,
    accountIds: string[],
    chargeConfigIds: string[],
  ): Promise<Array<{ accountId: string; ym: string; balanceDelta: string; chargeTotal: string; hadNonzeroBalance: boolean }>>;
  getBaoEeAccountIdsByWorker(workerId: string): Promise<string[]>;
  getByReference(referenceType: string, referenceId: string): Promise<Ledger[]>;
  getByChargePluginKey(chargePlugin: string, chargePluginKey: string): Promise<Ledger | undefined>;
  getByReferenceAndConfig(referenceId: string, chargePluginConfigId: string): Promise<Ledger[]>;
  /**
   * Batch variant of `getByReferenceAndConfig`. Entry order within each
   * reference matches the single-reference loader: database rows first, then
   * pending collector rows.
   */
  getByReferencesAndConfig(referenceIds: string[], chargePluginConfigId: string): Promise<Ledger[]>;
  /**
   * Charge entries only (never payments) for one plugin configuration.
   * Reconciliation plugins use this historical sweep set after a source row
   * has been deleted.
   */
  listByChargePluginAndConfig(
    chargePlugin: string,
    chargePluginConfigId: string,
  ): Promise<Ledger[]>;
  /** Distinct referenceIds that have entries for a config + reference type. */
  listReferenceIdsByConfigAndType(chargePluginConfigId: string, referenceType: string): Promise<string[]>;
  getByFilter(filter: LedgerEntryFilter): Promise<Ledger[]>;
  getTransactions(filter: TransactionFilter): Promise<LedgerEntryWithDetails[]>;
  /**
   * Paginated transaction view. `viewFilters` narrows the scoped dataset
   * server-side; `opts.skipCount` skips the COUNT query (total is -1) for
   * batched export loops.
   */
  getTransactionsPaginated(filter: TransactionFilter, limit: number, offset: number, viewFilters?: TransactionViewFilters, opts?: { skipCount?: boolean }): Promise<{ data: LedgerEntryWithDetails[]; total: number }>;
  /** Distinct EA entity types present in the given transaction scope (for filter options). */
  getTransactionEntityTypes(filter: TransactionFilter): Promise<string[]>;
  getByAccountId(accountId: string): Promise<LedgerEntryWithDetails[]>;
  getRawByAccountId(accountId: string): Promise<RawLedgerEntryWithEntity[]>;
  getByAccountIdPaginated(accountId: string, limit: number, offset: number, viewFilters?: TransactionViewFilters): Promise<{ data: LedgerEntryWithDetails[]; total: number }>;
  getAccountMonthlySummary(
    accountId: string,
    basis: 'cash' | 'accrual',
    monthKeys: string[],
  ): Promise<Array<{ ym: string; charges: string; payments: string }>>;
  getAccountMonthDrilldown(
    accountId: string,
    basis: 'cash' | 'accrual',
    ym: string,
    side: 'charges' | 'payments',
  ): Promise<Ledger[]>;
  create(entry: InsertLedger): Promise<Ledger>;
  /**
   * Bulk-insert ledger entries in a single statement. Uses
   * `ON CONFLICT (chargePlugin, chargePluginKey) DO UPDATE` so re-uploading
   * the same hours row overwrites rather than fails. Called by the
   * `ChargeTransactionCollector` flush after a bulk-upload processing loop.
   */
  bulkCreate(entries: InsertLedger[]): Promise<Ledger[]>;
  update(id: string, entry: Partial<InsertLedger>): Promise<Ledger | undefined>;
  delete(id: string): Promise<boolean>;
  deleteByReference(referenceType: string, referenceId: string): Promise<number>;
  deleteByChargePluginKey(chargePlugin: string, chargePluginKey: string): Promise<boolean>;
  deleteOrphansByChargePluginAndKnownKeys(chargePlugin: string, accountId: string, knownKeys: Set<string>): Promise<number>;
  findByAccountEntityDatePlugin(accountId: string, entityId: string, date: Date, chargePlugin: string, chargePluginConfigId?: string, amount?: string): Promise<Ledger | undefined>;
  getLatestByAccountAndEntities(accountId: string, entityType: string, entityIds: string[]): Promise<Array<{ entityId: string; amount: string; date: string }>>;
}

export interface LedgerEntryWithDetails extends Ledger {
  entityType: string;
  entityId: string;
  entityName: string | null;
  eaAccountId: string;
  eaAccountName: string | null;
  referenceName: string | null;
}

export interface RawLedgerEntryWithEntity extends Ledger {
  entityType: string;
  entityId: string;
}

export interface InvoiceSummary {
  invoiceNumber: string;
  month: number;
  year: number;
  totalAmount: string;
  entryCount: number;
  incomingBalance: string;
  invoiceBalance: string;
  outgoingBalance: string;
  chargesSubtotal: string;
  adjustmentsSubtotal: string;
  paymentsReceivedSubtotal: string;
  paymentsAppliedSubtotal: string;
}

export interface InvoiceSectionEntry extends LedgerEntryWithDetails {
  paymentTypeCategory?: string | null;
  paymentStatementMonth?: number | null;
  paymentStatementYear?: number | null;
}

export interface InvoiceSection {
  entries: InvoiceSectionEntry[];
  subtotal: string;
}

export interface InvoiceDetails extends InvoiceSummary {
  entries: LedgerEntryWithDetails[];
  sections: {
    charges: InvoiceSection;
    adjustments: InvoiceSection;
    paymentsReceived: InvoiceSection;
    paymentsApplied: InvoiceSection;
  };
  invoiceHeader?: string | null;
  invoiceFooter?: string | null;
}

export interface LedgerInvoiceStorage {
  listForEa(eaId: string): Promise<InvoiceSummary[]>;
  getDetails(eaId: string, month: number, year: number): Promise<InvoiceDetails | undefined>;
}

export interface AccountParticipant {
  eaId: string;
  entityType: string;
  entityId: string;
  entityName: string | null;
  totalBalance: number;
  firstEntryDate: Date | null;
  lastEntryDate: Date | null;
  entryCount: number;
}

export interface LedgerAccountStorage {
  getAll(): Promise<LedgerAccount[]>;
  get(id: string): Promise<LedgerAccount | undefined>;
  /**
   * Look an account up by its optional external identifier. `sirius_id` is
   * UNIQUE when present, so at most one row can match; a blank id is
   * normalized to NULL on write and therefore never matches.
   */
  getBySiriusId(siriusId: string): Promise<LedgerAccount | undefined>;
  create(account: InsertLedgerAccount): Promise<LedgerAccount>;
  update(id: string, account: UpdateLedgerAccount): Promise<LedgerAccount | undefined>;
  delete(id: string): Promise<boolean>;
  getParticipants(accountId: string, limit: number, offset: number, workersNonzero?: boolean): Promise<{ data: AccountParticipant[]; total: number }>;
}

export interface LedgerPaymentBatchStorage {
  getAll(): Promise<LedgerPaymentBatch[]>;
  getByAccountId(accountId: string): Promise<LedgerPaymentBatch[]>;
  get(id: string): Promise<LedgerPaymentBatch | undefined>;
  create(batch: InsertLedgerPaymentBatch): Promise<LedgerPaymentBatch>;
  update(id: string, batch: Partial<InsertLedgerPaymentBatch>): Promise<LedgerPaymentBatch | undefined>;
  delete(id: string): Promise<boolean>;
}

export type LedgerPaymentWithAssignment = LedgerPaymentWithEntity & { _assignmentId: string };

export type AssignPaymentResult =
  | { kind: "created"; assignment: LedgerPaymentBatchAssignment }
  | { kind: "conflict"; assignment: LedgerPaymentBatchAssignment };

export interface LedgerPaymentBatchAssignmentStorage {
  getSummaryByBatchId(batchId: string): Promise<{ paymentsCount: number; paymentsTotal: string }>;
  getPaymentsByBatchId(batchId: string): Promise<LedgerPaymentWithAssignment[]>;
  getBatchIdsByPaymentId(paymentId: string): Promise<string[]>;
  assignPayment(batchId: string, paymentId: string): Promise<AssignPaymentResult>;
  unassign(batchId: string, paymentId: string): Promise<boolean>;
}

export interface LedgerStorage {
  accounts: LedgerAccountStorage;
  ea: LedgerEaStorage;
  payments: LedgerPaymentStorage;
  paymentTypes: LedgerPaymentTypeStorage;
  entries: LedgerEntryStorage;
  invoices: LedgerInvoiceStorage;
  paymentBatches: LedgerPaymentBatchStorage;
  paymentBatchAssignments: LedgerPaymentBatchAssignmentStorage;
}

/** Shared by monthly history and the lightweight summary visibility read. */
async function hasNonzeroBalanceHistory(entityType: string, entityId: string, accountIds: string[]): Promise<boolean> {
  if (accountIds.length === 0) return false;
  const result = await getClient().execute(sqlRaw`
    SELECT EXISTS (
      SELECT 1 FROM (
        SELECT SUM(l.amount) OVER (
          PARTITION BY l.ea_id ORDER BY l.date, l.id ROWS UNBOUNDED PRECEDING
        ) AS running_balance
        FROM ledger l
        JOIN ledger_ea ea ON ea.id = l.ea_id
        WHERE ea.entity_type = ${entityType} AND ea.entity_id = ${entityId}
          AND ea.account_id IN (${sqlRaw.join(accountIds.map((id) => sqlRaw`${id}`), sqlRaw`, `)})
      ) history WHERE running_balance <> 0::numeric
    ) AS had_balance
  `);
  const evidence = (result.rows[0] as { had_balance?: unknown } | undefined)?.had_balance;
  if (typeof evidence !== "boolean") throw new Error("Ledger balance history evidence is unavailable");
  return evidence;
}

export function createLedgerPaymentTypeStorage(): LedgerPaymentTypeStorage {
  return {
    async getByIds(ids: string[]): Promise<LedgerPaymentTypeRow[]> {
      if (ids.length === 0) return [];
      const client = getClient();
      const rows = await client
        .select({
          id: optionsLedgerPaymentType.id,
          name: optionsLedgerPaymentType.name,
          category: optionsLedgerPaymentType.category,
        })
        .from(optionsLedgerPaymentType)
        .where(inArray(optionsLedgerPaymentType.id, ids));
      return rows.map(r => ({ id: r.id, name: r.name, category: r.category }));
    },
  };
}

export function createLedgerAccountStorage(): LedgerAccountStorage {
  return {
    async getAll(): Promise<LedgerAccount[]> {
      const client = getClient();
      const results = await client.select().from(ledgerAccounts);
      return results;
    },

    async get(id: string): Promise<LedgerAccount | undefined> {
      const client = getClient();
      const [account] = await client.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, id));
      return account || undefined;
    },

    async getBySiriusId(siriusId: string): Promise<LedgerAccount | undefined> {
      const client = getClient();
      const [account] = await client
        .select()
        .from(ledgerAccounts)
        .where(eq(ledgerAccounts.siriusId, siriusId));
      return account || undefined;
    },

    async create(insertAccount: InsertLedgerAccount): Promise<LedgerAccount> {
      validate.validateOrThrow(insertAccount);
      const client = getClient();
      const [account] = await client.insert(ledgerAccounts).values(insertAccount).returning();
      return account;
    },

    async update(id: string, accountUpdate: UpdateLedgerAccount): Promise<LedgerAccount | undefined> {
      validate.validateOrThrow(id);
      const client = getClient();
      const [existing] = await client.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, id));
      if (!existing) return undefined;
      assertUnchangedLedgerIdentity(existing, accountUpdate, ACCOUNT_IDENTITY_FIELDS, ACCOUNT_CURRENCY_MESSAGE);
      const patch = updateLedgerAccountSchema.parse(accountUpdate);
      const { currencyCode: _currencyCode, ...editable } = patch;
      if (Object.values(editable).every(value => value === undefined)) return existing;
      const [account] = await client.update(ledgerAccounts)
        .set(editable)
        .where(eq(ledgerAccounts.id, id))
        .returning();
      return account || undefined;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(ledgerAccounts).where(eq(ledgerAccounts.id, id));
      return result.rowCount ? result.rowCount > 0 : false;
    },

    async getParticipants(accountId: string, limit: number, offset: number, workersNonzero = false): Promise<{ data: AccountParticipant[]; total: number }> {
      const client = getClient();
      // First, get all participants with aggregated data (no pagination yet)
      const allParticipants = await client
        .select({
          eaId: ledgerEa.id,
          entityType: ledgerEa.entityType,
          entityId: ledgerEa.entityId,
          totalBalance: sum(ledger.amount).as('totalBalance'),
          firstEntryDate: min(ledger.date).as('firstEntryDate'),
          lastEntryDate: max(ledger.date).as('lastEntryDate'),
          entryCount: count(ledger.id).as('entryCount'),
        })
        .from(ledgerEa)
        .innerJoin(ledger, eq(ledger.eaId, ledgerEa.id))
        .where(and(
          eq(ledgerEa.accountId, accountId),
          ...(workersNonzero ? [eq(ledgerEa.entityType, "worker")] : []),
        ))
        .having(workersNonzero ? sqlRaw`SUM(${ledger.amount}) <> 0::numeric` : undefined)
        .groupBy(ledgerEa.id, ledgerEa.entityType, ledgerEa.entityId);

      const total = allParticipants.length;

      // Batch entity name lookups for ALL participants
      const employerIds = allParticipants.filter(p => p.entityType === 'employer').map(p => p.entityId);
      const workerIds = allParticipants.filter(p => p.entityType === 'worker').map(p => p.entityId);
      const providerIds = allParticipants.filter(p => p.entityType === 'trust_provider').map(p => p.entityId);

      // Fetch all employers
      const employersData = employerIds.length > 0
        ? await client.select({ id: employers.id, name: employers.name })
            .from(employers)
            .where(inArray(employers.id, employerIds))
        : [];
      const employerMap = new Map(employersData.map(e => [e.id, e.name]));

      // Fetch all workers and their contacts
      const workersData = workerIds.length > 0
        ? await client.select({ 
            id: workers.id, 
            contactId: workers.contactId,
            given: contacts.given,
            family: contacts.family 
          })
            .from(workers)
            .innerJoin(contacts, eq(contacts.id, workers.contactId))
            .where(inArray(workers.id, workerIds))
        : [];
      const workerMap = new Map(workersData.map(w => [w.id, `${w.given} ${w.family}`]));

      // Fetch all trust providers
      const providersData = providerIds.length > 0
        ? await client.select({ id: trustProviders.id, name: trustProviders.name })
            .from(trustProviders)
            .where(inArray(trustProviders.id, providerIds))
        : [];
      const providerMap = new Map(providersData.map(p => [p.id, p.name]));

      // Enrich with entity names
      const enrichedParticipants = allParticipants.map(p => {
        let entityName: string | null = null;
        
        if (p.entityType === 'employer') {
          entityName = employerMap.get(p.entityId) || null;
        } else if (p.entityType === 'worker') {
          entityName = workerMap.get(p.entityId) || null;
        } else if (p.entityType === 'trust_provider') {
          entityName = providerMap.get(p.entityId) || null;
        }

        return {
          eaId: p.eaId,
          entityType: p.entityType,
          entityId: p.entityId,
          entityName,
          totalBalance: Number(p.totalBalance ?? 0),
          firstEntryDate: p.firstEntryDate ?? null,
          lastEntryDate: p.lastEntryDate ?? null,
          entryCount: Number(p.entryCount ?? 0),
        };
      });

      // Sort alphabetically by entity name
      enrichedParticipants.sort((a, b) => {
        const nameA = (a.entityName || '').toLowerCase();
        const nameB = (b.entityName || '').toLowerCase();
        return nameA.localeCompare(nameB);
      });

      // Apply pagination after sorting
      const paginatedParticipants = enrichedParticipants.slice(offset, offset + limit);

      return { data: paginatedParticipants, total };
    }
  };
}

export function createLedgerEaStorage(): LedgerEaStorage {
  return {
    async getAll(): Promise<SelectLedgerEa[]> {
      const client = getClient();
      return await client.select().from(ledgerEa);
    },

    async get(id: string): Promise<SelectLedgerEa | undefined> {
      const client = getClient();
      const [entry] = await client.select().from(ledgerEa).where(eq(ledgerEa.id, id));
      return entry || undefined;
    },

    async getByEntity(entityType: string, entityId: string): Promise<SelectLedgerEa[]> {
      const client = getClient();
      return await client.select().from(ledgerEa)
        .where(and(
          eq(ledgerEa.entityType, entityType),
          eq(ledgerEa.entityId, entityId)
        ));
    },

    async getByEntityIdsWithAccount(entityType: string, entityIds: string[]): Promise<LedgerEaWithAccount[]> {
      if (entityIds.length === 0) return [];
      const client = getClient();
      return await client
        .select({
          eaId: ledgerEa.id,
          entityId: ledgerEa.entityId,
          accountId: ledgerEa.accountId,
          accountName: ledgerAccounts.name,
        })
        .from(ledgerEa)
        .innerJoin(ledgerAccounts, eq(ledgerEa.accountId, ledgerAccounts.id))
        .where(and(
          eq(ledgerEa.entityType, entityType),
          inArray(ledgerEa.entityId, entityIds)
        ));
    },

    async getByEntityWithBalance(entityType: string, entityId: string): Promise<LedgerEaWithBalance[]> {
      const client = getClient();
      const entries = await client
        .select({
          id: ledgerEa.id,
          accountId: ledgerEa.accountId,
          entityType: ledgerEa.entityType,
          entityId: ledgerEa.entityId,
          data: ledgerEa.data,
          balance: sqlRaw<string>`COALESCE(SUM(${ledger.amount}), 0)::numeric(10,2)::text`,
        })
        .from(ledgerEa)
        .leftJoin(ledger, eq(ledger.eaId, ledgerEa.id))
        .where(and(
          eq(ledgerEa.entityType, entityType),
          eq(ledgerEa.entityId, entityId)
        ))
        .groupBy(ledgerEa.id, ledgerEa.accountId, ledgerEa.entityType, ledgerEa.entityId, ledgerEa.data);
      
      return entries.map(e => ({
        ...e,
        balance: e.balance || "0.00"
      }));
    },

    async getByEntityAndAccount(entityType: string, entityId: string, accountId: string): Promise<SelectLedgerEa | undefined> {
      const client = getClient();
      const [entry] = await client.select().from(ledgerEa)
        .where(and(
          eq(ledgerEa.entityType, entityType),
          eq(ledgerEa.entityId, entityId),
          eq(ledgerEa.accountId, accountId)
        ));
      return entry || undefined;
    },

    async getOrCreate(entityType: string, entityId: string, accountId: string): Promise<SelectLedgerEa> {
      const client = getClient();
      // Use a transaction with conflict handling to prevent race conditions
      return await client.transaction(async (tx: typeof client) => {
        // First, try to find existing EA entry
        const [existingEa] = await tx
          .select()
          .from(ledgerEa)
          .where(
            and(
              eq(ledgerEa.accountId, accountId),
              eq(ledgerEa.entityType, entityType),
              eq(ledgerEa.entityId, entityId)
            )
          )
          .limit(1);

        if (existingEa) {
          return existingEa;
        }

        // Try to create new EA entry with conflict handling
        const insertResult = await tx
          .insert(ledgerEa)
          .values({
            accountId,
            entityType,
            entityId,
          })
          .onConflictDoNothing()
          .returning();

        if (insertResult.length > 0) {
          return insertResult[0];
        }

        // Conflict occurred, look up the existing entry
        const [conflictedEa] = await tx
          .select()
          .from(ledgerEa)
          .where(
            and(
              eq(ledgerEa.accountId, accountId),
              eq(ledgerEa.entityType, entityType),
              eq(ledgerEa.entityId, entityId)
            )
          )
          .limit(1);

        if (!conflictedEa) {
          throw new Error("Failed to find or create EA entry after conflict");
        }

        return conflictedEa;
      });
    },

    async getBalance(id: string): Promise<string> {
      const client = getClient();
      const result = await client
        .select({ totalBalance: sum(ledger.amount) })
        .from(ledger)
        .where(eq(ledger.eaId, id));
      
      const balance = result[0]?.totalBalance;
      return balance ? String(balance) : "0.00";
    },

    async create(insertEntry: InsertLedgerEa): Promise<SelectLedgerEa> {
      validate.validateOrThrow(insertEntry);
      const client = getClient();
      const [entry] = await client.insert(ledgerEa).values(insertEntry).returning();
      return entry;
    },

    async update(id: string, entryUpdate: UpdateLedgerEa): Promise<SelectLedgerEa | undefined> {
      validate.validateOrThrow(id);
      const client = getClient();
      const [existing] = await client.select().from(ledgerEa).where(eq(ledgerEa.id, id));
      if (!existing) return undefined;
      assertUnchangedLedgerIdentity(existing, entryUpdate, EA_IDENTITY_FIELDS, EA_IDENTITY_MESSAGE);
      const patch = updateLedgerEaSchema.parse(entryUpdate);
      // Never pass identity (or runtime-injected id/unknown fields) to SET.
      if (patch.data === undefined) return existing;
      const [entry] = await client.update(ledgerEa)
        .set({ data: patch.data })
        .where(eq(ledgerEa.id, id))
        .returning();
      return entry || undefined;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(ledgerEa).where(eq(ledgerEa.id, id));
      return result.rowCount ? result.rowCount > 0 : false;
    }
  };
}

export function createLedgerPaymentStorage(): LedgerPaymentStorage {
  return {
    async getAll(): Promise<LedgerPayment[]> {
      const client = getClient();
      return (await client.select().from(ledgerPayments)
        .orderBy(desc(ledgerPayments.id))).map(publicPayment);
    },

    async get(id: string): Promise<(LedgerPayment & { dateCreated: Date | null }) | undefined> {
      const client = getClient();
      const [row] = await client.select({
        payment: ledgerPayments,
        createdDate: entityMetadata.createdDate,
      }).from(ledgerPayments)
        .leftJoin(entityMetadata, and(
          eq(entityMetadata.contextId, "ledger_payments"),
          eq(entityMetadata.entityId, ledgerPayments.id),
        ))
        .where(eq(ledgerPayments.id, id));
      return row ? { ...publicPayment(row.payment), dateCreated: row.createdDate ?? row.payment.checkoutCreatedAt } : undefined;
    },

    async getByIds(ids: string[]): Promise<LedgerPayment[]> {
      if (ids.length === 0) return [];
      const client = getClient();
      return (await client.select().from(ledgerPayments)
        .where(inArray(ledgerPayments.id, ids))).map(publicPayment);
    },

    async getByLedgerEaId(ledgerEaId: string): Promise<LedgerPaymentWithCreatedDate[]> {
      const client = getClient();
      const results = await client
        .select({ payment: ledgerPayments, createdDate: entityMetadata.createdDate })
        .from(ledgerPayments)
        .leftJoin(entityMetadata, and(
          eq(entityMetadata.contextId, "ledger_payments"),
          eq(entityMetadata.entityId, ledgerPayments.id),
        ))
        .where(eq(ledgerPayments.ledgerEaId, ledgerEaId))
        .orderBy(desc(ledgerPayments.id));

      return results.map(row => ({ ...publicPayment(row.payment), createdDate: row.createdDate }));
    },

    async getS1Deferred(): Promise<S1DeferredPaymentRow[]> {
      const client = getClient();
      const workerContacts = pgAlias(contacts, "worker_contacts");
      const rows = await client
        .select({
          id: ledgerPayments.id,
          amount: ledgerPayments.amount,
          status: ledgerPayments.status,
          details: ledgerPayments.details,
          dateReceived: ledgerPayments.dateReceived,
          dateCleared: ledgerPayments.dateCleared,
          createdDate: entityMetadata.createdDate,
          entityType: ledgerEa.entityType,
          entityId: ledgerEa.entityId,
          accountId: ledgerAccounts.id,
          accountName: ledgerAccounts.name,
          currencyCode: ledgerAccounts.currencyCode,
          employerName: employers.name,
          workerName: workerContacts.displayName,
          contactName: contacts.displayName,
        })
        .from(ledgerPayments)
        .innerJoin(ledgerEa, eq(ledgerPayments.ledgerEaId, ledgerEa.id))
        .innerJoin(ledgerAccounts, eq(ledgerEa.accountId, ledgerAccounts.id))
        .leftJoin(entityMetadata, and(
          eq(entityMetadata.contextId, "ledger_payments"),
          eq(entityMetadata.entityId, ledgerPayments.id),
        ))
        .leftJoin(employers, and(eq(ledgerEa.entityType, "employer"), eq(ledgerEa.entityId, employers.id)))
        .leftJoin(workers, and(eq(ledgerEa.entityType, "worker"), eq(ledgerEa.entityId, workers.id)))
        .leftJoin(workerContacts, eq(workers.contactId, workerContacts.id))
        .leftJoin(contacts, and(eq(ledgerEa.entityType, "contact"), eq(ledgerEa.entityId, contacts.id)))
        .where(sqlRaw`${ledgerPayments.details}->>'s1StatementDefer' = 'true'`)
        .orderBy(desc(ledgerPayments.dateReceived), desc(ledgerPayments.id));
      return rows.map((r) => {
        const details = (r.details ?? {}) as Record<string, unknown>;
        return {
          id: r.id,
          amount: r.amount,
          status: r.status,
          dateReceived: r.dateReceived,
          dateCleared: r.dateCleared,
          createdDate: r.createdDate,
          entityType: r.entityType,
          entityId: r.entityId,
          entityName: r.employerName ?? r.workerName ?? r.contactName ?? null,
          accountId: r.accountId,
          accountName: r.accountName,
          currencyCode: r.currencyCode,
          s1Category: typeof details.s1Category === "string" ? details.s1Category : null,
        };
      });
    },

    async getByAccountIdWithEntity(accountId: string): Promise<LedgerPaymentWithEntity[]> {
      const client = getClient();
      const results = await client
        .select({
          payment: ledgerPayments,
          ea: ledgerEa,
          employer: employers,
           createdDate: entityMetadata.createdDate
        })
        .from(ledgerPayments)
        .innerJoin(ledgerEa, eq(ledgerPayments.ledgerEaId, ledgerEa.id))
        .leftJoin(entityMetadata, and(
          eq(entityMetadata.contextId, "ledger_payments"),
          eq(entityMetadata.entityId, ledgerPayments.id),
        ))
        .leftJoin(
          employers,
          and(
            eq(ledgerEa.entityType, 'employer'),
            eq(ledgerEa.entityId, employers.id)
          )
        )
        .where(eq(ledgerEa.accountId, accountId))
        .orderBy(desc(ledgerPayments.id));

      return results.map(row => ({
        ...publicPayment(row.payment),
        createdDate: row.createdDate,
        entityType: row.ea.entityType,
        entityId: row.ea.entityId,
        entityName: row.employer?.name || null,
        allocatedEntities: []
      }));
    },

    async getByAccountIdWithEntityPaginated(
      accountId: string,
      limit: number,
      offset: number
    ): Promise<{ data: LedgerPaymentWithEntity[]; total: number }> {
      const client = getClient();
      const [countResult] = await client
        .select({
          count: count()
        })
        .from(ledgerPayments)
        .innerJoin(ledgerEa, eq(ledgerPayments.ledgerEaId, ledgerEa.id))
        .where(eq(ledgerEa.accountId, accountId));

      const total = Number(countResult?.count || 0);

      const results = await client
        .select({
          payment: ledgerPayments,
          ea: ledgerEa,
          employer: employers,
          createdDate: entityMetadata.createdDate
        })
        .from(ledgerPayments)
        .innerJoin(ledgerEa, eq(ledgerPayments.ledgerEaId, ledgerEa.id))
        .leftJoin(entityMetadata, and(
          eq(entityMetadata.contextId, "ledger_payments"),
          eq(entityMetadata.entityId, ledgerPayments.id),
        ))
        .leftJoin(
          employers,
          and(
            eq(ledgerEa.entityType, 'employer'),
            eq(ledgerEa.entityId, employers.id)
          )
        )
        .where(eq(ledgerEa.accountId, accountId))
        .orderBy(desc(ledgerPayments.id))
        .limit(limit)
        .offset(offset);

      const data = results.map(row => ({
        ...publicPayment(row.payment),
        createdDate: row.createdDate,
        entityType: row.ea.entityType,
        entityId: row.ea.entityId,
        entityName: row.employer?.name || null,
        allocatedEntities: []
      }));

      return { data, total };
    },

    async create(insertPayment: InsertLedgerPayment): Promise<LedgerPayment> {
      for (const key of Object.keys(insertPayment)) {
        if (key.startsWith("checkout")) throw new Error("Checkout fields are server-owned");
      }
      if ((insertPayment.details as Record<string, unknown> | null)?.paymentAttemptId)
        throw new Error("Online payments can only be created through checkout");
      validate.validateOrThrow(insertPayment);
      const client = getClient();
      // Validate currency match between payment type and account
      const [ea] = await client.select().from(ledgerEa).where(eq(ledgerEa.id, insertPayment.ledgerEaId));
      if (!ea) {
        throw new Error("Account entry not found");
      }
      
      const [account] = await client.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, ea.accountId));
      if (!account) {
        throw new Error("Account not found");
      }
      
      const [paymentType] = await client.select().from(optionsLedgerPaymentType)
        .where(eq(optionsLedgerPaymentType.id, insertPayment.paymentType)).for("share");
      if (!paymentType) {
        throw new Error("Payment type not found");
      }
      
      if (paymentType.currencyCode !== account.currencyCode) {
        throw new Error(`Currency mismatch: Payment type "${paymentType.name}" uses ${paymentType.currencyCode} but account "${account.name}" uses ${account.currencyCode}`);
      }
      
      const [payment] = await client.insert(ledgerPayments)
        .values(insertPayment as any)
        .returning();
      return publicPayment(payment);
    },

    async update(id: string, paymentUpdate: Partial<InsertLedgerPayment>): Promise<LedgerPayment | undefined> {
      for (const key of Object.keys(paymentUpdate)) {
        if (key.startsWith("checkout")) throw new Error("Checkout fields are server-owned");
      }
      validate.validateOrThrow(id);
      const client = getClient();
      const [current] = await client.select().from(ledgerPayments)
        .where(eq(ledgerPayments.id, id)).for("update");
      if (!current) return undefined;
      if ((current.details as Record<string, unknown> | null)?.paymentAttemptId)
        throw new Error("Online payments are managed by the payment provider and cannot be edited");
      // If payment type or EA is being changed, validate the effective pair.
      if (paymentUpdate.paymentType || paymentUpdate.ledgerEaId) {
        const existingPayment = current;
        
        const effectiveEaId = paymentUpdate.ledgerEaId ?? existingPayment.ledgerEaId;
        const effectivePaymentTypeId = paymentUpdate.paymentType ?? existingPayment.paymentType;
        const [ea] = await client.select().from(ledgerEa).where(eq(ledgerEa.id, effectiveEaId));
        if (!ea) {
          throw new Error("Account entry not found");
        }
        
        const [account] = await client.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, ea.accountId));
        if (!account) {
          throw new Error("Account not found");
        }
        
        const [paymentType] = await client.select().from(optionsLedgerPaymentType)
          .where(eq(optionsLedgerPaymentType.id, effectivePaymentTypeId)).for("share");
        if (!paymentType) {
          throw new Error("Payment type not found");
        }
        if (existingPayment.status === "cleared" && paymentUpdate.paymentType &&
            paymentUpdate.paymentType !== existingPayment.paymentType) {
          const [oldType] = await client.select({ direction: optionsLedgerPaymentType.direction })
            .from(optionsLedgerPaymentType).where(eq(optionsLedgerPaymentType.id, existingPayment.paymentType));
          if (!oldType || oldType.direction !== paymentType.direction) {
            throw new Error("Changing the ledger effect of a cleared payment requires an audited historical correction");
          }
        }
        
        if (paymentType.currencyCode !== account.currencyCode) {
          throw new Error(`Currency mismatch: Payment type "${paymentType.name}" uses ${paymentType.currencyCode} but account "${account.name}" uses ${account.currencyCode}`);
        }
      }
      
      const [payment] = await client.update(ledgerPayments)
        .set(paymentUpdate as any)
        .where(eq(ledgerPayments.id, id))
        .returning();
      return payment ? publicPayment(payment) : undefined;
    },

    async settleOnline(id, status, clearedAt) {
      const [payment] = await getClient().update(ledgerPayments)
        .set({ status, ...(status === "cleared" ? { dateCleared: clearedAt } : {}) })
        .where(and(eq(ledgerPayments.id, id),
          sqlRaw`${ledgerPayments.details}->>'paymentAttemptId' IS NOT NULL`,
          inArray(ledgerPayments.status, ["pending", "canceled", "error"])))
        .returning();
      return payment ? publicPayment(payment) : undefined;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const [current] = await client.select().from(ledgerPayments)
        .where(eq(ledgerPayments.id, id)).for("update");
      if ((current?.details as Record<string, unknown> | null)?.paymentAttemptId)
        throw new Error("Online payments are managed by the payment provider and cannot be deleted");
      const deletedEntries = await client.delete(ledger)
        .where(and(
          eq(ledger.referenceType, "payment"),
          eq(ledger.referenceId, id)
        ))
        .returning({ id: ledger.id, eaId: ledger.eaId, statementYmd: ledger.statementYmd });
      // Deleting a payment removes its applied/allocation ledger entries;
      // emitting those deletes re-queues the affected worker months the same
      // way a payment save does (paid state is computed from ledger entries).
      await emitLedgerEntryEvents(deletedEntries, "deleted");
      const deletedEntriesCount = deletedEntries.length;
      if (deletedEntriesCount > 0) {
        logger.info("Deleted ledger entries when deleting payment", {
          service: "ledger-payments",
          paymentId: id,
          deletedCount: deletedEntriesCount,
        });
      }
      const result = await client.delete(ledgerPayments)
        .where(eq(ledgerPayments.id, id));
      const deleted = result.rowCount ? result.rowCount > 0 : false;
      if (deleted) {
        // Entity-file cleanup is deliberately announced after the payment
        // delete commits; a failed handler must never roll back finance data.
        onAfterCommit(() => {
          void eventBus.emit(EventType.LEDGER_PAYMENT_DELETE_AFTER, { paymentId: id });
        });
      }
      return deleted;
    }
  };
}

/**
 * Emit LEDGER_ENTRY_SAVED (after commit) for each mutated ledger entry whose
 * EA belongs to a WORKER. This is the single emission point for ledger-entry
 * mutations, so every code path — routes, charge plugins, payment deletes,
 * batch flows — is covered. Non-worker EAs (employer, trust provider) are
 * filtered out here: they don't drive worker eligibility rescans. The EA
 * lookup runs inside the current transaction; the emit is deferred to after
 * commit so listeners never enqueue scans for writes that roll back.
 * Failures are logged and swallowed — an emit problem must never fail the
 * write itself.
 */
async function emitLedgerEntryEvents(
  rows: Array<{ id: string; eaId: string; statementYmd: string | null }>,
  operation: "created" | "updated" | "deleted",
): Promise<void> {
  if (rows.length === 0) return;
  try {
    const client = getClient();
    const eaIds = Array.from(new Set(rows.map(r => r.eaId)));
    const eaRows = await client
      .select({
        id: ledgerEa.id,
        accountId: ledgerEa.accountId,
        entityType: ledgerEa.entityType,
        entityId: ledgerEa.entityId,
      })
      .from(ledgerEa)
      .where(inArray(ledgerEa.id, eaIds));
    const eaMap = new Map(eaRows.map(ea => [ea.id, ea]));

    // One emit per distinct (eaId, statement month, operation) — a bulk
    // delete of many entries in the same month collapses to one event.
    const seen = new Set<string>();
    for (const row of rows) {
      const ea = eaMap.get(row.eaId);
      if (!ea || ea.entityType !== "worker") continue;
      const monthKey = row.statementYmd ? row.statementYmd.slice(0, 7) : "";
      const dedupeKey = `${row.eaId}|${monthKey}|${operation}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const payload = {
        entryId: row.id,
        eaId: row.eaId,
        accountId: ea.accountId,
        entityType: ea.entityType,
        entityId: ea.entityId,
        statementYmd: row.statementYmd,
        operation,
      };
      onAfterCommit(() => {
        void eventBus.emit(EventType.LEDGER_ENTRY_SAVED, payload).catch(err => {
          logger.error("Failed to emit LEDGER_ENTRY_SAVED event", {
            service: "ledger-storage",
            entryId: row.id,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      });
    }
  } catch (err) {
    logger.error("Failed to prepare LEDGER_ENTRY_SAVED events", {
      service: "ledger-storage",
      operation,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function createLedgerEntryStorage(): LedgerEntryStorage {
  return {
    async applyCheckoutCreditTransfers(attemptId, eaId, transfers) {
      if (!transfers.length) return;
      await runInTransaction(async () => {
        await getClient().execute(sqlRaw`SELECT id FROM ${ledgerEa} WHERE id = ${eaId} FOR UPDATE`);
        const entries = await this.getByEaId(eaId);
        const expected = transfers.flatMap((transfer, index) => {
          const cents = checkoutMinor(transfer.amount);
          if (cents <= 0 || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(transfer.sourceStatementYmd) ||
              !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(transfer.targetStatementYmd) ||
              transfer.sourceStatementYmd === transfer.targetStatementYmd) throw new Error("Invalid checkout credit attribution");
          return [
            { key: `${attemptId}:${index}:source`, amount: (cents / 100).toFixed(2), period: transfer.sourceStatementYmd, transfer },
            { key: `${attemptId}:${index}:target`, amount: (-cents / 100).toFixed(2), period: transfer.targetStatementYmd, transfer },
          ];
        });
        const existing = entries.filter(entry => entry.chargePlugin === "checkout-credit-transfer" && entry.referenceId === attemptId);
        if (existing.length) {
          if (existing.length !== expected.length || expected.some(row => !existing.some(entry =>
            entry.chargePluginKey === row.key && entry.amount === row.amount && entry.statementYmd === row.period))) {
            throw new Error("Checkout credit attribution snapshot mismatch");
          }
          return;
        }
        const balances = new Map<string, number>();
        for (const entry of entries) {
          const period = `${entry.statementYmd.slice(0, 7)}-01`;
          balances.set(period, (balances.get(period) ?? 0) + checkoutMinor(entry.amount));
        }
        const used = new Map<string, number>();
        for (const transfer of transfers) used.set(transfer.sourceStatementYmd,
          (used.get(transfer.sourceStatementYmd) ?? 0) + checkoutMinor(transfer.amount));
        for (const [period, cents] of used) {
          if (cents > -(balances.get(period) ?? 0)) throw new Error("Reserved statement credit is no longer available; settlement requires review");
        }
        for (const row of expected) await this.create({
          chargePlugin: "checkout-credit-transfer", chargePluginKey: row.key,
          eaId, amount: row.amount, statementYmd: row.period, date: new Date(),
          referenceType: "checkout-credit", referenceId: attemptId,
          memo: `Checkout credit from ${row.transfer.sourceInvoiceNumber} to ${row.transfer.targetInvoiceNumber}`,
          data: { paymentAttemptId: attemptId, ...row.transfer },
        });
      });
    },
    async getAll(): Promise<Ledger[]> {
      const client = getClient();
      return await client.select().from(ledger);
    },

    async get(id: string): Promise<Ledger | undefined> {
      const client = getClient();
      const [entry] = await client.select().from(ledger).where(eq(ledger.id, id));
      return entry || undefined;
    },

    async getByEaId(eaId: string): Promise<Ledger[]> {
      const client = getClient();
      return await client.select().from(ledger)
        .where(eq(ledger.eaId, eaId));
    },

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

    async getS1ImportedChargesByMonth(workerIds, accountId) {
      if (workerIds.length === 0) return [];
      const result = await getClient().execute(sqlRaw`
        SELECT ea.entity_id AS worker_id, to_char(l.statement_ymd, 'YYYY-MM') AS ym,
               SUM(l.amount * 100)::bigint AS cents
        FROM ledger_ea ea JOIN ledger l ON l.ea_id = ea.id
        WHERE ea.entity_type = 'worker'
          AND ea.entity_id IN (${sqlRaw.join(workerIds.map((id) => sqlRaw`${id}`), sqlRaw`, `)})
          AND ea.account_id = ${accountId}
          AND l.charge_plugin = 's1-import'
          AND l.reference_type IS DISTINCT FROM 'payment'
          AND l.statement_ymd IS NOT NULL
        GROUP BY ea.entity_id, to_char(l.statement_ymd, 'YYYY-MM')
        ORDER BY ym
      `);
      return (result.rows as unknown as Array<{ worker_id: string; ym: string; cents: string }>)
        .map((row) => ({ workerId: row.worker_id, ym: row.ym, cents: Number(row.cents) }));
    },

    async listDpS1DuplicateMonths(accountId, configId) {
      const result = await getClient().execute(sqlRaw`
        WITH native AS (
          SELECT ea.entity_id AS worker_id, l.data->>'billingMonth' AS ym,
                 SUM(l.amount * 100)::bigint AS cents
          FROM ledger_ea ea JOIN ledger l ON l.ea_id = ea.id
          WHERE ea.entity_type = 'worker' AND ea.account_id = ${accountId}
            AND l.charge_plugin_config_id = ${configId}
            AND l.reference_type IN ('dp_election', 'dp_election_adjustment')
            AND l.data->>'billingMonth' IS NOT NULL
          GROUP BY ea.entity_id, l.data->>'billingMonth'
          HAVING SUM(l.amount * 100) > 0
        ), imported AS (
          SELECT ea.entity_id AS worker_id, to_char(l.statement_ymd, 'YYYY-MM') AS ym,
                 SUM(l.amount * 100)::bigint AS cents
          FROM ledger_ea ea JOIN ledger l ON l.ea_id = ea.id
          WHERE ea.entity_type = 'worker' AND ea.account_id = ${accountId}
            AND l.charge_plugin = 's1-import'
            AND l.reference_type IS DISTINCT FROM 'payment'
            AND l.statement_ymd IS NOT NULL
          GROUP BY ea.entity_id, to_char(l.statement_ymd, 'YYYY-MM')
          HAVING SUM(l.amount * 100) > 0
        )
        SELECT n.worker_id, n.ym, n.cents AS native_cents, i.cents AS imported_cents
        FROM native n JOIN imported i ON i.worker_id = n.worker_id AND i.ym = n.ym
        ORDER BY n.ym, n.worker_id
      `);
      return (result.rows as unknown as Array<{
        worker_id: string; ym: string; native_cents: string; imported_cents: string;
      }>).map((row) => ({
        workerId: row.worker_id,
        ym: row.ym,
        nativeCents: Number(row.native_cents),
        importedCents: Number(row.imported_cents),
      }));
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
          -- Migrated S1 rows name no case; attribution happens in the caller.
          -- Positive payment-backed rows (e.g. S1 COBRA Charge / Adjustment - Charge,
          -- or payment reversals) and charge-directed payment rows are imported
          -- charges; only negative non-charge payment rows are imported payments.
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

    async getOutstandingStatementMonths(
      eaId: string,
      excluded: { year: number; month: number },
    ): Promise<{ count: number; months: Array<{ year: number; month: number }> }> {
      const client = getClient();
      const result = await client.execute(sqlRaw`
        WITH outstanding_months AS (
          SELECT
            EXTRACT(YEAR FROM l.statement_ymd)::integer AS year,
            EXTRACT(MONTH FROM l.statement_ymd)::integer AS month
          FROM ledger AS l
          WHERE l.ea_id = ${eaId}
          GROUP BY
            EXTRACT(YEAR FROM l.statement_ymd),
            EXTRACT(MONTH FROM l.statement_ymd)
          HAVING SUM(l.amount) > 0::numeric
        ),
        eligible_months AS (
          SELECT
            year,
            month,
            COUNT(*) OVER ()::integer AS total_count
          FROM outstanding_months
          WHERE NOT (year = ${excluded.year} AND month = ${excluded.month})
        )
        SELECT year, month, total_count
        FROM eligible_months
        ORDER BY year ASC, month ASC
        LIMIT 12
      `);

      const rows = result.rows as Array<{
        year: number;
        month: number;
        total_count: number;
      }>;
      if (rows.length === 0) {
        return { count: 0, months: [] };
      }

      return {
        count: Number(rows[0].total_count),
        months: rows.map(({ year, month }) => ({ year, month })),
      };
    },

    async getBalancesByEaIds(eaIds: string[]): Promise<Map<string, string>> {
      const balances = new Map<string, string>();
      if (eaIds.length === 0) return balances;
      const client = getClient();
      const rows = await client
        .select({
          eaId: ledger.eaId,
          total: sum(ledger.amount),
        })
        .from(ledger)
        .where(inArray(ledger.eaId, eaIds))
        .groupBy(ledger.eaId);
      for (const row of rows) {
        balances.set(row.eaId, row.total ?? "0.00");
      }
      return balances;
    },

    async getLatestByAccountAndEntities(accountId: string, entityType: string, entityIds: string[]): Promise<Array<{ entityId: string; amount: string; date: string }>> {
      if (entityIds.length === 0) return [];
      const client = getClient();
      const result = await client.execute(sqlRaw`
        SELECT DISTINCT ON (ea.entity_id)
          ea.entity_id,
          l.amount,
          l.date
        FROM ledger_ea ea
        INNER JOIN ledger l ON l.ea_id = ea.id
        WHERE ea.entity_type = ${entityType}
          AND ea.account_id = ${accountId}
          AND ea.entity_id IN (${sqlRaw.join(entityIds.map((id) => sqlRaw`${id}`), sqlRaw`, `)})
        ORDER BY ea.entity_id, l.date DESC
      `);
      return (result.rows as Array<{ entity_id: string; amount: string; date: string }>).map(row => ({
        entityId: row.entity_id,
        amount: row.amount,
        date: row.date,
      }));
    },

    async getBalancesByEntityAndAccount(entityType: string, entityIds: string[], accountIds: string[]): Promise<Array<{ entityId: string; accountId: string; total: string }>> {
      if (entityIds.length === 0 || accountIds.length === 0) return [];
      const client = getClient();
      const rows = await client
        .select({
          entityId: ledgerEa.entityId,
          accountId: ledgerEa.accountId,
          total: sum(ledger.amount),
        })
        .from(ledgerEa)
        .leftJoin(ledger, eq(ledger.eaId, ledgerEa.id))
        .where(
          and(
            eq(ledgerEa.entityType, entityType),
            inArray(ledgerEa.entityId, entityIds),
            inArray(ledgerEa.accountId, accountIds),
          ),
        )
        .groupBy(ledgerEa.entityId, ledgerEa.accountId);
      return rows.map(r => ({
        entityId: r.entityId,
        accountId: r.accountId,
        total: r.total ? String(r.total) : "0.00",
      }));
    },

    async getMonthlyDeltasByEntityAndAccount(entityType: string, entityIds: string[], accountIds: string[], monthKeys: string[]): Promise<Array<{ entityId: string; ym: string; total: string }>> {
      if (entityIds.length === 0 || accountIds.length === 0 || monthKeys.length === 0) return [];
      const client = getClient();
      const ymExpr = sqlRaw<string>`to_char(${ledger.statementYmd}, 'YYYY-MM')`;
      const rows = await client
        .select({
          entityId: ledgerEa.entityId,
          ym: ymExpr,
          total: sum(ledger.amount),
        })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .where(
          and(
            eq(ledgerEa.entityType, entityType),
            inArray(ledgerEa.entityId, entityIds),
            inArray(ledgerEa.accountId, accountIds),
            inArray(ymExpr, monthKeys),
          ),
        )
        .groupBy(ledgerEa.entityId, ymExpr);
      return rows.map(r => ({
        entityId: r.entityId,
        ym: r.ym,
        total: r.total ? String(r.total) : "0.00",
      }));
    },

    async getBaoEeAccountIdsByWorker(workerId: string): Promise<string[]> {
      const client = getClient();
      const rows = await client
        .selectDistinct({ accountId: ledgerEa.accountId })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .where(and(
          eq(ledgerEa.entityType, "worker"),
          eq(ledgerEa.entityId, workerId),
          eq(ledger.chargePlugin, "sitespecific-bao-ee-contribution"),
        ));
      return rows.map((row) => row.accountId);
    },

    hasNonzeroBalanceHistory,

    async getMonthlyAccountHistoryByEntityAndAccount(entityType: string, entityId: string, accountIds: string[], chargeConfigIds: string[]): Promise<Array<{ accountId: string; ym: string; balanceDelta: string; chargeTotal: string; hadNonzeroBalance: boolean }>> {
      if (accountIds.length === 0) return [];
      const client = getClient();
      const ymExpr = sqlRaw<string>`to_char(${ledger.statementYmd}, 'YYYY-MM')`;
      // A config can be disabled, moved to another account or deleted after
      // posting. The posted plugin identity, not today's config list, is the
      // historical charge classifier.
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
      // A charge paid in the same statement month still created a nonzero
      // balance at one point. Monthly netting alone loses that evidence.
      const hadNonzeroBalance = await hasNonzeroBalanceHistory(entityType, entityId, accountIds);
      return rows.map((row) => ({
        accountId: row.accountId,
        ym: row.ym,
        balanceDelta: row.balanceDelta === null ? "0" : String(row.balanceDelta),
        chargeTotal: row.chargeTotal === null ? "0" : String(row.chargeTotal),
        hadNonzeroBalance,
      }));
    },

    async getByReference(referenceType: string, referenceId: string): Promise<Ledger[]> {
      const client = getClient();
      return await client.select().from(ledger)
        .where(and(
          eq(ledger.referenceType, referenceType),
          eq(ledger.referenceId, referenceId)
        ));
    },

    async getTransactions(filter: TransactionFilter): Promise<LedgerEntryWithDetails[]> {
      const client = getClient();
      try {
      const refEmployers = pgAlias(employers, 'ref_employers');
      const refTrustProviders = pgAlias(trustProviders, 'ref_trust_providers');
      const refWorkers = pgAlias(workers, 'ref_workers');
      const refContacts = pgAlias(contacts, 'ref_contacts');

      const query = client
        .select({
          entry: ledger,
          ea: ledgerEa,
          account: ledgerAccounts,
          employer: employers,
          trustProvider: trustProviders,
          workerSiriusId: workers.siriusId,
          workerContact: contacts,
          payment: ledgerPayments,
          paymentType: optionsLedgerPaymentType,
          refEmployer: refEmployers,
          refTrustProvider: refTrustProviders,
          refWorkerSiriusId: refWorkers.siriusId,
          refWorkerContact: refContacts,
        })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .innerJoin(ledgerAccounts, eq(ledgerEa.accountId, ledgerAccounts.id))
        .leftJoin(
          employers,
          and(
            eq(ledgerEa.entityType, 'employer'),
            eq(ledgerEa.entityId, employers.id)
          )
        )
        .leftJoin(
          trustProviders,
          and(
            eq(ledgerEa.entityType, 'trustProvider'),
            eq(ledgerEa.entityId, trustProviders.id)
          )
        )
        .leftJoin(
          workers,
          and(
            eq(ledgerEa.entityType, 'worker'),
            eq(ledgerEa.entityId, workers.id)
          )
        )
        .leftJoin(
          contacts,
          and(
            eq(ledgerEa.entityType, 'worker'),
            eq(workers.contactId, contacts.id)
          )
        )
        .leftJoin(
          ledgerPayments,
          and(
            eq(ledger.referenceType, 'payment'),
            eq(ledger.referenceId, ledgerPayments.id)
          )
        )
        .leftJoin(
          optionsLedgerPaymentType,
          eq(ledgerPayments.paymentType, optionsLedgerPaymentType.id)
        )
        .leftJoin(
          refEmployers,
          and(
            eq(ledger.referenceType, 'employer'),
            eq(ledger.referenceId, refEmployers.id)
          )
        )
        .leftJoin(
          refTrustProviders,
          and(
            eq(ledger.referenceType, 'trustProvider'),
            eq(ledger.referenceId, refTrustProviders.id)
          )
        )
        .leftJoin(
          refWorkers,
          and(
            eq(ledger.referenceType, 'worker'),
            eq(ledger.referenceId, refWorkers.id)
          )
        )
        .leftJoin(
          refContacts,
          and(
            eq(ledger.referenceType, 'worker'),
            eq(refWorkers.contactId, refContacts.id)
          )
        );

      let whereClause;
      if ('accountId' in filter) {
        whereClause = eq(ledgerEa.accountId, filter.accountId);
      } else if ('eaId' in filter) {
        whereClause = eq(ledger.eaId, filter.eaId);
      } else {
        whereClause = and(
          eq(ledger.referenceType, filter.referenceType),
          eq(ledger.referenceId, filter.referenceId)
        );
      }

      const results = await query
        .where(whereClause)
        .orderBy(desc(ledger.date), desc(ledger.id));

      return results.map(row => {
          let entityName: string | null = null;
          const entityType = row.ea.entityType;
          const entityId = row.ea.entityId;

          if (entityType === 'employer' && row.employer) {
            entityName = row.employer.name;
          } else if (entityType === 'trustProvider' && row.trustProvider) {
            entityName = row.trustProvider.name;
          } else if (entityType === 'worker') {
            if (row.workerContact) {
              entityName = `${row.workerContact.given} ${row.workerContact.family}`;
            } else if (row.workerSiriusId) {
              entityName = `Worker #${row.workerSiriusId}`;
            }
          } else {
            entityName = `${entityType} ${entityId.substring(0, 8)}`;
          }

          let referenceName: string | null = null;
          if (row.entry.referenceType === 'payment' && row.payment) {
            const paymentTypeName = row.paymentType?.name || 'Payment';
            const currencyCode = row.paymentType?.currencyCode || 'USD';
            const currency = getCurrency(currencyCode);
            const currencyLabel = currency?.label || currencyCode;
            const formattedAmount = formatAmount(parseFloat(row.payment.amount), currencyCode);
            
            if (row.payment.memo) {
              referenceName = `${currencyLabel} Payment: ${formattedAmount} - ${row.payment.memo}`;
            } else {
              referenceName = `${currencyLabel} Payment: ${formattedAmount}`;
            }
          } else if (row.entry.referenceType === 'employer' && row.refEmployer) {
            referenceName = `Employer: ${row.refEmployer.name}`;
          } else if (row.entry.referenceType === 'trustProvider' && row.refTrustProvider) {
            referenceName = `Trust Provider: ${row.refTrustProvider.name}`;
          } else if (row.entry.referenceType === 'worker') {
            if (row.refWorkerContact) {
              referenceName = `Worker: ${row.refWorkerContact.given} ${row.refWorkerContact.family}`;
            } else if (row.refWorkerSiriusId) {
              referenceName = `Worker #${row.refWorkerSiriusId}`;
            } else if (row.entry.referenceId) {
              referenceName = `Worker (${row.entry.referenceId.substring(0, 8)}...)`;
            } else {
              referenceName = 'Worker';
            }
          } else if (row.entry.referenceType && row.entry.referenceId) {
            const capitalizedType = row.entry.referenceType.charAt(0).toUpperCase() + row.entry.referenceType.slice(1);
            referenceName = `${capitalizedType} (${row.entry.referenceId.substring(0, 8)}...)`;
          }

          return {
            ...row.entry,
            entityType,
            entityId,
            entityName,
            eaAccountId: row.ea.accountId,
            eaAccountName: row.account?.name || null,
            referenceName,
          };
        });
      } catch (error) {
        logger.error("Error in getTransactions", {
          service: "ledger-storage",
          filter,
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        });
        throw error;
      }
    },

    async getByAccountId(accountId: string): Promise<LedgerEntryWithDetails[]> {
      return this.getTransactions({ accountId });
    },

    async getTransactionsPaginated(filter: TransactionFilter, limit: number, offset: number, viewFilters?: TransactionViewFilters, opts?: { skipCount?: boolean }): Promise<{ data: LedgerEntryWithDetails[]; total: number }> {
      const client = getClient();
      try {
        const refEmployers = pgAlias(employers, 'ref_employers');
        const refTrustProviders = pgAlias(trustProviders, 'ref_trust_providers');
        const refWorkers = pgAlias(workers, 'ref_workers');
        const refContacts = pgAlias(contacts, 'ref_contacts');

        const conditions = [];
        if ('accountId' in filter) {
          conditions.push(eq(ledgerEa.accountId, filter.accountId));
        } else if ('eaId' in filter) {
          conditions.push(eq(ledger.eaId, filter.eaId));
        } else {
          conditions.push(
            eq(ledger.referenceType, filter.referenceType),
            eq(ledger.referenceId, filter.referenceId)
          );
        }

        // Escape ILIKE wildcards so user input matches literally.
        const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
        const needsEntityJoins = !!viewFilters?.entityName;
        if (viewFilters) {
          if (viewFilters.entityType) {
            conditions.push(eq(ledgerEa.entityType, viewFilters.entityType));
          }
          if (viewFilters.memo) {
            conditions.push(ilike(ledger.memo, `%${escapeLike(viewFilters.memo)}%`));
          }
          if (viewFilters.amountMin !== undefined) {
            conditions.push(gte(ledger.amount, viewFilters.amountMin));
          }
          if (viewFilters.amountMax !== undefined) {
            conditions.push(lte(ledger.amount, viewFilters.amountMax));
          }
          if (viewFilters.dateFrom) {
            conditions.push(gte(ledger.date, viewFilters.dateFrom));
          }
          if (viewFilters.dateTo) {
            conditions.push(lte(ledger.date, viewFilters.dateTo));
          }
          if (viewFilters.entityName) {
            // Mirrors the displayed entityName resolution: employer name →
            // trust provider name → worker contact name → "Worker #<sirius>"
            // → "<type> <id-prefix>".
            const pattern = `%${escapeLike(viewFilters.entityName)}%`;
            conditions.push(sqlRaw`COALESCE(
              ${employers.name},
              ${trustProviders.name},
              NULLIF(TRIM(COALESCE(${contacts.given}, '') || ' ' || COALESCE(${contacts.family}, '')), ''),
              CASE WHEN ${workers.siriusId} IS NOT NULL THEN 'Worker #' || ${workers.siriusId}::text END,
              ${ledgerEa.entityType} || ' ' || left(${ledgerEa.entityId}, 8)
            ) ILIKE ${pattern}`);
          }
        }
        const whereClause = and(...conditions);

        let total = -1;
        if (!opts?.skipCount) {
          let countQuery = client
            .select({ count: count() })
            .from(ledger)
            .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
            .$dynamic();
          if (needsEntityJoins) {
            countQuery = countQuery
              .leftJoin(employers, and(eq(ledgerEa.entityType, 'employer'), eq(ledgerEa.entityId, employers.id)))
              .leftJoin(trustProviders, and(eq(ledgerEa.entityType, 'trustProvider'), eq(ledgerEa.entityId, trustProviders.id)))
              .leftJoin(workers, and(eq(ledgerEa.entityType, 'worker'), eq(ledgerEa.entityId, workers.id)))
              .leftJoin(contacts, and(eq(ledgerEa.entityType, 'worker'), eq(workers.contactId, contacts.id)));
          }
          const [countResult] = await countQuery.where(whereClause);
          total = countResult?.count || 0;
        }

        const results = await client
          .select({
            entry: ledger,
            ea: ledgerEa,
            account: ledgerAccounts,
            employer: employers,
            trustProvider: trustProviders,
            workerSiriusId: workers.siriusId,
            workerContact: contacts,
            payment: ledgerPayments,
            paymentType: optionsLedgerPaymentType,
            refEmployer: refEmployers,
            refTrustProvider: refTrustProviders,
            refWorkerSiriusId: refWorkers.siriusId,
            refWorkerContact: refContacts,
          })
          .from(ledger)
          .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
          .innerJoin(ledgerAccounts, eq(ledgerEa.accountId, ledgerAccounts.id))
          .leftJoin(employers, and(eq(ledgerEa.entityType, 'employer'), eq(ledgerEa.entityId, employers.id)))
          .leftJoin(trustProviders, and(eq(ledgerEa.entityType, 'trustProvider'), eq(ledgerEa.entityId, trustProviders.id)))
          .leftJoin(workers, and(eq(ledgerEa.entityType, 'worker'), eq(ledgerEa.entityId, workers.id)))
          .leftJoin(contacts, and(eq(ledgerEa.entityType, 'worker'), eq(workers.contactId, contacts.id)))
          .leftJoin(ledgerPayments, and(eq(ledger.referenceType, 'payment'), eq(ledger.referenceId, ledgerPayments.id)))
          .leftJoin(optionsLedgerPaymentType, eq(ledgerPayments.paymentType, optionsLedgerPaymentType.id))
          .leftJoin(refEmployers, and(eq(ledger.referenceType, 'employer'), eq(ledger.referenceId, refEmployers.id)))
          .leftJoin(refTrustProviders, and(eq(ledger.referenceType, 'trustProvider'), eq(ledger.referenceId, refTrustProviders.id)))
          .leftJoin(refWorkers, and(eq(ledger.referenceType, 'worker'), eq(ledger.referenceId, refWorkers.id)))
          .leftJoin(refContacts, and(eq(ledger.referenceType, 'worker'), eq(refWorkers.contactId, refContacts.id)))
          .where(whereClause)
          .orderBy(desc(ledger.date), desc(ledger.id))
          .limit(limit)
          .offset(offset);

        const data = results.map(row => {
          let entityName: string | null = null;
          const entityType = row.ea.entityType;
          const entityId = row.ea.entityId;

          if (entityType === 'employer' && row.employer) {
            entityName = row.employer.name;
          } else if (entityType === 'trustProvider' && row.trustProvider) {
            entityName = row.trustProvider.name;
          } else if (entityType === 'worker') {
            if (row.workerContact) {
              entityName = `${row.workerContact.given} ${row.workerContact.family}`;
            } else if (row.workerSiriusId) {
              entityName = `Worker #${row.workerSiriusId}`;
            }
          } else {
            entityName = `${entityType} ${entityId.substring(0, 8)}`;
          }

          let referenceName: string | null = null;
          if (row.entry.referenceType === 'payment' && row.payment) {
            const paymentTypeName = row.paymentType?.name || 'Payment';
            const currencyCode = row.paymentType?.currencyCode || 'USD';
            const currency = getCurrency(currencyCode);
            const currencyLabel = currency?.label || currencyCode;
            const formattedAmount = formatAmount(parseFloat(row.payment.amount), currencyCode);
            
            if (row.payment.memo) {
              referenceName = `${currencyLabel} Payment: ${formattedAmount} - ${row.payment.memo}`;
            } else {
              referenceName = `${currencyLabel} Payment: ${formattedAmount}`;
            }
          } else if (row.entry.referenceType === 'employer' && row.refEmployer) {
            referenceName = `Employer: ${row.refEmployer.name}`;
          } else if (row.entry.referenceType === 'trustProvider' && row.refTrustProvider) {
            referenceName = `Trust Provider: ${row.refTrustProvider.name}`;
          } else if (row.entry.referenceType === 'worker') {
            if (row.refWorkerContact) {
              referenceName = `Worker: ${row.refWorkerContact.given} ${row.refWorkerContact.family}`;
            } else if (row.refWorkerSiriusId) {
              referenceName = `Worker #${row.refWorkerSiriusId}`;
            } else if (row.entry.referenceId) {
              referenceName = `Worker (${row.entry.referenceId.substring(0, 8)}...)`;
            } else {
              referenceName = 'Worker';
            }
          } else if (row.entry.referenceType && row.entry.referenceId) {
            const capitalizedType = row.entry.referenceType.charAt(0).toUpperCase() + row.entry.referenceType.slice(1);
            referenceName = `${capitalizedType} (${row.entry.referenceId.substring(0, 8)}...)`;
          }

          return {
            ...row.entry,
            entityType,
            entityId,
            entityName,
            eaAccountId: row.ea.accountId,
            eaAccountName: row.account?.name || null,
            referenceName,
          };
        });

        return { data, total };
      } catch (error) {
        logger.error("Error in getTransactionsPaginated", {
          service: "ledger-storage",
          filter,
          limit,
          offset,
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        });
        throw error;
      }
    },

    async getByAccountIdPaginated(accountId: string, limit: number, offset: number, viewFilters?: TransactionViewFilters): Promise<{ data: LedgerEntryWithDetails[]; total: number }> {
      return this.getTransactionsPaginated({ accountId }, limit, offset, viewFilters);
    },

    async getTransactionEntityTypes(filter: TransactionFilter): Promise<string[]> {
      const client = getClient();
      if ('accountId' in filter) {
        // All EA entity types under the account — filter options must cover
        // the whole scope, not just the current page.
        const rows = await client
          .selectDistinct({ entityType: ledgerEa.entityType })
          .from(ledgerEa)
          .where(eq(ledgerEa.accountId, filter.accountId));
        return rows.map(r => r.entityType).sort();
      }
      if ('eaId' in filter) {
        const rows = await client
          .select({ entityType: ledgerEa.entityType })
          .from(ledgerEa)
          .where(eq(ledgerEa.id, filter.eaId));
        return rows.map(r => r.entityType);
      }
      const rows = await client
        .selectDistinct({ entityType: ledgerEa.entityType })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .where(and(
          eq(ledger.referenceType, filter.referenceType),
          eq(ledger.referenceId, filter.referenceId)
        ));
      return rows.map(r => r.entityType).sort();
    },

    async getAccountMonthlySummary(
      accountId: string,
      basis: 'cash' | 'accrual',
      monthKeys: string[],
    ): Promise<Array<{ ym: string; charges: string; payments: string }>> {
      if (monthKeys.length === 0) return [];
      const client = getClient();

      const sorted = [...monthKeys].sort();
      const firstMonth = sorted[0];
      const lastMonth = sorted[sorted.length - 1];
      // YYYY-MM month key (not a full Ymd) — shared Ymd helpers don't apply.
      const [ly, lm] = lastMonth.split('-').map(Number);
      const nextYm = lm === 12
        ? `${ly + 1}-01`
        : `${ly}-${String(lm + 1).padStart(2, '0')}`;
      const startStr = `${firstMonth}-01`;
      const endExclusiveStr = `${nextYm}-01`;

      const bucketExpr = basis === 'cash'
        ? sqlRaw<string>`to_char(${ledger.date}, 'YYYY-MM')`
        : sqlRaw<string>`to_char(${ledger.statementYmd}, 'YYYY-MM')`;
      // referenceType-first: migrated (s1-import) allocations reference a
      // payment without the payment-simple-allocation charge plugin.
      const isPaymentExpr = sqlRaw<boolean>`(${ledger.referenceType} = 'payment' OR ${ledger.chargePlugin} = 'payment-simple-allocation')`;
      // A payment-backed positive entry represents a charge, not a receipt or
      // credit applied. Adjustment payment types also stay on the charge side
      // regardless of sign; their invoice classification is more specific.
      const isPaymentCreditExpr = sqlRaw<boolean>`(${isPaymentExpr} AND ${ledger.amount} < 0 AND COALESCE(${optionsLedgerPaymentType.category}, 'financial') <> 'adjustment')`;

      const whereConds = [eq(ledgerEa.accountId, accountId)];
      if (basis === 'cash') {
        whereConds.push(gte(ledger.date, new Date(startStr)));
        whereConds.push(lt(ledger.date, new Date(endExclusiveStr)));
      } else {
        whereConds.push(gte(ledger.statementYmd, startStr));
        whereConds.push(lt(ledger.statementYmd, endExclusiveStr));
      }

      const rows = await client
        .select({
          ym: bucketExpr,
          isPayment: isPaymentCreditExpr,
          total: sum(ledger.amount),
        })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .leftJoin(ledgerPayments, and(
          eq(ledger.referenceType, 'payment'),
          eq(ledger.referenceId, ledgerPayments.id),
        ))
        .leftJoin(optionsLedgerPaymentType, eq(ledgerPayments.paymentType, optionsLedgerPaymentType.id))
        .where(and(...whereConds))
        .groupBy(bucketExpr, isPaymentCreditExpr);

      const map = new Map<string, { charges: string; payments: string }>();
      for (const k of monthKeys) map.set(k, { charges: '0.00', payments: '0.00' });
      for (const r of rows) {
        const entry = map.get(r.ym);
        if (!entry) continue;
        const total = r.total ? String(r.total) : '0.00';
        if (r.isPayment) entry.payments = total;
        else entry.charges = total;
      }
      return monthKeys.map(ym => ({ ym, ...map.get(ym)! }));
    },

    async getAccountMonthDrilldown(
      accountId: string,
      basis: 'cash' | 'accrual',
      ym: string,
      side: 'charges' | 'payments',
    ): Promise<Ledger[]> {
      if (!/^\d{4}-\d{2}$/.test(ym)) return [];
      const client = getClient();

      // YYYY-MM month key (not a full Ymd) — shared Ymd helpers don't apply.
      const [yy, mm] = ym.split('-').map(Number);
      const nextYm = mm === 12
        ? `${yy + 1}-01`
        : `${yy}-${String(mm + 1).padStart(2, '0')}`;
      const startStr = `${ym}-01`;
      const endExclusiveStr = `${nextYm}-01`;

      const isPaymentExpr = sqlRaw<boolean>`(${ledger.referenceType} = 'payment' OR ${ledger.chargePlugin} = 'payment-simple-allocation')`;
      const isPaymentCreditExpr = sqlRaw<boolean>`(${isPaymentExpr} AND ${ledger.amount} < 0 AND COALESCE(${optionsLedgerPaymentType.category}, 'financial') <> 'adjustment')`;
      const sideCond = side === 'payments'
        ? isPaymentCreditExpr
        : sqlRaw<boolean>`NOT ${isPaymentCreditExpr}`;

      const whereConds = [eq(ledgerEa.accountId, accountId), sideCond];
      if (basis === 'cash') {
        whereConds.push(gte(ledger.date, new Date(startStr)));
        whereConds.push(lt(ledger.date, new Date(endExclusiveStr)));
      } else {
        whereConds.push(gte(ledger.statementYmd, startStr));
        whereConds.push(lt(ledger.statementYmd, endExclusiveStr));
      }

      const rows = await client
        .select({ entry: ledger })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .leftJoin(ledgerPayments, and(
          eq(ledger.referenceType, 'payment'),
          eq(ledger.referenceId, ledgerPayments.id),
        ))
        .leftJoin(optionsLedgerPaymentType, eq(ledgerPayments.paymentType, optionsLedgerPaymentType.id))
        .where(and(...whereConds))
        .orderBy(desc(ledger.date), desc(ledger.id))
        .limit(1000);
      return rows.map(r => r.entry);
    },

    async getRawByAccountId(accountId: string): Promise<RawLedgerEntryWithEntity[]> {
      const client = getClient();
      const rows = await client
        .select({
          entry: ledger,
          entityType: ledgerEa.entityType,
          entityId: ledgerEa.entityId,
        })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .where(eq(ledgerEa.accountId, accountId))
        .orderBy(desc(ledger.date));
      return rows.map(row => ({
        ...row.entry,
        entityType: row.entityType,
        entityId: row.entityId,
      }));
    },

    async create(insertEntry: InsertLedger): Promise<Ledger> {
      validate.validateOrThrow(insertEntry);
      const resolvedDate: Date = insertEntry.date instanceof Date
        ? insertEntry.date
        : insertEntry.date
          ? new Date(insertEntry.date)
          : new Date();
      const statementYmd = insertEntry.statementYmd ?? dateToYmd(resolvedDate);
      if (!isValidYmd(statementYmd)) {
        throw new Error("statementYmd must be in YYYY-MM-DD format");
      }
      const client = getClient();
      logger.debug("Creating ledger entry", {
        service: "ledger-storage",
        insertEntry,
      });
      try {
        const values: typeof ledger.$inferInsert = {
          ...insertEntry,
          date: resolvedDate,
          statementYmd,
        };
        const [entry] = await client.insert(ledger)
          .values(values)
          .returning();
        logger.debug("Created ledger entry successfully", {
          service: "ledger-storage",
          entryId: entry.id,
        });
        await emitLedgerEntryEvents(
          [{ id: entry.id, eaId: entry.eaId, statementYmd: entry.statementYmd }],
          "created",
        );
        return entry;
      } catch (error) {
        logger.error("Failed to insert ledger entry", {
          service: "ledger-storage",
          insertEntry,
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        });
        throw error;
      }
    },

    async bulkCreate(entries: InsertLedger[]): Promise<Ledger[]> {
      if (entries.length === 0) return [];
      const now = new Date();
      const values: Array<typeof ledger.$inferInsert> = entries.map((e) => {
        const resolvedDate =
          e.date instanceof Date ? e.date : e.date ? new Date(e.date) : now;
        const statementYmd = e.statementYmd ?? dateToYmd(resolvedDate);
        return { ...e, date: resolvedDate, statementYmd };
      });
      const client = getClient();
      const keys = values
        .map((value) => value.chargePluginKey)
        .filter((key): key is string => Boolean(key));
      const beforeRows = keys.length > 0
        ? await client
            .select({
              id: ledger.id,
              chargePlugin: ledger.chargePlugin,
              chargePluginKey: ledger.chargePluginKey,
              eaId: ledger.eaId,
              statementYmd: ledger.statementYmd,
            })
            .from(ledger)
            .where(inArray(ledger.chargePluginKey, keys))
        : [];
      const beforeByKey = new Map(
        beforeRows.map((row) => [
          `${row.chargePlugin}::${row.chargePluginKey}`,
          row,
        ]),
      );
      const inserted = await client
        .insert(ledger)
        .values(values)
        .onConflictDoUpdate({
          target: [ledger.chargePlugin, ledger.chargePluginKey],
          set: {
            amount: sqlRaw`excluded.amount`,
            chargePluginConfigId: sqlRaw`excluded.charge_plugin_config_id`,
            eaId: sqlRaw`excluded.ea_id`,
            memo: sqlRaw`excluded.memo`,
            data: sqlRaw`excluded.data`,
            date: sqlRaw`excluded.date`,
            referenceType: sqlRaw`excluded.reference_type`,
            referenceId: sqlRaw`excluded.reference_id`,
            statementYmd: sqlRaw`excluded.statement_ymd`,
          },
        })
        .returning();
      if (inserted.length > 0) {
        const created: Array<{ id: string; eaId: string; statementYmd: string | null }> = [];
        const updated: Array<{ id: string; eaId: string; statementYmd: string | null }> = [];
        for (const entry of inserted) {
          const before = beforeByKey.get(
            `${entry.chargePlugin}::${entry.chargePluginKey}`,
          );
          if (!before) {
            created.push(entry);
            continue;
          }
          updated.push(entry);
          if (
            before.eaId !== entry.eaId ||
            before.statementYmd !== entry.statementYmd
          ) {
            updated.push(before);
          }
        }
        await emitLedgerEntryEvents(created, "created");
        await emitLedgerEntryEvents(updated, "updated");
      }
      return inserted;
    },

    async update(id: string, entryUpdate: Partial<InsertLedger>): Promise<Ledger | undefined> {
      validate.validateOrThrow(id);
      const { date, ...rest } = entryUpdate;
      const safeUpdate: Partial<typeof ledger.$inferInsert> = { ...rest };
      if (date !== undefined) {
        safeUpdate.date = date === null
          ? null
          : date instanceof Date
            ? date
            : new Date(date);
      }
      const client = getClient();
      // Read the pre-update row so a statement-month move emits BOTH the old
      // and the new month (listeners rescan every affected period).
      const [before] = await client.select({
        id: ledger.id,
        eaId: ledger.eaId,
        statementYmd: ledger.statementYmd,
      }).from(ledger).where(eq(ledger.id, id));
      const [entry] = await client.update(ledger)
        .set(safeUpdate)
        .where(eq(ledger.id, id))
        .returning();
      if (entry) {
        const rows = [{ id: entry.id, eaId: entry.eaId, statementYmd: entry.statementYmd }];
        if (
          before &&
          (before.eaId !== entry.eaId || before.statementYmd !== entry.statementYmd)
        ) {
          rows.push(before);
        }
        await emitLedgerEntryEvents(rows, "updated");
      }
      return entry || undefined;
    },

    async delete(id: string): Promise<boolean> {
      // Synthetic ids (created by the collector for pending entries) start with
      // "pending::". Cancel the queued transaction instead of touching the DB.
      if (id.startsWith('pending::')) {
        const { requestContext: rc } = await import("../middleware/request-context");
        const cancelled = rc.getStore()?.chargeTransactionSink?.cancelBySyntheticId(id) ?? false;
        return cancelled;
      }
      const client = getClient();
      const deleted = await client.delete(ledger)
        .where(eq(ledger.id, id))
        .returning({ id: ledger.id, eaId: ledger.eaId, statementYmd: ledger.statementYmd });
      await emitLedgerEntryEvents(deleted, "deleted");
      return deleted.length > 0;
    },

    async deleteByReference(referenceType: string, referenceId: string): Promise<number> {
      const client = getClient();
      const deleted = await client.delete(ledger)
        .where(and(
          eq(ledger.referenceType, referenceType),
          eq(ledger.referenceId, referenceId)
        ))
        .returning({ id: ledger.id, eaId: ledger.eaId, statementYmd: ledger.statementYmd });
      await emitLedgerEntryEvents(deleted, "deleted");
      return deleted.length;
    },

    async getByChargePluginKey(chargePlugin: string, chargePluginKey: string): Promise<Ledger | undefined> {
      // When a charge-batch collector is active, check pending transactions
      // first. A pending entry is returned as a synthetic Ledger record so the
      // plugin's delete-path logic (which relies on finding an existing entry
      // here) can cancel the pending create rather than leaving it orphaned.
      const { requestContext: rc } = await import("../middleware/request-context");
      const pending = rc.getStore()?.chargeTransactionSink?.getPendingAsEntry(chargePlugin, chargePluginKey);
      if (pending) return pending as unknown as Ledger;

      const client = getClient();
      const [entry] = await client.select()
        .from(ledger)
        .where(and(
          eq(ledger.chargePlugin, chargePlugin),
          eq(ledger.chargePluginKey, chargePluginKey)
        ))
        .limit(1);
      return entry || undefined;
    },

    async getByReferenceAndConfig(referenceId: string, chargePluginConfigId: string): Promise<Ledger[]> {
      // Merge DB results with any pending synthetic entries from the collector
      // so that when the plugin's delete loop calls this method it finds entries
      // that were queued but not yet written to the DB.
      const { requestContext: rc } = await import("../middleware/request-context");
      const pendingEntries = rc.getStore()?.chargeTransactionSink?.getPendingByReference(
        referenceId,
        chargePluginConfigId,
      ) ?? [];

      const client = getClient();
      const dbEntries = await client.select()
        .from(ledger)
        .where(and(
          eq(ledger.referenceId, referenceId),
          eq(ledger.chargePluginConfigId, chargePluginConfigId)
        ));

      // Merge: DB entries first, then any pending synthetics not already in DB.
      const dbKeys = new Set(dbEntries.map(e => e.chargePluginKey));
      const merged: Ledger[] = [...dbEntries];
      for (const p of pendingEntries) {
        if (!dbKeys.has(p.chargePluginKey)) {
          merged.push(p as unknown as Ledger);
        }
      }
      return merged;
    },

    async getByReferencesAndConfig(referenceIds: string[], chargePluginConfigId: string): Promise<Ledger[]> {
      const uniqueReferenceIds = Array.from(new Set(referenceIds));
      if (uniqueReferenceIds.length === 0) return [];

      const client = getClient();
      const dbEntries: Ledger[] = [];
      // Keep well below PostgreSQL's bind-parameter ceiling. This remains a
      // bounded bulk query per chunk rather than degrading to one query per
      // reference/worker.
      const referenceChunkSize = 5_000;
      for (let start = 0; start < uniqueReferenceIds.length; start += referenceChunkSize) {
        const chunk = uniqueReferenceIds.slice(start, start + referenceChunkSize);
        dbEntries.push(...await client.select()
          .from(ledger)
          .where(and(
            inArray(ledger.referenceId, chunk),
            eq(ledger.chargePluginConfigId, chargePluginConfigId),
          )));
      }

      // Match the collector-aware semantics of the single-reference loader
      // without issuing a database query per reference.
      const { requestContext: rc } = await import("../middleware/request-context");
      const sink = rc.getStore()?.chargeTransactionSink;
      if (!sink) return dbEntries;

      const dbKeys = new Set(dbEntries.map((entry) => entry.chargePluginKey));
      const pendingEntries: Ledger[] = [];
      for (const referenceId of uniqueReferenceIds) {
        for (const pending of sink.getPendingByReference(referenceId, chargePluginConfigId)) {
          if (!dbKeys.has(pending.chargePluginKey)) {
            pendingEntries.push(pending as unknown as Ledger);
          }
        }
      }

      // Grouping below restores DB-then-pending order for each reference.
      const mergedByReference = new Map<string, Ledger[]>(
        uniqueReferenceIds.map((referenceId) => [referenceId, []]),
      );
      for (const entry of [...dbEntries, ...pendingEntries]) {
        if (entry.referenceId) mergedByReference.get(entry.referenceId)?.push(entry);
      }
      return uniqueReferenceIds.flatMap(
        (referenceId) => mergedByReference.get(referenceId) ?? [],
      );
    },

    async listByChargePluginAndConfig(
      chargePlugin: string,
      chargePluginConfigId: string,
    ): Promise<Ledger[]> {
      const client = getClient();
      return client
        .select()
        .from(ledger)
        .where(
          and(
            eq(ledger.chargePlugin, chargePlugin),
            eq(ledger.chargePluginConfigId, chargePluginConfigId),
          ),
        )
        .orderBy(asc(ledger.id));
    },

    async listReferenceIdsByConfigAndType(chargePluginConfigId: string, referenceType: string): Promise<string[]> {
      const client = getClient();
      const rows = await client
        .selectDistinct({ referenceId: ledger.referenceId })
        .from(ledger)
        .where(and(
          eq(ledger.chargePluginConfigId, chargePluginConfigId),
          eq(ledger.referenceType, referenceType)
        ));
      return rows
        .map((r) => r.referenceId)
        .filter((id): id is string => !!id);
    },

    async getByFilter(filter: LedgerEntryFilter): Promise<Ledger[]> {
      const client = getClient();
      const conditions: any[] = [];

      if (filter.chargePlugins && filter.chargePlugins.length > 0) {
        conditions.push(inArray(ledger.chargePlugin, filter.chargePlugins));
      }

      if (filter.dateFrom) {
        conditions.push(sqlRaw`${ledger.date} >= ${filter.dateFrom}`);
      }

      if (filter.dateTo) {
        conditions.push(sqlRaw`${ledger.date} <= ${filter.dateTo}`);
      }

      const query = client.select().from(ledger);
      
      if (conditions.length > 0) {
        return await query.where(and(...conditions)).orderBy(desc(ledger.date));
      }

      return await query.orderBy(desc(ledger.date));
    },

    async deleteByChargePluginKey(chargePlugin: string, chargePluginKey: string): Promise<boolean> {
      const client = getClient();
      const deleted = await client.delete(ledger)
        .where(and(
          eq(ledger.chargePlugin, chargePlugin),
          eq(ledger.chargePluginKey, chargePluginKey)
        ))
        .returning({ id: ledger.id, eaId: ledger.eaId, statementYmd: ledger.statementYmd });
      await emitLedgerEntryEvents(deleted, "deleted");
      return deleted.length > 0;
    },

    async deleteOrphansByChargePluginAndKnownKeys(
      chargePlugin: string,
      accountId: string,
      knownKeys: Set<string>,
    ): Promise<number> {
      const client = getClient();
      const eaRows = await client
        .select({ id: ledgerEa.id })
        .from(ledgerEa)
        .where(eq(ledgerEa.accountId, accountId));
      const eaIds = eaRows.map(r => r.id);
      if (eaIds.length === 0) return 0;

      const conditions = [
        eq(ledger.chargePlugin, chargePlugin),
        inArray(ledger.eaId, eaIds),
      ];
      if (knownKeys.size > 0) {
        conditions.push(notInArray(ledger.chargePluginKey, Array.from(knownKeys)));
      }
      const deleted = await client.delete(ledger).where(and(...conditions))
        .returning({ id: ledger.id, eaId: ledger.eaId, statementYmd: ledger.statementYmd });
      await emitLedgerEntryEvents(deleted, "deleted");
      return deleted.length;
    },

    async findByAccountEntityDatePlugin(accountId: string, entityId: string, date: Date, chargePluginId: string, chargePluginConfigId?: string, amount?: string): Promise<Ledger | undefined> {
      const client = getClient();
      const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
      const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
      const conditions = [
        eq(ledgerEa.accountId, accountId),
        eq(ledgerEa.entityId, entityId),
        eq(ledger.chargePlugin, chargePluginId),
        gte(ledger.date, dayStart),
        lte(ledger.date, dayEnd),
      ];
      if (chargePluginConfigId) {
        conditions.push(eq(ledger.chargePluginConfigId, chargePluginConfigId));
      }
      if (amount) {
        conditions.push(eq(ledger.amount, amount));
      }
      const [entry] = await client.select({ entry: ledger })
        .from(ledger)
        .innerJoin(ledgerEa, eq(ledger.eaId, ledgerEa.id))
        .where(and(...conditions))
        .limit(1);
      return entry?.entry || undefined;
    }
  };
}

// Cents-based arithmetic helpers for precise decimal calculations
function toCents(amount: string): bigint {
  const num = parseFloat(amount);
  return BigInt(Math.round(num * 100));
}

function fromCents(cents: bigint): string {
  const dollars = Number(cents) / 100;
  return dollars.toFixed(2);
}

type PaymentInfo = { category: string };

interface SectionSubtotals {
  chargesCents: bigint;
  adjustmentsCents: bigint;
  paymentsReceivedCents: bigint;
  paymentsAppliedCents: bigint;
}

export function classifyEntriesForPeriod(
  monthEntryIds: Set<string>,
  allEntries: { id: string; amount: string; date: Date | null; statementYmd: string | null; referenceType: string | null; referenceId: string | null }[],
  paymentInfoMap: Map<string, PaymentInfo>,
  month: number,
  year: number,
): SectionSubtotals {
  let chargesCents = BigInt(0);
  let adjustmentsCents = BigInt(0);
  let paymentsReceivedCents = BigInt(0);
  let paymentsAppliedCents = BigInt(0);

  for (const entry of allEntries) {
    if (!monthEntryIds.has(entry.id)) continue;

    if (entry.referenceType === 'payment' && entry.referenceId) {
      const payInfo = paymentInfoMap.get(entry.referenceId);
      const amountCents = toCents(entry.amount);
      if (payInfo?.category !== 'adjustment' && amountCents > 0) {
        // Positive payment-backed ledger entries are charges, not payments.
        chargesCents += amountCents;
      } else if (payInfo?.category !== 'adjustment' && amountCents < 0) {
        const stmtYmd = entry.statementYmd;
        const stmtDate = stmtYmd && isValidYmd(stmtYmd) ? ymdToDateForPicker(stmtYmd) : null;
        const entryInPeriod = stmtDate &&
          stmtDate.getMonth() + 1 === month &&
          stmtDate.getFullYear() === year;
        if (entryInPeriod) paymentsReceivedCents += amountCents;
      }
    } else {
      const amt = parseFloat(entry.amount);
      if (amt > 0) {
        chargesCents += toCents(entry.amount);
      } else if (amt < 0) {
        // Negative non-payment entries (e.g. migrated credits without a
        // resolvable payment reference) surface as adjustments instead of
        // silently dropping out of every bucket.
        adjustmentsCents += toCents(entry.amount);
      }
    }
  }

  const sectionedIds = new Set<string>();
  for (const entry of allEntries) {
    if (entry.referenceType === 'payment' && entry.referenceId) {
      const payInfo = paymentInfoMap.get(entry.referenceId);
      if (!payInfo) continue;

      const stmtYmd = entry.statementYmd;
      const stmtDate = stmtYmd && isValidYmd(stmtYmd) ? ymdToDateForPicker(stmtYmd) : null;
      const stmtMonth = stmtDate ? stmtDate.getMonth() + 1 : null;
      const stmtYear = stmtDate ? stmtDate.getFullYear() : null;

      const amountCents = toCents(entry.amount);
      if (payInfo.category === 'adjustment' &&
          stmtMonth === month && stmtYear === year) {
        if (!sectionedIds.has(entry.id)) {
          sectionedIds.add(entry.id);
          adjustmentsCents += amountCents;
        }
      } else if (payInfo.category !== 'adjustment' &&
          amountCents < 0 && stmtMonth === month && stmtYear === year) {
        if (!sectionedIds.has(entry.id)) {
          sectionedIds.add(entry.id);
          paymentsAppliedCents += amountCents;
        }
      }
    }
  }

  return { chargesCents, adjustmentsCents, paymentsReceivedCents, paymentsAppliedCents };
}

type SimpleLedgerEntry = { id: string; amount: string; date: Date | null; statementYmd: string | null };
type ExtendedSimpleLedgerEntry = SimpleLedgerEntry & { referenceType: string | null; referenceId: string | null };
interface InvoiceBucket {
  month: number;
  year: number;
  entries: SimpleLedgerEntry[];
  incomingBalanceCents: bigint;
}

function buildInvoicesForEa(entries: SimpleLedgerEntry[]): Map<string, InvoiceBucket> {
  const invoiceMap = new Map<string, InvoiceBucket>();
  
  const sortedEntries = [...entries].sort((a, b) => {
    const aYmd = a.statementYmd || (a.date ? dateToYmd(new Date(a.date)) : null);
    const bYmd = b.statementYmd || (b.date ? dateToYmd(new Date(b.date)) : null);
    if (!aYmd && !bYmd) return a.id.localeCompare(b.id);
    if (!aYmd) return 1;
    if (!bYmd) return -1;
    const dateCompare = aYmd.localeCompare(bYmd);
    if (dateCompare !== 0) return dateCompare;
    return a.id.localeCompare(b.id);
  });

  let runningBalanceCents = BigInt(0);

  for (const entry of sortedEntries) {
    const ymd = entry.statementYmd || (entry.date ? dateToYmd(new Date(entry.date)) : null);
    if (!ymd || !isValidYmd(ymd)) continue;

    const d = ymdToDateForPicker(ymd);
    const month = d.getMonth() + 1;
    const year = d.getFullYear();
    const key = `${year}-${month}`;

    if (!invoiceMap.has(key)) {
      invoiceMap.set(key, {
        month,
        year,
        entries: [],
        incomingBalanceCents: runningBalanceCents
      });
    }

    const bucket = invoiceMap.get(key)!;
    bucket.entries.push(entry);

    runningBalanceCents += toCents(entry.amount);
  }

  return invoiceMap;
}

// Resolves a short, human-recognizable key for the entity behind a ledger EA.
// Employers and workers have a unique numeric Sirius ID; trust providers (and
// any other entity type) have none, so we fall back to a short, stable segment
// of their record ID.
async function resolveEntityKey(entityType: string, entityId: string): Promise<string> {
  const client = getClient();
  if (entityType === "employer") {
    const rows = await client.select({ siriusId: employers.siriusId })
      .from(employers).where(eq(employers.id, entityId)).limit(1);
    if (rows[0]?.siriusId != null) return String(rows[0].siriusId);
  } else if (entityType === "worker") {
    const rows = await client.select({ siriusId: workers.siriusId })
      .from(workers).where(eq(workers.id, entityId)).limit(1);
    if (rows[0]?.siriusId != null) return String(rows[0].siriusId);
  }
  // Trust providers (and any other type) have no numeric Sirius ID. Use the
  // full record ID, compacted, so the key stays unique to that entity.
  return entityId.replace(/-/g, "").toUpperCase();
}

// Deterministic, stable, and unique invoice number for a virtual (computed)
// invoice. An invoice is uniquely identified by its entity + account + statement
// period. The entity key (Sirius ID) is unique per entity, account names are
// distinct within the system, and the period is unique within an EA, so the
// combination is unique while staying short and human-readable. The same inputs
// always produce the same number. Format: <entityKey>-<ACCOUNTNAME>-<YYYYMM>.
// The account name is not truncated, so distinct account names cannot collide.
function buildInvoiceNumber(entityKey: string, accountName: string, year: number, month: number): string {
  const period = `${year}${String(month).padStart(2, "0")}`;
  const acct = accountName.toUpperCase().replace(/[^A-Z0-9]+/g, "") || "ACCT";
  return `${entityKey}-${acct}-${period}`;
}

function createLedgerInvoiceStorage(): LedgerInvoiceStorage {
  return {
    async listForEa(eaId: string): Promise<InvoiceSummary[]> {
      const client = getClient();
      const entries = await client.select({
        id: ledger.id,
        amount: ledger.amount,
        date: ledger.date,
        statementYmd: ledger.statementYmd,
        referenceType: ledger.referenceType,
        referenceId: ledger.referenceId,
      })
      .from(ledger)
      .where(eq(ledger.eaId, eaId))
      .orderBy(asc(ledger.date));

      if (entries.length === 0) {
        return [];
      }

      const eaRows = await client.select({
        entityType: ledgerEa.entityType,
        entityId: ledgerEa.entityId,
        accountId: ledgerEa.accountId,
      }).from(ledgerEa).where(eq(ledgerEa.id, eaId)).limit(1);
      const eaRow = eaRows[0];
      const acctRows = eaRow
        ? await client.select({ name: ledgerAccounts.name })
            .from(ledgerAccounts).where(eq(ledgerAccounts.id, eaRow.accountId)).limit(1)
        : [];
      const accountName = acctRows[0]?.name ?? "";
      const entityKey = eaRow
        ? await resolveEntityKey(eaRow.entityType, eaRow.entityId)
        : eaId.replace(/-/g, "").toUpperCase();

      const invoiceMap = buildInvoicesForEa(entries);

      const allPaymentIds = [...new Set(
        entries
          .filter(e => e.referenceType === 'payment' && e.referenceId)
          .map(e => e.referenceId!)
      )];

      const paymentInfoMap = new Map<string, PaymentInfo>();
      if (allPaymentIds.length > 0) {
        const paymentRows = await client
          .select({
            paymentId: ledgerPayments.id,
            category: optionsLedgerPaymentType.category,
          })
          .from(ledgerPayments)
          .innerJoin(optionsLedgerPaymentType, eq(ledgerPayments.paymentType, optionsLedgerPaymentType.id))
          .where(inArray(ledgerPayments.id, allPaymentIds));

        for (const row of paymentRows) {
          paymentInfoMap.set(row.paymentId, {
            category: row.category ?? 'financial',
          });
        }
      }

      const summaries: InvoiceSummary[] = [];
      for (const bucket of Array.from(invoiceMap.values())) {
        const invoiceBalanceCents = bucket.entries.reduce(
          (sum: bigint, e: SimpleLedgerEntry) => sum + toCents(e.amount),
          BigInt(0)
        );
        const outgoingBalanceCents = bucket.incomingBalanceCents + invoiceBalanceCents;

        const monthEntryIds = new Set(bucket.entries.map(e => e.id));
        const sectionTotals = classifyEntriesForPeriod(
          monthEntryIds, entries, paymentInfoMap, bucket.month, bucket.year
        );

        summaries.push({
          invoiceNumber: buildInvoiceNumber(entityKey, accountName, bucket.year, bucket.month),
          month: bucket.month,
          year: bucket.year,
          totalAmount: fromCents(invoiceBalanceCents),
          entryCount: bucket.entries.length,
          incomingBalance: fromCents(bucket.incomingBalanceCents),
          invoiceBalance: fromCents(invoiceBalanceCents),
          outgoingBalance: fromCents(outgoingBalanceCents),
          chargesSubtotal: fromCents(sectionTotals.chargesCents),
          adjustmentsSubtotal: fromCents(sectionTotals.adjustmentsCents),
          paymentsReceivedSubtotal: fromCents(sectionTotals.paymentsReceivedCents),
          paymentsAppliedSubtotal: fromCents(sectionTotals.paymentsAppliedCents),
        });
      }

      summaries.sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        return b.month - a.month;
      });

      return summaries;
    },

    async getDetails(eaId: string, month: number, year: number): Promise<InvoiceDetails | undefined> {
      const client = getClient();
      const ea = await client.select().from(ledgerEa).where(eq(ledgerEa.id, eaId)).limit(1);
      if (ea.length === 0) {
        return undefined;
      }

      const account = await client.select().from(ledgerAccounts).where(eq(ledgerAccounts.id, ea[0].accountId)).limit(1);
      const accountData = (account.length > 0 && account[0]?.data) 
        ? account[0].data as { invoiceHeader?: string; invoiceFooter?: string } 
        : null;

      const simpleEntries = await client.select({
        id: ledger.id,
        amount: ledger.amount,
        date: ledger.date,
        statementYmd: ledger.statementYmd,
      })
      .from(ledger)
      .where(eq(ledger.eaId, eaId))
      .orderBy(asc(ledger.date));

      if (simpleEntries.length === 0) {
        return undefined;
      }

      const invoiceMap = buildInvoicesForEa(simpleEntries);
      const key = `${year}-${month}`;
      const bucket = invoiceMap.get(key);

      if (!bucket) {
        return undefined;
      }

      const entryStorage = createLedgerEntryStorage();
      const allDetailedEntries = await entryStorage.getTransactions({ eaId });
      
      const entryIds = new Set(bucket.entries.map(e => e.id));
      const monthEntries = allDetailedEntries.filter(entry => entryIds.has(entry.id));

      const allPaymentIds = allDetailedEntries
        .filter(e => e.referenceType === 'payment' && e.referenceId)
        .map(e => e.referenceId!);

      let paymentInfoMap = new Map<string, PaymentInfo>();
      if (allPaymentIds.length > 0) {
        const uniquePaymentIds = [...new Set(allPaymentIds)];
        const paymentRows = await client
          .select({
            paymentId: ledgerPayments.id,
            category: optionsLedgerPaymentType.category,
          })
          .from(ledgerPayments)
          .innerJoin(optionsLedgerPaymentType, eq(ledgerPayments.paymentType, optionsLedgerPaymentType.id))
          .where(inArray(ledgerPayments.id, uniquePaymentIds));

        for (const row of paymentRows) {
          paymentInfoMap.set(row.paymentId, {
            category: row.category ?? 'financial',
          });
        }
      }

      const charges: InvoiceSectionEntry[] = [];
      const adjustments: InvoiceSectionEntry[] = [];
      const paymentsReceived: InvoiceSectionEntry[] = [];
      const paymentsApplied: InvoiceSectionEntry[] = [];

      for (const entry of monthEntries) {
        if (entry.referenceType === 'payment' && entry.referenceId) {
          const payInfo = paymentInfoMap.get(entry.referenceId);
          const stmtYmd = entry.statementYmd;
          const stmtDate = stmtYmd && isValidYmd(stmtYmd) ? ymdToDateForPicker(stmtYmd) : null;
          const sectionEntry: InvoiceSectionEntry = {
            ...entry,
            paymentTypeCategory: payInfo?.category ?? 'financial',
            paymentStatementMonth: stmtDate ? stmtDate.getMonth() + 1 : null,
            paymentStatementYear: stmtDate ? stmtDate.getFullYear() : null,
          };

          const amountCents = toCents(entry.amount);
          if (payInfo?.category !== 'adjustment' && amountCents > 0) {
            // Positive payment-backed entries are billed charges.
            charges.push(sectionEntry);
          } else if (payInfo?.category !== 'adjustment' && amountCents < 0) {
            const entryInPeriod = stmtDate &&
              stmtDate.getMonth() + 1 === month &&
              stmtDate.getFullYear() === year;
            if (entryInPeriod) paymentsReceived.push(sectionEntry);
          }
        } else {
          const amt = parseFloat(entry.amount);
          if (amt > 0) {
            charges.push({ ...entry, paymentTypeCategory: null, paymentStatementMonth: null, paymentStatementYear: null });
          } else if (amt < 0) {
            adjustments.push({ ...entry, paymentTypeCategory: null, paymentStatementMonth: null, paymentStatementYear: null });
          }
        }
      }

      const sectionedEntryIds = new Set<string>();
      for (const entry of allDetailedEntries) {
        if (entry.referenceType === 'payment' && entry.referenceId) {
          const payInfo = paymentInfoMap.get(entry.referenceId);
          if (!payInfo) continue;

          const stmtYmd = entry.statementYmd;
          const stmtDate = stmtYmd && isValidYmd(stmtYmd) ? ymdToDateForPicker(stmtYmd) : null;
          const stmtMonth = stmtDate ? stmtDate.getMonth() + 1 : null;
          const stmtYear = stmtDate ? stmtDate.getFullYear() : null;

          if (payInfo.category === 'adjustment' &&
              stmtMonth === month && stmtYear === year) {
            if (!sectionedEntryIds.has(entry.id)) {
              sectionedEntryIds.add(entry.id);
              adjustments.push({
                ...entry,
                paymentTypeCategory: payInfo.category,
                paymentStatementMonth: stmtMonth,
                paymentStatementYear: stmtYear,
              });
            }
          } else if (payInfo.category !== 'adjustment' &&
              toCents(entry.amount) < 0 &&
              stmtMonth === month && stmtYear === year) {
            if (!sectionedEntryIds.has(entry.id)) {
              sectionedEntryIds.add(entry.id);
              paymentsApplied.push({
                ...entry,
                paymentTypeCategory: payInfo.category,
                paymentStatementMonth: stmtMonth,
                paymentStatementYear: stmtYear,
              });
            }
          }
        }
      }

      const calcSubtotal = (entries: InvoiceSectionEntry[]) =>
        fromCents(entries.reduce((sum, e) => sum + toCents(e.amount), BigInt(0)));

      const invoiceBalanceCents = bucket.entries.reduce(
        (sum, e) => sum + toCents(e.amount),
        BigInt(0)
      );
      const outgoingBalanceCents = bucket.incomingBalanceCents + invoiceBalanceCents;

      const detailEntityKey = await resolveEntityKey(ea[0].entityType, ea[0].entityId);
      const detailAccountName = account[0]?.name ?? "";

      return {
        invoiceNumber: buildInvoiceNumber(detailEntityKey, detailAccountName, bucket.year, bucket.month),
        month: bucket.month,
        year: bucket.year,
        totalAmount: fromCents(invoiceBalanceCents),
        entryCount: bucket.entries.length,
        incomingBalance: fromCents(bucket.incomingBalanceCents),
        invoiceBalance: fromCents(invoiceBalanceCents),
        outgoingBalance: fromCents(outgoingBalanceCents),
        chargesSubtotal: calcSubtotal(charges),
        adjustmentsSubtotal: calcSubtotal(adjustments),
        paymentsReceivedSubtotal: calcSubtotal(paymentsReceived),
        paymentsAppliedSubtotal: calcSubtotal(paymentsApplied),
        entries: monthEntries,
        sections: {
          charges: { entries: charges, subtotal: calcSubtotal(charges) },
          adjustments: { entries: adjustments, subtotal: calcSubtotal(adjustments) },
          paymentsReceived: { entries: paymentsReceived, subtotal: calcSubtotal(paymentsReceived) },
          paymentsApplied: { entries: paymentsApplied, subtotal: calcSubtotal(paymentsApplied) },
        },
        invoiceHeader: accountData?.invoiceHeader ?? null,
        invoiceFooter: accountData?.invoiceFooter ?? null,
      };
    }
  };
}

export function createLedgerPaymentBatchStorage(): LedgerPaymentBatchStorage {
  return {
    async getAll(): Promise<LedgerPaymentBatch[]> {
      const client = getClient();
      return await client.select().from(ledgerPaymentBatches).orderBy(desc(ledgerPaymentBatches.name));
    },

    async getByAccountId(accountId: string): Promise<LedgerPaymentBatch[]> {
      const client = getClient();
      return await client.select().from(ledgerPaymentBatches)
        .where(eq(ledgerPaymentBatches.accountId, accountId))
        .orderBy(desc(ledgerPaymentBatches.name));
    },

    async get(id: string): Promise<LedgerPaymentBatch | undefined> {
      const client = getClient();
      const [batch] = await client.select().from(ledgerPaymentBatches).where(eq(ledgerPaymentBatches.id, id));
      return batch || undefined;
    },

    async create(insertBatch: InsertLedgerPaymentBatch): Promise<LedgerPaymentBatch> {
      validate.validateOrThrow(insertBatch);
      const client = getClient();
      const [batch] = await client.insert(ledgerPaymentBatches).values(insertBatch).returning();
      return batch;
    },

    async update(id: string, batchUpdate: Partial<InsertLedgerPaymentBatch>): Promise<LedgerPaymentBatch | undefined> {
      const client = getClient();
      const [batch] = await client.update(ledgerPaymentBatches)
        .set(batchUpdate)
        .where(eq(ledgerPaymentBatches.id, id))
        .returning();
      return batch || undefined;
    },

    async delete(id: string): Promise<boolean> {
      const client = getClient();
      const result = await client.delete(ledgerPaymentBatches).where(eq(ledgerPaymentBatches.id, id));
      const deleted = result.rowCount ? result.rowCount > 0 : false;
      if (deleted) {
        onAfterCommit(() => {
          void eventBus.emit(EventType.LEDGER_PAYMENT_BATCH_DELETE_AFTER, { batchId: id });
        });
      }
      return deleted;
    },
  };
}

export function createLedgerPaymentBatchAssignmentStorage(): LedgerPaymentBatchAssignmentStorage {
  return {
    async getSummaryByBatchId(batchId: string): Promise<{ paymentsCount: number; paymentsTotal: string }> {
      const client = getClient();
      const rows = await client
        .select({
          paymentId: ledgerPaymentBatchAssignments.paymentId,
          amount: ledgerPayments.amount,
          status: ledgerPayments.status,
        })
        .from(ledgerPaymentBatchAssignments)
        .innerJoin(ledgerPayments, eq(ledgerPaymentBatchAssignments.paymentId, ledgerPayments.id))
        .where(eq(ledgerPaymentBatchAssignments.batchId, batchId));

      const paymentsCount = rows.length;
      const paymentsTotal = rows.reduce((sum, r) => sum + parseFloat(r.amount || "0"), 0);
      return {
        paymentsCount,
        paymentsTotal: paymentsTotal.toFixed(2),
      };
    },

    async getPaymentsByBatchId(batchId: string): Promise<LedgerPaymentWithAssignment[]> {
      const client = getClient();
      const rows = await client
        .select({
          payment: ledgerPayments,
          ea: ledgerEa,
          employer: employers,
          createdDate: entityMetadata.createdDate,
          assignmentId: ledgerPaymentBatchAssignments.id,
        })
        .from(ledgerPaymentBatchAssignments)
        .innerJoin(ledgerPayments, eq(ledgerPaymentBatchAssignments.paymentId, ledgerPayments.id))
        .innerJoin(ledgerEa, eq(ledgerPayments.ledgerEaId, ledgerEa.id))
        .leftJoin(entityMetadata, and(
          eq(entityMetadata.contextId, "ledger_payments"),
          eq(entityMetadata.entityId, ledgerPayments.id),
        ))
        .leftJoin(
          employers,
          and(eq(ledgerEa.entityType, "employer"), eq(ledgerEa.entityId, employers.id)),
        )
        .where(eq(ledgerPaymentBatchAssignments.batchId, batchId))
        .orderBy(sqlRaw`${ledgerPayments.dateReceived} DESC NULLS LAST`);

      return rows.map((r) => ({
        ...publicPayment(r.payment),
        createdDate: r.createdDate,
        entityType: r.ea.entityType,
        entityId: r.ea.entityId,
        entityName: r.employer?.name ?? null,
        allocatedEntities: [],
        _assignmentId: r.assignmentId,
      }));
    },

    async getBatchIdsByPaymentId(paymentId: string): Promise<string[]> {
      const client = getClient();
      const rows = await client
        .select({ batchId: ledgerPaymentBatchAssignments.batchId })
        .from(ledgerPaymentBatchAssignments)
        .where(eq(ledgerPaymentBatchAssignments.paymentId, paymentId));
      return rows.map((row) => row.batchId);
    },

    async assignPayment(batchId: string, paymentId: string): Promise<AssignPaymentResult> {
      const client = getClient();
      try {
        const [assignment] = await client
          .insert(ledgerPaymentBatchAssignments)
          .values({ batchId, paymentId })
          .returning();
        return { kind: "created", assignment };
      } catch (insertErr) {
        const code = (insertErr as { code?: string } | null)?.code;
        if (code === "23505") {
          const [existingAssignment] = await client
            .select()
            .from(ledgerPaymentBatchAssignments)
            .where(eq(ledgerPaymentBatchAssignments.paymentId, paymentId));
          if (existingAssignment) {
            return { kind: "conflict", assignment: existingAssignment };
          }
        }
        throw insertErr;
      }
    },

    async unassign(batchId: string, paymentId: string): Promise<boolean> {
      const client = getClient();
      const result = await client
        .delete(ledgerPaymentBatchAssignments)
        .where(
          and(
            eq(ledgerPaymentBatchAssignments.batchId, batchId),
            eq(ledgerPaymentBatchAssignments.paymentId, paymentId),
          ),
        );
      return result.rowCount ? result.rowCount > 0 : false;
    },
  };
}

export function createLedgerStorage(
  accountLoggingConfig?: StorageLoggingConfig<LedgerAccountStorage>,
  eaLoggingConfig?: StorageLoggingConfig<LedgerEaStorage>,
  paymentLoggingConfig?: StorageLoggingConfig<LedgerPaymentStorage>,
  entryLoggingConfig?: StorageLoggingConfig<LedgerEntryStorage>,
  paymentBatchLoggingConfig?: StorageLoggingConfig<LedgerPaymentBatchStorage>
): LedgerStorage {
  // Create nested storage instances with optional logging
  const accountStorage = accountLoggingConfig
    ? withStorageLogging(createLedgerAccountStorage(), accountLoggingConfig)
    : createLedgerAccountStorage();

  const eaStorage = eaLoggingConfig
    ? withStorageLogging(createLedgerEaStorage(), eaLoggingConfig)
    : createLedgerEaStorage();

  const paymentStorage = paymentLoggingConfig
    ? withStorageLogging(createLedgerPaymentStorage(), paymentLoggingConfig)
    : createLedgerPaymentStorage();

  const entryStorage = entryLoggingConfig
    ? withStorageLogging(createLedgerEntryStorage(), entryLoggingConfig)
    : createLedgerEntryStorage();

  const invoiceStorage = createLedgerInvoiceStorage();

  const paymentBatchStorage = paymentBatchLoggingConfig
    ? withStorageLogging(createLedgerPaymentBatchStorage(), paymentBatchLoggingConfig)
    : createLedgerPaymentBatchStorage();
  
  const paymentTypeStorage = createLedgerPaymentTypeStorage();

  return {
    accounts: accountStorage,
    ea: eaStorage,
    payments: paymentStorage,
    paymentTypes: paymentTypeStorage,
    entries: entryStorage,
    invoices: invoiceStorage,
    paymentBatches: paymentBatchStorage,
    paymentBatchAssignments: createLedgerPaymentBatchAssignmentStorage(),
  };
}

/**
 * Logging configuration for ledger account storage operations
 * 
 * Logs all ledger account mutations with full argument capture and change tracking.
 */
export const ledgerAccountLoggingConfig = defineLoggingConfig<LedgerAccountStorage>({
  module: 'ledger.accounts',
  table: 'ledger_accounts',
  methods: {
    create: {
      getEntityId: (args, result) => result?.id || args[0]?.name || 'new account',
      metadataEntityId: (_args, result) => result?.id,
    },
    update: {
      metadataEntityId: (args, result, beforeState) => result?.id ?? beforeState?.id ?? args[0],
    },
    delete: {
      metadataEntityId: (args, result, beforeState) => result?.id ?? beforeState?.id ?? args[0],
    },
  },
});


/**
 * Helper to format a payment for logging display
 */
function formatPaymentForLog(payment: LedgerPayment | undefined): string {
  if (!payment) return 'payment';
  const amount = payment.amount ? `$${payment.amount}` : '';
  const memo = payment.memo ? ` - ${payment.memo}` : '';
  return amount ? `${amount} payment${memo}` : 'payment';
}

export const ledgerPaymentBatchLoggingConfig = defineLoggingConfig<LedgerPaymentBatchStorage>({
  module: 'ledger.paymentBatches',
  table: 'ledger_payment_batches',
  hostEntityId: (args, result) => result?.id ?? args[0],
  methods: {
    create: {
      getEntityId: (args, result) => result?.id || args[0]?.name || 'new batch',
      metadataEntityId: (_args, result) => result?.id,
    },
    update: {
      metadataEntityId: (args, result, beforeState) => result?.id ?? beforeState?.id ?? args[0],
    },
    delete: {
      metadataEntityId: (args, result, beforeState) => result?.id ?? beforeState?.id ?? args[0],
    },
  },
});

/**
 * Logging configuration for ledger payment storage operations
 * 
 * Logs all payment mutations with full argument capture and change tracking.
 * Links to the payment entity via host_entity_id for per-payment log viewing.
 */
export const ledgerPaymentLoggingConfig: StorageLoggingConfig<LedgerPaymentStorage> = {
  module: 'ledger.payments',
  table: 'ledger_payments',
  methods: {
    create: {
      enabled: true,
      getEntityId: (args, result) => formatPaymentForLog(result),
      metadataEntityId: (args, result, beforeState) => result?.id ?? beforeState?.id ?? args[0],
      getHostEntityId: async (args, result) => {
        return result?.id;
      },
      after: async (args, result, storage) => {
        return result;
      }
    },
    update: {
      enabled: true,
      getEntityId: (args, result, beforeState) => formatPaymentForLog(result || beforeState),
      metadataEntityId: (args, result, beforeState) => result?.id ?? beforeState?.id ?? args[0],
      getHostEntityId: async (args, result, beforeState) => {
        return result?.id || beforeState?.id || args[0];
      },
      before: async (args, storage) => {
        return await storage.get(args[0]);
      },
      after: async (args, result, storage) => {
        return result;
      }
    },
    delete: {
      enabled: true,
      getEntityId: (args, result, beforeState) => formatPaymentForLog(beforeState),
      metadataEntityId: (args, result, beforeState) => result?.id ?? beforeState?.id ?? args[0],
      getHostEntityId: async (args, result, beforeState) => {
        return beforeState?.id || args[0];
      },
      before: async (args, storage) => {
        return await storage.get(args[0]);
      }
    }
  }
};
