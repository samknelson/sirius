import { WMB_SAVED_TRIGGER } from "./charge-context";
import { eventBus } from "../../../server/services/event-bus";
import { isCacheInitialized, isComponentEnabledSync } from "../../../server/services/component/cache";
import { executeChargePlugins } from "../../../server/plugins/ledger/charge/executor";
import { reportChargeResult } from "../../../server/plugins/ledger/charge/execution-observer";
import { logger } from "../../../server/logger";
import { WMB_SAVED, type WmbSavedPayload } from "./events";

async function handleWmbSaved(payload: WmbSavedPayload): Promise<void> {
  if (!isCacheInitialized() || !isComponentEnabledSync("trust.benefits")) return;
  try {
    const result = await executeChargePlugins({ trigger: WMB_SAVED_TRIGGER, ...payload });
    reportChargeResult(result);
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed WMB_SAVED event", {
        service: "charge-plugin-listener",
        wmbId: payload.wmbId,
        transactionCount: result.totalTransactions.length,
      });
    }
  } catch (error) {
    reportChargeResult();
    logger.error("Failed to process WMB_SAVED event in charge plugins", {
      service: "charge-plugin-listener",
      wmbId: payload.wmbId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Only this trigger is event-driven. Other charge paths execute inline;
 * subscribing those here would charge twice. Keep this listener awaited
 * inside the WMB save's existing transaction, not after commit.
 */
export function registerWmbChargePluginListener(): void {
  eventBus.on({
    name: "ledger-charge:wmb-saved",
    description: "Runs all charge plugins registered for the WMB_SAVED trigger.",
    event: WMB_SAVED,
    handler: handleWmbSaved,
  });
  logger.info("WMB charge plugin event listener registered", {
    service: "charge-plugin-listener",
    handlerCount: eventBus.getHandlerCount(WMB_SAVED),
  });
}
