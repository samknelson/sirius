import {
  getSessionIdleTimeoutSettings,
  init_session_idle_timeout
} from "./chunk-M5UZXJZK.js";
import {
  captureAppliedRestartVariable,
  init_env_restart_pending
} from "./chunk-67C2XCPU.js";
import {
  VerifiedAccountRefusal,
  init_account_refusal,
  recordAccountRefusal
} from "./chunk-CMUSME5H.js";
import {
  init_provisioning,
  maybeProvisionUser
} from "./chunk-3IMXOOBP.js";
import {
  WEB_SERVICE_BASE_PATH,
  init_base_path
} from "./chunk-3N7H2GS5.js";
import {
  getSessionAuthenticationContext,
  init_session_authentication_context,
  init_session_ip,
  init_storage,
  normalizeSessionIp,
  runWithSessionAuthentication,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  endSessionSocketAuthority,
  init_socket_authority
} from "./chunk-I6KJBDFJ.js";
import {
  currentSessionAccounts,
  init_account_authority,
  withRequestAccounts
} from "./chunk-LTVTB7BY.js";
import {
  captureRequestIpContext,
  getRequestContext,
  init_request_context,
  requestContext
} from "./chunk-7WLAAWRF.js";
import {
  init_logger,
  logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/session-store.ts
import session from "express-session";
var getStorage, StorageSessionStore;
var init_session_store = __esm({
  "server/auth/session-store.ts"() {
    "use strict";
    init_logger();
    init_storage();
    init_session_idle_timeout();
    init_account_authority();
    getStorage = () => storage;
    StorageSessionStore = class extends session.Store {
      constructor(options) {
        super();
        this.ttlMs = options.ttlMs;
      }
      getExpireTime(sess) {
        const expires = sess?.cookie?.expires;
        if (expires) {
          const d = new Date(expires);
          if (!isNaN(d.getTime())) return d;
        }
        return new Date(Date.now() + this.ttlMs);
      }
      getAcceptedActivityExpireTime(settings) {
        const durationMs = settings.enabled ? Math.min(this.ttlMs, settings.timeoutMinutes * 6e4) : this.ttlMs;
        return new Date(Date.now() + durationMs);
      }
      isAuthenticated(sess) {
        return Boolean(sess?.passport?.user);
      }
      async applyAuthenticatedActivity(sid, sess, settings, renew) {
        if (!this.isAuthenticated(sess)) return sess;
        const now = Date.now();
        const previous = Date.parse(sess.sessionIdleLastActivityAt ?? "");
        if (settings.enabled && Number.isFinite(previous) && now - previous > settings.timeoutMinutes * 6e4) {
          await getStorage().sessions.deleteSession(sid, "idle timeout");
          return null;
        }
        if (!renew) return sess;
        sess.sessionIdleLastActivityAt = new Date(now).toISOString();
        const expire = this.getAcceptedActivityExpireTime(settings);
        sess.cookie.expires = expire;
        await getStorage().sessions.upsertSession(sid, sess, expire);
        return sess;
      }
      get(sid, callback) {
        getStorage().sessions.getSessionData(sid).then(async (value) => {
          const sess = value;
          if (!sess) return null;
          if (this.isAuthenticated(sess) && !await currentSessionAccounts(sess)) return null;
          const settings = await getSessionIdleTimeoutSettings(getStorage());
          return this.applyAuthenticatedActivity(sid, sess, settings, false);
        }).then((sess) => callback(null, sess)).catch((err) => {
          logger.error("Session store get failed", { service: "session-store", error: err instanceof Error ? err.message : String(err) });
          callback(err);
        });
      }
      set(sid, sess, callback) {
        getSessionIdleTimeoutSettings(getStorage()).then(async (settings) => {
          if (sess.sessionIdleReadOnlyCheck) {
            delete sess.sessionIdleReadOnlyCheck;
            return;
          }
          if (!this.isAuthenticated(sess)) {
            await getStorage().sessions.upsertSession(sid, sess, this.getExpireTime(sess));
            return;
          }
          await this.applyAuthenticatedActivity(sid, sess, settings, true);
        }).then(() => callback?.()).catch((err) => {
          logger.error("Session store set failed", { service: "session-store", error: err instanceof Error ? err.message : String(err) });
          callback?.(err);
        });
      }
      destroy(sid, callback) {
        getStorage().sessions.deleteSession(sid, "logout").then(() => callback?.()).catch((err) => {
          logger.error("Session store destroy failed", { service: "session-store", error: err instanceof Error ? err.message : String(err) });
          callback?.(err);
        });
      }
      touch(sid, sess, callback) {
        getSessionIdleTimeoutSettings(getStorage()).then(async (settings) => {
          if (sess.sessionIdleReadOnlyCheck) {
            delete sess.sessionIdleReadOnlyCheck;
            return;
          }
          if (!this.isAuthenticated(sess)) {
            await getStorage().sessions.touchSession(sid, this.getExpireTime(sess), { ipOnly: true });
            return;
          }
          await this.applyAuthenticatedActivity(sid, sess, settings, true);
        }).then(() => callback?.()).catch((err) => {
          logger.error("Session store touch failed", { service: "session-store", error: err instanceof Error ? err.message : String(err) });
          callback?.(err);
        });
      }
    };
  }
});

// server/auth/config.ts
import { z } from "zod";
function parseProviderFromEnv(type) {
  switch (type) {
    case "replit": {
      const config = {
        type: "replit",
        enabled: true,
        issuerUrl: getEnvironmentVariable("REPLIT_ISSUER_URL") || getEnvironmentVariable("ISSUER_URL"),
        clientId: getEnvironmentVariable("REPLIT_CLIENT_ID") || getEnvironmentVariable("REPL_ID")
      };
      return config;
    }
    case "okta": {
      const issuerUrl = getEnvironmentVariable("OKTA_ISSUER_URL");
      const clientId = getEnvironmentVariable("OKTA_CLIENT_ID");
      const clientSecret = getEnvironmentVariable("OKTA_CLIENT_SECRET");
      if (!issuerUrl || !clientId || !clientSecret) {
        return null;
      }
      const config = {
        type: "okta",
        enabled: true,
        issuerUrl,
        clientId,
        clientSecret,
        callbackPath: getEnvironmentVariable("OKTA_CALLBACK_PATH")
      };
      return config;
    }
    case "saml": {
      const entryPoint = getEnvironmentVariable("SAML_ENTRY_POINT");
      const issuer = getEnvironmentVariable("SAML_ISSUER");
      const cert = getEnvironmentVariable("SAML_CERT");
      const config = {
        type: "saml",
        enabled: true,
        entryPoint,
        issuer,
        cert,
        callbackPath: getEnvironmentVariable("SAML_CALLBACK_PATH")
      };
      return config;
    }
    case "oauth": {
      const authorizationUrl = getEnvironmentVariable("OAUTH_AUTHORIZATION_URL");
      const tokenUrl = getEnvironmentVariable("OAUTH_TOKEN_URL");
      const userInfoUrl = getEnvironmentVariable("OAUTH_USERINFO_URL");
      const clientId = getEnvironmentVariable("OAUTH_CLIENT_ID");
      const clientSecret = getEnvironmentVariable("OAUTH_CLIENT_SECRET");
      if (!authorizationUrl || !tokenUrl || !userInfoUrl || !clientId || !clientSecret) {
        return null;
      }
      const config = {
        type: "oauth",
        enabled: true,
        authorizationUrl,
        tokenUrl,
        userInfoUrl,
        clientId,
        clientSecret,
        scope: getEnvironmentVariable("OAUTH_SCOPE"),
        callbackPath: getEnvironmentVariable("OAUTH_CALLBACK_PATH")
      };
      return config;
    }
    case "local": {
      const config = {
        type: "local",
        enabled: getEnvironmentVariable("AUTH_LOCAL_ENABLED") !== "false",
        pepper: getEnvironmentVariable("AUTH_LOCAL_PEPPER")
      };
      return config.enabled ? config : null;
    }
    case "clerk": {
      const isProd = getEnvironmentVariable("NODE_ENV") === "production";
      const publishableKey = isProd ? getEnvironmentVariable("CLERK_PUBLISHABLE_KEY_PROD") || getEnvironmentVariable("CLERK_PUBLISHABLE_KEY") || getEnvironmentVariable("VITE_CLERK_PUBLISHABLE_KEY") : getEnvironmentVariable("CLERK_PUBLISHABLE_KEY") || getEnvironmentVariable("VITE_CLERK_PUBLISHABLE_KEY");
      const secretKey = isProd ? getEnvironmentVariable("CLERK_SECRET_KEY_PROD") || getEnvironmentVariable("CLERK_SECRET_KEY") : getEnvironmentVariable("CLERK_SECRET_KEY");
      if (!publishableKey || !secretKey) {
        return null;
      }
      const config = {
        type: "clerk",
        enabled: true,
        publishableKey,
        secretKey
      };
      return config;
    }
    default:
      return null;
  }
}
function loadAuthConfig() {
  const authProviderEnv = getEnvironmentVariable("AUTH_PROVIDER") || "replit";
  const enabledProviders = authProviderEnv.split(",").map((p) => p.trim());
  const providers = [];
  for (const providerType of enabledProviders) {
    const config2 = parseProviderFromEnv(providerType);
    if (config2) {
      providers.push(config2);
    }
  }
  if (providers.length === 0) {
    const replitConfig = parseProviderFromEnv("replit");
    if (replitConfig) {
      providers.push(replitConfig);
    } else {
      throw new Error("No auth providers configured. Set AUTH_PROVIDER environment variable.");
    }
  }
  const defaultProvider = getEnvironmentVariable("AUTH_DEFAULT_PROVIDER") || providers.find((p) => p.isDefault)?.type || providers[0]?.type;
  if (defaultProvider && providers.length > 0) {
    const defaultConfig = providers.find((p) => p.type === defaultProvider);
    if (defaultConfig) {
      defaultConfig.isDefault = true;
    }
  }
  let sessionSecret = getEnvironmentVariable("SESSION_SECRET");
  if (!sessionSecret) {
    const allowInsecure = getEnvironmentVariable("ALLOW_INSECURE_SESSION_SECRET") === "1";
    if (getEnvironmentVariable("NODE_ENV") === "production" && !allowInsecure) {
      throw new Error("SESSION_SECRET environment variable is required in production");
    }
    if (allowInsecure) {
      console.warn(
        "WARNING: SESSION_SECRET is not set; using insecure fallback because ALLOW_INSECURE_SESSION_SECRET=1. Do NOT use this in production."
      );
    } else {
      console.warn("WARNING: Using fallback SESSION_SECRET for development.");
    }
    sessionSecret = "dev-secret-change-in-production-minimum-32-chars";
  }
  const config = {
    sessionSecret,
    sessionTtl: (() => {
      const ttl = getEnvironmentVariable("SESSION_TTL");
      return ttl ? parseInt(ttl, 10) : void 0;
    })(),
    providers,
    defaultProvider
  };
  const result = authConfigSchema.safeParse(config);
  if (!result.success) {
    console.error("Auth config validation errors:", result.error.format());
    throw new Error(`Invalid auth configuration: ${result.error.message}`);
  }
  return result.data;
}
var baseProviderSchema, replitProviderSchema, oktaProviderSchema, samlProviderSchema, oauthProviderSchema, localProviderSchema, clerkProviderSchema, providerConfigSchema, authConfigSchema;
var init_config = __esm({
  "server/auth/config.ts"() {
    "use strict";
    init_env_registry();
    baseProviderSchema = z.object({
      enabled: z.boolean().default(true),
      isDefault: z.boolean().optional()
    });
    replitProviderSchema = baseProviderSchema.extend({
      type: z.literal("replit"),
      issuerUrl: z.string().url().optional(),
      clientId: z.string().optional()
    });
    oktaProviderSchema = baseProviderSchema.extend({
      type: z.literal("okta"),
      issuerUrl: z.string().url(),
      clientId: z.string(),
      clientSecret: z.string(),
      callbackPath: z.string().optional()
    });
    samlProviderSchema = baseProviderSchema.extend({
      type: z.literal("saml"),
      // Optional: the SAML provider resolves these at request time so that
      // Variables-table (ENV_SAML_*) overrides work without a restart. Being
      // listed in AUTH_PROVIDER is enough to register the provider.
      entryPoint: z.string().url().optional(),
      issuer: z.string().optional(),
      cert: z.string().optional(),
      callbackPath: z.string().optional()
    });
    oauthProviderSchema = baseProviderSchema.extend({
      type: z.literal("oauth"),
      authorizationUrl: z.string().url(),
      tokenUrl: z.string().url(),
      userInfoUrl: z.string().url(),
      clientId: z.string(),
      clientSecret: z.string(),
      scope: z.string().optional(),
      callbackPath: z.string().optional()
    });
    localProviderSchema = baseProviderSchema.extend({
      type: z.literal("local"),
      pepper: z.string().optional()
    });
    clerkProviderSchema = baseProviderSchema.extend({
      type: z.literal("clerk"),
      publishableKey: z.string(),
      secretKey: z.string()
    });
    providerConfigSchema = z.discriminatedUnion("type", [
      replitProviderSchema,
      oktaProviderSchema,
      samlProviderSchema,
      oauthProviderSchema,
      localProviderSchema,
      clerkProviderSchema
    ]);
    authConfigSchema = z.object({
      sessionSecret: z.string().min(32),
      sessionTtl: z.number().positive().optional(),
      providers: z.array(providerConfigSchema).min(1),
      defaultProvider: z.enum(["replit", "okta", "saml", "oauth", "local", "clerk"]).optional()
    });
  }
});

// server/auth/providers/replit.ts
import * as client from "openid-client";
import { Strategy } from "openid-client/passport";
import passport from "passport";
import memoize from "memoizee";
async function discoverOidcConfig(issuerUrl, clientId) {
  return client.discovery(new URL(issuerUrl), clientId);
}
function updateUserSession(user, tokens) {
  user.claims = tokens.claims();
  user.access_token = tokens.access_token;
  user.refresh_token = tokens.refresh_token;
  user.expires_at = user.claims?.exp;
  user.providerType = "replit";
}
async function checkUserAccess(claims) {
  const externalId = claims["sub"];
  const email = claims["email"];
  if (!externalId) return { allowed: false, reason: "missing_external_id" };
  logger.info("Replit Auth attempt", {
    externalId,
    email,
    firstName: claims["first_name"],
    lastName: claims["last_name"]
  });
  let identity = await storage.authIdentities.getByProviderAndExternalId("replit", externalId);
  if (identity) {
    const user2 = await storage.users.getUser(identity.userId);
    if (!user2) {
      logger.warn("Auth identity found but user missing", { identityId: identity.id });
      return { allowed: false, reason: "identity_found_but_user_missing" };
    }
    if (!user2.isActive) {
      logger.info("User account is inactive", { userId: user2.id });
      return { allowed: false, reason: "inactive_account" };
    }
    await storage.authIdentities.update(identity.id, {
      email,
      displayName: `${claims["first_name"] || ""} ${claims["last_name"] || ""}`.trim() || void 0,
      profileImageUrl: claims["profile_image_url"]
    });
    await storage.authIdentities.updateLastUsed(identity.id);
    const updatedUser = await storage.users.updateUser(user2.id, {
      email,
      firstName: claims["first_name"],
      lastName: claims["last_name"],
      profileImageUrl: claims["profile_image_url"]
    });
    await storage.users.updateUserLastLogin(user2.id);
    logLoginEvent(updatedUser, externalId, false);
    return { allowed: true, user: updatedUser };
  }
  if (!email) return { allowed: false, reason: "missing_email" };
  const user = await storage.users.getUserByEmail(email);
  if (!user) {
    const provisioned = await maybeProvisionUser("replit", {
      externalId,
      email,
      firstName: claims["first_name"],
      lastName: claims["last_name"],
      displayName: `${claims["first_name"] || ""} ${claims["last_name"] || ""}`.trim() || void 0,
      profileImageUrl: claims["profile_image_url"]
    });
    if (!provisioned) {
      logger.info("No provisioned account found for email", { email });
      return { allowed: false, reason: "no_provisioned_account" };
    }
    await storage.users.updateUserLastLogin(provisioned.user.id);
    logLoginEvent(provisioned.user, externalId, true);
    return { allowed: true, user: provisioned.user };
  }
  if (!user.isActive) {
    logger.info("User account is inactive", { userId: user.id });
    return { allowed: false, reason: "inactive_account" };
  }
  logger.info("Linking Replit account to provisioned user", { userId: user.id });
  await storage.authIdentities.create({
    userId: user.id,
    providerType: "replit",
    externalId,
    email,
    displayName: `${claims["first_name"] || ""} ${claims["last_name"] || ""}`.trim() || void 0,
    profileImageUrl: claims["profile_image_url"]
  });
  const linkedUser = await storage.users.updateUser(user.id, {
    email,
    firstName: claims["first_name"],
    lastName: claims["last_name"],
    profileImageUrl: claims["profile_image_url"],
    accountStatus: "linked"
  });
  await storage.users.updateUserLastLogin(user.id);
  logLoginEvent(linkedUser, externalId, true);
  return { allowed: true, user: linkedUser };
}
function logLoginEvent(user, externalId, accountLinked) {
  const userName = user.firstName && user.lastName ? `${user.firstName} ${user.lastName}` : user.email;
  setImmediate(() => {
    const context = getRequestContext();
    storageLogger.info("Authentication event: login", {
      module: "auth",
      operation: "login",
      entity_id: user.id,
      description: accountLinked ? `User logged in (account linked): ${userName}` : `User logged in: ${userName}`,
      user_id: user.id,
      user_email: user.email,
      ip_address: context?.ipAddress,
      meta: {
        userId: user.id,
        email: user.email,
        externalId,
        accountLinked,
        provider: "replit"
      }
    });
  });
}
function createProvider(config) {
  const issuerUrl = config.issuerUrl || getEnvironmentVariable("ISSUER_URL") || "https://replit.com/oidc";
  const clientId = config.clientId || getEnvironmentVariable("REPL_ID");
  const registeredStrategies = /* @__PURE__ */ new Set();
  let oidcConfig = null;
  const ensureStrategy = (domain) => {
    const strategyName = `replitauth:${domain}`;
    if (!registeredStrategies.has(strategyName) && oidcConfig) {
      const verify = async (tokens, verified) => {
        const user = {};
        updateUserSession(user, tokens);
        const accessCheck = await checkUserAccess(tokens.claims());
        if (!accessCheck.allowed) {
          return verified(
            new VerifiedAccountRefusal(recordAccountRefusal("replit", accessCheck.reason, {
              externalId: user.claims?.sub,
              email: user.claims?.email
            })),
            false
          );
        }
        user.dbUser = accessCheck.user;
        verified(null, user);
      };
      const strategy = new Strategy(
        {
          name: strategyName,
          config: oidcConfig,
          scope: "openid email profile offline_access",
          callbackURL: `https://${domain}/api/callback`
        },
        verify
      );
      passport.use(strategy);
      registeredStrategies.add(strategyName);
    }
  };
  return {
    type: "replit",
    async setup(app) {
      oidcConfig = await getOidcConfig(issuerUrl, clientId);
      logger.info("Replit auth provider initialized");
    },
    getLoginHandler() {
      return function replitLoginHandler(req, res, next) {
        ensureStrategy(req.hostname);
        passport.authenticate(`replitauth:${req.hostname}`, {
          prompt: "login consent",
          scope: ["openid", "email", "profile", "offline_access"]
        })(req, res, next);
      };
    },
    getCallbackHandler() {
      return function replitCallbackHandler(req, res, next) {
        ensureStrategy(req.hostname);
        passport.authenticate(`replitauth:${req.hostname}`, {
          successReturnToOrRedirect: "/",
          failureRedirect: "/unauthorized"
        })(req, res, (err) => {
          if (err instanceof VerifiedAccountRefusal) {
            return res.redirect(err.redirectUrl);
          }
          if (err) {
            logger.error("Authentication callback error", { error: err.message });
            return res.redirect("/unauthorized");
          }
          next();
        });
      };
    },
    getLogoutHandler() {
      return async (req, res) => {
        const user = req.user;
        const session3 = req.session;
        let logData = null;
        if (user?.claims?.sub) {
          try {
            const externalId = user.claims.sub;
            const wasMasquerading = !!session3.masqueradeUserId;
            let dbUser = user.dbUser;
            if (session3.masqueradeUserId) {
              dbUser = await storage.users.getUser(session3.masqueradeUserId);
            } else if (!dbUser) {
              const identity = await storage.authIdentities.getByProviderAndExternalId("replit", externalId);
              if (identity) {
                dbUser = await storage.users.getUser(identity.userId);
              }
            }
            if (dbUser) {
              logData = {
                userId: dbUser.id,
                email: dbUser.email,
                firstName: dbUser.firstName || void 0,
                lastName: dbUser.lastName || void 0,
                wasMasquerading
              };
            }
          } catch (error) {
            logger.error("Error capturing logout user info", { error });
          }
        }
        req.logout(() => {
          if (logData) {
            setImmediate(() => {
              const name = logData.firstName && logData.lastName ? `${logData.firstName} ${logData.lastName}` : logData.email;
              const context = getRequestContext();
              storageLogger.info("Authentication event: logout", {
                module: "auth",
                operation: "logout",
                entity_id: logData.userId,
                description: `User logged out: ${name}`,
                user_id: logData.userId,
                user_email: logData.email,
                ip_address: context?.ipAddress,
                meta: {
                  userId: logData.userId,
                  email: logData.email,
                  wasMasquerading: logData.wasMasquerading,
                  provider: "replit"
                }
              });
            });
          }
          if (oidcConfig) {
            res.redirect(
              client.buildEndSessionUrl(oidcConfig, {
                client_id: clientId,
                post_logout_redirect_uri: `${req.protocol}://${req.hostname}`
              }).href
            );
          } else {
            res.redirect("/");
          }
        });
      };
    },
    async refreshToken(user) {
      if (!user.refresh_token || !oidcConfig) {
        return null;
      }
      try {
        const tokenResponse = await client.refreshTokenGrant(oidcConfig, user.refresh_token);
        const refreshedUser = {
          ...user,
          claims: tokenResponse.claims(),
          access_token: tokenResponse.access_token,
          refresh_token: tokenResponse.refresh_token || user.refresh_token,
          expires_at: tokenResponse.claims()?.exp
        };
        return refreshedUser;
      } catch (error) {
        logger.error("Failed to refresh Replit token", { error });
        return null;
      }
    }
  };
}
var getOidcConfig;
var init_replit = __esm({
  "server/auth/providers/replit.ts"() {
    "use strict";
    init_storage();
    init_logger();
    init_request_context();
    init_env_registry();
    init_provisioning();
    init_account_refusal();
    getOidcConfig = memoize(discoverOidcConfig, { maxAge: 3600 * 1e3 });
  }
});

// server/auth/provider-loader.ts
async function loadProvider(config) {
  if (config.type === "replit") {
    return createProvider(config);
  }
  if (config.type === "saml" || config.type === "okta" || config.type === "oauth") {
    const samlProvider = await loadSamlProvider();
    return samlProvider.createProvider(config);
  }
  if (config.type === "clerk") {
    const clerkProvider = await loadClerkProvider();
    return clerkProvider.createProvider(config);
  }
  if (config.type === "local") {
    const localProvider = await loadLocalProvider();
    return localProvider.createProvider(config);
  }
  throw new Error(`Unknown auth provider type: ${config.type}`);
}
var loadSamlProvider, loadClerkProvider, loadLocalProvider;
var init_provider_loader = __esm({
  "server/auth/provider-loader.ts"() {
    "use strict";
    init_replit();
    loadSamlProvider = async () => {
      const samlProvider = await import("./saml-5GV34ENI.js");
      return samlProvider;
    };
    loadClerkProvider = async () => {
      const clerkProvider = await import("./clerk-J53YCMNN.js");
      return clerkProvider;
    };
    loadLocalProvider = async () => {
      const localProvider = await import("./local-PYUOJYC2.js");
      return localProvider;
    };
  }
});

// server/auth/sign-in-events.ts
import { randomUUID } from "node:crypto";
var observeSuccessfulSignIns;
var init_sign_in_events = __esm({
  "server/auth/sign-in-events.ts"() {
    "use strict";
    init_session_ip();
    init_request_context();
    init_session_authentication_context();
    observeSuccessfulSignIns = (req, _res, next) => {
      const original = req.logIn;
      const observed = function(user, optionsOrDone, suppliedDone) {
        const options = typeof optionsOrDone === "function" ? { session: true } : optionsOrDone;
        const done = typeof optionsOrDone === "function" ? optionsOrDone : suppliedDone;
        const userId = user.dbUser?.id;
        const isSignIn = options.session !== false && getSessionAuthenticationContext()?.reason !== "restore" && !!userId;
        if (!isSignIn || !done) {
          return original.call(req, user, options, done);
        }
        const ip = normalizeSessionIp(getRequestContext()?.ipAddress);
        const userAgent = getRequestContext()?.userAgent;
        const deviceId = getRequestContext()?.deviceId;
        runWithSessionAuthentication({ reason: "sign-in", userId, historyManaged: true }, () => {
          original.call(req, user, options, (error) => {
            if (error) return done(error);
            void (async () => {
              try {
                const { recordSuccessfulSignIn } = await import("./session-history-OVT7EVCL.js");
                await recordSuccessfulSignIn({
                  sid: req.sessionID,
                  userId,
                  ip,
                  userAgent,
                  deviceId,
                  occurrenceId: randomUUID(),
                  occurredAt: (/* @__PURE__ */ new Date()).toISOString(),
                  authenticationSessionReference: user.authenticationSessionReference
                });
              } catch {
                const { logger: logger2 } = await import("./logger-NU5VDMNX.js");
                logger2.error("Sign-in observation failed", { service: "session-history" });
              } finally {
                done();
              }
            })();
          });
        });
      };
      req.login = req.logIn = observed;
      next();
    };
  }
});

// server/auth/device-cookie-key.ts
import { randomBytes } from "node:crypto";
function validateKey(value) {
  if (typeof value !== "string" || Buffer.byteLength(value, "utf8") < 32 || !value.trim()) {
    throw new Error("DEVICE_COOKIE_HMAC must be a nonblank string of at least 32 UTF-8 bytes");
  }
  return value;
}
function createDeviceCookieKeyResolver() {
  let cached;
  let initializing;
  async function initialize() {
    const configured = getEnvironmentVariable(KEY_NAME);
    if (configured !== void 0) return validateKey(configured);
    const { storage: storage2 } = await import("./storage-MCQFE7ZS.js");
    const { runVariableOnWrite } = await import("./variable-registry-64S5SKMY.js");
    let row = await storage2.variables.getByName(ROW_NAME);
    if (!row) {
      try {
        row = await storage2.variables.create({
          name: ROW_NAME,
          value: randomBytes(32).toString("base64url")
        });
      } catch (error) {
        if (error?.code !== "23505") throw error;
        row = await storage2.variables.getByName(ROW_NAME);
        if (!row) throw error;
      }
    }
    validateKey(row.value);
    await runVariableOnWrite(ROW_NAME);
    return validateKey(getEnvironmentVariable(KEY_NAME) ?? row.value);
  }
  return async () => {
    if (cached !== void 0) return cached;
    if (!initializing) {
      initializing = initialize().then((key) => {
        captureAppliedRestartVariable(KEY_NAME);
        cached = key;
        return key;
      }).finally(() => {
        initializing = void 0;
      });
    }
    return initializing;
  };
}
var KEY_NAME, ROW_NAME, getDeviceCookieKey;
var init_device_cookie_key = __esm({
  "server/auth/device-cookie-key.ts"() {
    "use strict";
    init_env_registry();
    init_env_restart_pending();
    KEY_NAME = "DEVICE_COOKIE_HMAC";
    ROW_NAME = `ENV_${KEY_NAME}`;
    getDeviceCookieKey = createDeviceCookieKeyResolver();
  }
});

// server/auth/device-cookie-token.ts
import { createHmac, randomUUID as randomUUID2, timingSafeEqual } from "node:crypto";
function signature(uuid, timestamp, key) {
  return createHmac("sha256", key).update(`device_id:v1:${uuid}.${timestamp}`).digest();
}
function signDeviceCookie(uuid, timestamp, key) {
  const stamp = String(timestamp);
  return `${uuid}.${stamp}.${signature(uuid, stamp, key).toString("base64url")}`;
}
function verifyDeviceCookie(value, key, now) {
  if (!value || value.length > 97) return void 0;
  const parts = value.split(".");
  if (parts.length !== 3) return void 0;
  const [uuid, stamp, mac] = parts;
  if (!UUID_V4.test(uuid) || !/^(0|[1-9][0-9]{0,15})$/.test(stamp) || !/^[A-Za-z0-9_-]{43}$/.test(mac)) return void 0;
  const timestamp = Number(stamp);
  if (!Number.isSafeInteger(timestamp) || timestamp > now + FUTURE_TOLERANCE_SECONDS || now - timestamp > DEVICE_COOKIE_LIFETIME_SECONDS) return void 0;
  const supplied = Buffer.from(mac, "base64url");
  if (supplied.length !== 32 || supplied.toString("base64url") !== mac || !timingSafeEqual(supplied, signature(uuid, stamp, key))) return void 0;
  return { uuid, timestamp };
}
function readDeviceCookie(header) {
  const matches = (header ?? "").split(";").map((part2) => part2.trim()).filter((part2) => part2.split("=", 1)[0].trim() === DEVICE_COOKIE_NAME);
  if (matches.length !== 1) return void 0;
  const part = matches[0];
  const equals = part.indexOf("=");
  return equals === -1 ? void 0 : part.slice(equals + 1);
}
function resolveDeviceCookie(value, key, now) {
  const verified = verifyDeviceCookie(value, key, now);
  const uuid = verified?.uuid ?? randomUUID2();
  if (verified && now - verified.timestamp <= DEVICE_COOKIE_RENEW_SECONDS) return { uuid };
  return { uuid, cookie: signDeviceCookie(uuid, now, key) };
}
var DEVICE_COOKIE_NAME, DEVICE_COOKIE_LIFETIME_SECONDS, DEVICE_COOKIE_RENEW_SECONDS, FUTURE_TOLERANCE_SECONDS, UUID_V4;
var init_device_cookie_token = __esm({
  "server/auth/device-cookie-token.ts"() {
    "use strict";
    DEVICE_COOKIE_NAME = "device_id";
    DEVICE_COOKIE_LIFETIME_SECONDS = 400 * 24 * 60 * 60;
    DEVICE_COOKIE_RENEW_SECONDS = 10 * 24 * 60 * 60;
    FUTURE_TOLERANCE_SECONDS = 5 * 60;
    UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  }
});

// server/auth/device-cookie.ts
function createDeviceCookieMiddleware(getKey = getDeviceCookieKey, clock = Date.now) {
  return async (req, res, next) => {
    if (req.path === WEB_SERVICE_BASE_PATH || req.path.startsWith(`${WEB_SERVICE_BASE_PATH}/`) || req.path === "/ws" || req.headers.upgrade?.toLowerCase() === "websocket") return next();
    let deviceId;
    try {
      const key = await getKey();
      const now = Math.floor(clock() / 1e3);
      const result = resolveDeviceCookie(readDeviceCookie(req.headers.cookie), key, now);
      if (result.cookie) {
        res.cookie(DEVICE_COOKIE_NAME, result.cookie, {
          path: "/",
          httpOnly: true,
          sameSite: "lax",
          secure: req.secure || getEnvironmentVariable("NODE_ENV") === "production",
          maxAge: DEVICE_COOKIE_LIFETIME_SECONDS * 1e3,
          expires: new Date((now + DEVICE_COOKIE_LIFETIME_SECONDS) * 1e3)
        });
      }
      deviceId = result.uuid;
    } catch {
      logger.warn("Browser identifier unavailable for this request", { source: "device-cookie" });
      return next();
    }
    return requestContext.run({ ...getRequestContext(), deviceId }, next);
  };
}
var init_device_cookie = __esm({
  "server/auth/device-cookie.ts"() {
    "use strict";
    init_env_registry();
    init_request_context();
    init_base_path();
    init_logger();
    init_device_cookie_key();
    init_device_cookie_token();
  }
});

// server/auth/index.ts
import passport2 from "passport";
import session2 from "express-session";
function getAuthConfig() {
  if (!authConfig) {
    authConfig = loadAuthConfig();
  }
  return authConfig;
}
function getSession() {
  const config = getAuthConfig();
  const sessionTtl = config.sessionTtl || 7 * 24 * 60 * 60 * 1e3;
  const sessionStore = new StorageSessionStore({ ttlMs: sessionTtl });
  const isProduction = getEnvironmentVariable("NODE_ENV") === "production";
  const restoreSession = session2({
    secret: config.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      maxAge: sessionTtl
    }
  });
  return (req, res, next) => withRequestAccounts(() => restoreSession(req, res, (error) => {
    if (error) return next(error);
    if (req.session) req.session.cookie.sameSite = "lax";
    next();
  }));
}
async function setupAuth(app) {
  const config = getAuthConfig();
  app.set("trust proxy", 1);
  app.use(captureRequestIpContext);
  app.use(createDeviceCookieMiddleware());
  app.use(getSession());
  app.use(passport2.initialize());
  app.use(observeSuccessfulSignIns);
  app.use(passport2.session());
  passport2.serializeUser((user, cb) => cb(null, user));
  passport2.deserializeUser(async (req, user, cb) => {
    const sessionUser = user;
    try {
      const authority = await currentSessionAccounts({ ...req.session, passport: { user } });
      if (!authority) return cb(null, false);
      sessionUser.dbUser = authority.owner;
      cb(null, user);
    } catch (error) {
      cb(error);
    }
  });
  const validProviderTypes = ["replit", "okta", "saml", "oauth", "local", "clerk"];
  for (const providerConfig of config.providers) {
    if (!providerConfig.enabled) continue;
    if (!validProviderTypes.includes(providerConfig.type)) {
      throw new Error(`Invalid auth provider type: "${providerConfig.type}". Valid types: ${validProviderTypes.join(", ")}`);
    }
    try {
      const provider = await loadProvider(providerConfig);
      await provider.setup(app);
      providerRegistry.register(provider);
      if (providerConfig.isDefault) {
        providerRegistry.setDefault(providerConfig.type);
      }
    } catch (error) {
      logger.error(`Failed to load auth provider: ${providerConfig.type}`, { error });
      throw error;
    }
  }
  if (config.defaultProvider && !providerRegistry.getDefault()) {
    const defaultProvider = providerRegistry.get(config.defaultProvider);
    if (defaultProvider) {
      providerRegistry.setDefault(config.defaultProvider);
    } else {
      logger.warn(`Configured default provider "${config.defaultProvider}" not found or disabled`);
    }
  }
  if (!providerRegistry.getDefault()) {
    const registeredProviders = providerRegistry.getAll();
    if (registeredProviders.length > 0) {
      const firstProvider = registeredProviders[0];
      providerRegistry.setDefault(firstProvider.type);
      logger.info(`Using first registered provider as default: ${firstProvider.type}`);
    } else {
      throw new Error("No auth providers registered. At least one provider must be enabled.");
    }
  }
  if (!providerRegistry.get("saml")) {
    const { getEnvironmentVariable: getEnvironmentVariable2 } = await import("./env-registry-4DPQQ6T6.js");
    const custom = getEnvironmentVariable2("SAML_CALLBACK_PATH");
    const samlCallbackPath = custom && custom.startsWith("/") && !custom.startsWith("//") ? custom : "/api/auth/saml/callback";
    const { setSamlCallbackPath } = await import("./saml-roundtrip-6QX4JZ4H.js");
    setSamlCallbackPath(samlCallbackPath);
    app.all(samlCallbackPath, (_req, res) => {
      logger.warn("SAML callback hit but no SAML provider is configured", {
        service: "saml-auth"
      });
      res.redirect("/auth-error?error=saml_not_configured");
    });
  }
  app.get("/api/login", (req, res, next) => {
    const requestedProvider = req.query.provider;
    const provider = requestedProvider ? providerRegistry.get(requestedProvider) : providerRegistry.getDefault();
    if (!provider) {
      return res.status(400).json({ message: "No auth provider available" });
    }
    return provider.getLoginHandler()(req, res, next);
  });
  app.get("/api/callback", (req, res, next) => {
    const state = req.query.state;
    let providerType;
    if (state) {
      try {
        const stateData = JSON.parse(Buffer.from(state, "base64").toString());
        providerType = stateData.provider;
      } catch {
      }
    }
    const provider = providerType ? providerRegistry.get(providerType) : providerRegistry.getDefault();
    if (!provider) {
      return res.status(400).json({ message: "No auth provider for callback" });
    }
    return provider.getCallbackHandler()(req, res, next);
  });
  app.get("/api/logout", (req, res, next) => {
    endSessionSocketAuthority(req.sessionID);
    const user = req.user;
    const providerType = user?.providerType;
    const provider = providerType ? providerRegistry.get(providerType) : providerRegistry.getDefault();
    if (!provider) {
      req.logout(() => {
        res.redirect("/");
      });
      return;
    }
    return provider.getLogoutHandler()(req, res, next);
  });
  app.get("/api/auth/providers", (_req, res) => {
    const providers = providerRegistry.getAll().map((p) => ({
      type: p.type,
      isDefault: providerRegistry.getDefault()?.type === p.type
    }));
    res.json({ providers, defaultProvider: config.defaultProvider });
  });
  logger.info("Auth system initialized", {
    providers: config.providers.map((p) => p.type),
    defaultProvider: config.defaultProvider
  });
}
var AuthProviderRegistry, providerRegistry, authConfig, isAuthenticated;
var init_auth = __esm({
  "server/auth/index.ts"() {
    init_request_context();
    init_session_store();
    init_config();
    init_logger();
    init_provider_loader();
    init_env_registry();
    init_sign_in_events();
    init_device_cookie();
    init_socket_authority();
    init_account_authority();
    AuthProviderRegistry = class {
      constructor() {
        this.providers = /* @__PURE__ */ new Map();
        this.defaultProviderType = null;
      }
      register(provider) {
        this.providers.set(provider.type, provider);
        logger.info(`Auth provider registered: ${provider.type}`);
      }
      get(type) {
        return this.providers.get(type);
      }
      getDefault() {
        if (this.defaultProviderType) {
          return this.providers.get(this.defaultProviderType);
        }
        const firstProvider = this.providers.values().next().value;
        return firstProvider;
      }
      getAll() {
        return Array.from(this.providers.values());
      }
      setDefault(type) {
        if (!this.providers.has(type)) {
          throw new Error(`Cannot set default provider: ${type} is not registered`);
        }
        this.defaultProviderType = type;
        logger.info(`Default auth provider set to: ${type}`);
      }
    };
    providerRegistry = new AuthProviderRegistry();
    authConfig = null;
    isAuthenticated = async (req, res, next) => {
      const user = req.user;
      if (!req.isAuthenticated() || !user) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      try {
        if (!await currentSessionAccounts({ ...req.session, passport: { user } })) {
          return res.status(401).json({ message: "Unauthorized" });
        }
      } catch {
        return res.status(503).json({ message: "Unable to verify account access" });
      }
      if (user.expires_at) {
        const now = Math.floor(Date.now() / 1e3);
        if (now > user.expires_at) {
          if (user.providerType && user.refresh_token) {
            const provider = providerRegistry.get(user.providerType);
            if (provider?.refreshToken) {
              try {
                const refreshedUser = await provider.refreshToken(user);
                if (refreshedUser) {
                  Object.assign(user, refreshedUser);
                  return next();
                }
              } catch (error) {
                logger.error("Token refresh failed", { error });
              }
            }
          }
          return res.status(401).json({ message: "Token expired" });
        }
      }
      return next();
    };
  }
});

export {
  providerRegistry,
  getAuthConfig,
  getSession,
  setupAuth,
  isAuthenticated,
  init_auth
};
