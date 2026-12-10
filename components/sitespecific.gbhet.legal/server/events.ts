import { registerComponentEvent } from "../../../server/services/event-bus";
/** Committed Legal terminal snapshot. Never contains uploaded rows, SSNs or
 * contact destinations. Null submitter is meaningful for older drafts. */
export interface LegalUploadCompletedPayload {
  uploadId: string;
  uploadType: string;
  employerId: string;
  submitter: { userId: string; contactId: string | null } | null;
  period: { year: number; month: number };
  outcome: "completed" | "completed_with_errors" | "failed";
  totals: import("./plugins/wizards/gbhet-legal-completion").LegalActualTotals;
  invoices: import("./plugins/wizards/gbhet-legal-completion").LegalInvoiceDestination[];
  resultsPath: string;
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "sitespecific.gbhet.legal.upload.complete.after": LegalUploadCompletedPayload;
  }
}
export const GBHET_LEGAL_UPLOAD_COMPLETED_AFTER = registerComponentEvent("sitespecific.gbhet.legal.upload.complete.after");
