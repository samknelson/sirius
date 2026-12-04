import {
  clearAccessCache,
  init_access_policy_evaluator
} from "./chunk-AEREPK3C.js";
import {
  init_storage,
  init_user_email,
  isUserEmailConflict,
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
import "./chunk-7WLAAWRF.js";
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
import "./chunk-R4ZCV5SP.js";

// server/auth/local-seed.ts
init_storage();
init_logger();
init_env_registry();
init_access_policy_evaluator();
init_user_email();
var ADMIN_PERMISSION_KEY = "admin";
var PREFERRED_ADMIN_ROLE_NAME = "admin";
var FALLBACK_ADMIN_ROLE_NAME = "break-glass-admin";
var BCRYPT_HASH_PATTERN = /^\$2[aby]\$(0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;
function emptyReport() {
  return {
    ran: false,
    email: null,
    userId: null,
    refusal: null,
    failure: null,
    guarantees: {
      account: "not-reached",
      active: "not-reached",
      admin: "not-reached",
      password: "not-reached"
    },
    notes: []
  };
}
function isBcryptHash(value) {
  return BCRYPT_HASH_PATTERN.test(value);
}
function isLocalProviderEnabled() {
  const providers = (getEnvironmentVariable("AUTH_PROVIDER") || "replit").split(",").map((p) => p.trim());
  if (!providers.includes("local")) return false;
  return getEnvironmentVariable("AUTH_LOCAL_ENABLED") !== "false";
}
var RULE = "=".repeat(78);
function describe(state, detail) {
  const base = state === "already-correct" ? "already correct" : state === "created" ? "created" : state === "repaired" ? "repaired" : "not reached";
  return detail ? `${base} \u2014 ${detail}` : base;
}
function formatLocalAdminReport(report) {
  const lines = [];
  lines.push(RULE);
  lines.push("LOCAL ADMIN ACCOUNT (LOCAL_AUTH_EMAIL / LOCAL_AUTH_PASSWORD_HASH)");
  lines.push(RULE);
  lines.push(`  email:     ${report.email ?? "(unset)"}`);
  if (report.refusal) {
    lines.push("");
    lines.push(`  REFUSED:   ${report.refusal.reason}`);
    lines.push(`  fix:       ${report.refusal.fix}`);
    lines.push("");
    const wrote = Object.values(report.guarantees).some((g) => g !== "not-reached");
    lines.push(
      wrote ? "  Stopped part-way. Guarantees reached before the refusal are listed above." : "  Nothing was written. The account was left exactly as it was."
    );
    if (wrote) {
      lines.push(`  account:   ${describe(report.guarantees.account)}`);
      lines.push(`  active:    ${describe(report.guarantees.active)}`);
      lines.push(`  admin:     ${describe(report.guarantees.admin)}`);
      lines.push(`  password:  ${describe(report.guarantees.password)}`);
    }
    lines.push(RULE);
    return lines.join("\n");
  }
  lines.push(`  account:   ${describe(report.guarantees.account)}`);
  lines.push(`  active:    ${describe(report.guarantees.active)}`);
  lines.push(`  admin:     ${describe(report.guarantees.admin)}`);
  lines.push(`  password:  ${describe(report.guarantees.password)}`);
  for (const note of report.notes) lines.push(`  note:      ${note}`);
  if (report.failure) {
    lines.push("");
    lines.push(`  FAILED:    ${report.failure}`);
    lines.push('  Guarantees marked "not reached" will be retried on the next boot.');
  }
  lines.push(RULE);
  return lines.join("\n");
}
function refuse(report, reason, fix) {
  report.refusal = { reason, fix };
  return report;
}
function isNoteworthy(report) {
  if (report.refusal || report.failure) return true;
  return Object.values(report.guarantees).some((g) => g !== "already-correct");
}
async function ensureAdminRole(report, userId) {
  const heldRoles = await storage.users.getUserRoles(userId);
  const heldIds = new Set(heldRoles.map((r) => r.id));
  const grantingRoles = await storage.users.getRolesWithPermission(
    ADMIN_PERMISSION_KEY
  );
  if (grantingRoles.some((r) => heldIds.has(r.id))) {
    report.guarantees.admin = "already-correct";
    return;
  }
  let target = grantingRoles[0] ?? null;
  if (!target) {
    const permissionKeys = (await storage.users.getAllPermissions()).map(
      (p) => p.key
    );
    if (!permissionKeys.includes(ADMIN_PERMISSION_KEY)) {
      throw new Error(
        "no role grants the admin permission and the permission registry is not initialized, so a role cannot be built"
      );
    }
    const allRoles = await storage.users.getAllRoles();
    const existingNames = new Set(allRoles.map((r) => r.name));
    const name = existingNames.has(PREFERRED_ADMIN_ROLE_NAME) ? FALLBACK_ADMIN_ROLE_NAME : PREFERRED_ADMIN_ROLE_NAME;
    target = allRoles.find((r) => r.name === name) ?? null;
    if (!target) {
      try {
        target = await storage.users.createRole({
          name,
          description: "Administrator role with all permissions"
        });
      } catch (error) {
        if (error?.code !== "23505") throw error;
        target = (await storage.users.getAllRoles()).find((r) => r.name === name) ?? null;
        if (!target) throw error;
      }
    }
    await storage.users.assignPermissionsToRoleBulk(target.id, permissionKeys);
    report.notes.push(
      `created role "${target.name}" holding every registered permission`
    );
  }
  if (!heldIds.has(target.id)) {
    await storage.users.assignRoleToUser({ userId, roleId: target.id });
  }
  clearAccessCache();
  report.guarantees.admin = "repaired";
  report.notes.push(`granted role "${target.name}"`);
}
async function ensureLocalAdminAccount() {
  const report = emptyReport();
  const email = getEnvironmentVariable("LOCAL_AUTH_EMAIL")?.trim().toLowerCase();
  const passwordHash = getEnvironmentVariable("LOCAL_AUTH_PASSWORD_HASH")?.trim();
  if (!email || !passwordHash) return report;
  report.ran = true;
  report.email = email;
  if (!isLocalProviderEnabled()) {
    refuse(
      report,
      "the local auth provider is not enabled, so there would be no login form to use this credential with",
      'add "local" to AUTH_PROVIDER (and leave AUTH_LOCAL_ENABLED unset or true), then restart'
    );
    return publish(report);
  }
  if (!isBcryptHash(passwordHash)) {
    refuse(
      report,
      "LOCAL_AUTH_PASSWORD_HASH is not a complete bcrypt hash ($2a$/$2b$/$2y$, a two-digit cost, then 53 more characters \u2014 60 in total)",
      "regenerate it with scripts/oneoffs/generate-password-hash.ts, and check that nothing truncated it or expanded its $ characters (single-quote it in shells and JSON)"
    );
    return publish(report);
  }
  try {
    const existingUser = await storage.users.getUserByEmail(email);
    const identityForEmail = await storage.authIdentities.getByProviderAndExternalId("local", email);
    if (identityForEmail && identityForEmail.userId !== existingUser?.id) {
      refuse(
        report,
        `a local credential for ${email} already belongs to a different user`,
        "point LOCAL_AUTH_EMAIL at an address that is not already claimed, or have an admin resolve the duplicate account"
      );
      return publish(report);
    }
    let user = existingUser;
    if (!user) {
      try {
        user = await storage.users.createUser({
          email,
          accountStatus: "pending",
          isActive: true
        });
        report.guarantees.account = "created";
      } catch (error) {
        if (!isUserEmailConflict(error)) throw error;
        user = await storage.users.getUserByEmail(email);
        if (!user) throw error;
        report.guarantees.account = "already-correct";
      }
    } else {
      report.guarantees.account = "already-correct";
    }
    report.userId = user.id;
    if (user.isActive) {
      report.guarantees.active = "already-correct";
    } else {
      await storage.users.updateUser(user.id, { isActive: true });
      report.guarantees.active = "repaired";
    }
    await ensureAdminRole(report, user.id);
    const ownIdentity = await storage.authIdentities.getByUserIdAndProvider(
      user.id,
      "local"
    );
    if (ownIdentity && ownIdentity.passwordHash === passwordHash && ownIdentity.externalId === email) {
      report.guarantees.password = "already-correct";
    } else {
      await storage.authIdentities.upsertLocalPasswordHash(
        user.id,
        email,
        passwordHash
      );
      report.guarantees.password = ownIdentity ? "repaired" : "created";
    }
  } catch (error) {
    report.failure = error instanceof Error ? error.message : String(error);
  }
  return publish(report);
}
function publish(report) {
  if (!isNoteworthy(report)) {
    logger.debug("Local admin account already satisfies every guarantee", {
      source: "local-admin-account",
      email: report.email
    });
    return report;
  }
  console.log("\n" + formatLocalAdminReport(report) + "\n");
  const summary = report.refusal ? `Local admin account REFUSED: ${report.refusal.reason}` : report.failure ? "Local admin account reconciliation failed" : "Local admin account provisioned from environment variables";
  if (report.refusal || report.failure) {
    logger.error(summary, { source: "local-admin-account", email: report.email });
  } else {
    logger.warn(summary, { source: "local-admin-account", email: report.email });
  }
  try {
    storageLogger.info(summary, {
      module: "auth",
      operation: "local_admin_account",
      entityType: "user",
      entity_id: report.userId ?? void 0,
      host_entity_id: report.userId ?? void 0,
      details: {
        email: report.email,
        guarantees: report.guarantees,
        notes: report.notes,
        refusal: report.refusal,
        failure: report.failure
      }
    });
  } catch {
  }
  return report;
}
export {
  ensureLocalAdminAccount,
  formatLocalAdminReport,
  isBcryptHash,
  isLocalProviderEnabled
};
