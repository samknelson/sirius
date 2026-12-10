import { registerComponentEvent } from "../../../server/services/event-bus";

export interface TrustWmbScanCompletedPayload {
  statusId: string;
  month: number;
  year: number;
  totalProcessed: number;
  successCount: number;
  failedCount: number;
  benefitsStarted: number;
  benefitsContinued: number;
  benefitsTerminated: number;
}

/**
 * A successfully recorded worker queue result, including eligibility actions
 * for the termination-evidence consumer without re-reading the queue.
 */
export interface TrustWmbScanWorkerCompletedPayload {
  queueId: string;
  workerId: string;
  month: number;
  year: number;
  actions: Array<{
    benefitId: string;
    benefitName: string;
    scanType: string;
    eligible: boolean;
    action: string;
    executed?: boolean;
    pluginResults: Array<{
      pluginKey: string;
      eligible: boolean;
      reason?: string;
      warning?: string;
    }>;
  }>;
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "trust.wmb.scan.completed": TrustWmbScanCompletedPayload;
    "trust.wmb.scan.worker.completed": TrustWmbScanWorkerCompletedPayload;
  }
}
export const TRUST_WMB_SCAN_COMPLETED = registerComponentEvent("trust.wmb.scan.completed");
export const TRUST_WMB_SCAN_WORKER_COMPLETED =
  registerComponentEvent("trust.wmb.scan.worker.completed");
