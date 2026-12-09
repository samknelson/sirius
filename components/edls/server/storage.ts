import { getStorage } from "../../../server/storage/registry";
import { edlsSheetsStorage } from "./storage/edls/sheets";
import { edlsCrewsStorage } from "./storage/edls/crews";
import { edlsAssignmentsStorage } from "./storage/edls/assignments";
import { workerEdlsStorage } from "./storage/edls/workers";
import { edlsWorkerDirectoryStorage } from "./storage/edls/worker-directory";

export function createStorage() {
  return {
    get edlsSheets() { return getStorage(edlsSheetsStorage); },
    get edlsCrews() { return getStorage(edlsCrewsStorage); },
    get edlsAssignments() { return getStorage(edlsAssignmentsStorage); },
    get workerEdls() { return getStorage(workerEdlsStorage); },
    get edlsWorkerDirectory() { return getStorage(edlsWorkerDirectoryStorage); },
  };
}
