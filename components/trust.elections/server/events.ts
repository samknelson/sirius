import { registerComponentEvent } from "../../../server/services/event-bus";
import type { EnrollmentType } from "../shared/schema/trust/elections-schema";

export interface TrustElectionSavedPayload {
  electionId: string;
  workerId: string;
  /** Legacy/manual elections may have no enrollment type. */
  enrollmentType: EnrollmentType | null;
  startYmd: string;
  endYmd: string | null;
  operation: "created" | "updated" | "deleted";
}

declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "trust.election.saved": TrustElectionSavedPayload;
  }
}
export const TRUST_ELECTION_SAVED = registerComponentEvent("trust.election.saved");
