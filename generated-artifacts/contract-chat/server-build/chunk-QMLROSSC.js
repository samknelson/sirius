import {
  init_component_cache,
  isComponentEnabledSync
} from "./chunk-ENP6X6TC.js";
import {
  getRequestContext,
  init_request_context,
  init_session_device,
  suppliedSessionUserAgent,
  withSessionUserAgent
} from "./chunk-7WLAAWRF.js";
import {
  eventBus,
  init_event_bus,
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_transaction_context,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/session-history.ts
function createSessionHistoryHandler(history, isEnabled = () => isComponentEnabledSync("system.session_history")) {
  return async (transition) => {
    const userId = transition.userId;
    if (!userId) return;
    if (transition.signInHistoryManaged) return;
    if (!transition.created && transition.previousUserId === transition.userId && transition.previousIp === transition.ip && (suppliedSessionUserAgent(transition.userAgent) === null || transition.previousUserAgent === transition.userAgent)) return;
    try {
      if (!isEnabled()) return;
      const deviceId = getRequestContext()?.deviceId ?? null;
      await runOutsideTransaction(() => history.create({
        sid: transition.sid,
        userId,
        ip: transition.ip,
        deviceId,
        timestamp: new Date(transition.occurredAt),
        data: withSessionUserAgent(null, transition.userAgent)
      }));
    } catch {
      logger.error("Session history capture failed", { service: "session-history" });
    }
  };
}
function initializeSessionHistoryListener(history) {
  if (initialized) return;
  initialized = true;
  if (history.recordSignIn) signInHistory = history;
  const handler = createSessionHistoryHandler(history);
  eventBus.on({
    name: "session-history-save",
    description: "Record session opening and user/IP transitions",
    event: "session.save.after" /* SESSION_SAVE_AFTER */,
    handler: (payload) => handler(payload)
  });
  eventBus.on({
    name: "session-history-touch",
    description: "Record IP transitions during session touches",
    event: "session.touch.after" /* SESSION_TOUCH_AFTER */,
    handler
  });
}
async function recordSuccessfulSignIn(observation) {
  let ipDecision = null;
  let deviceDecision = null;
  try {
    if (isComponentEnabledSync("system.session_history")) {
      if (!signInHistory) throw new Error("Sign-in history capture is not initialized");
      const decision = await runOutsideTransaction(() => signInHistory.recordSignIn({
        id: observation.occurrenceId,
        sid: observation.sid,
        userId: observation.userId,
        ip: observation.ip,
        deviceId: observation.deviceId ?? null,
        timestamp: new Date(observation.occurredAt),
        data: withSessionUserAgent(null, observation.userAgent),
        authenticationSessionReference: observation.authenticationSessionReference
      }));
      ipDecision = decision.ipDecision;
      deviceDecision = decision.deviceDecision;
    }
  } catch {
    logger.error("Sign-in history capture failed", { service: "session-history" });
  }
  if (ipDecision === "restored-session") return;
  const payload = Object.freeze({
    occurrenceId: observation.occurrenceId,
    userId: observation.userId,
    ip: observation.ip,
    occurredAt: observation.occurredAt,
    ipDecision,
    deviceDecision,
    userAgent: suppliedSessionUserAgent(observation.userAgent)
  });
  void runOutsideTransaction(() => eventBus.emit("auth.sign-in.after" /* AUTH_SIGN_IN_AFTER */, payload)).catch(() => logger.error("Sign-in event delivery failed", { service: "session-history" }));
}
var initialized, signInHistory;
var init_session_history = __esm({
  "server/services/session-history.ts"() {
    init_event_bus();
    init_component_cache();
    init_transaction_context();
    init_logger();
    init_session_device();
    init_request_context();
    initialized = false;
  }
});

export {
  createSessionHistoryHandler,
  initializeSessionHistoryListener,
  recordSuccessfulSignIn,
  init_session_history
};
