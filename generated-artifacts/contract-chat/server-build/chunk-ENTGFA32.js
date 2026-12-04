import {
  WEB_SERVICE_BASE_PATH,
  init_base_path
} from "./chunk-3N7H2GS5.js";
import {
  init_socket_authority,
  onSessionAuthorityEnded,
  sessionSocketIdentity
} from "./chunk-I6KJBDFJ.js";
import {
  currentSessionAccounts,
  init_account_authority,
  withRequestAccounts
} from "./chunk-LTVTB7BY.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_transaction_context,
  runOutsideTransaction
} from "./chunk-HVPAGSF3.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/middleware/browser-request-protection.ts
function httpUrl(value) {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return;
    return url;
  } catch {
    return;
  }
}
function hasTrustedExplicitOrigin(origin) {
  if (typeof origin !== "string") return false;
  const parsed = httpUrl(origin);
  return !!parsed && parsed.origin === origin && parsed.origin === getEnvironmentVariable("PUBLIC_URL");
}
function hasTrustedBrowserOrigin(req) {
  if (req.get("Sec-Fetch-Site")?.toLowerCase() === "cross-site") return false;
  const origin = req.get("Origin");
  if (origin !== void 0) {
    return hasTrustedExplicitOrigin(origin);
  }
  const referer = req.get("Referer");
  return !!referer && httpUrl(referer)?.origin === getEnvironmentVariable("PUBLIC_URL");
}
function isUpload(req, path) {
  if (req.method !== "POST") return false;
  return path === "/api/files" || path === "/api/workers/contact-export" || path === "/api/esigs/upload-document" || path === "/api/btu-sig-import/upload-zip" || path === "/api/btu-building-rep-import/upload-preview" || /^\/api\/entity-files\/[^/]+\/[^/]+$/.test(path) || /^\/api\/admin\/filesystems\/[^/]+\/upload$/.test(path) || /^\/api\/wizards\/[^/]+\/dispatch\/[^/]+\/upload$/.test(path);
}
function createBrowserRequestProtection(samlCallbackPath) {
  return (req, res, next) => {
    const path = normalizePath(req.path);
    const safeMethod = ["GET", "HEAD", "OPTIONS"].includes(req.method);
    const mutatingRead = req.method !== "OPTIONS" && (path === "/api/logout" || /^\/api\/dispatches\/[^/]+\/status-options$/.test(path));
    if (safeMethod && !mutatingRead) return next();
    const callback = samlCallbackPath();
    if (req.method === "POST" && callback && path === normalizePath(callback)) return next();
    if (new RegExp(`^${WEB_SERVICE_BASE_PATH}/[^/]+/[^/]+$`, "i").test(path)) return next();
    if (req.method === "POST" && /^\/api\/comm\/statuscallback\/[^/]+$/.test(path)) return next();
    if (!hasTrustedBrowserOrigin(req)) {
      return res.status(403).json({
        message: "Request refused: a same-origin Origin or Referer is required.",
        code: "CSRF_ORIGIN_REFUSED"
      });
    }
    const hasBody = !!req.headers["transfer-encoding"] || Number(req.headers["content-length"] ?? 0) > 0;
    if (!safeMethod && hasBody && !req.is("application/json") && !(isUpload(req, path) && req.is("multipart/form-data"))) {
      return res.status(415).json({
        message: "This endpoint requires an application/json request body.",
        code: "JSON_BODY_REQUIRED"
      });
    }
    next();
  };
}
var normalizePath;
var init_browser_request_protection = __esm({
  "server/middleware/browser-request-protection.ts"() {
    "use strict";
    init_env_registry();
    init_base_path();
    normalizePath = (path) => path.toLowerCase().replace(/\/$/, "");
  }
});

