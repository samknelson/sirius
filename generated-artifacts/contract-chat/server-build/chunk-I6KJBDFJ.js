import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/socket-authority.ts
function onSessionAuthorityEnded(sid, listener) {
  let callbacks = listeners.get(sid);
  if (!callbacks) listeners.set(sid, callbacks = /* @__PURE__ */ new Set());
  callbacks.add(listener);
  return () => {
    callbacks.delete(listener);
    if (callbacks.size === 0 && listeners.get(sid) === callbacks) listeners.delete(sid);
  };
}
function endSessionSocketAuthority(sid) {
  const callbacks = listeners.get(sid);
  listeners.delete(sid);
  callbacks?.forEach((callback) => callback());
}
function sessionSocketIdentity(sess) {
  const ownerId = sess?.passport?.user?.dbUser?.id;
  if (typeof ownerId !== "string" || !ownerId) return null;
  const userId = sess.masqueradeUserId ?? ownerId;
  if (typeof userId !== "string" || !userId) return null;
  return { ownerId, userId };
}
var listeners;
var init_socket_authority = __esm({
  "server/auth/socket-authority.ts"() {
    "use strict";
    listeners = /* @__PURE__ */ new Map();
  }
});

export {
  onSessionAuthorityEnded,
  endSessionSocketAuthority,
  sessionSocketIdentity,
  init_socket_authority
};
