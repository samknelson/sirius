import { contactNames, workerIdentityReview, workerSsnHistory } from "@shared/schema";
export const metadataContexts = {
  contact_names: { table: contactNames, label: "Contact Names", hrefTemplate: null, component: "worker.identity" },
  worker_identity_review: { table: workerIdentityReview, label: "Worker Identity Reviews", hrefTemplate: null, component: "worker.identity" },
  worker_ssn_history: { table: workerSsnHistory, label: "Worker SSN History", hrefTemplate: null, component: "worker.identity" },
};
