import {
  getAuthSettings,
  getProvisioningMode,
  init_auth_settings
} from "./chunk-RYGLEAUU.js";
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
import {
  init_logger,
  logger,
  storageLogger
} from "./chunk-AVL3XPEQ.js";
import {
  init_transaction_context,
  runInTransaction
} from "./chunk-HVPAGSF3.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/provisioning.ts
async function maybeProvisionUser(provider, info) {
  const settings = await getAuthSettings(storage);
  if (getProvisioningMode(settings, provider) !== "create") return null;
  let created;
  try {
    created = await runInTransaction(async () => {
      const user2 = await storage.users.createUser({
        email: info.email,
        firstName: info.firstName ?? void 0,
        lastName: info.lastName ?? void 0,
        profileImageUrl: info.profileImageUrl ?? void 0,
        accountStatus: "linked",
        isActive: true
      });
      const identity2 = await storage.authIdentities.create({
        userId: user2.id,
        providerType: provider,
        externalId: info.externalId,
        email: info.email,
        displayName: info.displayName ?? void 0,
        profileImageUrl: info.profileImageUrl ?? void 0
      });
      return { user: user2, identity: identity2 };
    });
  } catch (error) {
    if (error?.code !== "23505" && error?.cause?.code !== "23505") throw error;
    const identity2 = await storage.authIdentities.getByProviderAndExternalId(
      provider,
      info.externalId
    );
    if (!identity2) {
      if (isUserEmailConflict(error)) throw error;
      return null;
    }
    const user2 = await storage.users.getUser(identity2.userId);
    if (!user2 || !user2.isActive) return null;
    logger.info("Provisioning race resolved to existing identity", {
      provider,
      userId: user2.id
    });
    return { user: user2, identity: identity2 };
  }
  const { user, identity } = created;
  logger.info("Auto-provisioned user from external login", {
    provider,
    userId: user.id,
    email: info.email
  });
  setImmediate(() => {
    storageLogger.info("Authentication event: user auto-provisioned", {
      module: "auth",
      operation: "provision",
      entityType: "user",
      entity_id: user.id,
      host_entity_id: user.id,
      details: {
        provider,
        email: info.email,
        externalId: info.externalId
      }
    });
  });
  return { user, identity };
}
function attributeMatches(attributes, mapping) {
  const raw = attributes[mapping.attribute];
  if (raw === void 0 || raw === null || raw === "") return false;
  const values = (Array.isArray(raw) ? raw : [raw]).map((v) => String(v));
  if (mapping.value === null) return values.some((v) => v !== "");
  return values.includes(mapping.value);
}
async function reconcileMappedRoles(provider, user, identity, attributes) {
  const settings = await getAuthSettings(storage);
  const mappings = provider === "saml" ? settings.samlRoleMappings : [];
  const metadata = identity.metadata && typeof identity.metadata === "object" ? { ...identity.metadata } : {};
  const previousManaged = Array.isArray(metadata.managedRoleIds) ? metadata.managedRoleIds.filter((id) => typeof id === "string") : [];
  if (mappings.length === 0 && previousManaged.length === 0) {
    return { outcome: "no_mappings", identityId: identity.id, mappings: [] };
  }
  const matching = mappings.map((mapping) => attributeMatches(attributes, mapping));
  const matchedRoleIds = /* @__PURE__ */ new Set();
  mappings.forEach((mapping, index) => {
    if (matching[index]) matchedRoleIds.add(mapping.roleId);
  });
  const allRoles = await storage.users.getAllRoles();
  const knownRoleIds = new Set(allRoles.map((r) => r.id));
  const currentRoles = await storage.users.getUserRoles(user.id);
  const heldRoleIds = new Set(currentRoles.map((r) => r.id));
  const nextManaged = /* @__PURE__ */ new Set();
  const granted = [];
  const revoked = [];
  for (const roleId of matchedRoleIds) {
    if (!knownRoleIds.has(roleId)) {
      logger.warn("Auth role mapping references unknown role; skipping", {
        provider,
        roleId
      });
      continue;
    }
    if (heldRoleIds.has(roleId)) {
      if (previousManaged.includes(roleId)) nextManaged.add(roleId);
      continue;
    }
    try {
      await storage.users.assignRoleToUser({ userId: user.id, roleId });
    } catch (error) {
      if (error?.code !== "23505") throw error;
    }
    nextManaged.add(roleId);
    granted.push(roleId);
  }
  for (const roleId of previousManaged) {
    if (matchedRoleIds.has(roleId)) continue;
    if (heldRoleIds.has(roleId)) {
      await storage.users.unassignRoleFromUser(user.id, roleId);
      revoked.push(roleId);
    }
  }
  const nextManagedList = Array.from(nextManaged).sort();
  const changedManaged = nextManagedList.length !== previousManaged.length || nextManagedList.some((id) => !previousManaged.includes(id));
  if (changedManaged) {
    await storage.authIdentities.update(identity.id, {
      metadata: { ...metadata, managedRoleIds: nextManagedList }
    });
  }
  const roleName = (id) => allRoles.find((r) => r.id === id)?.name ?? id;
  const describeRoles = (ids) => Array.from(ids, (id) => ({ roleId: id, role: roleName(id) }));
  if (granted.length > 0 || revoked.length > 0) {
    clearAccessCache();
    setImmediate(() => {
      storageLogger.info("Authentication event: provider role reconciliation", {
        module: "auth",
        operation: "role_reconcile",
        entityType: "user",
        entity_id: user.id,
        host_entity_id: user.id,
        details: {
          provider,
          granted: granted.map((id) => ({ roleId: id, role: roleName(id) })),
          revoked: revoked.map((id) => ({ roleId: id, role: roleName(id) })),
          managedBy: `provider:${provider}`
        }
      });
    });
  }
  return {
    outcome: granted.length || revoked.length || changedManaged ? "changed" : "no_changes",
    identityId: identity.id,
    mappings: mappings.map((mapping, index) => {
      const raw = attributes[mapping.attribute];
      const matched = matching[index];
      let result;
      if (!matched) {
        if (raw === void 0) result = "missing_attribute";
        else if (raw === null || raw === "" || Array.isArray(raw) && raw.every((value) => String(value) === "")) {
          result = "empty_attribute";
        } else result = "value_mismatch";
      } else if (!knownRoleIds.has(mapping.roleId)) result = "unknown_role";
      else if (heldRoleIds.has(mapping.roleId)) {
        result = previousManaged.includes(mapping.roleId) ? "already_managed" : "already_held_locally";
      } else result = "granted";
      return {
        attribute: mapping.attribute,
        expectedValue: mapping.value,
        actualValue: raw ?? null,
        matched,
        roleId: mapping.roleId,
        roleName: knownRoleIds.has(mapping.roleId) ? roleName(mapping.roleId) : null,
        roleExists: knownRoleIds.has(mapping.roleId),
        result
      };
    }),
    rolesBefore: describeRoles(heldRoleIds),
    rolesAfter: describeRoles(new Set([...heldRoleIds].filter((id) => !revoked.includes(id)).concat(granted))),
    managedRoleIdsBefore: previousManaged,
    managedRoleIdsAfter: nextManagedList,
    granted: describeRoles(granted),
    revoked: describeRoles(revoked),
    metadataUpdated: changedManaged
  };
}
var init_provisioning = __esm({
  "server/auth/provisioning.ts"() {
    "use strict";
    init_storage();
    init_transaction_context();
    init_logger();
    init_access_policy_evaluator();
    init_auth_settings();
    init_user_email();
  }
});

export {
  maybeProvisionUser,
  reconcileMappedRoles,
  init_provisioning
};
