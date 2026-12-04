import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/accessPolicies.ts
function buildCacheKey(userId, policyId, entityId) {
  if (entityId) {
    return `${userId}:${policyId}:${entityId}`;
  }
  return `${userId}:${policyId}`;
}
var AccessPolicyRegistry, accessPolicyRegistry;
var init_accessPolicies = __esm({
  "shared/accessPolicies.ts"() {
    "use strict";
    AccessPolicyRegistry = class {
      constructor() {
        this.policies = /* @__PURE__ */ new Map();
      }
      register(policy) {
        if (this.policies.has(policy.id)) {
          throw new Error(`Access policy '${policy.id}' is already registered`);
        }
        this.policies.set(policy.id, policy);
      }
      get(id) {
        return this.policies.get(id);
      }
      getAll() {
        return Array.from(this.policies.values());
      }
      getByScope(scope) {
        return Array.from(this.policies.values()).filter((p) => p.scope === scope);
      }
      getByEntityType(entityType) {
        return Array.from(this.policies.values()).filter(
          (p) => p.scope === "entity" && p.entityType === entityType
        );
      }
      has(id) {
        return this.policies.has(id);
      }
      clear() {
        this.policies.clear();
      }
    };
    accessPolicyRegistry = new AccessPolicyRegistry();
  }
});

// shared/access-policies/index.ts
function definePolicy(definition) {
  return definition;
}
function anyPermissionPolicy(id, permissions, description) {
  return {
    id,
    description: description || `Requires any of: ${permissions.join(", ")}`,
    scope: "route",
    rules: [{ anyPermission: permissions }]
  };
}
function registerPolicy(policy) {
  if (policyModules.has(policy.id)) {
    console.warn(`Policy '${policy.id}' is being re-registered`);
  }
  policyModules.set(policy.id, policy);
}
function getPolicy(id) {
  return policyModules.get(id);
}
function getAllPolicies() {
  return Array.from(policyModules.values());
}
function getPoliciesByScope(scope) {
  return getAllPolicies().filter((p) => p.scope === scope);
}
var policyModules;
var init_access_policies = __esm({
  "shared/access-policies/index.ts"() {
    "use strict";
    policyModules = /* @__PURE__ */ new Map();
  }
});

// server/services/policy-context.ts
function createPolicyContext(options) {
  const { user, entityId, entityData, storage: storage2, accessStorage, checkComponent, evaluatePolicy: evaluatePolicy2, preloadedEntity, preloadedEntityType, preloadedEntityId } = options;
  const policyUser = {
    id: user.id,
    email: user.email
  };
  let cachedUserContact = void 0;
  let cachedUserWorker = void 0;
  return {
    user: policyUser,
    entityId,
    entityData,
    storage: storage2,
    async hasPermission(permission) {
      return accessStorage.hasPermission(user.id, permission);
    },
    async hasAnyPermission(permissions) {
      for (const perm of permissions) {
        if (await accessStorage.hasPermission(user.id, perm)) {
          return true;
        }
      }
      return false;
    },
    async hasAllPermissions(permissions) {
      for (const perm of permissions) {
        if (!await accessStorage.hasPermission(user.id, perm)) {
          return false;
        }
      }
      return true;
    },
    async loadEntity(entityType, loadEntityId) {
      if (preloadedEntity && preloadedEntityType === entityType && preloadedEntityId === loadEntityId) {
        return preloadedEntity;
      }
      const registeredLoader = getEntityLoader(entityType);
      if (registeredLoader) {
        try {
          return await registeredLoader(loadEntityId, storage2);
        } catch (error) {
          logger.error(`Error loading entity ${entityType}:${loadEntityId} via registered loader`, {
            service: SERVICE,
            error: error.message
          });
          return null;
        }
      }
      const fallbackLoaderMap = {
        "worker": async (id) => storage2.workers?.getWorkerById?.(id),
        "employer": async (id) => storage2.employers?.getEmployerById?.(id),
        "contact": async (id) => storage2.contacts?.getContactById?.(id),
        "file": async (id) => storage2.files?.getFileById?.(id),
        "cardcheck": async (id) => storage2.cardchecks?.getCardcheckById?.(id),
        "esig": async (id) => storage2.esigs?.getEsigById?.(id),
        "worker.dispatch.dnc": async (id) => storage2.workerDispatchDnc?.getById?.(id),
        "edls_sheet": async (id) => storage2.edlsSheets?.get?.(id)
      };
      const fallbackLoader = fallbackLoaderMap[entityType];
      if (!fallbackLoader) {
        logger.warn(`No entity loader for type: ${entityType}`, { service: SERVICE });
        return null;
      }
      try {
        return await fallbackLoader(loadEntityId);
      } catch (error) {
        logger.error(`Error loading entity ${entityType}:${loadEntityId}`, {
          service: SERVICE,
          error: error.message
        });
        return null;
      }
    },
    async checkPolicy(policyId, policyEntityId, policyEntityData) {
      return evaluatePolicy2(policyId, policyEntityId, policyEntityData);
    },
    async isComponentEnabled(componentId) {
      return checkComponent(componentId);
    },
    async getUserContact() {
      if (cachedUserContact !== void 0) {
        return cachedUserContact;
      }
      try {
        const contact = await storage2.contacts?.getContactByEmail?.(user.email);
        cachedUserContact = contact ? { id: contact.id, email: contact.email } : null;
        return cachedUserContact;
      } catch (error) {
        logger.error(`Error getting user contact`, {
          service: SERVICE,
          error: error.message
        });
        cachedUserContact = null;
        return null;
      }
    },
    async getUserWorker() {
      if (cachedUserWorker !== void 0) {
        return cachedUserWorker;
      }
      try {
        const contact = await this.getUserContact();
        if (!contact) {
          cachedUserWorker = null;
          return null;
        }
        const worker = await storage2.workers?.getWorkerByContactId?.(contact.id);
        cachedUserWorker = worker ? { id: worker.id, contactId: worker.contactId } : null;
        return cachedUserWorker;
      } catch (error) {
        logger.error(`Error getting user worker`, {
          service: SERVICE,
          error: error.message
        });
        cachedUserWorker = null;
        return null;
      }
    }
  };
}
var SERVICE;
var init_policy_context = __esm({
  "server/services/policy-context.ts"() {
    "use strict";
    init_logger();
    init_access_policy_evaluator();
    SERVICE = "policy-context";
  }
});

