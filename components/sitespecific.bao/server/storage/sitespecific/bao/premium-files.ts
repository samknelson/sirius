import { getClient, runInTransaction } from '../../../../../../server/storage/transaction-context';
import { and, eq, desc, asc, sql, getTableName } from "drizzle-orm";
import { tableExists as tableExistsUtil } from "../../../../../../server/storage/utils";
import {
  sitespecificBaoPremiumFiles,
  sitespecificBaoPremiumFileRows,
  ledger,
  ledgerEa,
  ledgerAccounts,
  trustProviders,
  trustBenefits,
  workers,
  contacts,
  type BaoPremiumFile,
  type BaoPremiumFileRow,
  type BaoPremiumFileWithNames,
  type BaoPremiumFileRowWithNames,
} from "@shared/schema";
import type { StorageLoggingConfig } from "../../../../../../server/storage/middleware/logging";

export type { BaoPremiumFile, BaoPremiumFileRow, BaoPremiumFileWithNames, BaoPremiumFileRowWithNames };

/** Charge-plugin discriminator used on the offsetting payment entries. */
export const PREMIUM_FILE_LEDGER_PLUGIN = "sitespecific-bao-premium-file";

export interface ExistingPremiumEntrySubject {
  subscriberWorkerId: string;
  benefitId: string;
  year: number;
  month: number;
  employerId: string | null;
  eaId: string;
}

export interface SweptPremiumMonth {
  eaId: string;
  workerId: string;
  benefitId: string;
  ym: string;
}

export interface BaoPremiumFilesStorage {
  list(filters: { providerId?: string }): Promise<BaoPremiumFileWithNames[]>;
  get(id: string): Promise<BaoPremiumFileWithNames | undefined>;
  getRows(fileId: string): Promise<BaoPremiumFileRowWithNames[]>;
  /**
   * Generate a premium file for a provider's entity account: snapshots every
   * (statement month, worker, benefit) group on the account whose ledger
   * entries net to a non-zero amount, records them as file rows, and writes
   * one offsetting (negative) ledger entry per group so those months are
   * marked paid. Runs in a single transaction serialized per entity account
   * with an advisory lock, so concurrent generations cannot double-pay.
   *
   * Returns undefined when the provider has no matching entity account;
   * throws NO_UNPAID_PREMIUMS when every month already nets to zero.
   */
  generate(providerId: string, accountId: string): Promise<BaoPremiumFile | undefined>;
  /**
   * Whether a (worker, benefit, statement month) group on an entity account
   * has already been swept into a premium file (i.e. an offsetting
   * premium-file payment entry exists for it). Used by the premium charge
   * plugin to avoid deleting legacy dependent-keyed charges that have been
   * settled — deleting those would leave the payment unbalanced.
   */
  isMonthSwept(
    eaId: string,
    workerId: string,
    benefitId: string,
    statementYmd: string,
  ): Promise<boolean>;
  /**
   * Enumerate distinct (subscriber, benefit, year, month) subjects that have
   * an existing `sitespecific-bao-premium` ledger entry for any of the given
   * benefits (optionally bounded by YYYY-MM). Used by provider backfill to
   * discover stale unpaid entries whose WMB coverage was removed.
   */
  listExistingPremiumEntrySubjects(
    benefitIds: string[],
    bounds?: { startYm?: string; endYm?: string },
  ): Promise<ExistingPremiumEntrySubject[]>;
  /**
   * Enumerate all (eaId, workerId, benefitId, YYYY-MM) groups that have
   * already been swept into a premium file for any of the given benefits
   * (optionally bounded by YYYY-MM). Used by provider backfill to skip
   * settled months without issuing per-row queries.
   */
  listSweptMonths(
    benefitIds: string[],
    bounds?: { startYm?: string; endYm?: string },
  ): Promise<SweptPremiumMonth[]>;
  tableExists(): Promise<boolean>;
}

export const NO_UNPAID_PREMIUMS = "NO_UNPAID_PREMIUMS";

