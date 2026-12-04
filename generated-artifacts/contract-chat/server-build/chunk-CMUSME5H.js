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

// server/auth/providers/account-refusal.ts
import { randomBytes } from "node:crypto";
function recordAccountRefusal(provider, reason, profile) {
  const reference = `${provider.toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const descriptions = {
    missing_external_id: "The verified identity has no external subject identifier.",
    identity_found_but_user_missing: "The identity is linked to a user account that no longer exists.",
    inactive_account: "The account is inactive. Re-activate it in Users to allow sign-in.",
    missing_email: "The verified identity has no email and no existing account link.",
    no_provisioned_account: "No provisioned account was found and automatic provisioning did not create one."
  };
  try {
    storageLogger.error(`${provider.toUpperCase()} access denied [${reference}]`, {
      module: "auth",
      operation: "access_denied",
      description: descriptions[reason],
      provider,
      reference,
      category: reason,
      attemptedEmail: profile.email,
      attemptedExternalId: profile.externalId,
      ip_address: getRequestContext()?.ipAddress
    });
  } catch {
  }
  const params = new URLSearchParams({ error: "access_denied", ref: reference });
  if (reason === "inactive_account") params.set("category", reason);
  return `/auth-error?${params}`;
}
var VerifiedAccountRefusal;
var init_account_refusal = __esm({
  "server/auth/providers/account-refusal.ts"() {
    "use strict";
    init_logger();
    init_request_context();
    VerifiedAccountRefusal = class extends Error {
      constructor(redirectUrl) {
        super("Verified identity refused application access");
        this.redirectUrl = redirectUrl;
      }
    };
  }
});

export {
  recordAccountRefusal,
  VerifiedAccountRefusal,
  init_account_refusal
};
