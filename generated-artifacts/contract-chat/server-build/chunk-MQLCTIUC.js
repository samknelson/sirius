import {
  init_logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/saml-roundtrip.ts
import { randomUUID } from "node:crypto";
function setSamlCallbackPath(path) {
  mountedPath = path;
}
function getMountedSamlCallbackPath() {
  return mountedPath;
}
function samlMilestone(req, operation, details = {}) {
  try {
    storageLogger.info(`SAML roundtrip: ${operation}`, {
      module: "auth",
      operation: `saml_${operation}`,
      description: `SAML roundtrip: ${operation}`,
      method: req.method,
      callbackOrigin: getEnvironmentVariable("PUBLIC_URL"),
      callbackPath: mountedPath ?? getEnvironmentVariable("SAML_CALLBACK_PATH") ?? "/api/auth/saml/callback",
      // Host is untrusted input; URL parsing strips userinfo/path/query.
      receivedOrigin: new URL(`${req.protocol}://${req.get("host")}`).origin,
      ...details
    });
  } catch {
  }
}
function samlHandoffFailure(req, res, code) {
  const reference = `SAML-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
  samlMilestone(req, code, { reference, authenticated: !!req.isAuthenticated?.() });
  res.redirect(303, `/auth-error?error=${code}&ref=${reference}`);
}
var mountedPath, observeSamlCallback, samlHandoffError;
var init_saml_roundtrip = __esm({
  "server/auth/saml-roundtrip.ts"() {
    init_logger();
    init_env_registry();
    observeSamlCallback = (req, _res, next) => {
      const path = mountedPath ?? getEnvironmentVariable("SAML_CALLBACK_PATH") ?? "/api/auth/saml/callback";
      const normalized = (value) => value.toLowerCase().replace(/\/$/, "");
      if (normalized(req.path) === normalized(path)) samlMilestone(req, "callback_received");
      next();
    };
    samlHandoffError = (_error, req, res, next) => {
      if (res.headersSent) return next(_error);
      samlHandoffFailure(req, res, "saml_handoff_failed");
    };
  }
});

export {
  setSamlCallbackPath,
  getMountedSamlCallbackPath,
  samlMilestone,
  samlHandoffFailure,
  observeSamlCallback,
  samlHandoffError,
  init_saml_roundtrip
};
