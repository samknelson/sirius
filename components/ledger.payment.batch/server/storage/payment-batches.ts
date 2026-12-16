import { eq, desc, and, sql as sqlRaw } from "drizzle-orm";
import { employers, entityMetadata, ledgerEa, ledgerPayments, type LedgerPaymentWithEntity } from "@shared/schema";
import { publicPayment } from "@shared/ledger/payment-lifecycle";
import { getClient, onAfterCommit } from "../../../../server/storage/transaction-context";
import { createNoopValidator } from "../../../../server/storage/utils/validation";
import { defineLoggingConfig } from "../../../../server/storage/middleware/logging";
import { defineStorage } from "../../../../server/storage/registry";
import { eventBus } from "../../../../server/services/event-bus";
import {
  ledgerPaymentBatches,
  ledgerPaymentBatchAssignments,
  type LedgerPaymentBatch,
  type InsertLedgerPaymentBatch,
  type LedgerPaymentBatchAssignment,
} from "../../shared/schema/ledger/payment-batch/schema";
import { LEDGER_PAYMENT_BATCH_DELETE_AFTER } from "../events";

const validate = createNoopValidator();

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

function buildLedgerPaymentBatchStorage(): LedgerPaymentBatchStorage {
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
          void eventBus.emit(LEDGER_PAYMENT_BATCH_DELETE_AFTER, { batchId: id });
        });
      }
      return deleted;
    },
  };
}

function buildLedgerPaymentBatchAssignmentStorage(): LedgerPaymentBatchAssignmentStorage {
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
      const [assignment] = await client
        .insert(ledgerPaymentBatchAssignments)
        .values({ batchId, paymentId })
        // A caught unique violation would still abort the caller's transaction.
        .onConflictDoNothing({ target: ledgerPaymentBatchAssignments.paymentId })
        .returning();
      if (assignment) {
        return { kind: "created", assignment };
      }

      // Keep this a separate statement: at READ COMMITTED it gets a fresh
      // snapshot and can see the concurrent winner the insert waited for.
      const [existingAssignment] = await client
        .select()
        .from(ledgerPaymentBatchAssignments)
        .where(eq(ledgerPaymentBatchAssignments.paymentId, paymentId));
      if (existingAssignment) {
        return { kind: "conflict", assignment: existingAssignment };
      }
      throw new Error("Conflicting payment batch assignment no longer exists");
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

export const ledgerPaymentBatchLoggingConfig = defineLoggingConfig<LedgerPaymentBatchStorage>({
  module: "ledger.paymentBatches",
  table: "ledger_payment_batches",
  hostEntityId: (args, result) => result?.id ?? args[0],
  methods: {
    create: {
      getEntityId: (args, result) => result?.id || args[0]?.name || "new batch",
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

export const ledgerPaymentBatchStorage = defineStorage<LedgerPaymentBatchStorage>({
  name: "ledger.paymentBatches",
  build: buildLedgerPaymentBatchStorage,
  logging: ledgerPaymentBatchLoggingConfig,
});

export const ledgerPaymentBatchAssignmentStorage = defineStorage<LedgerPaymentBatchAssignmentStorage>({
  name: "ledger.paymentBatchAssignments",
  build: buildLedgerPaymentBatchAssignmentStorage,
});
