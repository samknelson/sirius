import { TRUST_ELECTION_SAVED, type TrustElectionSavedPayload } from "../../../trust.elections/server/events";
import { eventBus } from "../../../../server/services/event-bus";
import { executeChargePlugins } from "../../../../server/plugins/ledger/charge/executor";
import { TriggerType } from "../../../../server/plugins/ledger/charge/types";
import { logger } from "../../../../server/logger";
import { runOutsideTransaction } from "../../../../server/storage/transaction-context";
import { reconcileCobraWorkerStatuses } from "./bao-cobra-lifecycle";

async function handleTrustElectionSaved(payload: TrustElectionSavedPayload): Promise<void> {
  if (payload.enrollmentType !== "cobra") return;
  try {
    const result = await executeChargePlugins({
      trigger: TriggerType.CRON, jobId: `cobra-election-saved:${payload.electionId}`,
      mode: "live", workerId: payload.workerId,
    }, { onlyPluginIds: ["sitespecific-bao-cobra"] });
    if (result.totalTransactions.length) {
      logger.info("COBRA charges posted from election save", {
        service: "charge-plugin-listener", electionId: payload.electionId,
        workerId: payload.workerId, transactionCount: result.totalTransactions.length,
      });
    }
    await reconcileCobraWorkerStatuses(payload.workerId);
  } catch (error) {
    logger.error("Failed to run COBRA billing for saved election", {
      service: "charge-plugin-listener", electionId: payload.electionId, workerId: payload.workerId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
export function registerCobraElectionChargeListener(): void {
  eventBus.on({
    name: "ledger-charge:cobra-election-saved",
    description: "Immediately bills or reverses COBRA premiums after an election save.",
    event: TRUST_ELECTION_SAVED,
    handler: payload => runOutsideTransaction(() => handleTrustElectionSaved(payload)),
  });
  logger.info("COBRA election charge listener registered", {
    service: "charge-plugin-listener", handlerCount: eventBus.getHandlerCount(TRUST_ELECTION_SAVED),
  });
}
