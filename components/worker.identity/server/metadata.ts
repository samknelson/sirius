import { workerIdentityReview, workerSsnHistory } from "@shared/schema";
export const metadataContexts = {
  worker_identity_review: { table: workerIdentityReview, label: "Worker Identity Reviews", hrefTemplate: null, component: "worker.identity" },
  worker_ssn_history: { table: workerSsnHistory, label: "Worker SSN History", hrefTemplate: null, component: "worker.identity" },
};