// server/services/access-policy-evaluator.ts
function registerEntityLoader(entityType, loader) {
  if (entityLoaders.has(entityType)) {
    logger.warn(`Entity loader for '${entityType}' already registered, overwriting`, { service: SERVICE2 });
  }
  entityLoaders.set(entityType, loader);
}
function getEntityLoader(entityType) {
  return entityLoaders.get(entityType);
}
function clearEntityLoaders() {
  entityLoaders.clear();
}
function initAccessControl(storageImpl, fullStorageImpl, componentCheckerImpl) {
  storage = storageImpl;
  fullStorage = fullStorageImpl;
  componentChecker = componentCheckerImpl;
}
async function buildContext(req) {
  let user = null;
  const sessionUser = req.user;
  if (sessionUser && sessionUser.claims && storage) {
    const session = req.session;
    const { getEffectiveUser } = await import("./masquerade-24S7W2T5.js");
    user = (await getEffectiveUser(session ?? {}, sessionUser)).dbUser;
  }
  return {
    user,
    route: req.route?.path || req.path,
    method: req.method,
    params: req.params,
    body: req.body,
    query: req.query,
    resources: {}
  };
}
async function checkAccess(policyId, user, entityId, entityData) {
  if (!storage || !componentChecker || !fullStorage) {
    throw new Error("Access control not initialized");
  }
  const result = await evaluatePolicy(
    user,
    policyId,
    fullStorage,
    storage,
    componentChecker,
    entityId,
    void 0,
    // entityType - use policy's default
    { entityData }
  );
  return {
    granted: result.granted,
    reason: result.reason
  };
}
async function checkAccessInline(req, policyId, entityId, entityData) {
  if (!storage || !componentChecker || !fullStorage) {
    throw new Error("Access control not initialized");
  }
  const context = await buildContext(req);
  const result = await evaluatePolicy(
    context.user,
    policyId,
    fullStorage,
    storage,
    componentChecker,
    entityId,
    void 0,
    // entityType - use policy's default
    { entityData }
  );
  return {
    granted: result.granted,
    reason: result.reason
  };
}
function requireAccess(policyId, getEntityIdOrOptions) {
  return async (req, res, next) => {
    try {
      if (!storage || !componentChecker || !fullStorage) {
        throw new Error("Access control not initialized");
      }
      const context = await buildContext(req);
      let entityId;
      let entityData;
      if (typeof getEntityIdOrOptions === "function") {
        entityId = await Promise.resolve(getEntityIdOrOptions(req));
      } else if (getEntityIdOrOptions) {
        entityId = await Promise.resolve(getEntityIdOrOptions.getEntityId?.(req));
        entityData = await Promise.resolve(getEntityIdOrOptions.getEntityData?.(req));
      }
      const result = await evaluatePolicy(
        context.user,
        policyId,
        fullStorage,
        storage,
        componentChecker,
        entityId,
        void 0,
        // entityType - use policy's default
        { entityData }
      );
      if (!result.granted) {
        return res.status(403).json({
          message: result.reason || "Access denied",
          error: "ACCESS_DENIED",
          policy: policyId,
          entityId: entityId || null
        });
      }
      next();
    } catch (error) {
      console.error("Access control error:", error);
      return res.status(500).json({
        message: "Internal server error during access control"
      });
    }
  };
}
function requirePermission(permissionKey) {
  const policyId = permissionKey;
  if (accessPolicyRegistry.has(policyId)) {
    return requireAccess(policyId);
  }
  return async (req, res, next) => {
    try {
      if (!storage) {
        throw new Error("Access control not initialized");
      }
      const context = await buildContext(req);
      if (!context.user) {
        return res.status(401).json({ message: "Authentication required" });
      }
      const isAdmin = await storage.hasPermission(context.user.id, "admin");
      if (isAdmin) {
        return next();
      }
      const hasPermission = await storage.hasPermission(context.user.id, permissionKey);
      if (!hasPermission) {
        return res.status(403).json({ message: `Missing permission: ${permissionKey}` });
      }
      next();
    } catch (error) {
      console.error("Access control error:", error);
      return res.status(500).json({
        message: "Internal server error during access control"
      });
    }
  };
}
function getComponentChecker() {
  return componentChecker;
}
function getFullStorage() {
  return fullStorage;
}
function getAccessStorage() {
  return storage;
}
async function evaluateCondition(condition, ctx, accessStorage, checkComponent) {
  if (condition.authenticated === true) {
    if (!ctx.user) {
      return { passed: false, reason: "Authentication required" };
    }
  }
  if (condition.permission) {
    const hasPermission = await ctx.hasPermission(condition.permission);
    if (!hasPermission) {
      return { passed: false, reason: `Missing permission: ${condition.permission}` };
    }
  }
  if (condition.anyPermission && condition.anyPermission.length > 0) {
    let hasAny = false;
    for (const perm of condition.anyPermission) {
      if (await ctx.hasPermission(perm)) {
        hasAny = true;
        break;
      }
    }
    if (!hasAny) {
      return { passed: false, reason: `Missing any of permissions: ${condition.anyPermission.join(", ")}` };
    }
  }
  if (condition.allPermissions && condition.allPermissions.length > 0) {
    for (const perm of condition.allPermissions) {
      if (!await ctx.hasPermission(perm)) {
        return { passed: false, reason: `Missing permission: ${perm}` };
      }
    }
  }
  if (condition.component) {
    const componentEnabled = await checkComponent(condition.component);
    if (!componentEnabled) {
      return { passed: false, reason: `Component not enabled: ${condition.component}` };
    }
  }
  if (condition.policy) {
    const policyPassed = await ctx.checkPolicy(condition.policy, ctx.entityId);
    if (!policyPassed) {
      return { passed: false, reason: `Delegated policy failed: ${condition.policy}` };
    }
  }
  return { passed: true, reason: "Condition passed" };
}
async function evaluateRule(rule, ctx, accessStorage, checkComponent) {
  if ("any" in rule) {
    for (const condition of rule.any) {
      const result = await evaluateCondition(condition, ctx, accessStorage, checkComponent);
      if (result.passed) {
        return { passed: true, reason: "Any condition passed" };
      }
    }
    return { passed: false, reason: "No conditions in any group passed" };
  }
  if ("all" in rule) {
    for (const condition of rule.all) {
      const result = await evaluateCondition(condition, ctx, accessStorage, checkComponent);
      if (!result.passed) {
        return result;
      }
    }
    return { passed: true, reason: "All conditions passed" };
  }
  return evaluateCondition(rule, ctx, accessStorage, checkComponent);
}
async function evaluateDeclarativeRules(rules, ctx, accessStorage, checkComponent) {
  let lastDenialReason = "No rules matched";
  for (const rule of rules) {
    const result = await evaluateRule(rule, ctx, accessStorage, checkComponent);
    if (result.passed) {
      return { granted: true, reason: result.reason };
    }
    lastDenialReason = result.reason;
  }
  return { granted: false, reason: lastDenialReason };
}
async function evaluateModularPolicy(user, policyId, storage2, accessStorage, checkComponent, entityId, options = {}) {
  const policy = getPolicy(policyId);
  if (!policy) {
    return {
      granted: false,
      reason: `Modular policy not found: ${policyId}`,
      evaluatedAt: Date.now()
    };
  }
  const shouldUseCache = !options.skipCache && !options.entityData && !policy.skipCache;
  let preloadedEntity = null;
  let cacheKey = null;
  if (shouldUseCache && user) {
    if (policy.cacheKeyFields && policy.cacheKeyFields.length > 0 && entityId) {
      const entityType = policy.entityType;
      if (entityType) {
        const loader = getEntityLoader(entityType);
        if (loader) {
          preloadedEntity = await loader(entityId, storage2);
          if (preloadedEntity) {
            const fieldValues = policy.cacheKeyFields.map((field) => `${field}:${preloadedEntity[field] ?? "null"}`).join(":");
            cacheKey = `${buildCacheKey(user.id, policyId, entityId)}:${fieldValues}`;
          } else {
            cacheKey = null;
          }
        } else {
          cacheKey = buildCacheKey(user.id, policyId, entityId);
        }
      } else {
        cacheKey = buildCacheKey(user.id, policyId, entityId);
      }
    } else {
      cacheKey = buildCacheKey(user.id, policyId, entityId);
    }
    if (cacheKey) {
      const cached = accessCache.get(cacheKey);
      if (cached) {
        logger.debug(`Modular policy cache hit`, {
          service: SERVICE2,
          userId: user?.id,
          policyId,
          entityId,
          granted: cached.granted
        });
        return cached;
      }
    }
  }
  if (!user) {
    return {
      granted: false,
      reason: "Authentication required",
      evaluatedAt: Date.now()
    };
  }
  if (policy.scope === "entity" && !entityId && !options.entityData) {
    logger.warn(`Entity-scoped policy invoked without entityId`, {
      service: SERVICE2,
      userId: user.id,
      policyId
    });
    return {
      granted: false,
      reason: "Entity-scoped policy requires an entity ID",
      evaluatedAt: Date.now()
    };
  }
  if (policy.component) {
    const componentEnabled = await checkComponent(policy.component);
    if (!componentEnabled) {
      const result = {
        granted: false,
        reason: `Component ${policy.component} not enabled`,
        evaluatedAt: Date.now()
      };
      if (cacheKey) accessCache.set(cacheKey, result);
      return result;
    }
  }
  const isAdmin = await accessStorage.hasPermission(user.id, "admin");
  if (isAdmin && !policy.noAdminBypass) {
    const result = {
      granted: true,
      reason: "Admin bypass",
      evaluatedAt: Date.now()
    };
    if (cacheKey) accessCache.set(cacheKey, result);
    return result;
  }
  const evaluationStack = options.evaluationStack || /* @__PURE__ */ new Set();
  const evaluationKey = `${policyId}:${entityId || ""}:${JSON.stringify(options.entityData || {})}`;
  if (evaluationStack.has(evaluationKey)) {
    logger.warn(`Policy evaluation recursion detected`, {
      service: SERVICE2,
      policyId,
      entityId,
      evaluationKey
    });
    return {
      granted: false,
      reason: "Policy evaluation recursion detected",
      evaluatedAt: Date.now()
    };
  }
  evaluationStack.add(evaluationKey);
  const ctx = createPolicyContext({
    user,
    entityId,
    entityData: options.entityData,
    storage: storage2,
    accessStorage,
    checkComponent,
    preloadedEntity: preloadedEntity ?? void 0,
    preloadedEntityType: policy.entityType,
    preloadedEntityId: entityId,
    evaluatePolicy: async (delegatePolicyId, delegateEntityId, delegateEntityData) => {
      const result = await evaluatePolicy(
        user,
        delegatePolicyId,
        storage2,
        accessStorage,
        checkComponent,
        delegateEntityId,
        void 0,
        {
          entityData: delegateEntityData,
          evaluationStack
          // Pass the stack for recursion detection
        }
      );
      return result.granted;
    }
  });
  try {
    let policyResult;
    if (policy.evaluate) {
      const evalResult = await policy.evaluate(ctx);
      policyResult = {
        granted: evalResult.granted,
        reason: evalResult.reason || (evalResult.granted ? "Access granted" : "Access denied")
      };
    } else if (policy.rules && policy.rules.length > 0) {
      policyResult = await evaluateDeclarativeRules(policy.rules, ctx, accessStorage, checkComponent);
    } else {
      return {
        granted: false,
        reason: `Policy ${policyId} has no evaluate function or rules`,
        evaluatedAt: Date.now()
      };
    }
    const result = {
      granted: policyResult.granted,
      reason: policyResult.reason,
      evaluatedAt: Date.now()
    };
    if (cacheKey) accessCache.set(cacheKey, result);
    logger.debug(`Modular policy evaluated`, {
      service: SERVICE2,
      userId: user.id,
      policyId,
      entityId,
      granted: result.granted,
      reason: result.reason
    });
    return result;
  } catch (error) {
    logger.error(`Error evaluating modular policy ${policyId}`, {
      service: SERVICE2,
      error: error.message,
      userId: user.id,
      entityId
    });
    return {
      granted: false,
      reason: `Policy evaluation error: ${error.message}`,
      evaluatedAt: Date.now()
    };
  } finally {
    evaluationStack.delete(evaluationKey);
  }
}
async function evaluatePolicy(user, policyId, storage2, accessStorage, checkComponent, entityId, entityType, options = {}) {
  return evaluateModularPolicy(
    user,
    policyId,
    storage2,
    accessStorage,
    checkComponent,
    entityId,
    options
  );
}
async function evaluatePolicyBatch(user, policyId, entityIds, storage2, accessStorage, checkComponent) {
  const results = /* @__PURE__ */ new Map();
  await Promise.all(
    entityIds.map(async (entityId) => {
      const result = await evaluatePolicy(
        user,
        policyId,
        storage2,
        accessStorage,
        checkComponent,
        entityId
      );
      results.set(entityId, result);
    })
  );
  return results;
}
function invalidateAccessCache(pattern) {
  const count = accessCache.invalidate(pattern);
  if (count > 0) {
    logger.debug(`Invalidated ${count} access cache entries`, {
      service: SERVICE2,
      pattern
    });
  }
  return count;
}
function clearAccessCache() {
  accessCache.clear();
  logger.info(`Cleared access cache`, { service: SERVICE2 });
}
function getAccessCacheStats() {
  return accessCache.stats();
}
var entityLoaders, SERVICE2, AccessCache, accessCache, storage, componentChecker, fullStorage, requireAuth;
var init_access_policy_evaluator = __esm({
  "server/services/access-policy-evaluator.ts"() {
    init_accessPolicies();
    init_access_policies();
    init_policy_context();
    init_logger();
    entityLoaders = /* @__PURE__ */ new Map();
    SERVICE2 = "access-policy-evaluator";
    AccessCache = class {
      constructor(maxSize = 1e4, ttlMs = 5 * 60 * 1e3) {
        this.cache = /* @__PURE__ */ new Map();
        this.maxSize = maxSize;
        this.ttlMs = ttlMs;
      }
      get(key) {
        const result = this.cache.get(key);
        if (!result) return void 0;
        if (Date.now() - result.evaluatedAt > this.ttlMs) {
          this.cache.delete(key);
          return void 0;
        }
        this.cache.delete(key);
        this.cache.set(key, result);
        return result;
      }
      set(key, result) {
        while (this.cache.size >= this.maxSize) {
          const firstKey = this.cache.keys().next().value;
          if (firstKey) {
            this.cache.delete(firstKey);
          }
        }
        this.cache.set(key, result);
      }
      invalidate(pattern) {
        let count = 0;
        const keys = Array.from(this.cache.keys());
        for (const key of keys) {
          const parts = key.split(":");
          if (parts.length < 2) continue;
          const [userId, policyId, entityId] = parts;
          const match = (!pattern.userId || userId === pattern.userId) && (!pattern.policyId || policyId === pattern.policyId) && (!pattern.entityId || !entityId || entityId === pattern.entityId);
          if (match) {
            this.cache.delete(key);
            count++;
          }
        }
        return count;
      }
      clear() {
        this.cache.clear();
      }
      stats() {
        return { size: this.cache.size, maxSize: this.maxSize, ttlMs: this.ttlMs };
      }
    };
    accessCache = new AccessCache();
    storage = null;
    componentChecker = null;
    fullStorage = null;
    requireAuth = requireAccess("authenticated");
  }
});

export {
  accessPolicyRegistry,
  init_accessPolicies,
  definePolicy,
  anyPermissionPolicy,
  registerPolicy,
  getPolicy,
  getAllPolicies,
  getPoliciesByScope,
  init_access_policies,
  registerEntityLoader,
  getEntityLoader,
  clearEntityLoaders,
  initAccessControl,
  buildContext,
  checkAccess,
  checkAccessInline,
  requireAccess,
  requireAuth,
  requirePermission,
  getComponentChecker,
  getFullStorage,
  getAccessStorage,
  evaluatePolicy,
  evaluatePolicyBatch,
  invalidateAccessCache,
  clearAccessCache,
  getAccessCacheStats,
  init_access_policy_evaluator
};
