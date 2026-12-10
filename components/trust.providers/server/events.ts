import { registerComponentEvent } from "../../../server/services/event-bus";

export interface TrustProviderDeleteAfterPayload {
  trustProviderId: string;
}
declare module "../../../server/services/event-bus" {
  interface ComponentEventPayloadMap {
    "trust.provider.delete.after": TrustProviderDeleteAfterPayload;
  }
}
export const TRUST_PROVIDER_DELETE_AFTER = registerComponentEvent("trust.provider.delete.after");
