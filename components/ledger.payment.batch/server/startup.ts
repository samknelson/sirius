import type { ComponentStartup } from "../../../server/services/component/startup-types";
import { alterHooks } from "../../../shared/alter";
import { tabEntityPolicyHook } from "../../../shared/tab-visibility";
import { eventBus } from "../../../server/services/event-bus";
import { registerEntityFileContext } from "../../../server/services/entity-files/registry";
import { staffOnly as filesStaffOnly } from "../../../server/modules/entity-files-contexts";
import { cleanUpFilesForDeletedRecord } from "../../../server/services/entity-files/delete-cleanup";
import { paymentAuditBatchIdsHook } from "../../../server/storage/ledger/payment-extensions";
import { ledgerPaymentBatches } from "../shared/schema/ledger/payment-batch/schema";
import { LEDGER_PAYMENT_BATCH_DELETE_AFTER } from "./events";
import { registerLedgerPaymentBatchRoutes } from "./modules/ledger/payment-batches";
import { getStorage } from "../../../server/storage/registry";
import {
  ledgerPaymentBatchStorage,
  ledgerPaymentBatchAssignmentStorage,
} from "./storage/payment-batches";

const COMPONENT = "ledger.payment.batch";

async function paymentBatchExists(entityId: string): Promise<boolean> {
  return Boolean(await getStorage(ledgerPaymentBatchStorage).get(entityId));
}

export function register(): void {
  // Register whether or not the component is enabled so the orphan sweep knows
  // the table of retained payment-batch attachments and asks component state.
  registerEntityFileContext({
    id: "ledger_payment_batch",
    table: ledgerPaymentBatches,
    label: "Payment Batches",
    recordLabel: "Payment Batch",
    component: COMPONENT,
    entityExists: paymentBatchExists,
    ...filesStaffOnly(),
  });

  eventBus.on({
    name: "entity-files-cleanup-ledger-payment-batch",
    description: "Removes a deleted ledger payment batch record's file attachments, one at a time.",
    event: LEDGER_PAYMENT_BATCH_DELETE_AFTER,
    handler: async (payload) => cleanUpFilesForDeletedRecord("ledger_payment_batch", payload.batchId),
  });

  alterHooks.register(tabEntityPolicyHook, {
    id: "ledger.payment.batch.tab-entity-policy",
    description: "Base access for ledger payment batch tabs",
    component: COMPONENT,
    priority: 0,
    metadata: {},
    async alter(policy, { entityType }) {
      return entityType === "ledger_payment_batch" ? "staff" : policy;
    },
  });

  alterHooks.register(paymentAuditBatchIdsHook, {
    id: "ledger.payment.batch.audit-batch-ids",
    description: "Collect batch IDs owning an updated payment for batch activity audit logging",
    component: COMPONENT,
    priority: 0,
    metadata: {},
    async alter(batchIds, { paymentId }) {
      const owned = await getStorage(ledgerPaymentBatchAssignmentStorage).getBatchIdsByPaymentId(paymentId);
      return owned.length > 0 ? [...batchIds, ...owned] : batchIds;
    },
  });
}

export const registerRoutes: NonNullable<ComponentStartup["registerRoutes"]> = (app) => {
  registerLedgerPaymentBatchRoutes(app);
};
