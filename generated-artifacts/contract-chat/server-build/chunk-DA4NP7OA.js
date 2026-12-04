import {
  currentSessionOwner,
  init_account_authority
} from "./chunk-LTVTB7BY.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/helpers.ts
async function resolveDbUser(sessionUser, externalId, options = {}) {
  try {
    const dbUser = await currentSessionOwner(sessionUser);
    if (sessionUser && dbUser) sessionUser.dbUser = dbUser;
    return dbUser;
  } catch (error) {
    logger.error("Failed to resolve database user", { error });
    return null;
  }
}
async function getDbUserFromSession(sessionUser) {
  if (!sessionUser?.claims?.sub) {
    return null;
  }
  return resolveDbUser(sessionUser, sessionUser.claims.sub);
}
var init_helpers = __esm({
  "server/auth/helpers.ts"() {
    init_account_authority();
    init_logger();
  }
});

export {
  resolveDbUser,
  getDbUserFromSession,
  init_helpers
};
