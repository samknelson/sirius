import { eventBus, EventType, HoursSavedPayload, PaymentSavedPayload, WmbSavedPayload, ParticipantSavedPayload, CronPayload, TrustElectionSavedPayload } from "../../../services/event-bus";
import { executeChargePlugins } from "./executor";
import { TriggerType } from "./types";
import { logger } from "../../../logger";
import { reportChargeResult } from "./execution-observer";
import { runOutsideTransaction } from "../../../storage/transaction-context";

async function handleHoursSaved(payload: HoursSavedPayload): Promise<void> {
  try {
    const result = await executeChargePlugins({ trigger: TriggerType.HOURS_SAVED, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed HOURS_SAVED event", {
        service: "charge-plugin-listener",
        hoursId: payload.hoursId,
        transactionCount: result.totalTransactions.length,
      });
    }
  } catch (error) {
    logger.error("Failed to process HOURS_SAVED event in charge plugins", {
      service: "charge-plugin-listener",
      hoursId: payload.hoursId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function handlePaymentSaved(payload: PaymentSavedPayload): Promise<void> {
  if (payload.chargesHandled) return;
  try {
    const result = await executeChargePlugins({ trigger: TriggerType.PAYMENT_SAVED, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed PAYMENT_SAVED event", {
        service: "charge-plugin-listener",
        paymentId: payload.paymentId,
        transactionCount: result.totalTransactions.length,
      });
    }
  } catch (error) {
    logger.error("Failed to process PAYMENT_SAVED event in charge plugins", {
      service: "charge-plugin-listener",
      paymentId: payload.paymentId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function handleWmbSaved(payload: WmbSavedPayload): Promise<void> {
  try {
    const result = await executeChargePlugins({ trigger: TriggerType.WMB_SAVED, ...payload });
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

async function handleCron(payload: CronPayload): Promise<void> {
  try {
    const result = await executeChargePlugins({ trigger: TriggerType.CRON, ...payload });
    if (result.totalTransactions.length > 0) {
      logger.debug("Charge plugins processed CRON event", {
        service: "charge-plugin-listener",
        jobId: payload.jobId,
        transactionCount: result.totalTransactions.length,
      });
    }
  } catch (error) {
    logger.error("Failed to process CRON event in charge plugins", {
      service: "charge-plugin-listener",
      jobId: payload.jobId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const COBRA_CHARGE_PLUGIN_ID = "sitespecific-bao-cobra";

/**
 * COBRA election-saved fast path: when a COBRA election is created, updated,
 * or deleted, immediately run the COBRA premium charge plugin scoped to that
 * worker's cases so charges (or reversals) post right away instead of waiting
 * for the nightly billing cron. The plugin is fully idempotent, so the
 * nightly full sweep remains the safety net and never double-charges.
 */
async function handleTrustElectionSavedForCobra(
  payload: TrustElectionSavedPayload,
): Promise<void> {
  if (payload.enrollmentType !== "cobra") return;
  try {
    const result = await executeChargePlugins(
      {
        trigger: TriggerType.CRON,
        jobId: `cobra-election-saved:${payload.electionId}`,
        mode: "live",
        workerId: payload.workerId,
      },
      { onlyPluginIds: [COBRA_CHARGE_PLUGIN_ID] },
    );
    if (result.totalTransactions.length > 0) {
      logger.info("COBRA charges posted from election save", {
        service: "charge-plugin-listener",
        electionId: payload.electionId,
        workerId: payload.workerId,
        transactionCount: result.totalTransactions.length,
      });
    }
    // Even a no-charge election edit/cancellation needs a lifecycle review.
    const { reconcileCobraWorkerStatuses } = await import("../../../services/bao-cobra-lifecycle");
    await reconcileCobraWorkerStatuses(payload.workerId);
  } catch (error) {
    logger.error("Failed to run COBRA billing for saved election", {
      service: "charge-plugin-listener",
      electionId: payload.electionId,
      workerId: payload.workerId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Registers the COBRA election-saved billing listener. Safe alongside the
 * nightly cron: both paths run the same idempotent plugin.
 */
export function registerCobraElectionChargeListener(): void {
  eventBus.on({
    name: "ledger-charge:cobra-election-saved",
    description:
      "Immediately bills (or reverses) COBRA premiums for a worker when a COBRA election is created, updated, or deleted, instead of waiting for the nightly COBRA billing cron.",
    event: EventType.TRUST_ELECTION_SAVED,
    handler: (payload) => runOutsideTransaction(() => handleTrustElectionSavedForCobra(payload)),
  });

  logger.info("COBRA election charge listener registered", {
    service: "charge-plugin-listener",
    handlerCount: eventBus.getHandlerCount(EventType.TRUST_ELECTION_SAVED),
  });
}

export function registerChargePluginListeners(): void {
  logger.info("Registering charge plugin event listeners", {
    service: "charge-plugin-listener",
  });

  eventBus.on({
    name: "ledger-charge:hours-saved",
    description: "Runs all charge plugins registered for the HOURS_SAVED trigger.",
    event: EventType.HOURS_SAVED,
    handler: handleHoursSaved,
  });

  eventBus.on({
    name: "ledger-charge:payment-saved",
    description: "Runs all charge plugins registered for the PAYMENT_SAVED trigger.",
    event: EventType.PAYMENT_SAVED,
    handler: handlePaymentSaved,
  });

  eventBus.on({
    name: "ledger-charge:wmb-saved",
    description: "Runs all charge plugins registered for the WMB_SAVED trigger.",
    event: EventType.WMB_SAVED,
    handler: handleWmbSaved,
  });

  eventBus.on({
    name: "ledger-charge:participant-saved",
    description: "Runs all charge plugins registered for the PARTICIPANT_SAVED trigger.",
    event: EventType.PARTICIPANT_SAVED,
    handler: handleParticipantSaved,
  });

  eventBus.on({
    name: "ledger-charge:cron",
    description: "Runs all charge plugins registered for the CRON trigger.",
    event: EventType.CRON,
    handler: handleCron,
  });

  logger.info("Charge plugin event listeners registered", {
    service: "charge-plugin-listener",
    handlerCount: eventBus.getHandlerCount(),
  });
}

/**
 * Registers ONLY the WMB_SAVED charge-plugin listener.
 *
 * WMB storage no longer calls charge plugins directly — it emits WMB_SAVED and
 * this listener runs the charge plugins via the event bus. The other triggers
 * (HOURS/PAYMENT/PARTICIPANT/CRON) still invoke charge plugins directly from
 * their own write paths, so registering their listeners here would double-charge
 * them. Until those paths are migrated, register the WMB listener in isolation.
 */
export function registerWmbChargePluginListener(): void {
  eventBus.on({
    name: "ledger-charge:wmb-saved",
    description: "Runs all charge plugins registered for the WMB_SAVED trigger.",
    event: EventType.WMB_SAVED,
    handler: handleWmbSaved,
  });

  logger.info("WMB charge plugin event listener registered", {
    service: "charge-plugin-listener",
    handlerCount: eventBus.getHandlerCount(EventType.WMB_SAVED),
  });
}
