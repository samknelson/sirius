import { registerComponentEvent } from "../../../server/services/event-bus";

export interface WmbSavedPayload {
  wmbId: string;
  workerId: string;
  employerId: string;
  benefitId: string;
  year: number;
  month: number;
  /**
   * Relationship sourcing dependent coverage; absent/null means subscriber
   * coverage. Charge consumers use it to select the subscriber's charge.
   */
  sourceRelationId?: string | null;
  isDeleted?: boolean;
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "wmb.saved": WmbSavedPayload;
  }
}
export const WMB_SAVED = registerComponentEvent("wmb.saved");
