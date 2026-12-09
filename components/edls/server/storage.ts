import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createEdlsSheetsStorage,
  edlsSheetsLoggingConfig,
  edlsSheetsReadCacheConfig,
} from "./storage/edls/sheets";
import {
  createEdlsCrewsStorageImpl,
  edlsCrewsLoggingConfig,
  edlsCrewsReadCacheConfig,
} from "./storage/edls/crews";
import { createEdlsAssignmentsStorage, edlsAssignmentsLoggingConfig } from "./storage/edls/assignments";
import {
  createWorkerEdlsStorage,
  workerEdlsLoggingConfig,
  workerEdlsReadCacheConfig,
} from "./storage/edls/workers";
import { createEdlsWorkerDirectoryStorage } from "./storage/edls/worker-directory";

export function createStorage() {
  return {
    edlsSheets: withStorageLogging(
      withStorageReadCache(createEdlsSheetsStorage(), edlsSheetsReadCacheConfig),
      edlsSheetsLoggingConfig,
    ),
    edlsCrews: withStorageLogging(
      withStorageReadCache(createEdlsCrewsStorageImpl(), edlsCrewsReadCacheConfig),
      edlsCrewsLoggingConfig,
    ),
    edlsAssignments: withStorageLogging(createEdlsAssignmentsStorage(), edlsAssignmentsLoggingConfig),
    workerEdls: withStorageLogging(
      withStorageReadCache(createWorkerEdlsStorage(), workerEdlsReadCacheConfig),
      workerEdlsLoggingConfig,
    ),
    edlsWorkerDirectory: createEdlsWorkerDirectoryStorage(),
  };
}
