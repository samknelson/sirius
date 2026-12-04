import {
  init_helpers,
  resolveDbUser
} from "./chunk-DA4NP7OA.js";
import {
  init_access_policy_evaluator,
  requireAccess
} from "./chunk-AEREPK3C.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  currentSessionAccounts,
  init_account_authority
} from "./chunk-LTVTB7BY.js";
import {
  getRequestContext,
  init_request_context
} from "./chunk-7WLAAWRF.js";
import {
  init_logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/modules/masquerade.ts
async function getEffectiveUser(session, sessionUser) {
  const authority = await currentSessionAccounts({ ...session, passport: { user: sessionUser } });
  return authority ? { dbUser: authority.target, originalUser: session.masqueradeUserId ? authority.owner : null } : { dbUser: null, originalUser: null };
}
function registerMasqueradeRoutes(app, requireAuth, requirePermission) {
  app.post("/api/auth/masquerade/start", requireAccess("masquerade"), async (req, res) => {
    try {
      const { userId } = req.body;
      const user = req.user;
      const session = req.session;
      if (!userId) {
        return res.status(400).json({ message: "User ID is required" });
      }
      const originalUser = await resolveDbUser(user, user?.claims?.sub);
      if (!originalUser) {
        return res.status(404).json({ message: "Original user not found" });
      }
      const targetUser = await storage.users.getUser(userId);
      if (!targetUser?.isActive) {
        return res.status(404).json({ message: "Target user not found" });
      }
      if (session.masqueradeUserId) {
        return res.status(400).json({ message: "Already masquerading. Stop current masquerade first." });
      }
      session.originalUserId = originalUser.id;
      session.masqueradeUserId = userId;
      session.masqueradeSessionVersion = targetUser.sessionVersion;
      await new Promise((resolve, reject) => {
        session.save((err) => err ? reject(err) : resolve(void 0));
      });
      try {
        const currentData = await storage.users.getUserData(originalUser.id) || {};
        const recentMasquerades = currentData.recentMasquerades || [];
        const filteredList = recentMasquerades.filter((m) => m.userId !== targetUser.id);
        const newEntry = {
          userId: targetUser.id,
          email: targetUser.email,
          firstName: targetUser.firstName,
          lastName: targetUser.lastName,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        };
        const updatedList = [newEntry, ...filteredList].slice(0, 10);
        await storage.users.updateUserData(originalUser.id, {
          ...currentData,
          recentMasquerades: updatedList
        });
      } catch (err) {
        console.error("Failed to update recent masquerades:", err);
      }
      const originalName = originalUser.firstName && originalUser.lastName ? `${originalUser.firstName} ${originalUser.lastName}` : originalUser.email;
      const targetName = targetUser.firstName && targetUser.lastName ? `${targetUser.firstName} ${targetUser.lastName}` : targetUser.email;
      const logData = {
        originalUserId: originalUser.id,
        originalEmail: originalUser.email,
        originalName,
        targetUserId: targetUser.id,
        targetEmail: targetUser.email,
        targetName
      };
      setImmediate(() => {
        const context = getRequestContext();
        storageLogger.info("Authentication event: masquerade_start", {
          module: "auth",
          operation: "masquerade_start",
          entity_id: logData.originalUserId,
          description: `${logData.originalName} started masquerading as ${logData.targetName}`,
          user_id: logData.originalUserId,
          user_email: logData.originalEmail,
          ip_address: context?.ipAddress,
          meta: {
            originalUserId: logData.originalUserId,
            originalEmail: logData.originalEmail,
            targetUserId: logData.targetUserId,
            targetEmail: logData.targetEmail
          }
        });
      });
      res.json({
        message: "Masquerade started successfully",
        masqueradingAs: {
          id: targetUser.id,
          email: targetUser.email,
          firstName: targetUser.firstName,
          lastName: targetUser.lastName
        }
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to start masquerade" });
    }
  });
  app.post("/api/auth/masquerade/stop", requireAuth, async (req, res) => {
    try {
      const session = req.session;
      if (!session.masqueradeUserId) {
        return res.status(400).json({ message: "Not currently masquerading" });
      }
      let logData = null;
      try {
        const originalUser = await storage.users.getUser(session.originalUserId);
        const targetUser = await storage.users.getUser(session.masqueradeUserId);
        if (originalUser && targetUser) {
          const originalName = originalUser.firstName && originalUser.lastName ? `${originalUser.firstName} ${originalUser.lastName}` : originalUser.email;
          const targetName = targetUser.firstName && targetUser.lastName ? `${targetUser.firstName} ${targetUser.lastName}` : targetUser.email;
          logData = {
            originalUserId: originalUser.id,
            originalEmail: originalUser.email,
            originalName,
            targetUserId: targetUser.id,
            targetEmail: targetUser.email,
            targetName
          };
        }
      } catch (error) {
        console.error("Error capturing masquerade stop user info:", error);
      }
      delete session.masqueradeUserId;
      delete session.originalUserId;
      delete session.masqueradeSessionVersion;
      await new Promise((resolve, reject) => {
        session.save((err) => err ? reject(err) : resolve(void 0));
      });
      if (logData) {
        setImmediate(() => {
          const context = getRequestContext();
          storageLogger.info("Authentication event: masquerade_stop", {
            module: "auth",
            operation: "masquerade_stop",
            entity_id: logData.originalUserId,
            description: `${logData.originalName} stopped masquerading as ${logData.targetName}`,
            user_id: logData.originalUserId,
            user_email: logData.originalEmail,
            ip_address: context?.ipAddress,
            meta: {
              originalUserId: logData.originalUserId,
              originalEmail: logData.originalEmail,
              targetUserId: logData.targetUserId,
              targetEmail: logData.targetEmail
            }
          });
        });
      }
      res.json({ message: "Masquerade stopped successfully" });
    } catch (error) {
      res.status(500).json({ message: "Failed to stop masquerade" });
    }
  });
  app.get("/api/auth/masquerade/recent", requireAccess("masquerade"), async (req, res) => {
    try {
      const user = req.user;
      const currentUser = await resolveDbUser(user, user?.claims?.sub);
      if (!currentUser) {
        return res.status(404).json({ message: "User not found" });
      }
      const userData = await storage.users.getUserData(currentUser.id);
      const recentMasquerades = userData?.recentMasquerades || [];
      res.json({ recentMasquerades });
    } catch (error) {
      console.error("Failed to get recent masquerades:", error);
      res.status(500).json({ message: "Failed to get recent masquerades" });
    }
  });
}
var init_masquerade = __esm({
  "server/modules/masquerade.ts"() {
    init_storage();
    init_access_policy_evaluator();
    init_logger();
    init_request_context();
    init_helpers();
    init_account_authority();
  }
});

export {
  getEffectiveUser,
  registerMasqueradeRoutes,
  init_masquerade
};
