import { withStorageLogging } from "../../../server/storage/middleware/logging";
import {
  type WorkerIdentityReviewStorage,
  createWorkerIdentityReviewStorage,
  workerIdentityReviewLoggingConfig,
} from "./storage/workers/identity-review";
import {
  type WorkerSsnIdentityStorage,
  createWorkerSsnIdentityStorage,
  workerSsnIdentityLoggingConfig,
} from "./storage/workers/ssn-identity";
import {
  type ContactNameStorage,
  createContactNameStorage,
  contactNameLoggingConfig,
} from "./storage/contact-names";

export function createStorage(): {
  workerIdentityReview: WorkerIdentityReviewStorage;
  workerSsnIdentity: WorkerSsnIdentityStorage;
  contactNames: ContactNameStorage;
} {
  return {
    workerIdentityReview: withStorageLogging(createWorkerIdentityReviewStorage(), workerIdentityReviewLoggingConfig),
    workerSsnIdentity: withStorageLogging(createWorkerSsnIdentityStorage(), workerSsnIdentityLoggingConfig),
    contactNames: withStorageLogging(createContactNameStorage(), contactNameLoggingConfig),
  };
}
