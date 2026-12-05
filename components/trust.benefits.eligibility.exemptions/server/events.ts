import { registerComponentEvent } from "../../../server/services/event-bus";

export interface TrustExemptionSavedPayload {
  exemptionId: string;
  workerId: string;
  benefitId: string;
  startYmd: string;
  endYmd: string | null;
  operation: "created" | "updated" | "deleted";
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "trust.exemption.saved": TrustExemptionSavedPayload;
  }
}

export const TRUST_EXEMPTION_SAVED = registerComponentEvent("trust.exemption.saved");
