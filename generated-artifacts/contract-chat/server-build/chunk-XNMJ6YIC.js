import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  init_components,
  isComponentEnabled
} from "./chunk-MDAB2VDS.js";
import {
  PluginRegistry,
  isPluginComponentEnabledSync
} from "./chunk-ZCCRDS4B.js";
import {
  createDispatchJobDepartmentStorage,
  createDispatchJobFacilityStorage,
  createDispatchJobStorage,
  createEmployerCompanyStorage,
  init_companies,
  init_facility,
  init_job_departments,
  init_jobs
} from "./chunk-ENP6X6TC.js";
import {
  createPluginConfigStorage,
  init_plugin_configs
} from "./chunk-BZPZVCX3.js";
import {
  createUnifiedOptionsStorage,
  init_unified_options
} from "./chunk-HN6H6RFX.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getClient,
  init_transaction_context
} from "./chunk-HVPAGSF3.js";
import {
  createNoopValidator,
  init_validation
} from "./chunk-SXDM5BWQ.js";
import {
  contacts,
  dispatches,
  init_schema11 as init_schema,
  workerDispatchEligDenorm,
  workerDispatchStatus,
  workers
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/dispatch/eligibility/registry.ts
function pluginToMetadata(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    hidden: p.hidden
  };
}
function pluginToManifestEntry(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    componentId: p.requiredComponent ?? "",
    componentEnabled: isPluginComponentEnabledSync(p),
    configSchema: p.configSchema
  };
}
function registerDispatchEligPlugin(plugin) {
  dispatchEligPluginRegistry.register(plugin);
}
var DispatchEligPluginRegistry, dispatchEligPluginRegistry;
var init_registry = __esm({
  "server/plugins/dispatch/eligibility/registry.ts"() {
    "use strict";
    init_logger();
    init_core();
    DispatchEligPluginRegistry = class extends PluginRegistry {
      constructor() {
        super({
          kind: "dispatch-eligibility",
          getMetadata: pluginToMetadata,
          toManifestEntry: pluginToManifestEntry,
          allowOverwrite: true
        });
      }
      register(plugin) {
        super.register(plugin);
        logger.info(`Dispatch eligibility plugin registered: ${plugin.id}`, {
          service: "dispatch-elig-registry"
        });
      }
      // Backwards-compatible aliases for legacy call sites.
      getPlugin(pluginId) {
        return this.get(pluginId);
      }
      getEnabledPlugins() {
        return this.listEnabledSync();
      }
      getAllPlugins() {
        return this.list();
      }
      getAllPluginIds() {
        return this.listIds();
      }
      getAllPluginsMetadata() {
        return this.list().filter((p) => !p.hidden).map((p) => this.toManifestEntry(p));
      }
    };
    dispatchEligPluginRegistry = new DispatchEligPluginRegistry();
  }
});