const files = sitespecificBaoPremiumFiles;
const fileRows = sitespecificBaoPremiumFileRows;
const filesTableName = getTableName(files);

const enrichedFileSelection = {
  id: files.id,
  providerId: files.providerId,
  accountId: files.accountId,
  eaId: files.eaId,
  generatedAt: files.generatedAt,
  totalAmount: files.totalAmount,
  rowCount: files.rowCount,
  data: files.data,
  providerName: trustProviders.name,
  accountName: ledgerAccounts.name,
};

export function createBaoPremiumFilesStorage(): BaoPremiumFilesStorage {
  return {
    async tableExists(): Promise<boolean> {
      return tableExistsUtil(filesTableName);
    },

    async list(filters: { providerId?: string }): Promise<BaoPremiumFileWithNames[]> {
      if (!(await this.tableExists())) {
        throw new Error("COMPONENT_TABLE_NOT_FOUND");
      }
      const client = getClient();
      const rows = await client
        .select(enrichedFileSelection)
        .from(files)
        .leftJoin(trustProviders, eq(trustProviders.id, files.providerId))
        .leftJoin(ledgerAccounts, eq(ledgerAccounts.id, files.accountId))
        .where(filters.providerId ? eq(files.providerId, filters.providerId) : undefined)
        .orderBy(desc(files.generatedAt));
      return rows as BaoPremiumFileWithNames[];
    },

    async get(id: string): Promise<BaoPremiumFileWithNames | undefined> {
      if (!(await this.tableExists())) {
        throw new Error("COMPONENT_TABLE_NOT_FOUND");
      }
      const client = getClient();
      const rows = await client
        .select(enrichedFileSelection)
        .from(files)
        .leftJoin(trustProviders, eq(trustProviders.id, files.providerId))
        .leftJoin(ledgerAccounts, eq(ledgerAccounts.id, files.accountId))
        .where(eq(files.id, id));
      return rows[0] as BaoPremiumFileWithNames | undefined;
    },

    async getRows(fileId: string): Promise<BaoPremiumFileRowWithNames[]> {
      if (!(await this.tableExists())) {
        throw new Error("COMPONENT_TABLE_NOT_FOUND");
      }
      const client = getClient();
      const rows = await client
        .select({
          id: fileRows.id,
          fileId: fileRows.fileId,
          workerId: fileRows.workerId,
          benefitId: fileRows.benefitId,
          statementYmd: fileRows.statementYmd,
          amount: fileRows.amount,
          data: fileRows.data,
          workerName: contacts.displayName,
          benefitName: trustBenefits.name,
        })
        .from(fileRows)
        .leftJoin(workers, eq(workers.id, fileRows.workerId))
        .leftJoin(contacts, eq(contacts.id, workers.contactId))
        .leftJoin(trustBenefits, eq(trustBenefits.id, fileRows.benefitId))
        .where(eq(fileRows.fileId, fileId))
        .orderBy(asc(fileRows.statementYmd), asc(contacts.displayName));
      return rows as BaoPremiumFileRowWithNames[];
    },

    async isMonthSwept(
      eaId: string,
      workerId: string,
      benefitId: string,
      statementYmd: string,
    ): Promise<boolean> {
      const client = getClient();
      const result = await client.execute(sql`
        SELECT 1 FROM ledger
        WHERE ea_id = ${eaId}
          AND charge_plugin = ${PREMIUM_FILE_LEDGER_PLUGIN}
          AND data->>'workerId' = ${workerId}
          AND data->>'benefitId' = ${benefitId}
          AND date_trunc('month', statement_ymd)::date = date_trunc('month', ${statementYmd}::date)::date
        LIMIT 1
      `);
      return (result.rows?.length ?? 0) > 0;
    },

    async listExistingPremiumEntrySubjects(
      benefitIds: string[],
      bounds?: { startYm?: string; endYm?: string },
    ): Promise<ExistingPremiumEntrySubject[]> {
      if (benefitIds.length === 0) return [];
      const client = getClient();
      const benefitList = sql.join(benefitIds.map((id) => sql`${id}`), sql`, `);
      const startFilter = bounds?.startYm
        ? (() => {
            const [y, m] = bounds.startYm.split("-").map(Number);
            return sql`AND ((data->>'benefitYear')::int * 100 + (data->>'benefitMonth')::int) >= ${y * 100 + m}`;
          })()
        : sql``;
      const endFilter = bounds?.endYm
        ? (() => {
            const [y, m] = bounds.endYm.split("-").map(Number);
            return sql`AND ((data->>'benefitYear')::int * 100 + (data->>'benefitMonth')::int) <= ${y * 100 + m}`;
          })()
        : sql``;
      const result = await client.execute(sql`
        SELECT DISTINCT
          data->>'workerId' AS worker_id,
          data->>'benefitId' AS benefit_id,
          (data->>'benefitYear')::int AS year,
          (data->>'benefitMonth')::int AS month,
          data->>'employerId' AS employer_id,
          ea_id
        FROM ledger
        WHERE charge_plugin = 'sitespecific-bao-premium'
          AND data->>'workerId' IS NOT NULL
          AND data->>'benefitId' IN (${benefitList})
          AND data->>'benefitYear' IS NOT NULL
          AND data->>'benefitMonth' IS NOT NULL
          ${startFilter}
          ${endFilter}
        ORDER BY year, month, benefit_id, worker_id
      `);
      return ((result.rows ?? []) as Array<{
        worker_id: string;
        benefit_id: string;
        year: number | string;
        month: number | string;
        employer_id: string | null;
        ea_id: string;
      }>).map((row) => ({
        subscriberWorkerId: row.worker_id,
        benefitId: row.benefit_id,
        year: Number(row.year),
        month: Number(row.month),
        employerId: row.employer_id ?? null,
        eaId: row.ea_id,
      }));
    },

    async listSweptMonths(
      benefitIds: string[],
      bounds?: { startYm?: string; endYm?: string },
    ): Promise<SweptPremiumMonth[]> {
      if (benefitIds.length === 0) return [];
      const client = getClient();
      const benefitList = sql.join(benefitIds.map((id) => sql`${id}`), sql`, `);
      const startFilter = bounds?.startYm
        ? sql`AND to_char(date_trunc('month', statement_ymd)::date, 'YYYY-MM') >= ${bounds.startYm}`
        : sql``;
      const endFilter = bounds?.endYm
        ? sql`AND to_char(date_trunc('month', statement_ymd)::date, 'YYYY-MM') <= ${bounds.endYm}`
        : sql``;
      const result = await client.execute(sql`
        SELECT DISTINCT
          ea_id,
          data->>'workerId' AS worker_id,
          data->>'benefitId' AS benefit_id,
          to_char(date_trunc('month', statement_ymd)::date, 'YYYY-MM') AS ym
        FROM ledger
        WHERE charge_plugin = ${PREMIUM_FILE_LEDGER_PLUGIN}
          AND data->>'workerId' IS NOT NULL
          AND data->>'benefitId' IN (${benefitList})
          AND statement_ymd IS NOT NULL
          ${startFilter}
          ${endFilter}
      `);
      return ((result.rows ?? []) as Array<{
        ea_id: string;
        worker_id: string;
        benefit_id: string;
        ym: string;
      }>).map((row) => ({
        eaId: row.ea_id,
        workerId: row.worker_id,
        benefitId: row.benefit_id,
        ym: row.ym,
      }));
    },

    async generate(providerId: string, accountId: string): Promise<BaoPremiumFile | undefined> {
      if (!(await this.tableExists())) {
        throw new Error("COMPONENT_TABLE_NOT_FOUND");
      }
      return runInTransaction(async () => {
        const client = getClient();

        const eas = await client
          .select()
          .from(ledgerEa)
          .where(
            and(
              eq(ledgerEa.accountId, accountId),
              eq(ledgerEa.entityType, "trust_provider"),
              eq(ledgerEa.entityId, providerId),
            ),
          );
        const ea = eas[0];
        if (!ea) return undefined;

        // Serialize generations per entity account so two concurrent runs
        // cannot both see the same unpaid months and double-pay them.
        await client.execute(
          sql`SELECT pg_advisory_xact_lock(hashtextextended(${'bao-premium-file:' + ea.id}, 0))`,
        );

        // Net amount per (statement month, worker, benefit), restricted to
        // the premium accounting stream: charges written by the premium
        // charge plugin plus the offsetting payments this method writes.
        // Unrelated ledger entries on the same entity account are never
        // swept into a premium file. Entries in both streams carry
        // workerId/benefitId in data, so an already-paid month nets to zero
        // and drops out.
        const groups = await client.execute(sql`
          SELECT
            date_trunc('month', statement_ymd)::date AS statement_month,
            data->>'workerId' AS worker_id,
            data->>'benefitId' AS benefit_id,
            SUM(amount) AS net_amount,
            bool_or(COALESCE((data->>'orphanSubscriberWmb')::boolean, false)) AS orphan_subscriber_wmb
          FROM ledger
          WHERE ea_id = ${ea.id}
            AND charge_plugin IN ('sitespecific-bao-premium', ${PREMIUM_FILE_LEDGER_PLUGIN})
          GROUP BY 1, 2, 3
          HAVING SUM(amount) <> 0
          ORDER BY 1, 2, 3
        `);

        const rows = (groups.rows ?? []) as Array<{
          statement_month: string;
          worker_id: string | null;
          benefit_id: string | null;
          net_amount: string;
          orphan_subscriber_wmb: boolean | null;
        }>;
        if (rows.length === 0) {
          throw new Error(NO_UNPAID_PREMIUMS);
        }

        const total = rows.reduce((acc, r) => acc + Number(r.net_amount), 0);

        const inserted = await client
          .insert(files)
          .values({
            providerId,
            accountId,
            eaId: ea.id,
            totalAmount: total.toFixed(2),
            rowCount: rows.length,
          })
          .returning();
        const file = inserted[0];

        for (const row of rows) {
          const statementYmd =
            typeof row.statement_month === "string"
              ? row.statement_month.slice(0, 10)
              : new Date(row.statement_month).toISOString().slice(0, 10);
          const amount = Number(row.net_amount);

          await client.insert(fileRows).values({
            fileId: file.id,
            workerId: row.worker_id,
            benefitId: row.benefit_id,
            statementYmd,
            amount: amount.toFixed(2),
            // Staff-visible anomaly marker: the swept charge was billed to a
            // subscriber with no WMB row of their own (dependents only).
            data: row.orphan_subscriber_wmb ? { orphanSubscriberWmb: true } : undefined,
          });

          // Offsetting payment entry: zeroes the group so the next
          // generation run no longer sees it as unpaid.
          await client.insert(ledger).values({
            chargePlugin: PREMIUM_FILE_LEDGER_PLUGIN,
            chargePluginKey: `${file.id}:${statementYmd}:${row.worker_id ?? "none"}:${row.benefit_id ?? "none"}`,
            amount: (-amount).toFixed(2),
            eaId: ea.id,
            referenceType: "premium_file",
            referenceId: file.id,
            date: new Date(),
            statementYmd,
            memo: `Premium file payment (${statementYmd.slice(0, 7)})`,
            data: {
              workerId: row.worker_id,
              benefitId: row.benefit_id,
              premiumFileId: file.id,
            },
          });
        }

        return file;
      });
    },
  };
}

export const baoPremiumFilesLoggingConfig: StorageLoggingConfig<BaoPremiumFilesStorage> = {
  module: 'sitespecific.bao.premium-files',
  table: 'sitespecific_bao_premium_files',
  methods: {
    generate: {
      enabled: true,
      getEntityId: (args, result) => result?.id,
      getDescription: (args, result) =>
        result
          ? `Generated premium file ${result.id} (${result.rowCount} rows, total ${result.totalAmount})`
          : `Premium file generation found no entity account`,
    },
  },
};
