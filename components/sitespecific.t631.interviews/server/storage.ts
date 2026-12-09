import { withStorageLogging } from "../../../server/storage/middleware/logging";
import { withStorageReadCache } from "../../../server/storage/middleware/read-cache";
import {
  createT631InterviewsStorage,
  t631InterviewsLoggingConfig,
  t631InterviewsReadCacheConfig,
} from "./storage/sitespecific/t631/interviews";
export function createStorage() {
  return {
    t631Interviews: withStorageLogging(
      withStorageReadCache(createT631InterviewsStorage(), t631InterviewsReadCacheConfig),
      t631InterviewsLoggingConfig,
    ),
  };
}
