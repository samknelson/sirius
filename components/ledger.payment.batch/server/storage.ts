import { getStorage } from "../../../server/storage/registry";
import {
  ledgerPaymentBatchStorage,
  ledgerPaymentBatchAssignmentStorage,
} from "./storage/payment-batches";

export function createStorage() {
  return {
    get ledgerPaymentBatches() { return getStorage(ledgerPaymentBatchStorage); },
    get ledgerPaymentBatchAssignments() { return getStorage(ledgerPaymentBatchAssignmentStorage); },
  };
}
