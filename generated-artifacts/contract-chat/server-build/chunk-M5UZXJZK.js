import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/session-idle-timeout.ts
import { z } from "zod";
async function getSessionIdleTimeoutSettings(storage) {
  const variable = await storage.variables.getByName(SESSION_IDLE_TIMEOUT_VARIABLE);
  if (!variable) return DEFAULT_SESSION_IDLE_TIMEOUT;
  const parsed = sessionIdleTimeoutSchema.safeParse(variable.value);
  return parsed.success ? parsed.data : DEFAULT_SESSION_IDLE_TIMEOUT;
}
var SESSION_IDLE_TIMEOUT_VARIABLE, SESSION_IDLE_TIMEOUT_MINUTES_MIN, SESSION_IDLE_TIMEOUT_MINUTES_MAX, sessionIdleTimeoutSchema, DEFAULT_SESSION_IDLE_TIMEOUT;
var init_session_idle_timeout = __esm({
  "server/auth/session-idle-timeout.ts"() {
    "use strict";
    SESSION_IDLE_TIMEOUT_VARIABLE = "session_idle_timeout";
    SESSION_IDLE_TIMEOUT_MINUTES_MIN = 5;
    SESSION_IDLE_TIMEOUT_MINUTES_MAX = 30 * 24 * 60;
    sessionIdleTimeoutSchema = z.object({
      enabled: z.boolean(),
      timeoutMinutes: z.number().int().min(SESSION_IDLE_TIMEOUT_MINUTES_MIN).max(SESSION_IDLE_TIMEOUT_MINUTES_MAX)
    });
    DEFAULT_SESSION_IDLE_TIMEOUT = {
      enabled: false,
      timeoutMinutes: 60
    };
  }
});

export {
  SESSION_IDLE_TIMEOUT_VARIABLE,
  sessionIdleTimeoutSchema,
  getSessionIdleTimeoutSettings,
  init_session_idle_timeout
};
