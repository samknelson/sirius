import { getStorage } from "../../../server/storage/registry";
import { workerCommsComplianceStorage } from "./storage/worker-comms-compliance";

export function createStorage() {
  return {
    get workerCommsCompliance() { return getStorage(workerCommsComplianceStorage); },
  };
}
