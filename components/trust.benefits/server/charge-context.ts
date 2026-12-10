import type { WmbSavedPayload } from "./events";

/** Stored trigger identity; distinct from the event bus's "wmb.saved" ID. */
export const WMB_SAVED_TRIGGER = "wmb_saved";

export interface WmbSavedContext extends WmbSavedPayload {
  trigger: typeof WMB_SAVED_TRIGGER;
}

declare module "../../../server/plugins/ledger/charge/types" {
  interface ComponentChargeContexts {
    wmb_saved: WmbSavedContext;
  }
}
