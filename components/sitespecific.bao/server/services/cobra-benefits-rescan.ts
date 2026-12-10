import { eventBus } from "../../../../server/services/event-bus";
import { coverageWindowMonths, enqueueWorkerMonths } from "../../../trust.benefits.scan/server/services/wmb-auto-rescan";
import { isCacheInitialized, isComponentEnabledSync } from "../../../../server/services/component/cache";
import { BaoEvent } from "../events";

export function registerCobraBenefitsRescan(): void {
  eventBus.on({
    name: "wmb-auto-rescan-cobra-case",
    description: "Re-scans the covered person's benefits when a COBRA case coverage window changes.",
    event: BaoEvent.BAO_COBRA_CASE_SAVED,
    handler: async payload => {
      if (!isCacheInitialized() || !isComponentEnabledSync("sitespecific.bao") || !isComponentEnabledSync("trust.benefits")) return;
      // Storage emits after commit; moves emit both old and new windows.
      const months = coverageWindowMonths(payload.cobraEffectiveYmd, payload.maxPeriodYmd);
      void enqueueWorkerMonths(payload.coveredPersonWorkerId, months, "cobra_case_saved", "cobra_case_saved");
    },
  });
}
