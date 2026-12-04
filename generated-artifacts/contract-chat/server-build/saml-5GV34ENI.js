import {
  init_provisioning,
  maybeProvisionUser,
  reconcileMappedRoles
} from "./chunk-3IMXOOBP.js";
import "./chunk-RYGLEAUU.js";
import {
  init_saml_roundtrip,
  samlHandoffError,
  samlHandoffFailure,
  samlMilestone,
  setSamlCallbackPath
} from "./chunk-MQLCTIUC.js";
import "./chunk-AEREPK3C.js";
import {
  init_component_cache,
  init_storage,
  isComponentEnabledSync,
  storage
} from "./chunk-ENP6X6TC.js";
import "./chunk-23KCD6S2.js";
import "./chunk-VFQKRVXE.js";
import "./chunk-A724DKHD.js";
import "./chunk-RXS2ZUZL.js";
import "./chunk-ETPTI6OW.js";
import "./chunk-I6KJBDFJ.js";
import "./chunk-D7ZWKCTG.js";
import "./chunk-BZPZVCX3.js";
import "./chunk-FG6VY5O7.js";
import "./chunk-HN6H6RFX.js";
import "./chunk-75MDI2AZ.js";
import "./chunk-5NW7UXUA.js";
import "./chunk-VFJF2TO2.js";
import "./chunk-LTVTB7BY.js";
import {
  getRequestContext,
  init_request_context
} from "./chunk-7WLAAWRF.js";
import "./chunk-MGMNK4CV.js";
import "./chunk-3FHWSXAG.js";
import "./chunk-467LYBH2.js";
import {
  init_logger,
  logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import "./chunk-3S4U5QUF.js";
import "./chunk-HVPAGSF3.js";
import "./chunk-7LNVDT3B.js";
import "./chunk-2UOXFU6C.js";
import "./chunk-CGUPOOHA.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import "./chunk-SXDM5BWQ.js";
import "./chunk-FJFQW5GF.js";
import "./chunk-YNIAVKDD.js";
import "./chunk-Z2MP52HR.js";
import "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/providers/saml-error-categories.ts
function categorizeSamlError(message) {
  const m = message.toLowerCase();
  if (m.includes("audience")) {
    return { category: "audience_mismatch", reason: "Audience mismatch: the identity provider's Audience URI (SP Entity ID) does not match this application's issuer. Make both sides identical." };
  }
  if (m.includes("signature")) {
    return { category: "invalid_signature", reason: "Signature validation failed: the response/assertion signature does not verify against the configured IdP certificate, or a required signature is missing. Check the certificate pasted in SAML_CERT and that the IdP signs the assertion." };
  }
  if (m.includes("cert")) {
    return { category: "certificate_problem", reason: "Certificate problem: the configured IdP signing certificate is missing or invalid (SAML_CERT)." };
  }
  if (m.includes("expired") || m.includes("not yet valid") || m.includes("notbefore")) {
    return { category: "assertion_timing", reason: "Assertion timing rejected (expired or not yet valid): usually clock skew between the identity provider and this server, or a stale/replayed response." };
  }
  if (m.includes("recipient") || m.includes("destination")) {
    return { category: "recipient_mismatch", reason: "Recipient/Destination mismatch: the identity provider is posting to a different callback URL than this application expects. The Single sign-on (ACS) URL must exactly match the application's callback URL." };
  }
  if (m.includes("inresponseto")) {
    return { category: "in_response_to", reason: "InResponseTo validation failed: the response does not match an outstanding login request (IdP-initiated flow or an expired login attempt)." };
  }
  if (m.includes("missing") && m.includes("assertion")) {
    return { category: "missing_assertion", reason: "The sign-in response contained no SAML assertion (malformed or truncated response from the identity provider)." };
  }
  if (m.includes("status")) {
    return { category: "idp_status_error", reason: "The identity provider returned a non-success SAML status. Check the IdP-side assignment/configuration for this user and application." };
  }
  return { category: "unrecognized", reason: "Unrecognized SAML error \u2014 see the full error and SAML response in the log entry's metadata." };
}
var init_saml_error_categories = __esm({
  "server/auth/providers/saml-error-categories.ts"() {
    "use strict";
  }
});

// server/auth/providers/saml.ts
import passport from "passport";
import { Strategy as SamlStrategy } from "@node-saml/passport-saml";
function decodeSamlResponse(raw) {
  if (typeof raw !== "string" || !raw) return void 0;
  try {
    return Buffer.from(raw, "base64").toString("utf8");
  } catch {
    return void 0;
  }
}
function captureSamlDebugLog(req, outcome, options = {}) {
  try {
    if (!isComponentEnabledSync("debug")) return;
    const context = getRequestContext();
    const samlResponseRaw = req.body?.SAMLResponse;
    const relayState = typeof req.body?.RelayState === "string" ? req.body.RelayState : void 0;
    storageLogger.info(`SAML debug capture [${outcome}]`, {
      module: SAML_DEBUG_MODULE,
      operation: outcome,
      description: `SAML login attempt outcome: ${outcome}`,
      ip_address: context?.ipAddress ?? req.ip,
      // Full profile — all IdP-sent attributes, not just the ones
      // extractProfileData reads. This is the primary diagnostic payload.
      profileAttributes: options.profile ? { ...options.profile } : null,
      // Raw SAMLResponse so admins can decode/inspect the assertion XML
      samlResponseBase64: typeof samlResponseRaw === "string" ? samlResponseRaw : void 0,
      samlResponseXml: decodeSamlResponse(samlResponseRaw),
      // Useful request context
      relayState,
      matchedEmail: options.matchedEmail,
      matchedUserId: options.matchedUserId !== void 0 ? String(options.matchedUserId) : void 0,
      externalId: options.externalId,
      // One capture contains both the original assertion and the explanation
      // of how its attributes affected roles; no duplicate raw payload log.
      roleReconciliation: options.roleReconciliation,
      // Error context (only populated for saml_error outcome)
      errorCategory: options.errorCategory,
      errorMessage: options.errorMessage
    });
  } catch {
  }
}
function recordSamlFailure(operation, error, req) {
  const reference = `SAML-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const err = error instanceof Error ? error : new Error(String(error));
  const { category, reason } = categorizeSamlError(err.message || "Unknown error");
  const context = getRequestContext();
  const samlResponseRaw = req.body?.SAMLResponse;
  try {
    storageLogger.error(`SAML sign-in failure [${reference}]`, {
      module: "auth",
      operation,
      description: reason,
      ip_address: context?.ipAddress ?? req.ip,
      reference,
      category,
      errorName: err.name,
      errorMessage: err.message,
      errorStack: err.stack,
      relayState: typeof req.body?.RelayState === "string" ? req.body.RelayState : void 0,
      samlResponseXml: decodeSamlResponse(samlResponseRaw),
      samlResponseBase64: typeof samlResponseRaw === "string" ? samlResponseRaw : void 0
    });
  } catch {
  }
  captureSamlDebugLog(req, "saml_error", {
    errorCategory: category,
    errorMessage: err.message
  });
  return { reference, category };
}
function extractProfileData(profile) {
  const externalId = profile.nameID || profile["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier"];
  const email = profile.email || profile["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress"] || profile.nameID;
  const firstName = profile.firstName || profile["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname"] || profile["User.FirstName"];
  const lastName = profile.lastName || profile["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname"] || profile["User.LastName"];
  const displayName = profile.displayName || profile["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name"] || (firstName && lastName ? `${firstName} ${lastName}` : void 0);
  return { externalId, email, firstName, lastName, displayName };
}
function recordAccessDenied(reason, profile, req) {
  const reference = `SAML-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const context = getRequestContext();
  const reasonMessages = {
    missing_external_id: "SAML profile contained no nameID/externalId \u2014 cannot identify the user.",
    identity_found_but_user_missing: "A SAML identity record was found but the linked user account no longer exists.",
    inactive_account: "The account associated with this SAML identity is inactive. Re-activate it in Users to allow sign-in.",
    missing_email: "SAML profile contains no email address and no existing identity link \u2014 cannot provision or match an account.",
    no_provisioned_account: "No pre-provisioned account found for this email address. Create a user account with a matching email to grant access."
  };
  try {
    storageLogger.error(`SAML access denied [${reference}]`, {
      module: "auth",
      operation: "access_denied",
      description: reasonMessages[reason],
      ip_address: context?.ipAddress ?? req.ip,
      reference,
      category: reason,
      attemptedEmail: profile.email,
      attemptedExternalId: profile.externalId
    });
  } catch {
  }
  return reference;
}
async function checkUserAccess(profile) {
  const { externalId, email, firstName, lastName, displayName } = extractProfileData(profile);
  logger.info("SAML Auth attempt", {
    service: "saml-auth",
    externalId,
    email,
    firstName,
    lastName
  });
  if (!externalId) {
    logger.warn("SAML profile missing nameID", { profile });
    return { allowed: false, reason: "missing_external_id", email };
  }
  let identity = await storage.authIdentities.getByProviderAndExternalId("saml", externalId);
  if (identity) {
    const user2 = await storage.users.getUser(identity.userId);
    if (!user2) {
      logger.warn("SAML auth identity found but user missing", { identityId: identity.id });
      return { allowed: false, reason: "identity_found_but_user_missing", email, externalId };
    }
    if (!user2.isActive) {
      logger.info("User account is inactive", { userId: user2.id });
      return { allowed: false, reason: "inactive_account", email, externalId };
    }
    await storage.authIdentities.update(identity.id, {
      email,
      displayName
    });
    await storage.authIdentities.updateLastUsed(identity.id);
    const updatedUser = await storage.users.updateUser(user2.id, {
      email,
      firstName,
      lastName
    });
    await storage.users.updateUserLastLogin(user2.id);
    logLoginEvent(updatedUser, externalId, false);
    const roleReconciliation2 = await reconcileSamlRoles(updatedUser ?? user2, identity, profile);
    return { allowed: true, user: updatedUser, roleReconciliation: roleReconciliation2 };
  }
  if (!email) {
    logger.info("SAML profile missing email, cannot link account", { externalId });
    return { allowed: false, reason: "missing_email", externalId };
  }
  const user = await storage.users.getUserByEmail(email);
  if (!user) {
    const provisioned = await maybeProvisionUser("saml", {
      externalId,
      email,
      firstName,
      lastName,
      displayName
    });
    if (!provisioned) {
      logger.info("No provisioned account found for SAML email", { email });
      return { allowed: false, reason: "no_provisioned_account", email, externalId };
    }
    await storage.users.updateUserLastLogin(provisioned.user.id);
    logLoginEvent(provisioned.user, externalId, true);
    const roleReconciliation2 = await reconcileSamlRoles(provisioned.user, provisioned.identity, profile);
    return { allowed: true, user: provisioned.user, roleReconciliation: roleReconciliation2 };
  }
  if (!user.isActive) {
    logger.info("User account is inactive", { userId: user.id });
    return { allowed: false, reason: "inactive_account", email, externalId };
  }
  logger.info("Linking SAML account to provisioned user", { userId: user.id, email });
  const newIdentity = await storage.authIdentities.create({
    userId: user.id,
    providerType: "saml",
    externalId,
    email,
    displayName
  });
  const linkedUser = await storage.users.updateUser(user.id, {
    email,
    firstName,
    lastName,
    accountStatus: "linked"
  });
  await storage.users.updateUserLastLogin(user.id);
  logLoginEvent(linkedUser, externalId, true);
  const roleReconciliation = await reconcileSamlRoles(linkedUser ?? user, newIdentity, profile);
  return { allowed: true, user: linkedUser, roleReconciliation };
}
async function reconcileSamlRoles(user, identity, profile) {
  try {
    const attributes = {};
    for (const [key, value] of Object.entries(profile)) {
      if (typeof value === "function") continue;
      attributes[key] = value;
    }
    return await reconcileMappedRoles("saml", user, identity, attributes);
  } catch (error) {
    logger.error("SAML role reconciliation failed", { userId: user.id, error });
    const err = error instanceof Error ? error : new Error(String(error));
    return {
      outcome: "error",
      identityId: identity.id,
      error: { name: err.name, message: err.message, stack: err.stack }
    };
  }
}
function logLoginEvent(user, externalId, accountLinked) {
  const userName = user.firstName && user.lastName ? `${user.firstName} ${user.lastName}` : user.email;
  setImmediate(() => {
    const context = getRequestContext();
    storageLogger.info("Authentication event: login", {
      module: "auth",
      operation: "login",
      entityType: "user",
      entityId: user.id,
      details: {
        provider: "saml",
        externalId,
        userName,
        accountLinked
      },
      request: context ? {
        userId: context.userId,
        ip: context.ipAddress
      } : void 0
    });
  });
}
function samlHostBase() {
  return getEnvironmentVariable("PUBLIC_URL");
}
function createProvider(config) {
  return new SamlAuthProvider(config);
}
var STRATEGY_NAME, SAML_DEBUG_MODULE, SamlAuthProvider;
var init_saml = __esm({
  "server/auth/providers/saml.ts"() {
    init_storage();
    init_logger();
    init_request_context();
    init_provisioning();
    init_env_registry();
    init_component_cache();
    init_saml_roundtrip();
    init_saml_error_categories();
    init_saml_error_categories();
    STRATEGY_NAME = "saml";
    SAML_DEBUG_MODULE = "saml_debug";
    SamlAuthProvider = class {
      constructor(config) {
        this.type = "saml";
        /** Path the callback route was mounted on (fixed at boot — see setup). */
        this.mountedCallbackPath = "/api/auth/saml/callback";
        /**
         * Strategy cache key: the resolved (entryPoint, issuer, cert, callbackUrl)
         * tuple that produced the currently-registered passport strategy. When any
         * value changes (e.g. a Variables-table edit), the next request rebuilds
         * the strategy — construction is cheap and logins are rare.
         */
        this.strategyKey = null;
        this.config = config;
      }
      /**
       * Resolve the SAML variables NOW. Returns the config, or the list of
       * missing variable names when incomplete.
       */
      resolveConfig() {
        const entryPoint = getEnvironmentVariable("SAML_ENTRY_POINT");
        const issuer = getEnvironmentVariable("SAML_ISSUER");
        const cert = getEnvironmentVariable("SAML_CERT");
        const missing = [];
        if (!entryPoint) missing.push("SAML_ENTRY_POINT");
        if (!issuer) missing.push("SAML_ISSUER");
        if (!cert) missing.push("SAML_CERT");
        if (missing.length > 0) return { ok: false, missing };
        return {
          ok: true,
          config: {
            entryPoint,
            issuer,
            cert,
            callbackUrl: `${samlHostBase()}${this.mountedCallbackPath}`
          }
        };
      }
      /**
       * Ensure the passport strategy reflects the currently-resolved config.
       * Returns the missing-variable list when SAML is not configured; in that
       * case callers redirect to the existing saml_not_configured error page.
       */
      ensureStrategy() {
        const resolved = this.resolveConfig();
        if (!resolved.ok) return resolved;
        const { entryPoint, issuer, cert, callbackUrl } = resolved.config;
        const key = JSON.stringify([entryPoint, issuer, cert, callbackUrl]);
        if (key === this.strategyKey) return { ok: true };
        passport.use(STRATEGY_NAME, this.buildStrategy(resolved.config));
        this.strategyKey = key;
        logger.info("SAML strategy (re)built from current configuration", {
          service: "saml-auth",
          entryPoint,
          issuer,
          callbackUrl
        });
        return { ok: true };
      }
      /** Guard wrapper: 503 the flow to the error page when SAML is unconfigured. */
      withConfiguredStrategy(handler) {
        return (req, res, next) => {
          const ensured = this.ensureStrategy();
          if (!ensured.ok) {
            samlMilestone(req, "configuration_unavailable");
            logger.warn("SAML request but SAML is not configured", {
              service: "saml-auth",
              missing: ensured.missing,
              path: req.path
            });
            return res.redirect("/auth-error?error=saml_not_configured");
          }
          return handler(req, res, next);
        };
      }
      buildStrategy(resolved) {
        return new SamlStrategy(
          {
            entryPoint: resolved.entryPoint,
            issuer: resolved.issuer,
            idpCert: resolved.cert,
            callbackUrl: resolved.callbackUrl,
            wantAuthnResponseSigned: false,
            wantAssertionsSigned: true,
            signatureAlgorithm: "sha256",
            identifierFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
            // passReqToCallback lets the verify functions receive req so that
            // recordAccessDenied can capture IP/context and store the reference id
            // on the request for the outer callback handler to read.
            passReqToCallback: true
          },
          (req, profile, done) => {
            (async () => {
              try {
                if (!profile) {
                  return done(null, void 0);
                }
                const samlProfile = profile;
                samlMilestone(req, "assertion_verified");
                const result = await checkUserAccess(samlProfile);
                if (!result.allowed) {
                  const reference = recordAccessDenied(result.reason, {
                    email: result.email,
                    externalId: result.externalId
                  }, req);
                  req._samlAccessDenied = { reference, reason: result.reason };
                  captureSamlDebugLog(req, "access_denied", {
                    profile: samlProfile,
                    matchedEmail: result.email,
                    externalId: result.externalId
                  });
                  return done(null, void 0);
                }
                const { externalId, email, firstName, lastName } = extractProfileData(samlProfile);
                captureSamlDebugLog(req, "success", {
                  profile: samlProfile,
                  matchedEmail: email,
                  matchedUserId: result.user?.id,
                  externalId,
                  roleReconciliation: result.roleReconciliation
                });
                const sessionUser = {
                  claims: {
                    sub: externalId,
                    email,
                    first_name: firstName,
                    last_name: lastName
                  },
                  dbUser: result.user,
                  providerType: "saml"
                };
                return done(null, sessionUser);
              } catch (error) {
                logger.error("SAML authentication error", { error });
                return done(error);
              }
            })();
          },
          (req, profile, done) => {
            if (!profile) {
              return done(null, void 0);
            }
            const samlProfile = profile;
            const { externalId, email, firstName, lastName } = extractProfileData(samlProfile);
            const sessionUser = {
              claims: {
                sub: externalId,
                email,
                first_name: firstName,
                last_name: lastName
              },
              providerType: "saml"
            };
            return done(null, sessionUser);
          }
        );
      }
      async setup(app) {
        this.mountedCallbackPath = getEnvironmentVariable("SAML_CALLBACK_PATH") || this.config.callbackPath || "/api/auth/saml/callback";
        const callbackPath = this.mountedCallbackPath;
        setSamlCallbackPath(callbackPath);
        app.post(callbackPath, this.getCallbackHandler());
        app.get(callbackPath, (req, res) => {
          if (req.isAuthenticated?.()) return res.redirect("/");
          if (typeof req.query.SAMLResponse === "string") {
            samlMilestone(req, "wrong_binding");
            logger.warn("SAML response received via GET (Redirect binding); ACS requires POST", {
              service: "saml-auth"
            });
            return res.redirect("/auth-error?error=saml_wrong_binding");
          }
          logger.info("GET on SAML callback path; redirecting to SP-initiated login", {
            service: "saml-auth"
          });
          res.redirect("/api/auth/saml/login");
        });
        app.get("/api/auth/saml/metadata", (req, res) => {
          const issuer = getEnvironmentVariable("SAML_ISSUER") || samlHostBase();
          const callbackUrl = `${samlHostBase()}${this.mountedCallbackPath}`;
          res.type("application/xml");
          const metadata = `<?xml version="1.0"?>
<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata" entityID="${issuer}">
  <SPSSODescriptor protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">
    <AssertionConsumerService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="${callbackUrl}" index="0"/>
  </SPSSODescriptor>
</EntityDescriptor>`;
          res.send(metadata);
        });
        app.get("/api/auth/saml/login", this.getLoginHandler());
        app.get("/api/auth/saml/complete", (req, res) => {
          res.set("Cache-Control", "no-store");
          if (!req.isAuthenticated?.() || !req.user?.dbUser?.id) {
            return samlHandoffFailure(req, res, "saml_session_missing");
          }
          samlMilestone(req, "session_restored", { authenticated: true });
          res.redirect("/");
        });
        app.use(callbackPath, samlHandoffError);
        app.use("/api/auth/saml/complete", samlHandoffError);
        const bootResolved = this.resolveConfig();
        logger.info("SAML auth provider initialized", {
          service: "saml-auth",
          configuredAtBoot: bootResolved.ok,
          missingAtBoot: bootResolved.ok ? void 0 : bootResolved.missing,
          callbackPath
        });
      }
      getLoginHandler() {
        const handler = this.withConfiguredStrategy((req, res, next) => {
          passport.authenticate(STRATEGY_NAME, {
            additionalParams: {}
          })(req, res, (error) => {
            if (error) return samlHandoffFailure(req, res, "saml_handoff_failed");
            next();
          });
        });
        return (req, res, next) => {
          samlMilestone(req, "initiation");
          try {
            handler(req, res, next);
          } catch {
            samlHandoffFailure(req, res, "saml_handoff_failed");
          }
        };
      }
      getCallbackHandler() {
        const handler = this.withConfiguredStrategy((req, res, next) => {
          const hasResponse = typeof req.body?.SAMLResponse === "string" && !!req.body.SAMLResponse.trim();
          samlMilestone(req, "verification_started", { hasResponse });
          if (!hasResponse) return samlHandoffFailure(req, res, "saml_response_missing");
          passport.authenticate(
            STRATEGY_NAME,
            { session: false },
            (err, user, info) => {
              if (err) {
                samlMilestone(req, "verification_failed");
                logger.error("SAML callback error", { error: err });
                const { reference, category } = recordSamlFailure("saml_callback_failed", err, req);
                return res.redirect(
                  `/auth-error?error=saml_callback_failed&ref=${reference}&category=${category}`
                );
              }
              if (!user) {
                const denial = req._samlAccessDenied;
                if (denial) {
                  samlMilestone(req, "access_denied");
                  const params = new URLSearchParams({
                    error: "access_denied",
                    ref: denial.reference
                  });
                  if (denial.reason === "inactive_account") params.set("category", denial.reason);
                  return res.redirect(`/auth-error?${params}`);
                }
                samlMilestone(req, "verification_rejected");
                const syntheticErr = new Error(
                  info?.message || "SAML authentication rejected"
                );
                const { reference, category } = recordSamlFailure("saml_failed", syntheticErr, req);
                return res.redirect(
                  `/auth-error?error=saml_failed&ref=${reference}&category=${category}`
                );
              }
              req.logIn(user, { session: true }, (loginErr) => {
                if (loginErr) {
                  samlMilestone(req, "session_failed", { authenticated: false });
                  logger.error("SAML session login error", { error: loginErr });
                  const { reference, category } = recordSamlFailure("session_failed", loginErr, req);
                  return res.redirect(
                    `/auth-error?error=session_failed&ref=${reference}&category=${category}`
                  );
                }
                samlMilestone(req, "session_established", { authenticated: true });
                res.redirect(303, "/api/auth/saml/complete");
              });
            }
          )(req, res, next);
        });
        return (req, res, next) => {
          try {
            handler(req, res, next);
          } catch {
            samlHandoffFailure(req, res, "saml_handoff_failed");
          }
        };
      }
      getLogoutHandler() {
        return async (req, res) => {
          const user = req.user;
          if (user) {
            logger.info("SAML logout", {
              service: "saml-auth",
              userId: user.dbUser?.id,
              externalId: user.claims?.sub
            });
          }
          req.logout((err) => {
            if (err) {
              logger.error("SAML logout error", { error: err });
            }
            req.session?.destroy((sessionErr) => {
              if (sessionErr) {
                logger.error("Session destruction error", { error: sessionErr });
              }
              res.redirect("/");
            });
          });
        };
      }
    };
  }
});
init_saml();
export {
  categorizeSamlError,
  createProvider
};
