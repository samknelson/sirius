import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/account-authority.ts
import { AsyncLocalStorage } from "node:async_hooks";
function withRequestAccounts(fn) {
  return accounts.run(/* @__PURE__ */ new Map(), fn);
}
async function getCurrentAccount(id) {
  const cache = accounts.getStore();
  let read = cache?.get(id);
  if (!read) {
    read = (async () => {
      const { runOutsideTransaction } = await import("./transaction-context-RWGVGO2I.js");
      return runOutsideTransaction(async () => {
        const { storage } = await import("./storage-MCQFE7ZS.js");
        return storage.users.getUser(id);
      });
    })();
    cache?.set(id, read);
  }
  return read;
}
function accountVersion(value) {
  return value === void 0 ? 0 : Number.isSafeInteger(value) && value >= 0 ? value : -1;
}
async function sessionProviderType(sessionUser) {
  if (sessionUser?.providerType) return sessionUser.providerType;
  const { providerRegistry } = await import("./auth-VDNHUKEE.js");
  return providerRegistry.getDefault()?.type ?? "replit";
}
async function currentSessionOwner(sessionUser) {
  if (!sessionUser) return null;
  let id = sessionUser.dbUser?.id;
  if (!id && sessionUser.claims?.sub) {
    const { storage } = await import("./storage-MCQFE7ZS.js");
    const provider = await sessionProviderType(sessionUser);
    const identity = await storage.authIdentities.getByProviderAndExternalId(provider, sessionUser.claims.sub);
    id = identity?.userId;
  }
  if (!id) return null;
  const user = await getCurrentAccount(id);
  if (!user?.isActive || user.sessionVersion !== accountVersion(sessionUser.dbUser?.sessionVersion)) return null;
  return user;
}
async function currentSessionAccounts(sess) {
  const owner = await currentSessionOwner(sess?.passport?.user);
  if (!owner) return null;
  if (!sess.masqueradeUserId) return { owner, target: owner };
  const target = await getCurrentAccount(sess.masqueradeUserId);
  if (!target?.isActive || target.sessionVersion !== accountVersion(sess.masqueradeSessionVersion)) return null;
  return { owner, target };
}
var accounts;
var init_account_authority = __esm({
  "server/auth/account-authority.ts"() {
    "use strict";
    accounts = new AsyncLocalStorage();
  }
});

export {
  withRequestAccounts,
  accountVersion,
  sessionProviderType,
  currentSessionOwner,
  currentSessionAccounts,
  init_account_authority
};
