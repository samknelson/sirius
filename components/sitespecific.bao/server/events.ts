import { registerComponentEvent } from "../../../server/services/event-bus";
import type { BaoCase, BaoDcCaseStatus } from "@shared/schema";

/** Both old and new coverage windows emit after committed moves. */
export interface BaoCobraCaseSavedPayload {
  caseId: string;
  coveredPersonWorkerId: string;
  cobraEffectiveYmd: string;
  maxPeriodYmd: string | null;
  operation: "created" | "updated" | "deleted";
}

/** Storage claims an append-only dedupe row before scheduling each emit. */
export interface BaoDcCaseSavedPayload {
  caseId: string;
  workerId: string;
  dcEventType: "case_month_granted" | "case_month_queued" | "case_month_released"
    | "case_month_reconciled" | "case_opened" | "case_closed" | "case_voided"
    | "case_month_added" | "case_month_voided" | "case_status_changed"
    | "case_extension_requested" | "document_uploaded" | "document_superseded"
    | "attestations_updated";
  workMonthYmd: string | null;
  previousStatus?: BaoDcCaseStatus;
  status?: BaoDcCaseStatus;
  reason?: string;
  actorUserId?: string;
  createdByUserId?: string | null;
  /** Only the explicit approver action, never an automatic checklist bounce. */
  explicitApproverReturn?: boolean;
}

/** Immutable event-time facts, captured inside the transaction, emitted after commit. */
export interface BaoCaseStatusSavedPayload {
  caseId: string;
  entityType: string;
  entityId: string;
  row: BaoCase;
  previousStatusId: string | null;
  statusId: string;
  statusName: string;
  entityName: string | null;
  /** Undefined only for legacy events predating assignment snapshots. */
  previousAssigneeUserId?: string | null;
  assigneeUserId?: string;
  assigneeName?: string | null;
  /** Null for non-appeals; undefined on legacy events. */
  benefitName?: string | null;
  denialReasonName?: string | null;
  spdCitation?: string | null;
  /** Effective actor (masquerade-aware), null for system writes. */
  actorUserId?: string | null;
  operation: "created" | "updated";
  /** May request a future-status notice without advancing the stored case yet. */
  memberNoticeTarget?: { statusId: string; statusName: string; deadlineYmd: string };
}

export interface BaoDcDenialLetterSavedPayload {
  denialLetterId: string;
  workerId: string;
  dcEventType: "denial_letter_recorded" | "denial_letter_voided";
  letterYmd: string;
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "bao.cobra.case.saved": BaoCobraCaseSavedPayload;
    "bao.dc.case.saved": BaoDcCaseSavedPayload;
    "bao.dc.denial-letter.saved": BaoDcDenialLetterSavedPayload;
    "bao.case.status.saved": BaoCaseStatusSavedPayload;
  }
}
export const BaoEvent = {
  BAO_COBRA_CASE_SAVED: registerComponentEvent("bao.cobra.case.saved"),
  BAO_DC_CASE_SAVED: registerComponentEvent("bao.dc.case.saved"),
  BAO_DC_DENIAL_LETTER_SAVED: registerComponentEvent("bao.dc.denial-letter.saved"),
  BAO_CASE_STATUS_SAVED: registerComponentEvent("bao.case.status.saved"),
} as const;
