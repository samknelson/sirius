import {
  eligibilityPluginRegistry,
  init_registry
} from "./chunk-2LX3TAHU.js";
import {
  getEnabledComponentIds,
  init_components
} from "./chunk-MDAB2VDS.js";
import {
  init_database,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_schema11 as init_schema,
  trustBenefitEligibilityExemptions
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/trust/eligibility/executor.ts
import { and, eq, gte, isNull, lte, or } from "drizzle-orm";
function pluginConfigToEligibilityRule(config) {
  const data = config.data ?? {};
  const appliesTo = Array.isArray(data.appliesTo) ? data.appliesTo : [];
  return {
    pluginKey: config.pluginId,
    appliesTo,
    config: data
  };
}
async function loadWorker(workerId, cached) {
  if (cached) return cached;
  const fetched = await storage.workers.getWorker(workerId);
  if (!fetched) {
    throw new Error(`Worker not found: ${workerId}`);
  }
  return fetched;
}
async function loadContactFor(worker) {
  if (!worker.contactId) return null;
  const fetched = await storage.contacts.getContact(worker.contactId);
  return fetched ?? null;
}
function asOfDate(asOfYear, asOfMonth) {
  const d = new Date(asOfYear, asOfMonth, 0);
  return d;
}
function asOfYmd(asOfYear, asOfMonth) {
  const d = asOfDate(asOfYear, asOfMonth);
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${dy}`;
}
async function resolveEmployer(input, asOfMonth, asOfYear) {
  if (input.employerId) {
    const supplied = await storage.employers.getEmployer(input.employerId);
    return supplied ?? void 0;
  }
  const election = await storage.workerTrustElections.getActiveByWorkerAsOf(
    input.workerId,
    asOfYmd(asOfYear, asOfMonth)
  );
  if (!election?.employerId) return void 0;
  const fromElection = await storage.employers.getEmployer(election.employerId);
  return fromElection ?? void 0;
}
async function loadExemptedPlugins(workerId, benefitId, enabledComponents, asOfYear, asOfMonth) {
  const map = /* @__PURE__ */ new Map();
  if (!benefitId) return map;
  if (!enabledComponents.includes(ELIGIBILITY_EXEMPTIONS_COMPONENT_ID)) return map;
  const asOf = asOfDate(asOfYear, asOfMonth);
  const asOfYmd2 = `${asOf.getFullYear()}-${String(asOf.getMonth() + 1).padStart(2, "0")}-${String(asOf.getDate()).padStart(2, "0")}`;
  const exemptions = await storage.readOnly.query(
    async (client) => client.select({
      eligibilityPlugins: trustBenefitEligibilityExemptions.eligibilityPlugins,
      description: trustBenefitEligibilityExemptions.description
    }).from(trustBenefitEligibilityExemptions).where(
      and(
        eq(trustBenefitEligibilityExemptions.subscriberWorkerId, workerId),
        eq(trustBenefitEligibilityExemptions.benefitId, benefitId),
        lte(trustBenefitEligibilityExemptions.startYmd, asOfYmd2),
        or(
          isNull(trustBenefitEligibilityExemptions.endYmd),
          gte(trustBenefitEligibilityExemptions.endYmd, asOfYmd2)
        )
      )
    )
  );
  for (const exemption of exemptions) {
    for (const pluginKey of exemption.eligibilityPlugins ?? []) {
      if (!map.has(pluginKey)) {
        map.set(pluginKey, exemption.description ?? null);
      }
    }
  }
  return map;
}
function exemptionReason(description) {
  return description ? `Exempted: ${description}` : "Exempted by an eligibility exemption";
}
async function validateEligibilityRelationship(subscriberWorkerId, relationship, asOfMonth, asOfYear) {
  if (!relationship) return;
  if (relationship.dependentWorkerId === subscriberWorkerId) {
    throw new EligibilityRelationshipError(
      "Subscriber and dependent must be different workers"
    );
  }
  const row = await storage.workerRelations.findActiveBetween(
    subscriberWorkerId,
    relationship.dependentWorkerId,
    asOfDate(asOfYear, asOfMonth)
  );
  if (!row) {
    throw new EligibilityRelationshipError(
      `No active relationship from worker ${subscriberWorkerId} to dependent ${relationship.dependentWorkerId} as of ${asOfYear}-${String(asOfMonth).padStart(2, "0")}`
    );
  }
}
async function buildContextParts(input, asOfMonth, asOfYear) {
  const subscriberWorker = await loadWorker(input.workerId, input.worker);
  const subscriberContact = await loadContactFor(subscriberWorker);
  const employer = await resolveEmployer(input, asOfMonth, asOfYear);
  if (!input.relationship) {
    return {
      subscriberWorker,
      subscriberContact,
      dependentWorker: subscriberWorker,
      dependentContact: subscriberContact,
      employer
    };
  }
  const dependentWorkerId = input.relationship.dependentWorkerId;
  if (dependentWorkerId === input.workerId) {
    throw new EligibilityRelationshipError(
      "Subscriber and dependent must be different workers"
    );
  }
  const row = await storage.workerRelations.findActiveBetween(
    input.workerId,
    dependentWorkerId,
    asOfDate(asOfYear, asOfMonth)
  );
  if (!row) {
    throw new EligibilityRelationshipError(
      `No active relationship from worker ${input.workerId} to dependent ${dependentWorkerId} as of ${asOfYear}-${String(asOfMonth).padStart(2, "0")}`
    );
  }
  const dependentWorker = await loadWorker(dependentWorkerId);
  const dependentContact = await loadContactFor(dependentWorker);
  return {
    subscriberWorker,
    subscriberContact,
    dependentWorker,
    dependentContact,
    relationship: {
      subscriberWorkerId: input.workerId,
      dependentWorkerId,
      relationType: row.relationType
    },
    employer
  };
}
async function evaluateEligibilityRules(rules, input) {
  const now = /* @__PURE__ */ new Date();
  const asOfMonth = input.asOfMonth ?? now.getMonth() + 1;
  const asOfYear = input.asOfYear ?? now.getFullYear();
  const parts = await buildContextParts(input, asOfMonth, asOfYear);
  const results = [];
  const enabledComponents = await getEnabledComponentIds();
  const exemptedPlugins = await loadExemptedPlugins(
    input.workerId,
    input.benefitId,
    enabledComponents,
    asOfYear,
    asOfMonth
  );
  for (const rule of rules) {
    if (!rule.appliesTo.includes(input.scanType)) {
      continue;
    }
    if (exemptedPlugins.has(rule.pluginKey)) {
      results.push({
        eligible: true,
        reason: exemptionReason(exemptedPlugins.get(rule.pluginKey))
      });
      continue;
    }
    const plugin = eligibilityPluginRegistry.get(rule.pluginKey);
    if (!plugin) {
      logger.warn(`Eligibility plugin not found: ${rule.pluginKey}`, {
        service: "eligibility-executor"
      });
      results.push({
        eligible: false,
        reason: `Plugin not found: ${rule.pluginKey}`
      });
      continue;
    }
    const isPluginEnabled = eligibilityPluginRegistry.isPluginEnabled(rule.pluginKey, enabledComponents);
    if (!isPluginEnabled) {
      const componentId = plugin.metadata.requiredComponent || "unknown";
      logger.warn(`Eligibility plugin disabled: ${rule.pluginKey} (requires component: ${componentId})`, {
        service: "eligibility-executor"
      });
      results.push({
        eligible: true,
        reason: `Component not enabled: ${componentId}`
      });
      continue;
    }
    const context = {
      scanType: input.scanType,
      asOfMonth,
      asOfYear,
      benefitId: input.benefitId,
      ...parts
    };
    try {
      const result = await plugin.evaluate(context, rule.config);
      results.push(result);
      if (!result.eligible && input.stopAfterIneligible !== false) {
        break;
      }
    } catch (error) {
      logger.error(`Error evaluating eligibility plugin: ${rule.pluginKey}`, {
        service: "eligibility-executor",
        error: error instanceof Error ? error.message : String(error)
      });
      results.push({
        eligible: false,
        reason: `Plugin error: ${error instanceof Error ? error.message : "Unknown error"}`
      });
      if (input.stopAfterIneligible !== false) {
        break;
      }
    }
  }
  return results;
}
async function evaluateBenefitEligibility(benefitId, rules, input) {
  const now = /* @__PURE__ */ new Date();
  const asOfMonth = input.asOfMonth ?? now.getMonth() + 1;
  const asOfYear = input.asOfYear ?? now.getFullYear();
  const parts = await buildContextParts(input, asOfMonth, asOfYear);
  const pluginResults = [];
  let overallEligible = true;
  const enabledComponents = await getEnabledComponentIds();
  const exemptedPlugins = await loadExemptedPlugins(
    input.workerId,
    benefitId,
    enabledComponents,
    asOfYear,
    asOfMonth
  );
  for (const rule of rules) {
    if (!rule.appliesTo.includes(input.scanType)) {
      continue;
    }
    if (exemptedPlugins.has(rule.pluginKey)) {
      pluginResults.push({
        pluginKey: rule.pluginKey,
        eligible: true,
        reason: exemptionReason(exemptedPlugins.get(rule.pluginKey))
      });
      continue;
    }
    const plugin = eligibilityPluginRegistry.get(rule.pluginKey);
    if (!plugin) {
      pluginResults.push({
        pluginKey: rule.pluginKey,
        eligible: false,
        reason: `Plugin not found: ${rule.pluginKey}`
      });
      overallEligible = false;
      break;
    }
    const isPluginEnabled = eligibilityPluginRegistry.isPluginEnabled(rule.pluginKey, enabledComponents);
    if (!isPluginEnabled) {
      const componentId = plugin.metadata.requiredComponent || "unknown";
      logger.warn(`Eligibility plugin disabled: ${rule.pluginKey} (requires component: ${componentId})`, {
        service: "eligibility-executor"
      });
      pluginResults.push({
        pluginKey: rule.pluginKey,
        eligible: true,
        reason: `Component not enabled: ${componentId}`
      });
      continue;
    }
    const context = {
      scanType: input.scanType,
      asOfMonth,
      asOfYear,
      benefitId,
      ...parts
    };
    try {
      const result = await plugin.evaluate(context, rule.config);
      pluginResults.push({
        pluginKey: rule.pluginKey,
        eligible: result.eligible,
        reason: result.reason,
        warning: result.warning
      });
      if (!result.eligible) {
        overallEligible = false;
        if (input.stopAfterIneligible !== false) {
          break;
        }
      }
    } catch (error) {
      pluginResults.push({
        pluginKey: rule.pluginKey,
        eligible: false,
        reason: `Plugin error: ${error instanceof Error ? error.message : "Unknown error"}`
      });
      overallEligible = false;
      if (input.stopAfterIneligible !== false) {
        break;
      }
    }
  }
  return {
    benefitId,
    eligible: overallEligible,
    results: pluginResults
  };
}
var EligibilityRelationshipError, ELIGIBILITY_EXEMPTIONS_COMPONENT_ID;
var init_executor = __esm({
  "server/plugins/trust/eligibility/executor.ts"() {
    "use strict";
    init_registry();
    init_schema();
    init_database();
    init_logger();
    init_components();
    EligibilityRelationshipError = class extends Error {
      constructor(message) {
        super(message);
        this.name = "EligibilityRelationshipError";
      }
    };
    ELIGIBILITY_EXEMPTIONS_COMPONENT_ID = "trust.benefits.eligibility.exemptions";
  }
});

export {
  pluginConfigToEligibilityRule,
  EligibilityRelationshipError,
  validateEligibilityRelationship,
  evaluateEligibilityRules,
  evaluateBenefitEligibility,
  init_executor
};
