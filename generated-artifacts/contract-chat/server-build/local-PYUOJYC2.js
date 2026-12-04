import {
  LOCAL_LOGIN_FLOOD_EVENT,
  LOCAL_PASSWORD_CHANGE_FLOOD_EVENT,
  init_constants
} from "./chunk-QITYKK2B.js";
import {
  getDbUserFromSession,
  init_helpers
} from "./chunk-DA4NP7OA.js";
import {
  checkFlood,
  init_service,
  recordFloodEvent
} from "./chunk-6IQHZ5RZ.js";
import "./chunk-PQGL4OB5.js";
import "./chunk-ZCCRDS4B.js";
import {
  init_access_policy_evaluator,
  requireAccess
} from "./chunk-AEREPK3C.js";
import "./chunk-OG3LKGEB.js";
import {
  init_storage,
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
import "./chunk-LZMCWIKB.js";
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

// server/auth/providers/local.ts
import bcrypt from "bcrypt";
import { z } from "zod";
function buildPasswordSchema(pepper) {
  const pepperBytes = Buffer.byteLength(pepper, "utf8");
  const maxBytes = 72 - pepperBytes;
  return z.string().min(8, "Password must be at least 8 characters").max(200).refine((value) => Buffer.byteLength(value, "utf8") <= maxBytes, {
    message: `Password is too long (max ${maxBytes} bytes)`
  });
}
function createProvider(config) {
  return new LocalAuthProvider(config);
}
var loginBodySchema, BCRYPT_COST, LocalAuthProvider;
var init_local = __esm({
  "server/auth/providers/local.ts"() {
    init_storage();
    init_logger();
    init_request_context();
    init_service();
    init_constants();
    init_access_policy_evaluator();
    init_helpers();
    loginBodySchema = z.object({
      email: z.string().trim().email().max(320),
      password: z.string().min(1).max(200)
    });
    BCRYPT_COST = 12;
    LocalAuthProvider = class {
      constructor(config) {
        this.type = "local";
        this.config = config;
      }
      async setup(app) {
        app.post("/api/auth/local/login", (req, res) => {
          void this.handleLogin(req, res);
        });
        app.post("/api/auth/local/change-password", (req, res) => {
          void this.handleChangeOwnPassword(req, res);
        });
        app.post(
          "/api/admin/users/:id/local-password",
          requireAccess("admin"),
          (req, res) => {
            void this.handleAdminSetPassword(req, res);
          }
        );
        logger.info("Local auth provider initialized", { service: "local-auth" });
      }
      async hashPassword(password) {
        const pepper = this.config.pepper || "";
        return bcrypt.hash(password + pepper, BCRYPT_COST);
      }
      /**
       * Self-service password change. Requires the current password; failed
       * verifications are flood-limited per user+IP. Applies to the REAL
       * signed-in user (the session's own credentials), never a masqueraded one.
       */
      async handleChangeOwnPassword(req, res) {
        if (!req.isAuthenticated?.() || !req.user) {
          res.status(401).json({ message: "Unauthorized" });
          return;
        }
        const bodySchema = z.object({
          currentPassword: z.string().min(1).max(200),
          newPassword: buildPasswordSchema(this.config.pepper || "")
        });
        const parsed = bodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            message: parsed.error.errors[0]?.message || "Invalid request"
          });
          return;
        }
        try {
          const dbUser = await getDbUserFromSession(req.user);
          if (!dbUser) {
            res.status(401).json({ message: "Unauthorized" });
            return;
          }
          const ip = req.ip || "unknown";
          const floodContext = { userId: dbUser.id, ip };
          try {
            const flood = await checkFlood(LOCAL_PASSWORD_CHANGE_FLOOD_EVENT, floodContext);
            if (!flood.allowed) {
              res.status(429).json({ message: "Too many attempts. Please try again later." });
              return;
            }
          } catch (error) {
            logger.warn("Password-change flood check failed (failing open)", {
              service: "local-auth",
              error: error instanceof Error ? error.message : String(error)
            });
          }
          const identity = await storage.authIdentities.getByUserIdAndProvider(
            dbUser.id,
            "local"
          );
          if (!identity || !identity.passwordHash) {
            res.status(400).json({
              message: "No local password is set for this account. Ask an administrator to set one."
            });
            return;
          }
          const pepper = this.config.pepper || "";
          const matches = await bcrypt.compare(
            parsed.data.currentPassword + pepper,
            identity.passwordHash
          );
          if (!matches) {
            try {
              await recordFloodEvent(LOCAL_PASSWORD_CHANGE_FLOOD_EVENT, floodContext);
            } catch (error) {
              logger.warn("Failed to record password-change flood event", {
                service: "local-auth",
                error: error instanceof Error ? error.message : String(error)
              });
            }
            res.status(401).json({ message: "Current password is incorrect" });
            return;
          }
          const newHash = await this.hashPassword(parsed.data.newPassword);
          await storage.authIdentities.upsertLocalPasswordHash(
            dbUser.id,
            identity.externalId,
            newHash
          );
          this.logPasswordEvent("password_change", dbUser.id, { self: true });
          res.json({ success: true });
        } catch (error) {
          logger.error("Local password change error", {
            service: "local-auth",
            error: error instanceof Error ? error.message : String(error)
          });
          res.status(500).json({ message: "Failed to change password" });
        }
      }
      /**
       * Admin set/reset of any user's local password. No current password needed;
       * gated by the admin access policy. Creates the local identity if the user
       * doesn't have one yet (requires the user to have an email).
       */
      async handleAdminSetPassword(req, res) {
        const bodySchema = z.object({
          password: buildPasswordSchema(this.config.pepper || "")
        });
        const parsed = bodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            message: parsed.error.errors[0]?.message || "Invalid request"
          });
          return;
        }
        try {
          const user = await storage.users.getUser(req.params.id);
          if (!user) {
            res.status(404).json({ message: "User not found" });
            return;
          }
          if (!user.email) {
            res.status(400).json({
              message: "User has no email address, so a local login cannot be created"
            });
            return;
          }
          const hash = await this.hashPassword(parsed.data.password);
          await storage.authIdentities.upsertLocalPasswordHash(user.id, user.email, hash);
          this.logPasswordEvent("password_set", user.id, { self: false });
          res.json({ success: true });
        } catch (error) {
          logger.error("Admin local password set error", {
            service: "local-auth",
            error: error instanceof Error ? error.message : String(error)
          });
          res.status(500).json({ message: "Failed to set password" });
        }
      }
      /**
       * Audit trail for password management. Never includes the plaintext
       * password or the hash — only who changed whose password.
       */
      logPasswordEvent(operation, targetUserId, details) {
        setImmediate(() => {
          const context = getRequestContext();
          storageLogger.info(`Authentication event: ${operation}`, {
            module: "auth",
            operation,
            entityType: "user",
            entityId: targetUserId,
            details: {
              provider: "local",
              selfService: details.self
            },
            request: context ? {
              userId: context.userId,
              ip: context.ipAddress
            } : void 0
          });
        });
      }
      async handleLogin(req, res) {
        const parsed = loginBodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ message: "Email and password are required" });
          return;
        }
        const email = parsed.data.email.trim().toLowerCase();
        const password = parsed.data.password;
        const ip = req.ip || "unknown";
        const floodContext = { email, ip };
        try {
          const flood = await checkFlood(LOCAL_LOGIN_FLOOD_EVENT, floodContext);
          if (!flood.allowed) {
            logger.warn("Local login throttled", { service: "local-auth", email, ip });
            res.status(429).json({ message: "Too many login attempts. Please try again later." });
            return;
          }
        } catch (error) {
          logger.warn("Local login flood check failed (failing open)", {
            service: "local-auth",
            error: error instanceof Error ? error.message : String(error)
          });
        }
        try {
          const identity = await storage.authIdentities.getByProviderAndExternalId("local", email);
          const dummyHash = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO7ZBB3sO8HH0mZ0F0dGxTZBoUmqK3O9K";
          const hashToCheck = identity?.passwordHash || dummyHash;
          const pepper = this.config.pepper || "";
          const passwordMatches = await bcrypt.compare(password + pepper, hashToCheck);
          if (!identity || !identity.passwordHash || !passwordMatches) {
            await this.recordFailedAttempt(floodContext);
            logger.info("Local login failed", {
              service: "local-auth",
              email,
              reason: !identity ? "unknown_email" : !identity.passwordHash ? "no_password_set" : "bad_password"
            });
            res.status(401).json({ message: "Invalid email or password" });
            return;
          }
          const user = await storage.users.getUser(identity.userId);
          if (!user) {
            await this.recordFailedAttempt(floodContext);
            logger.warn("Local auth identity found but user missing", {
              service: "local-auth",
              identityId: identity.id
            });
            res.status(401).json({ message: "Invalid email or password" });
            return;
          }
          if (!user.isActive) {
            await this.recordFailedAttempt(floodContext);
            logger.info("Local login rejected: user inactive", {
              service: "local-auth",
              userId: user.id
            });
            res.status(401).json({ message: "Invalid email or password" });
            return;
          }
          const sessionUser = {
            claims: {
              sub: identity.externalId,
              email: user.email || email,
              first_name: user.firstName || void 0,
              last_name: user.lastName || void 0
            },
            dbUser: user,
            providerType: "local"
          };
          req.login(sessionUser, (loginErr) => {
            void (async () => {
              if (loginErr) {
                logger.error("Local session login error", { error: loginErr });
                res.status(500).json({ message: "Failed to establish session" });
                return;
              }
              try {
                await storage.authIdentities.updateLastUsed(identity.id);
                await storage.users.updateUserLastLogin(user.id);
              } catch (error) {
                logger.warn("Failed to record local login bookkeeping", {
                  service: "local-auth",
                  error: error instanceof Error ? error.message : String(error)
                });
              }
              this.logLoginEvent(user, identity.externalId);
              res.json({ success: true });
            })();
          });
        } catch (error) {
          logger.error("Local login error", {
            service: "local-auth",
            error: error instanceof Error ? error.message : String(error)
          });
          res.status(500).json({ message: "Login failed" });
        }
      }
      async recordFailedAttempt(context) {
        try {
          await recordFloodEvent(LOCAL_LOGIN_FLOOD_EVENT, context);
        } catch (error) {
          logger.warn("Failed to record local login flood event", {
            service: "local-auth",
            error: error instanceof Error ? error.message : String(error)
          });
        }
      }
      logLoginEvent(user, externalId) {
        const userName = user.firstName && user.lastName ? `${user.firstName} ${user.lastName}` : user.email;
        setImmediate(() => {
          const context = getRequestContext();
          storageLogger.info("Authentication event: login", {
            module: "auth",
            operation: "login",
            entityType: "user",
            entityId: user.id,
            details: {
              provider: "local",
              externalId,
              userName,
              accountLinked: false
            },
            request: context ? {
              userId: context.userId,
              ip: context.ipAddress
            } : void 0
          });
        });
      }
      getLoginHandler() {
        return (_req, res) => {
          res.redirect("/login");
        };
      }
      getCallbackHandler() {
        return (_req, res) => {
          res.status(404).json({ message: "Local auth has no callback" });
        };
      }
      getLogoutHandler() {
        return (req, res) => {
          const user = req.user;
          if (user) {
            logger.info("Local logout", {
              service: "local-auth",
              userId: user.dbUser?.id,
              externalId: user.claims?.sub
            });
          }
          req.logout((err) => {
            if (err) {
              logger.error("Local logout error", { error: err });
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
init_local();
export {
  createProvider
};
