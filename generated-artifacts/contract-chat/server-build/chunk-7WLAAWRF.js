import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/notification-headers.ts
var SUPPRESS_NOTIFICATIONS_HEADER;
var init_notification_headers = __esm({
  "shared/notification-headers.ts"() {
    "use strict";
    SUPPRESS_NOTIFICATIONS_HEADER = "x-suppress-notifications";
  }
});

// shared/session-device.ts
function suppliedSessionUserAgent(value) {
  return typeof value === "string" && value.length > 0 ? value : null;
}
function sessionHistoryDataObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function withSessionUserAgent(data, value) {
  const userAgent = suppliedSessionUserAgent(value);
  if (userAgent === null) return data ?? null;
  const existing = sessionHistoryDataObject(data);
  return {
    ...existing,
    device: { ...sessionHistoryDataObject(existing.device), user_agent: userAgent }
  };
}
var init_session_device = __esm({
  "shared/session-device.ts"() {
    "use strict";
  }
});

// server/middleware/request-context.ts
import { AsyncLocalStorage } from "async_hooks";
function getRequestContext() {
  return requestContext.getStore();
}
function captureRequestIpContext(req, _res, next) {
  requestContext.run({
    ...getRequestContext(),
    ipAddress: getClientIp(req),
    userAgent: suppliedSessionUserAgent(req.headers["user-agent"])
  }, next);
}
function areNotificationsSuppressed() {
  return requestContext.getStore()?.suppressNotifications === true;
}
function withNotificationsSuppressed(fn) {
  const current = requestContext.getStore();
  const next = { ...current ?? {}, suppressNotifications: true };
  return requestContext.run(next, fn);
}
function withSystemActor(fn) {
  const current = requestContext.getStore();
  const next = {
    ...current ?? {},
    userId: void 0,
    userEmail: void 0,
    originalUserId: void 0,
    originalUserEmail: void 0
  };
  return requestContext.run(next, fn);
}
function isFrameworkWrite() {
  return requestContext.getStore()?.frameworkWrite === true;
}
function withFrameworkWrite(fn) {
  const current = requestContext.getStore();
  const next = {
    ...current ?? {},
    userId: void 0,
    userEmail: void 0,
    originalUserId: void 0,
    originalUserEmail: void 0,
    frameworkWrite: true
  };
  return requestContext.run(next, fn);
}
async function captureRequestContext(req, res, next) {
  const context = {
    ipAddress: getClientIp(req),
    userAgent: suppliedSessionUserAgent(req.headers["user-agent"]),
    deviceId: getRequestContext()?.deviceId
  };
  if (req.headers[SUPPRESS_NOTIFICATIONS_HEADER] === "true") {
    context.suppressNotifications = true;
  }
  const user = req.user;
  if (user?.claims?.sub || user?.dbUser) {
    try {
      const { getEffectiveUser } = await import("./masquerade-24S7W2T5.js");
      const { dbUser, originalUser } = await getEffectiveUser(req.session ?? {}, user);
      if (dbUser) {
        context.userId = dbUser.id;
        context.userEmail = dbUser.email ?? void 0;
        if (originalUser && originalUser.id !== dbUser.id) {
          context.originalUserId = originalUser.id;
          context.originalUserEmail = originalUser.email ?? void 0;
        }
      }
    } catch (error) {
      logger.error("Failed to fetch user context", { error });
    }
  }
  requestContext.run(context, () => {
    next();
  });
}
function getClientIp(req) {
  const forwardedFor = req.headers["x-forwarded-for"];
  if (forwardedFor) {
    const ips = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
    return ips.split(",")[0].trim();
  }
  const realIp = req.headers["x-real-ip"];
  if (realIp) {
    return Array.isArray(realIp) ? realIp[0] : realIp;
  }
  return req.socket.remoteAddress || "unknown";
}
var requestContext;
var init_request_context = __esm({
  "server/middleware/request-context.ts"() {
    init_logger();
    init_notification_headers();
    init_session_device();
    requestContext = new AsyncLocalStorage();
  }
});

export {
  suppliedSessionUserAgent,
  sessionHistoryDataObject,
  withSessionUserAgent,
  init_session_device,
  requestContext,
  getRequestContext,
  captureRequestIpContext,
  areNotificationsSuppressed,
  withNotificationsSuppressed,
  withSystemActor,
  isFrameworkWrite,
  withFrameworkWrite,
  captureRequestContext,
  init_request_context
};
