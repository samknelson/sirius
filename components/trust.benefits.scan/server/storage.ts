import { getStorage } from "../../../server/storage/registry";
import { wmbScanQueueStorage } from "./storage/wmb-scan-queue";

export function createStorage() {
  // Process state, deliberately outside record history and storage audit.
  return {
    get wmbScanQueue() { return getStorage(wmbScanQueueStorage); },
  };
}
