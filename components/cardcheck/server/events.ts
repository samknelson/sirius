import { registerComponentEvent } from "../../../server/services/event-bus";
import type { CardcheckStatusChangePayload } from "../shared/cardcheck-notification";

export interface CardcheckSavedPayload {
  cardcheckId: string;
  workerId: string;
  status: string;
  signedYmd: string | null;
  operation: "created" | "updated" | "deleted";
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "cardcheck.saved": CardcheckSavedPayload;
    "cardcheck.status-change.after": CardcheckStatusChangePayload;
  }
}
export const CARDCHECK_SAVED = registerComponentEvent("cardcheck.saved");
export const CARDCHECK_STATUS_CHANGE_AFTER = registerComponentEvent("cardcheck.status-change.after");
