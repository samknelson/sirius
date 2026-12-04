import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_client,
  wcRequest
} from "./chunk-ETPTI6OW.js";
import {
  init_logger,
  logWsRequest,
  logger
} from "./chunk-AVL3XPEQ.js";

// server/middleware/webservice-auth.ts
init_storage();
init_logger();
init_client();
import { AsyncLocalStorage } from "async_hooks";
var FREEMAN_AUTHORIZATION_CONFIG_KEY = "freemanBearerAuthorizationConfigId";
var FREEMAN_AUTHORIZATION_OPERATION = "sitespecific.freeman.authorization.bearer";
var webServiceContext = new AsyncLocalStorage();
function getWebServiceContext() {
  return webServiceContext.getStore();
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
async function authenticateRequest(req) {
  const clientId = req.headers["x-ws-client-id"];
  const clientSecret = req.headers["x-ws-client-secret"];
  if (clientId) {
    return authenticateIdentifiedRequest(clientId, clientSecret, req);
  }
  const authHeader = req.headers["authorization"];
  if (authHeader?.startsWith("Basic ")) {
    const decoded = Buffer.from(authHeader.slice(6), "base64").toString("utf-8");
    const colonIndex = decoded.indexOf(":");
    if (colonIndex > 0) {
      const basicId = decoded.slice(0, colonIndex);
      const basicSecret = decoded.slice(colonIndex + 1);
      return authenticateIdentifiedRequest(basicId, basicSecret, req);
    }
  }
  return { success: false, error: "Missing credentials", errorCode: "MISSING_CREDENTIALS" };
}
async function authenticateIdentifiedRequest(clientId, clientSecret, req) {
  const credential = await storage.wsClientCredentials.getByClientKey(clientId);
  if (!credential) {
    return { success: false, error: "Invalid credentials", errorCode: "INVALID_CREDENTIALS" };
  }
  const client = await storage.wsClients.get(credential.clientId);
  if (!client) {
    return { success: false, error: "Client not found", errorCode: "CLIENT_NOT_FOUND", credential };
  }
  if (requiresFreemanBearerAuthorization(client)) {
    return authenticateSelectedClient(req, client, credential);
  }
  if (!clientSecret) {
    return {
      success: false,
      error: "Missing credentials",
      errorCode: "MISSING_CREDENTIALS",
      client,
      credential
    };
  }
  return authenticateWithCredentials(clientId, clientSecret, req);
}
function freemanAuthorizationConfigId(client) {
  const value = client.data?.[FREEMAN_AUTHORIZATION_CONFIG_KEY];
  return typeof value === "string" && value.trim() ? value.trim() : void 0;
}
function requiresFreemanBearerAuthorization(client) {
  return Boolean(freemanAuthorizationConfigId(client));
}
function bearerToken(req) {
  const header = req.headers.authorization;
  const match = typeof header === "string" ? /^Bearer\s+(\S+)\s*$/i.exec(header) : null;
  return match?.[1];
}
function freemanFailure(client, credential, error, errorCode) {
  return { success: false, error, errorCode, client, credential };
}
async function authenticateFreemanBearer(req, client, credential, configId) {
  const token = bearerToken(req);
  if (!token) {
    return freemanFailure(
      client,
      credential,
      "A valid Authorization: Bearer header is required.",
      "FREEMAN_BEARER_REQUIRED"
    );
  }
  let response;
  try {
    response = await wcRequest({
      vendor: { configId },
      operation: FREEMAN_AUTHORIZATION_OPERATION,
      args: { bearerCredential: token }
    });
  } catch {
    return freemanFailure(
      client,
      credential,
      "The configured Freeman bearer authorization connection could not be used.",
      "FREEMAN_AUTH_CONFIGURATION_UNAVAILABLE"
    );
  }
  const result = response.value;
  if (!result) {
    return freemanFailure(
      client,
      credential,
      "The Freeman bearer authorization service did not return an answer.",
      "FREEMAN_AUTH_NO_ANSWER"
    );
  }
  if (result.outcome === "network_error") {
    return freemanFailure(
      client,
      credential,
      "The Freeman bearer authorization service could not be reached.",
      "FREEMAN_AUTH_NETWORK_ERROR"
    );
  }
  if (result.outcome === "malformed_response") {
    return freemanFailure(
      client,
      credential,
      "The Freeman bearer authorization service returned invalid JSON.",
      "FREEMAN_AUTH_INVALID_JSON"
    );
  }
  if (result.status !== 200) {
    return freemanFailure(
      client,
      credential,
      result.status === void 0 ? "The Freeman bearer authorization service returned no HTTP status." : `The Freeman bearer authorization service returned HTTP ${result.status}; expected HTTP 200.`,
      "FREEMAN_AUTH_HTTP_STATUS"
    );
  }
  if (!result.success || result.outcome !== "success") {
    return freemanFailure(
      client,
      credential,
      "The Freeman bearer authorization service refused the request.",
      "FREEMAN_AUTH_REFUSED"
    );
  }
  return void 0;
}
async function authenticateWithCredentials(clientKey, clientSecret, req) {
  const validation = await storage.wsClientCredentials.validateSecret(clientKey, clientSecret);
  if (!validation.valid || !validation.credential) {
    return { success: false, error: "Invalid credentials", errorCode: "INVALID_CREDENTIALS" };
  }
  const credential = validation.credential;
  const client = await storage.wsClients.get(credential.clientId);
  if (!client) {
    return { success: false, error: "Client not found", errorCode: "CLIENT_NOT_FOUND", credential };
  }
  return authenticateSelectedClient(req, client, credential);
}
async function authenticateSelectedClient(req, client, credential) {
  if (client.status !== "active") {
    return { success: false, error: "Client is not active", errorCode: "CLIENT_INACTIVE", client, credential };
  }
  if (client.ipAllowlistEnabled) {
    const clientIp = getClientIp(req);
    const isAllowed = await storage.wsClientIpRules.isIpAllowed(client.id, clientIp);
    if (!isAllowed) {
      return { success: false, error: "IP address not allowed", errorCode: "IP_NOT_ALLOWED", client, credential };
    }
  }
  const freemanConfigId = freemanAuthorizationConfigId(client);
  if (freemanConfigId && requiresFreemanBearerAuthorization(client)) {
    const failure = await authenticateFreemanBearer(
      req,
      client,
      credential,
      freemanConfigId
    );
    if (failure) return failure;
  }
  try {
    await storage.wsClientCredentials.recordUsage(credential.id);
  } catch (error) {
    logger.warn("Failed to record web service credential usage", {
      credentialId: credential.id,
      error: error instanceof Error ? error.message : String(error)
    });
  }
  return { success: true, client, credential };
}
function createWebServiceAuthMiddleware() {
  return async (req, res, next) => {
    const ipAddress = getClientIp(req);
    const startTime = Date.now();
    try {
      const result = await authenticateRequest(req);
      if (!result.success) {
        const duration = Date.now() - startTime;
        logWsRequest({
          clientId: result.client?.id || null,
          clientName: result.client?.name || null,
          credentialId: result.credential?.id || null,
          method: req.method,
          path: req.originalUrl,
          status: 401,
          duration,
          ipAddress,
          errorCode: result.errorCode,
          errorMessage: result.error
        });
        return res.status(401).json({
          error: result.error,
          code: result.errorCode
        });
      }
      const client = result.client;
      const credential = result.credential;
      const context = {
        clientId: client.id,
        clientName: client.name,
        credentialId: credential.id,
        ipAddress
      };
      res.locals.wsStartTime = startTime;
      res.locals.wsContext = context;
      webServiceContext.run(context, () => {
        next();
      });
    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error("Web service authentication error", { error, ipAddress, path: req.path });
      logWsRequest({
        clientId: null,
        clientName: null,
        credentialId: null,
        method: req.method,
        path: req.originalUrl,
        status: 500,
        duration,
        ipAddress,
        errorCode: "AUTH_ERROR",
        errorMessage: "Authentication error"
      });
      return res.status(500).json({
        error: "Authentication error",
        code: "AUTH_ERROR"
      });
    }
  };
}
function requireWebServiceAuth() {
  return createWebServiceAuthMiddleware();
}

export {
  getWebServiceContext,
  requiresFreemanBearerAuthorization,
  requireWebServiceAuth
};
