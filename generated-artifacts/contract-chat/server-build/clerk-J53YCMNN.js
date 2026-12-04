import {
  init_account_refusal,
  recordAccountRefusal
} from "./chunk-CMUSME5H.js";
import {
  init_provisioning,
  maybeProvisionUser
} from "./chunk-3IMXOOBP.js";
import "./chunk-RYGLEAUU.js";
import "./chunk-AEREPK3C.js";
import {
  init_session_authentication_context,
  init_storage,
  init_user_email,
  isUserEmailConflict,
  runWithSessionAuthentication,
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
import {
  init_ssn,
  parseSSN
} from "./chunk-6SNW5URQ.js";
import "./chunk-PQQP2OFH.js";
import "./chunk-H7IBZGHH.js";
import "./chunk-HX3DTMN4.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/providers/clerk.ts
import { clerkMiddleware, getAuth, createClerkClient } from "@clerk/express";
import { createHash } from "node:crypto";
import { z } from "zod";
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
        provider: "clerk"
      }
    });
  });
}
async function resolveClerkUser(clerkUserId, clerkUserData) {
  const { email, firstName, lastName, profileImageUrl } = clerkUserData;
  logger.info("Clerk auth attempt", {
    externalId: clerkUserId,
    email,
    firstName,
    lastName
  });
  let identity = await storage.authIdentities.getByProviderAndExternalId("clerk", clerkUserId);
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
      displayName: `${firstName || ""} ${lastName || ""}`.trim() || void 0,
      profileImageUrl: profileImageUrl || void 0
    });
    await storage.authIdentities.updateLastUsed(identity.id);
    const updatedUser = await storage.users.updateUser(user2.id, {
      email,
      firstName: firstName || void 0,
      lastName: lastName || void 0,
      profileImageUrl: profileImageUrl || void 0
    });
    if (email && email !== user2.email) {
      try {
        const meta = identity.metadata;
        let linkedWorker = null;
        if (meta?.workerId) {
          linkedWorker = await storage.workers.getWorker(meta.workerId);
        }
        if (!linkedWorker && user2.email) {
          linkedWorker = await storage.workers.getWorkerByContactEmail(user2.email);
        }
        if (linkedWorker) {
          const contact = await storage.contacts.getContact(linkedWorker.contactId);
          if (contact && contact.email !== email) {
            await storage.contacts.updateEmail(linkedWorker.contactId, email);
            logger.info("Synced updated Clerk email to worker contact on login", {
              workerId: linkedWorker.id,
              previousEmail: contact.email,
              newEmail: email
            });
          }
        }
      } catch (syncErr) {
        logger.warn("Failed to sync email to worker contact on login", { error: syncErr });
      }
    }
    await storage.users.updateUserLastLogin(user2.id);
    logLoginEvent(updatedUser, clerkUserId, false);
    return { allowed: true, user: updatedUser };
  }
  if (!email) {
    logger.info("No email available from Clerk user", { clerkUserId });
    return { allowed: false, reason: "missing_email" };
  }
  const user = await storage.users.getUserByEmail(email);
  if (!user) {
    const provisioned = await maybeProvisionUser("clerk", {
      externalId: clerkUserId,
      email,
      firstName,
      lastName,
      displayName: `${firstName || ""} ${lastName || ""}`.trim() || void 0,
      profileImageUrl
    });
    if (!provisioned) {
      logger.info("No provisioned account found for email", { email });
      return { allowed: false, reason: "no_provisioned_account" };
    }
    await storage.users.updateUserLastLogin(provisioned.user.id);
    logLoginEvent(provisioned.user, clerkUserId, true);
    return { allowed: true, user: provisioned.user };
  }
  if (!user.isActive) {
    logger.info("User account is inactive", { userId: user.id });
    return { allowed: false, reason: "inactive_account" };
  }
  logger.info("Linking Clerk account to provisioned user", { userId: user.id });
  let linkedWorkerId = null;
  if (email) {
    const worker = await storage.workers.getWorkerByContactEmail(email);
    if (worker) {
      linkedWorkerId = worker.id;
    }
  }
  await storage.authIdentities.create({
    userId: user.id,
    providerType: "clerk",
    externalId: clerkUserId,
    email,
    displayName: `${firstName || ""} ${lastName || ""}`.trim() || void 0,
    profileImageUrl: profileImageUrl || void 0,
    metadata: linkedWorkerId ? { workerId: linkedWorkerId } : void 0
  });
  const linkedUser = await storage.users.updateUser(user.id, {
    email,
    firstName: firstName || void 0,
    lastName: lastName || void 0,
    profileImageUrl: profileImageUrl || void 0,
    accountStatus: "linked"
  });
  await storage.users.updateUserLastLogin(user.id);
  logLoginEvent(linkedUser, clerkUserId, true);
  return { allowed: true, user: linkedUser };
}
function createProvider(config) {
  const unlinkedUserCache = /* @__PURE__ */ new Map();
  const UNLINKED_CACHE_TTL = 60 * 1e3;
  return {
    type: "clerk",
    async setup(app) {
      app.use(
        clerkMiddleware({
          publishableKey: config.publishableKey,
          secretKey: config.secretKey
        })
      );
      app.use(async (req, _res, next) => {
        if (req.path === "/auth-error") return next();
        const restoringApplicationSession = !!req.session?.passport?.user;
        const showRefusal = (url) => {
          if (restoringApplicationSession || previousAuthenticationReference) return false;
          if (req.method === "GET" && req.path === "/api/auth/user") {
            _res.setHeader("Cache-Control", "private, no-store");
            _res.status(403).json({ authErrorUrl: url });
            return true;
          }
          return false;
        };
        let previousAuthenticationReference;
        if (req.isAuthenticated?.() && req.user) {
          const existingUser = req.user;
          if (!existingUser.expires_at || Math.floor(Date.now() / 1e3) <= existingUser.expires_at) {
            return next();
          }
          previousAuthenticationReference = existingUser.authenticationSessionReference;
          logger.debug("Clearing expired session before Clerk re-auth", {
            providerType: existingUser.providerType
          });
          await new Promise((resolve) => {
            try {
              req.logout((err) => {
                if (err) {
                  logger.warn("Logout during expired-session refresh failed", { error: err });
                }
                resolve();
              });
            } catch (err) {
              logger.warn("Logout during expired-session refresh threw", { error: err });
              resolve();
            }
          });
          req.user = void 0;
        }
        try {
          const auth = getAuth(req);
          if (!auth?.userId) {
            return next();
          }
          const cachedAt = unlinkedUserCache.get(auth.userId);
          if (cachedAt && Date.now() - cachedAt.at < UNLINKED_CACHE_TTL) {
            if (cachedAt.refusalUrl && showRefusal(cachedAt.refusalUrl)) return;
            return next();
          }
          const identity = await storage.authIdentities.getByProviderAndExternalId("clerk", auth.userId);
          if (identity) {
            const user = await storage.users.getUser(identity.userId);
            if (user && user.isActive) {
              await storage.authIdentities.updateLastUsed(identity.id);
              await storage.users.updateUserLastLogin(user.id);
              const sessionUser = {
                claims: {
                  sub: auth.userId,
                  email: user.email || void 0,
                  first_name: user.firstName || void 0,
                  last_name: user.lastName || void 0,
                  profile_image_url: user.profileImageUrl || void 0
                },
                providerType: "clerk",
                dbUser: user
              };
              await new Promise((resolve, reject) => {
                sessionUser.authenticationSessionReference = auth.sessionId ? createHash("sha256").update(`clerk-session:${auth.sessionId}`).digest("hex") : void 0;
                runWithSessionAuthentication({
                  reason: previousAuthenticationReference && previousAuthenticationReference === sessionUser.authenticationSessionReference ? "restore" : "sign-in"
                }, () => req.login(sessionUser, (err) => {
                  if (err) reject(err);
                  else resolve();
                }));
              });
              unlinkedUserCache.delete(auth.userId);
              return next();
            }
          }
          const client = createClerkClient({ secretKey: config.secretKey, publishableKey: config.publishableKey });
          const clerkUser = await client.users.getUser(auth.userId);
          const primaryEmail = clerkUser.emailAddresses?.find(
            (e) => e.id === clerkUser.primaryEmailAddressId
          )?.emailAddress;
          const result = await resolveClerkUser(auth.userId, {
            email: primaryEmail,
            firstName: clerkUser.firstName,
            lastName: clerkUser.lastName,
            profileImageUrl: clerkUser.imageUrl
          });
          if (result.allowed && result.user) {
            unlinkedUserCache.delete(auth.userId);
            const sessionUser = {
              claims: {
                sub: auth.userId,
                email: primaryEmail,
                first_name: clerkUser.firstName || void 0,
                last_name: clerkUser.lastName || void 0,
                profile_image_url: clerkUser.imageUrl || void 0
              },
              providerType: "clerk",
              dbUser: result.user
            };
            await new Promise((resolve, reject) => {
              sessionUser.authenticationSessionReference = auth.sessionId ? createHash("sha256").update(`clerk-session:${auth.sessionId}`).digest("hex") : void 0;
              runWithSessionAuthentication({
                reason: previousAuthenticationReference && previousAuthenticationReference === sessionUser.authenticationSessionReference ? "restore" : "sign-in"
              }, () => req.login(sessionUser, (err) => {
                if (err) reject(err);
                else resolve();
              }));
            });
          } else if (!result.allowed) {
            const refusalUrl = restoringApplicationSession || previousAuthenticationReference ? void 0 : recordAccountRefusal("clerk", result.reason, { externalId: auth.userId, email: primaryEmail });
            unlinkedUserCache.set(auth.userId, { at: Date.now(), refusalUrl });
            if (refusalUrl && showRefusal(refusalUrl)) return;
          }
        } catch (error) {
          try {
            const auth = getAuth(req);
            if (auth?.userId) {
              unlinkedUserCache.set(auth.userId, { at: Date.now() });
            }
          } catch {
          }
          logger.error("Clerk middleware user resolution error", { error });
        }
        if (!_res.headersSent) {
          return next();
        }
      });
      const verifyWorkerSchema = z.object({
        firstName: z.string().min(1, "First name is required"),
        lastName: z.string().min(1, "Last name is required"),
        ssn: z.string().min(1, "SSN is required"),
        dateOfBirth: z.string().min(1, "Date of birth is required")
      });
      app.post("/api/auth/pre-verify-worker", async (req, res) => {
        try {
          if (req.isAuthenticated?.() && req.user) {
            return res.status(400).json({ message: "Already provisioned" });
          }
          const validation = verifyWorkerSchema.safeParse(req.body);
          if (!validation.success) {
            return res.status(400).json({
              message: "Invalid input",
              errors: validation.error.errors.map((e) => e.message)
            });
          }
          const { firstName, lastName, ssn, dateOfBirth } = validation.data;
          let normalizedSSN;
          try {
            normalizedSSN = parseSSN(ssn);
          } catch {
            return res.status(400).json({ message: "Invalid SSN format" });
          }
          const worker = await storage.workers.getWorkerBySSN(normalizedSSN);
          if (!worker) {
            logger.info("Worker pre-verification failed: no worker found for SSN");
            return res.status(404).json({
              message: "We could not verify your identity. Please check your information and try again, or contact your administrator."
            });
          }
          const contact = await storage.contacts.getContact(worker.contactId);
          if (!contact) {
            logger.warn("Worker pre-verification failed: contact not found", {
              workerId: worker.id,
              contactId: worker.contactId
            });
            return res.status(404).json({
              message: "We could not verify your identity. Please contact your administrator."
            });
          }
          const fnMatch = (contact.given || "").toLowerCase().trim() === firstName.toLowerCase().trim();
          const lnMatch = (contact.family || "").toLowerCase().trim() === lastName.toLowerCase().trim();
          const dobMatch = contact.birthDate === dateOfBirth;
          if (!fnMatch || !lnMatch || !dobMatch) {
            logger.info("Worker pre-verification failed: field mismatch", {
              workerId: worker.id,
              fnMatch,
              lnMatch,
              dobMatch
            });
            return res.status(404).json({
              message: "We could not verify your identity. Please check your information and try again, or contact your administrator."
            });
          }
          const existingIdentities = contact.email ? await storage.users.getUserByEmail(contact.email) : null;
          if (existingIdentities) {
            const identities = await storage.authIdentities.getByUserId(existingIdentities.id);
            if (identities.some((i) => i.providerType === "clerk")) {
              logger.info("Worker pre-verification blocked: already registered", {
                workerId: worker.id
              });
              return res.status(409).json({
                message: "This worker already has an account. Please use the Sign In button instead."
              });
            }
          }
          req.session.verifiedWorker = {
            workerId: worker.id,
            contactId: worker.contactId,
            verifiedAt: Date.now()
          };
          await new Promise((resolve, reject) => {
            req.session.save((err) => {
              if (err) reject(err);
              else resolve();
            });
          });
          logger.info("Worker pre-verification successful", {
            workerId: worker.id
          });
          res.json({
            success: true,
            verified: true,
            workerName: `${contact.given || ""} ${contact.family || ""}`.trim()
          });
        } catch (error) {
          logger.error("Worker pre-verification error", { error });
          res.status(500).json({ message: "An unexpected error occurred. Please try again." });
        }
      });
      app.post("/api/auth/complete-registration", async (req, res) => {
        try {
          const auth = getAuth(req);
          if (!auth?.userId) {
            return res.status(401).json({ message: "Please sign up with Clerk first" });
          }
          const existingIdentity = await storage.authIdentities.getByProviderAndExternalId("clerk", auth.userId);
          if (existingIdentity) {
            const existingUser = await storage.users.getUser(existingIdentity.userId);
            if (existingUser && existingUser.isActive) {
              if (!req.isAuthenticated?.() || !req.user) {
                const sessionUser2 = {
                  claims: {
                    sub: auth.userId,
                    email: existingUser.email || void 0,
                    first_name: existingUser.firstName || void 0,
                    last_name: existingUser.lastName || void 0,
                    profile_image_url: existingUser.profileImageUrl || void 0
                  },
                  providerType: "clerk",
                  dbUser: existingUser
                };
                await new Promise((resolve, reject) => {
                  sessionUser2.authenticationSessionReference = auth.sessionId ? createHash("sha256").update(`clerk-session:${auth.sessionId}`).digest("hex") : void 0;
                  req.login(sessionUser2, (err) => {
                    if (err) reject(err);
                    else resolve();
                  });
                });
              }
              delete req.session.verifiedWorker;
              return res.json({
                success: true,
                user: {
                  id: existingUser.id,
                  email: existingUser.email,
                  firstName: existingUser.firstName,
                  lastName: existingUser.lastName
                }
              });
            }
          }
          let verifiedWorker = req.session.verifiedWorker;
          if (!verifiedWorker || !verifiedWorker.workerId) {
            const { firstName: vfn, lastName: vln, ssn: vssn, dateOfBirth: vdob } = req.body || {};
            if (vfn && vln && vssn && vdob) {
              logger.info("Session lost during registration, re-verifying inline", {
                clerkUserId: auth.userId
              });
              let normalizedSSN;
              try {
                normalizedSSN = parseSSN(vssn);
              } catch {
                return res.status(400).json({ message: "Invalid SSN format" });
              }
              const worker2 = await storage.workers.getWorkerBySSN(normalizedSSN);
              if (worker2) {
                const contact2 = await storage.contacts.getContact(worker2.contactId);
                if (contact2) {
                  const fnMatch = (contact2.given || "").toLowerCase().trim() === vfn.toLowerCase().trim();
                  const lnMatch = (contact2.family || "").toLowerCase().trim() === vln.toLowerCase().trim();
                  const dobMatch = contact2.birthDate === vdob;
                  if (fnMatch && lnMatch && dobMatch) {
                    verifiedWorker = {
                      workerId: worker2.id,
                      contactId: worker2.contactId,
                      verifiedAt: Date.now()
                    };
                    logger.info("Inline re-verification successful", {
                      workerId: worker2.id,
                      clerkUserId: auth.userId
                    });
                  } else {
                    logger.warn("Inline re-verification failed: field mismatch", {
                      clerkUserId: auth.userId,
                      fnMatch,
                      lnMatch,
                      dobMatch
                    });
                  }
                }
              }
            }
          }
          if (!verifiedWorker || !verifiedWorker.workerId) {
            return res.status(400).json({
              message: "No verified identity found. Please complete identity verification first."
            });
          }
          const elapsed = Date.now() - (verifiedWorker.verifiedAt || 0);
          if (elapsed > 30 * 60 * 1e3) {
            delete req.session.verifiedWorker;
            return res.status(400).json({
              message: "Your verification has expired. Please verify your identity again."
            });
          }
          const worker = await storage.workers.getWorker(verifiedWorker.workerId);
          if (!worker) {
            return res.status(404).json({ message: "Worker record not found." });
          }
          const contact = await storage.contacts.getContact(worker.contactId);
          if (!contact) {
            return res.status(404).json({ message: "Contact record not found." });
          }
          const client = createClerkClient({
            secretKey: config.secretKey,
            publishableKey: config.publishableKey
          });
          const clerkUser = await client.users.getUser(auth.userId);
          const primaryEmail = clerkUser.emailAddresses?.find(
            (e) => e.id === clerkUser.primaryEmailAddressId
          )?.emailAddress || contact.email;
          const primaryPhone = clerkUser.phoneNumbers?.find(
            (p) => p.id === clerkUser.primaryPhoneNumberId
          )?.phoneNumber;
          let user = await storage.users.getUserByEmail(primaryEmail || "");
          if (!user && contact.email) {
            user = await storage.users.getUserByEmail(contact.email);
          }
          if (!user) {
            user = await storage.users.createUser({
              email: primaryEmail || contact.email || "",
              firstName: contact.given || clerkUser.firstName || "",
              lastName: contact.family || clerkUser.lastName || "",
              isActive: true,
              accountStatus: "active"
            });
          } else if (!user.isActive) {
            return res.status(403).json({
              message: "Your account has been deactivated. Please contact your administrator."
            });
          }
          const workerRole = await storage.users.getRoleByName("worker");
          if (workerRole) {
            const currentRoles2 = await storage.users.getUserRoles(user.id);
            if (!currentRoles2.some((r) => r.id === workerRole.id)) {
              await storage.users.assignRoleToUser({
                userId: user.id,
                roleId: workerRole.id
              });
            }
          }
          const requiredVariable = await storage.variables.getByName("worker_user_roles_required");
          const requiredRoleIds = Array.isArray(requiredVariable?.value) ? requiredVariable.value : [];
          const currentRoles = await storage.users.getUserRoles(user.id);
          const currentRoleIds = currentRoles.map((r) => r.id);
          for (const roleId of requiredRoleIds) {
            if (!currentRoleIds.includes(roleId)) {
              await storage.users.assignRoleToUser({ userId: user.id, roleId });
            }
          }
          await storage.authIdentities.create({
            userId: user.id,
            providerType: "clerk",
            externalId: auth.userId,
            email: primaryEmail || contact.email || void 0,
            displayName: `${clerkUser.firstName || ""} ${clerkUser.lastName || ""}`.trim() || void 0,
            profileImageUrl: clerkUser.imageUrl || void 0,
            metadata: { workerId: worker.id }
          });
          const linkedUser = await storage.users.updateUser(user.id, {
            email: primaryEmail || contact.email || void 0,
            firstName: contact.given || clerkUser.firstName || "",
            lastName: contact.family || clerkUser.lastName || "",
            profileImageUrl: clerkUser.imageUrl || void 0,
            accountStatus: "linked"
          });
          if (primaryEmail && primaryEmail !== contact.email) {
            try {
              await storage.contacts.updateEmail(worker.contactId, primaryEmail);
              logger.info("Synced Clerk email to worker contact", {
                workerId: worker.id,
                contactId: worker.contactId,
                previousEmail: contact.email || "(none)",
                newEmail: primaryEmail
              });
            } catch (emailErr) {
              logger.warn("Failed to sync email to worker contact", { error: emailErr });
            }
          }
          if (primaryPhone) {
            try {
              const existingPhones = await storage.contacts.phoneNumbers.getPhoneNumbersByContact(worker.contactId);
              const alreadyExists = existingPhones.some(
                (p) => p.phoneNumber.replace(/\D/g, "") === primaryPhone.replace(/\D/g, "")
              );
              if (!alreadyExists) {
                await storage.contacts.phoneNumbers.createPhoneNumber({
                  contactId: worker.contactId,
                  phoneNumber: primaryPhone,
                  friendlyName: "Mobile",
                  isPrimary: existingPhones.length === 0,
                  isActive: true
                });
                logger.info("Synced Clerk phone to worker contact", {
                  workerId: worker.id,
                  contactId: worker.contactId
                });
              }
            } catch (phoneErr) {
              logger.warn("Failed to sync phone to worker contact", { error: phoneErr });
            }
          }
          await storage.users.updateUserLastLogin(user.id);
          delete req.session.verifiedWorker;
          unlinkedUserCache.delete(auth.userId);
          const sessionUser = {
            claims: {
              sub: auth.userId,
              email: primaryEmail || void 0,
              first_name: clerkUser.firstName || void 0,
              last_name: clerkUser.lastName || void 0,
              profile_image_url: clerkUser.imageUrl || void 0
            },
            providerType: "clerk",
            dbUser: linkedUser
          };
          await new Promise((resolve, reject) => {
            sessionUser.authenticationSessionReference = auth.sessionId ? createHash("sha256").update(`clerk-session:${auth.sessionId}`).digest("hex") : void 0;
            req.login(sessionUser, (err) => {
              if (err) reject(err);
              else resolve();
            });
          });
          logLoginEvent(linkedUser, auth.userId, true);
          logger.info("Worker registration completed", {
            workerId: worker.id,
            userId: user.id,
            clerkUserId: auth.userId
          });
          res.json({
            success: true,
            user: {
              id: linkedUser?.id || user.id,
              email: linkedUser?.email || user.email,
              firstName: linkedUser?.firstName || user.firstName,
              lastName: linkedUser?.lastName || user.lastName
            }
          });
        } catch (error) {
          logger.error("Worker registration completion error", { error });
          if (isUserEmailConflict(error)) {
            return res.status(409).json({ message: "A user account with this email already exists. Please restart sign-in." });
          }
          res.status(500).json({ message: "An unexpected error occurred. Please try again." });
        }
      });
      logger.info("Clerk auth provider initialized");
    },
    getLoginHandler() {
      return (_req, res) => {
        res.redirect("/");
      };
    },
    getCallbackHandler() {
      return (_req, res) => {
        res.redirect("/");
      };
    },
    getLogoutHandler() {
      return async (req, res) => {
        const user = req.user;
        let logData = null;
        if (user?.dbUser) {
          logData = {
            userId: user.dbUser.id,
            email: user.dbUser.email,
            firstName: user.dbUser.firstName || void 0,
            lastName: user.dbUser.lastName || void 0
          };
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
                  provider: "clerk"
                }
              });
            });
          }
          res.redirect("/");
        });
      };
    }
  };
}
var init_clerk = __esm({
  "server/auth/providers/clerk.ts"() {
    init_user_email();
    init_storage();
    init_logger();
    init_request_context();
    init_provisioning();
    init_session_authentication_context();
    init_ssn();
    init_account_refusal();
  }
});
init_clerk();
export {
  createProvider
};