// server/services/websocket.ts
import { WebSocket, WebSocketServer } from "ws";
function onNotificationSummaryAck(listener) {
  ackListeners.add(listener);
}
function notifyAckListeners(userId, id) {
  ackListeners.forEach((listener) => {
    try {
      listener(userId, id);
    } catch (error) {
      logger.error("WebSocket ack listener failed", {
        service: "websocket",
        userId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}
function onUserConnected(listener) {
  connectionListeners.add(listener);
}
function notifyConnectionListeners(userId) {
  connectionListeners.forEach((listener) => {
    try {
      listener(userId);
    } catch (error) {
      logger.error("WebSocket connection listener failed", {
        service: "websocket",
        userId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}
function initializeWebSocket(server, sessionMiddleware) {
  const appWss = new WebSocketServer({ noServer: true, path: "/ws" });
  const onUpgrade = (req, socket, head) => {
    if (req.url?.split("?")[0] !== "/ws") return;
    if (!hasTrustedExplicitOrigin(req.headers.origin)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    appWss.handleUpgrade(req, socket, head, (ws) => {
      appWss.emit("connection", ws, req);
    });
  };
  server.on("upgrade", onUpgrade);
  removeUpgradeListener = () => server.off("upgrade", onUpgrade);
  wss = appWss;
  wss.on("connection", async (ws, req) => {
    let connection;
    ws.on("close", () => {
      if (connection) removeConnection(connection.userId, connection);
    });
    ws.on("error", () => {
      if (connection) removeConnection(connection.userId, connection);
    });
    try {
      const authority = await authenticateConnection(req, sessionMiddleware);
      if (!authority || ws.readyState !== WebSocket.OPEN) {
        ws.close(4001, "Unauthorized");
        return;
      }
      const userId = authority.userId;
      const established = {
        ...authority,
        ws,
        lastPing: Date.now(),
        active: true,
        unsubscribe: () => {
        }
      };
      connection = established;
      established.unsubscribe = onSessionAuthorityEnded(authority.sid, () => {
        refuseConnection(established);
      });
      if (!await validateConnection(established) || !established.active || wss !== appWss) {
        refuseConnection(established);
        return;
      }
      addConnection(userId, established);
      logger.debug("WebSocket connection established", {
        service: "websocket",
        userId
      });
      ws.on("message", async (data) => {
        try {
          const message = JSON.parse(data.toString());
          if (message.type === "pong") {
            established.lastPing = Date.now();
          } else if (message.type === "notification_summary_ack" && typeof message.id === "string" && await validateConnection(established) && established.active) {
            notifyAckListeners(userId, message.id);
          }
        } catch {
        }
      });
      ws.on("close", () => {
        removeConnection(userId, established);
        logger.debug("WebSocket connection closed", {
          service: "websocket",
          userId
        });
      });
      ws.on("error", (error) => {
        logger.error("WebSocket error", {
          service: "websocket",
          userId,
          error: error.message
        });
        removeConnection(userId, established);
      });
      ws.send(JSON.stringify({ type: "connected" }));
      notifyConnectionListeners(userId);
    } catch (error) {
      logger.error("Failed to establish WebSocket connection", {
        service: "websocket",
        error: error instanceof Error ? error.message : String(error)
      });
      ws.close(4e3, "Connection error");
    }
  });
  pingInterval = setInterval(() => {
    const now = Date.now();
    connections.forEach((userConnections, userId) => {
      userConnections.forEach((connection) => {
        if (now - connection.lastPing > CONNECTION_TIMEOUT) {
          connection.ws.terminate();
          removeConnection(userId, connection);
        } else if (connection.ws.readyState === WebSocket.OPEN) {
          void validateConnection(connection).then((valid) => {
            if (valid && connection.active && connection.ws.readyState === WebSocket.OPEN) {
              connection.ws.send(JSON.stringify({ type: "ping" }));
            }
          });
        }
      });
    });
  }, PING_INTERVAL);
  logger.info("WebSocket server initialized", { service: "websocket" });
  return wss;
}
function authenticateConnection(req, sessionMiddleware) {
  return new Promise((resolve, reject) => {
    const mockRes = {
      setHeader: () => {
      },
      end: () => {
      }
    };
    sessionMiddleware(req, mockRes, (error) => {
      if (error) return reject(error);
      const session = req.session;
      const identity = sessionSocketIdentity(session);
      const sid = req.sessionID;
      const store = req.sessionStore;
      if (!identity || !sid || !store?.get) return resolve(null);
      resolve({ ...identity, sid, store, generation: session._socketAuthorityVersion ?? null });
    });
  });
}
function refuseConnection(connection) {
  removeConnection(connection.userId, connection);
  connection.ws.close(4001, "Session ended");
}
async function validateConnection(connection) {
  if (!connection.active || connection.ws.readyState !== WebSocket.OPEN) return false;
  try {
    const sess = await runOutsideTransaction(() => new Promise((resolve, reject) => {
      connection.store.get(connection.sid, (error, value) => error ? reject(error) : resolve(value));
    }));
    const identity = sessionSocketIdentity(sess);
    const expiresAt = sess?.passport?.user?.expires_at;
    const cookieExpires = sess?.cookie?.expires;
    if (!identity || identity.ownerId !== connection.ownerId || identity.userId !== connection.userId || (sess?._socketAuthorityVersion ?? null) !== connection.generation || expiresAt != null && (!Number.isFinite(Number(expiresAt)) || Date.now() >= Number(expiresAt) * 1e3) || cookieExpires != null && (!Number.isFinite(Date.parse(cookieExpires)) || Date.now() >= Date.parse(cookieExpires))) {
      refuseConnection(connection);
      return false;
    }
    const authority = await withRequestAccounts(() => currentSessionAccounts(sess));
    if (!authority) {
      refuseConnection(connection);
      return false;
    }
    return connection.active && connection.ws.readyState === WebSocket.OPEN;
  } catch {
    refuseConnection(connection);
    return false;
  }
}
function addConnection(userId, connection) {
  if (!connections.has(userId)) {
    connections.set(userId, /* @__PURE__ */ new Set());
  }
  connections.get(userId).add(connection);
}
function removeConnection(userId, connection) {
  connection.active = false;
  connection.unsubscribe();
  const userConnections = connections.get(userId);
  if (userConnections) {
    userConnections.delete(connection);
    if (userConnections.size === 0) {
      connections.delete(userId);
    }
  }
}
async function broadcastToUser(userId, message) {
  const userConnections = connections.get(userId);
  if (!userConnections || userConnections.size === 0) {
    return false;
  }
  const messageStr = JSON.stringify(message);
  let delivered = false;
  await Promise.all([...userConnections].map(async (connection) => {
    if (await validateConnection(connection) && connection.active && connection.ws.readyState === WebSocket.OPEN) {
      try {
        connection.ws.send(messageStr);
        delivered = true;
      } catch (error) {
        logger.error("Failed to send WebSocket message", {
          service: "websocket",
          userId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }));
  return delivered;
}
function broadcastAlertUpdate(userId, unreadCount) {
  return broadcastToUser(userId, {
    type: "alert_update",
    payload: { unreadCount }
  });
}
function broadcastBadgeGrant(userId, badgeName) {
  return broadcastToUser(userId, {
    type: "badge_granted",
    payload: { badgeName }
  });
}
function broadcastNotificationSummary(userId, id, counts) {
  return broadcastToUser(userId, {
    type: "notification_summary",
    id,
    payload: { counts }
  });
}
function getConnectionCount() {
  let count = 0;
  connections.forEach((userConnections) => {
    count += userConnections.size;
  });
  return count;
}
function getUserConnectionCount(userId) {
  return connections.get(userId)?.size ?? 0;
}
function shutdown() {
  removeUpgradeListener?.();
  removeUpgradeListener = null;
  if (pingInterval) {
    clearInterval(pingInterval);
    pingInterval = null;
  }
  if (wss) {
    connections.forEach((userConnections) => {
      userConnections.forEach((connection) => {
        removeConnection(connection.userId, connection);
        connection.ws.close(1001, "Server shutting down");
      });
    });
    connections.clear();
    wss.clients.forEach((ws) => ws.close(1001, "Server shutting down"));
    wss.close();
    wss = null;
  }
  logger.info("WebSocket server shut down", { service: "websocket" });
}
var connections, wss, pingInterval, removeUpgradeListener, connectionListeners, ackListeners, PING_INTERVAL, CONNECTION_TIMEOUT;
var init_websocket = __esm({
  "server/services/websocket.ts"() {
    init_logger();
    init_browser_request_protection();
    init_socket_authority();
    init_transaction_context();
    init_account_authority();
    connections = /* @__PURE__ */ new Map();
    wss = null;
    pingInterval = null;
    removeUpgradeListener = null;
    connectionListeners = /* @__PURE__ */ new Set();
    ackListeners = /* @__PURE__ */ new Set();
    PING_INTERVAL = 3e4;
    CONNECTION_TIMEOUT = 6e4;
  }
});

export {
  createBrowserRequestProtection,
  init_browser_request_protection,
  onNotificationSummaryAck,
  onUserConnected,
  initializeWebSocket,
  broadcastToUser,
  broadcastAlertUpdate,
  broadcastBadgeGrant,
  broadcastNotificationSummary,
  getConnectionCount,
  getUserConnectionCount,
  shutdown,
  init_websocket
};
