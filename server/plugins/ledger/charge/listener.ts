import { eventBus, EventType, ParticipantSavedPayload } from "../../../services/event-bus";
import { executeChargePlugins } from "./executor";
import { TriggerType } from "./types";
import { logger } from "../../../logger";

async function handleParticipantSaved(payload: ParticipantSavedPayload): Promise<void> {
  try {
    const result = await executeChargePlugins({ trigger: TriggerType.PARTICIPANT_SAVED, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed PARTICIPANT_SAVED event", {
        service: "charge-plugin-listener",
        participantId: payload.participantId,
        transactionCount: result.totalTransactions.length,
      });
    }
  } catch (error) {
    logger.error("Failed to process PARTICIPANT_SAVED event in charge plugins", {
      service: "charge-plugin-listener",
      participantId: payload.participantId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

let participantListenerRegistered = false;

/**
 * Only participation is event-owned. Hours storage, payment reconciliation and
 * cron jobs await their own charge execution; never subscribe them here.
 * See README.md for trigger ownership. Sequential plugin idempotency does not
 * make an independent event consumer safe alongside those inline owners.
 */
export function registerParticipantChargeListener(): void {
  if (participantListenerRegistered) return;
  eventBus.on({
    name: "ledger-charge:participant-saved",
    description: "Reconciles participation charges when Events and Ledger are enabled.",
    event: EventType.PARTICIPANT_SAVED,
    handler: handleParticipantSaved,
  });
  participantListenerRegistered = true;
}