// server/storage/dispatch/eligible-workers.ts
import { sql, eq, and, exists, notExists, or, ilike, inArray } from "drizzle-orm";
async function loadEnabledPluginConfigs(jobTypeId) {
  if (!jobTypeId) return [];
  const pluginConfigStorage = createPluginConfigStorage();
  const rows = await pluginConfigStorage.search("dispatch-eligibility", { jobType: jobTypeId });
  return rows.filter((r) => r.config.enabled).map((r) => ({
    pluginId: r.config.pluginId,
    enabled: true,
    config: r.config.data ?? {}
  }));
}
async function buildEligibilityContext(job, enabledPluginConfigs) {
  const enabledIds = new Set(enabledPluginConfigs.map((c) => c.pluginId));
  const [facilityLink, departmentLink] = await Promise.all([
    // Mirrors the facility-ban plugin's previous gate: only meaningful when
    // the dispatch.facility component is on (the link table is component-owned).
    enabledIds.has("dispatch_ban_facility") ? isComponentEnabled("dispatch.facility").then(
      (on) => on ? createDispatchJobFacilityStorage().getByJob(job.id) : void 0
    ) : Promise.resolve(void 0),
    enabledIds.has("dispatch_department") ? createDispatchJobDepartmentStorage().getByJob(job.id) : Promise.resolve(void 0)
  ]);
  let employerCompanyPromise = null;
  return {
    jobId: job.id,
    employerId: job.employerId,
    jobTypeId: job.jobTypeId,
    job,
    facilityLink: facilityLink ?? null,
    departmentLink: departmentLink ?? null,
    getEmployerCompany() {
      if (!employerCompanyPromise) {
        employerCompanyPromise = createEmployerCompanyStorage().getByEmployerId(job.employerId);
      }
      return employerCompanyPromise;
    }
  };
}
async function buildEligibleWorkersQuery(jobId, filters) {
  const client = getClient();
  const jobStorage = createDispatchJobStorage();
  const pluginConfigStorage = createPluginConfigStorage();
  const job = await jobStorage.getWithRelations(jobId);
  if (!job) {
    logger.warn(`Job not found when querying eligible workers`, {
      service: "dispatch-eligible-workers",
      jobId
    });
    return null;
  }
  const enabledPluginConfigs = await loadEnabledPluginConfigs(job.jobTypeId);
  const context = await buildEligibilityContext(job, enabledPluginConfigs);
  const appliedConditions = [];
  const excludedPluginIds = new Set(filters?.excludePluginIds ?? []);
  for (const pluginConfig of enabledPluginConfigs) {
    if (excludedPluginIds.has(pluginConfig.pluginId)) continue;
    const plugin = dispatchEligPluginRegistry.getPlugin(pluginConfig.pluginId);
    if (!plugin) {
      logger.warn(`Plugin not found: ${pluginConfig.pluginId}`, {
        service: "dispatch-eligible-workers",
        jobId,
        pluginId: pluginConfig.pluginId
      });
      continue;
    }
    const conditionResult = await Promise.resolve(plugin.getEligibilityCondition(context, pluginConfig.config));
    if (conditionResult) {
      const conditions = Array.isArray(conditionResult) ? conditionResult : [conditionResult];
      for (const condition of conditions) {
        appliedConditions.push({ pluginId: pluginConfig.pluginId, condition });
      }
    }
  }
  logger.debug(`Building eligible workers query`, {
    service: "dispatch-eligible-workers",
    jobId,
    conditionCount: appliedConditions.length,
    conditions: appliedConditions.map((c) => ({
      pluginId: c.pluginId,
      type: c.condition.type,
      category: c.condition.category
    }))
  });
  const baseQuery = client.select({
    id: workers.id,
    siriusId: workers.siriusId,
    displayName: contacts.displayName,
    seniorityDate: workerDispatchStatus.seniorityDate
  }).from(workers).innerJoin(contacts, eq(workers.contactId, contacts.id)).leftJoin(workerDispatchStatus, eq(workerDispatchStatus.workerId, workers.id)).$dynamic();
  const whereConditions = appliedConditions.flatMap(({ condition }) => {
    switch (condition.type) {
      case "exists": {
        const valueCondition = condition.values && condition.values.length > 0 ? inArray(workerDispatchEligDenorm.value, condition.values) : eq(workerDispatchEligDenorm.value, condition.value);
        const subquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.category),
          valueCondition
        ));
        return [exists(subquery)];
      }
      case "not_exists": {
        const valueCondition = condition.values && condition.values.length > 0 ? inArray(workerDispatchEligDenorm.value, condition.values) : eq(workerDispatchEligDenorm.value, condition.value);
        const subquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.category),
          valueCondition
        ));
        return [notExists(subquery)];
      }
      case "exists_or_none": {
        const valueCondition = condition.values && condition.values.length > 0 ? inArray(workerDispatchEligDenorm.value, condition.values) : eq(workerDispatchEligDenorm.value, condition.value);
        const valueSubquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.category),
          valueCondition
        ));
        const categorySubquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.category)
        ));
        return [or(
          exists(valueSubquery),
          notExists(categorySubquery)
        )];
      }
      case "not_exists_category": {
        const categorySubquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.category)
        ));
        return [notExists(categorySubquery)];
      }
      case "exists_all": {
        const valuesToCheck = condition.values || [];
        if (valuesToCheck.length === 0) {
          return [];
        }
        return valuesToCheck.map((value) => {
          const subquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
            eq(workerDispatchEligDenorm.workerId, workers.id),
            eq(workerDispatchEligDenorm.category, condition.category),
            eq(workerDispatchEligDenorm.value, value)
          ));
          return exists(subquery);
        });
      }
      case "exists_or_exists": {
        if (!condition.orCategory || !condition.orValue) {
          throw new Error(
            `Misconfigured exists_or_exists eligibility condition for category "${condition.category}": orCategory and orValue are required (got orCategory=${JSON.stringify(condition.orCategory)}, orValue=${JSON.stringify(condition.orValue)}). The plugin defining this condition must set both.`
          );
        }
        const primarySubquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.category),
          eq(workerDispatchEligDenorm.value, condition.value)
        ));
        const alternativeSubquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.orCategory),
          eq(workerDispatchEligDenorm.value, condition.orValue)
        ));
        return [or(
          exists(primarySubquery),
          exists(alternativeSubquery)
        )];
      }
      case "not_exists_unless_exists": {
        if (!condition.unlessCategory || !condition.unlessValue) {
          throw new Error(
            `Misconfigured not_exists_unless_exists eligibility condition for category "${condition.category}": unlessCategory and unlessValue are required (got unlessCategory=${JSON.stringify(condition.unlessCategory)}, unlessValue=${JSON.stringify(condition.unlessValue)}). The plugin defining this condition must set both.`
          );
        }
        const blockingSubquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.category),
          eq(workerDispatchEligDenorm.value, condition.value)
        ));
        const unlessSubquery = client.select({ one: sql`1` }).from(workerDispatchEligDenorm).where(and(
          eq(workerDispatchEligDenorm.workerId, workers.id),
          eq(workerDispatchEligDenorm.category, condition.unlessCategory),
          eq(workerDispatchEligDenorm.value, condition.unlessValue)
        ));
        return [or(
          notExists(blockingSubquery),
          exists(unlessSubquery)
        )];
      }
      default:
        logger.warn(`Unknown condition type: ${condition.type}`, {
          service: "dispatch-eligible-workers"
        });
        return [sql`true`];
    }
  });
  const filterConditions = [];
  if (filters?.siriusId !== void 0) {
    filterConditions.push(eq(workers.siriusId, filters.siriusId));
  }
  if (filters?.name) {
    filterConditions.push(ilike(contacts.displayName, `%${filters.name}%`));
  }
  if (filters?.excludeWithDispatches) {
    const existingDispatchSubquery = client.select({ one: sql`1` }).from(dispatches).where(and(
      eq(dispatches.workerId, workers.id),
      eq(dispatches.jobId, jobId)
    ));
    filterConditions.push(notExists(existingDispatchSubquery));
  }
  const allConditions = [...whereConditions, ...filterConditions];
  let finalQuery = baseQuery;
  if (allConditions.length > 0) {
    finalQuery = baseQuery.where(and(...allConditions));
  }
  return { finalQuery, appliedConditions };
}
async function checkConditionForWorker(client, workerId, condition) {
  const result = await evaluateConditionForWorker(client, workerId, condition);
  if (!result.passed && condition.failureMessage) {
    return { passed: false, explanation: condition.failureMessage };
  }
  return result;
}
async function evaluateConditionForWorker(client, workerId, condition) {
  const workerEntries = await client.select().from(workerDispatchEligDenorm).where(and(
    eq(workerDispatchEligDenorm.workerId, workerId),
    eq(workerDispatchEligDenorm.category, condition.category)
  ));
  const entryValues = workerEntries.map((e) => e.value);
  switch (condition.type) {
    case "exists": {
      const valuesToCheck = condition.values && condition.values.length > 0 ? condition.values : [condition.value];
      const hasMatch = valuesToCheck.some((v) => entryValues.includes(v));
      if (hasMatch) {
        return { passed: true, explanation: `Has required ${condition.category} entry` };
      }
      return {
        passed: false,
        explanation: `Missing required ${condition.category} entry (needs: ${valuesToCheck.join(" or ")})`
      };
    }
    case "not_exists": {
      const valuesToCheck = condition.values && condition.values.length > 0 ? condition.values : [condition.value];
      const hasMatch = valuesToCheck.some((v) => entryValues.includes(v));
      if (!hasMatch) {
        return { passed: true, explanation: `No blocking ${condition.category} entry found` };
      }
      const matchingValue = valuesToCheck.find((v) => entryValues.includes(v));
      return {
        passed: false,
        explanation: `Has blocking ${condition.category} entry: ${matchingValue}`
      };
    }
    case "exists_or_none": {
      if (entryValues.length === 0) {
        return { passed: true, explanation: `No ${condition.category} entries (passes by default)` };
      }
      const valuesToCheck = condition.values && condition.values.length > 0 ? condition.values : [condition.value];
      const hasMatch = valuesToCheck.some((v) => entryValues.includes(v));
      if (hasMatch) {
        return { passed: true, explanation: `Has matching ${condition.category} entry` };
      }
      return {
        passed: false,
        explanation: `Has ${condition.category} entries but none match required value (has: ${entryValues.join(", ")})`
      };
    }
    case "not_exists_category": {
      if (entryValues.length === 0) {
        return { passed: true, explanation: `No ${condition.category} entries` };
      }
      return {
        passed: false,
        explanation: `Has ${condition.category} entry: ${entryValues.join(", ")}`
      };
    }
    case "exists_all": {
      const requiredValues = condition.values || [];
      if (requiredValues.length === 0) {
        return { passed: true, explanation: `No ${condition.category} requirements` };
      }
      const missingValues = requiredValues.filter((v) => !entryValues.includes(v));
      if (missingValues.length === 0) {
        return { passed: true, explanation: `Has all required ${condition.category} entries` };
      }
      return {
        passed: false,
        explanation: `Missing ${condition.category} entries: ${missingValues.join(", ")}`
      };
    }
    case "exists_or_exists": {
      if (!condition.orCategory || !condition.orValue) {
        throw new Error(
          `Misconfigured exists_or_exists eligibility condition for category "${condition.category}": orCategory and orValue are required (got orCategory=${JSON.stringify(condition.orCategory)}, orValue=${JSON.stringify(condition.orValue)}). The plugin defining this condition must set both.`
        );
      }
      if (entryValues.includes(condition.value)) {
        return { passed: true, explanation: `Has required ${condition.category} entry` };
      }
      const alternativeEntries = await client.select().from(workerDispatchEligDenorm).where(and(
        eq(workerDispatchEligDenorm.workerId, workerId),
        eq(workerDispatchEligDenorm.category, condition.orCategory),
        eq(workerDispatchEligDenorm.value, condition.orValue)
      ));
      if (alternativeEntries.length > 0) {
        return { passed: true, explanation: `Missing ${condition.category} entry but satisfied by ${condition.orCategory}: ${condition.orValue}` };
      }
      return {
        passed: false,
        explanation: `Missing required ${condition.category} entry (needs: ${condition.value}) and no ${condition.orCategory} ${condition.orValue} entry`
      };
    }
    case "not_exists_unless_exists": {
      if (!condition.unlessCategory || !condition.unlessValue) {
        throw new Error(
          `Misconfigured not_exists_unless_exists eligibility condition for category "${condition.category}": unlessCategory and unlessValue are required (got unlessCategory=${JSON.stringify(condition.unlessCategory)}, unlessValue=${JSON.stringify(condition.unlessValue)}). The plugin defining this condition must set both.`
        );
      }
      const hasBlocking = entryValues.includes(condition.value);
      if (!hasBlocking) {
        return { passed: true, explanation: `No blocking ${condition.category} entry found` };
      }
      const unlessEntries = await client.select().from(workerDispatchEligDenorm).where(and(
        eq(workerDispatchEligDenorm.workerId, workerId),
        eq(workerDispatchEligDenorm.category, condition.unlessCategory),
        eq(workerDispatchEligDenorm.value, condition.unlessValue)
      ));
      if (unlessEntries.length > 0) {
        return { passed: true, explanation: `Has blocking ${condition.category} entry but exempted by ${condition.unlessCategory} override` };
      }
      return {
        passed: false,
        explanation: `Has blocking ${condition.category} entry: ${condition.value}`
      };
    }
    default:
      return { passed: true, explanation: "Unknown condition type (passed by default)" };
  }
}
function createDispatchEligibleWorkersStorage() {
  return {
    async getEligibleWorkersForJob(jobId, limit = 100, offset = 0, filters) {
      const client = getClient();
      const result = await buildEligibleWorkersQuery(jobId, filters);
      if (!result) {
        return { workers: [], total: 0, appliedConditions: [] };
      }
      const { finalQuery, appliedConditions } = result;
      const countResult = await client.select({ count: sql`count(*)::int` }).from(
        finalQuery.as("eligible_workers")
      );
      const total = countResult[0]?.count || 0;
      const eligibleWorkers = await finalQuery.orderBy(sql`${workerDispatchStatus.seniorityDate} ASC NULLS LAST`, contacts.displayName).limit(limit).offset(offset);
      logger.info(`Found ${eligibleWorkers.length} eligible workers for job`, {
        service: "dispatch-eligible-workers",
        jobId,
        total,
        limit,
        offset,
        appliedConditionCount: appliedConditions.length
      });
      return {
        workers: eligibleWorkers,
        total,
        appliedConditions
      };
    },
    async getEligibleWorkersForJobSql(jobId, limit = 100, offset = 0, filters) {
      const result = await buildEligibleWorkersQuery(jobId, filters);
      if (!result) {
        return null;
      }
      const { finalQuery, appliedConditions } = result;
      const paginatedQuery = finalQuery.orderBy(sql`${workerDispatchStatus.seniorityDate} ASC NULLS LAST`, contacts.displayName).limit(limit).offset(offset);
      const sqlResult = paginatedQuery.toSQL();
      return {
        sql: sqlResult.sql,
        params: sqlResult.params,
        appliedConditions
      };
    },
    async checkWorkerAcceptance(jobId, workerId) {
      const client = getClient();
      const jobStorage = createDispatchJobStorage();
      const job = await jobStorage.getWithRelations(jobId);
      if (!job) {
        return { allowed: true, failures: [] };
      }
      const enabledPluginConfigs = await loadEnabledPluginConfigs(job.jobTypeId);
      const context = await buildEligibilityContext(job, enabledPluginConfigs);
      const failures = [];
      for (const pluginConfig of enabledPluginConfigs) {
        const plugin = dispatchEligPluginRegistry.getPlugin(pluginConfig.pluginId);
        if (!plugin) {
          logger.warn(`Plugin not found during acceptance check: ${pluginConfig.pluginId}`, {
            service: "dispatch-eligible-workers",
            jobId,
            pluginId: pluginConfig.pluginId
          });
          continue;
        }
        const conditionResult = await Promise.resolve(plugin.getEligibilityCondition(context, pluginConfig.config));
        if (!conditionResult) continue;
        const conditions = Array.isArray(conditionResult) ? conditionResult : [conditionResult];
        for (const condition of conditions) {
          const result = await checkConditionForWorker(client, workerId, condition);
          if (!result.passed) {
            failures.push({
              pluginId: plugin.id,
              pluginName: plugin.name,
              explanation: result.explanation
            });
          }
        }
      }
      return { allowed: failures.length === 0, failures };
    },
    async checkWorkerEligibility(jobId, workerId) {
      const client = getClient();
      const jobStorage = createDispatchJobStorage();
      const unifiedOptionsStorage = createUnifiedOptionsStorage();
      const pluginConfigStorage = createPluginConfigStorage();
      const job = await jobStorage.getWithRelations(jobId);
      if (!job) {
        logger.warn(`Job not found when checking worker eligibility`, {
          service: "dispatch-eligible-workers",
          jobId
        });
        return null;
      }
      const workerResult = await client.select({
        id: workers.id,
        siriusId: workers.siriusId,
        displayName: contacts.displayName
      }).from(workers).innerJoin(contacts, eq(workers.contactId, contacts.id)).where(eq(workers.id, workerId)).limit(1);
      if (workerResult.length === 0) {
        logger.warn(`Worker not found when checking eligibility`, {
          service: "dispatch-eligible-workers",
          workerId
        });
        return null;
      }
      const worker = workerResult[0];
      const enabledPluginConfigs = await loadEnabledPluginConfigs(job.jobTypeId);
      const context = await buildEligibilityContext(job, enabledPluginConfigs);
      const pluginResults = [];
      for (const pluginConfig of enabledPluginConfigs) {
        const plugin = dispatchEligPluginRegistry.getPlugin(pluginConfig.pluginId);
        if (!plugin) {
          pluginResults.push({
            pluginId: pluginConfig.pluginId,
            pluginName: pluginConfig.pluginId,
            passed: true,
            explanation: "Plugin not found (skipped)",
            condition: null
          });
          continue;
        }
        const conditionResult = await Promise.resolve(plugin.getEligibilityCondition(context, pluginConfig.config));
        const conditions = conditionResult ? Array.isArray(conditionResult) ? conditionResult : [conditionResult] : [];
        if (conditions.length === 0) {
          pluginResults.push({
            pluginId: plugin.id,
            pluginName: plugin.name,
            passed: true,
            explanation: "No condition required by this plugin",
            condition: null
          });
          continue;
        }
        const checkResults = [];
        for (const condition of conditions) {
          const result = await checkConditionForWorker(client, workerId, condition);
          checkResults.push({ condition, passed: result.passed, explanation: result.explanation });
        }
        const failed = checkResults.find((cr) => !cr.passed);
        const chosen = failed ?? checkResults[0];
        pluginResults.push({
          pluginId: plugin.id,
          pluginName: plugin.name,
          passed: !failed,
          explanation: failed ? failed.explanation : checkResults.map((cr) => cr.explanation).join("; "),
          condition: chosen.condition
        });
      }
      const categoryOptionsTypeMap = {
        skill: "skill"
      };
      const idsToResolve = [];
      for (const result of pluginResults) {
        if (!result.passed && result.condition) {
          const optionsType = categoryOptionsTypeMap[result.condition.category];
          if (optionsType) {
            const allValues = result.condition.values || (result.condition.value ? [result.condition.value] : []);
            for (const v of allValues) {
              if (v && v.match(/^[0-9a-f-]{36}$/i) && idsToResolve.indexOf(v) === -1) {
                idsToResolve.push(v);
              }
            }
          }
        }
      }
      if (idsToResolve.length > 0) {
        const idToName = {};
        for (const optionsType of Object.values(categoryOptionsTypeMap)) {
          for (const id of idsToResolve) {
            try {
              const option = await unifiedOptionsStorage.get(optionsType, id);
              if (option?.name) {
                idToName[id] = option.name;
              }
            } catch {
            }
          }
        }
        if (Object.keys(idToName).length > 0) {
          for (const result of pluginResults) {
            let explanation = result.explanation;
            for (const id of Object.keys(idToName)) {
              explanation = explanation.split(id).join(idToName[id]);
            }
            result.explanation = explanation;
          }
        }
      }
      const isEligible = pluginResults.every((r) => r.passed);
      let seniorityPosition = null;
      let totalEligible = null;
      if (isEligible) {
        const eligResult = await this.getEligibleWorkersForJob(jobId, 1e4, 0);
        totalEligible = eligResult.total;
        const position = eligResult.workers.findIndex((w) => w.id === workerId);
        seniorityPosition = position >= 0 ? position + 1 : null;
      }
      logger.info(`Checked worker eligibility`, {
        service: "dispatch-eligible-workers",
        jobId,
        workerId,
        isEligible,
        pluginCount: pluginResults.length,
        failedPlugins: pluginResults.filter((r) => !r.passed).map((r) => r.pluginId)
      });
      return {
        workerId: worker.id,
        workerName: worker.displayName || `Worker #${worker.siriusId}`,
        workerSiriusId: worker.siriusId,
        isEligible,
        seniorityPosition,
        totalEligible,
        pluginResults
      };
    }
  };
}
var validate;
var init_eligible_workers = __esm({
  "server/storage/dispatch/eligible-workers.ts"() {
    init_validation();
    init_transaction_context();
    init_schema();
    init_logger();
    init_registry();
    init_jobs();
    init_facility();
    init_job_departments();
    init_companies();
    init_unified_options();
    init_plugin_configs();
    init_components();
    validate = createNoopValidator();
  }
});

export {
  dispatchEligPluginRegistry,
  registerDispatchEligPlugin,
  init_registry,
  validate,
  createDispatchEligibleWorkersStorage,
  init_eligible_workers
};
