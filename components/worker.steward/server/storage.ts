import { getStorage } from "../../../server/storage/registry";
import { workerStewardAssignmentStorage, type WorkerStewardAssignmentStorage } from "./storage/worker-steward-assignments";

export function createStorage(): { workerStewardAssignments: WorkerStewardAssignmentStorage } {
  return {
    get workerStewardAssignments() { return getStorage(workerStewardAssignmentStorage); },
  };
}
