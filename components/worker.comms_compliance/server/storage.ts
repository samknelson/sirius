import { createWorkerCommsComplianceStorage } from "./storage/worker-comms-compliance";

export function createStorage() {
  return {
    workerCommsCompliance: createWorkerCommsComplianceStorage(),
  };
}
