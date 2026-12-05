import { createWmbScanQueueStorage } from "./storage/wmb-scan-queue";
export function createStorage() {
  // Process state, deliberately outside record history and storage audit.
  return { wmbScanQueue: createWmbScanQueueStorage() };
}
