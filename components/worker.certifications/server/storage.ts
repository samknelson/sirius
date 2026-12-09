import { getStorage } from "../../../server/storage/registry";
import { workerCertificationStorage, type WorkerCertificationStorage } from "./storage/workers/certifications";

export function createStorage(): { workerCertifications: WorkerCertificationStorage } {
  return {
    get workerCertifications() { return getStorage(workerCertificationStorage); },
  };
}
