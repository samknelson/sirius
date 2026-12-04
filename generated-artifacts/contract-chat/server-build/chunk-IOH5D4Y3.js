import {
  init_executor
} from "./chunk-WKPOEABI.js";
import {
  EligibilityPlugin,
  eligibilityPluginRegistry,
  init_base,
  init_registry,
  init_sitespecific_bao_buildup,
  init_types,
  registerEligibilityPlugin
} from "./chunk-2LX3TAHU.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  init_database,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  distanceInMiles,
  init_geocode
} from "./chunk-VFQKRVXE.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  createUnifiedOptionsStorage,
  init_unified_options
} from "./chunk-HN6H6RFX.js";
import {
  cardchecks,
  init_schema11 as init_schema
} from "./chunk-FJFQW5GF.js";

// server/plugins/trust/eligibility/index.ts
init_core();
init_registry();
init_types();
init_base();
init_registry();
init_executor();
import { z } from "zod";

// server/plugins/trust/eligibility/plugins/workStatus.ts
init_base();
init_registry();
init_database();
init_unified_options();
var unifiedOptionsStorage = createUnifiedOptionsStorage();
var WorkStatusPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "work-status",
      name: "Work Status",
      description: "Worker must have one of the specified work statuses to be eligible.",
      configSchema: {
        type: "object",
        required: ["allowedStatusIds"],
        properties: {
          allowedStatusIds: {
            type: "array",
            title: "Allowed work statuses",
            description: "Workers must have one of these work statuses to be eligible.",
            minItems: 1,
            items: { type: "string", format: "uuid" },
            uniqueItems: true,
            default: [],
            "x-options-resource": "worker-ws"
          }
        }
      }
    };
  }
  async evaluate(context, config) {
    const monthName = new Date(context.asOfYear, context.asOfMonth - 1, 1).toLocaleString(
      "default",
      { month: "long" }
    );
    const statusHistory = await storage.workerWsh.getWorkerWsh(context.subscriberWorker.id);
    const asOfDate = new Date(context.asOfYear, context.asOfMonth - 1, 1);
    asOfDate.setMonth(asOfDate.getMonth() + 1);
    asOfDate.setDate(0);
    const asOfDateStr = asOfDate.toISOString().split("T")[0];
    const effectiveEntry = statusHistory.find((entry) => entry.date <= asOfDateStr);
    if (!effectiveEntry) {
      return {
        eligible: false,
        reason: `Worker had no work status assigned as of ${monthName} ${context.asOfYear}`
      };
    }
    const statusId = effectiveEntry.wsId;
    const statusName = effectiveEntry.ws?.name || "Unknown";
    const isAllowed = config.allowedStatusIds.includes(statusId);
    if (isAllowed) {
      return {
        eligible: true,
        reason: `Worker had status "${statusName}" as of ${monthName} ${context.asOfYear}`
      };
    }
    const allowedStatuses = await Promise.all(
      config.allowedStatusIds.map((id) => unifiedOptionsStorage.get("worker-ws", id))
    );
    const allowedNames = allowedStatuses.filter((s) => s !== void 0 && s !== null).map((s) => s.name).join(", ");
    return {
      eligible: false,
      reason: `Worker had status "${statusName}" as of ${monthName} ${context.asOfYear}, but allowed statuses are: ${allowedNames}`
    };
  }
};
var plugin = new WorkStatusPlugin();
registerEligibilityPlugin(plugin);

// server/plugins/trust/eligibility/plugins/manual.ts
init_base();
init_registry();
init_database();
var ManualPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "manual",
      name: "Manual",
      description: "Returns eligible if the WMB record already exists, ineligible if it doesn't. Use this to mark benefits as manually managed - the scan won't create or delete them.",
      configSchema: {
        type: "object",
        properties: {}
      }
    };
  }
  async evaluate(context, _config) {
    const monthName = new Date(context.asOfYear, context.asOfMonth - 1, 1).toLocaleString(
      "default",
      { month: "long" }
    );
    if (!context.benefitId) {
      return {
        eligible: false,
        reason: `Manual plugin requires benefitId in context`
      };
    }
    const exists = await storage.trust.wmb.workerBenefitExists(
      context.subscriberWorker.id,
      context.benefitId,
      context.asOfMonth,
      context.asOfYear
    );
    if (exists) {
      return {
        eligible: true,
        reason: `Benefit record exists for ${monthName} ${context.asOfYear} (manually managed)`
      };
    }
    return {
      eligible: false,
      reason: `No benefit record for ${monthName} ${context.asOfYear} (manually managed - must be created externally)`
    };
  }
};
var plugin2 = new ManualPlugin();
registerEligibilityPlugin(plugin2);

// server/plugins/trust/eligibility/plugins/always.ts
init_base();
init_registry();
var AlwaysPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "always",
      name: "Always",
      description: "Testing plugin: always returns eligible when mode=allow, always returns ineligible when mode=deny.",
      configSchema: {
        type: "object",
        required: ["mode"],
        properties: {
          mode: {
            type: "string",
            title: "Mode",
            description: "Allow: every worker is eligible. Deny: no worker is eligible.",
            enum: ["allow", "deny"],
            enumNames: ["Allow (always eligible)", "Deny (never eligible)"],
            default: "deny"
          }
        }
      }
    };
  }
  async evaluate(_context, config) {
    if (config.mode === "allow") {
      return { eligible: true, reason: "Always eligible (mode=allow)" };
    }
    return { eligible: false, reason: "Always ineligible (mode=deny)" };
  }
};
var plugin3 = new AlwaysPlugin();
registerEligibilityPlugin(plugin3);

// server/plugins/trust/eligibility/plugins/ageout.ts
init_base();
init_registry();
function computeAgeInMonths(birthDate, asOfYear, asOfMonth) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return null;
  }
  return (asOfYear - year) * 12 + (asOfMonth - month);
}
function toMonths(years, months) {
  if (years === null || years === void 0) return null;
  return years * 12 + (months ?? 0);
}
function effectiveMinMonths(c) {
  return toMonths(c.minYears ?? null, c.minMonths ?? null);
}
function effectiveMaxMonths(c) {
  return toMonths(c.maxYears ?? null, c.maxMonths ?? null);
}
function formatYM(totalMonths) {
  const y = Math.floor(totalMonths / 12);
  const m = totalMonths - y * 12;
  const yLabel = `${y} ${y === 1 ? "year" : "years"}`;
  if (m === 0) return yLabel;
  const mLabel = `${m} ${m === 1 ? "month" : "months"}`;
  return `${yLabel} ${mLabel}`;
}
function makeYearsField(title, description) {
  return {
    type: ["integer", "null"],
    title,
    description,
    minimum: 0,
    default: null
  };
}
function makeMonthsField(title) {
  return {
    type: ["integer", "null"],
    title,
    description: "Months portion (0\u201311). Defaults to 0 when the years field is set.",
    minimum: 0,
    maximum: 11,
    default: null
  };
}
var AgeoutPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "ageout",
      name: "Ageout",
      description: "Worker must be within an inclusive age range (years + months precision) to be eligible. Optional inner warning band marks workers as eligible-with-warning when they're inside the range but near a configured edge. Any bound left blank means 'no limit on that side'.",
      configSchema: {
        type: "object",
        properties: {
          minYears: makeYearsField(
            "Minimum age \u2014 years",
            "Workers younger than this are ineligible. Inclusive. Leave blank for no minimum."
          ),
          minMonths: makeMonthsField("Minimum age \u2014 months"),
          maxYears: makeYearsField(
            "Maximum age \u2014 years",
            "Workers older than this are ineligible. Inclusive. Leave blank for no maximum."
          ),
          maxMonths: makeMonthsField("Maximum age \u2014 months"),
          warnMinYears: makeYearsField(
            "Warning band \u2014 minimum years",
            "Workers between [min, warnMin) are eligible but flagged with a warning. Leave blank for no lower warning."
          ),
          warnMinMonths: makeMonthsField("Warning band \u2014 minimum months"),
          warnMaxYears: makeYearsField(
            "Warning band \u2014 maximum years",
            "Workers between (warnMax, max] are eligible but flagged with a warning. Leave blank for no upper warning."
          ),
          warnMaxMonths: makeMonthsField("Warning band \u2014 maximum months")
        },
        // Year-level cross-bound checks (inexpensive AJV $data refs).
        // Precise month-level cross-bound validation lives in
        // `validateConfig` below so the server rejects mismatched pairs
        // even when year-level ordering happens to pass.
        allOf: [
          {
            if: {
              properties: {
                minYears: { type: "integer" },
                maxYears: { type: "integer" }
              },
              required: ["minYears", "maxYears"]
            },
            then: {
              properties: {
                minYears: { maximum: { $data: "1/maxYears" } }
              }
            }
          },
          {
            if: {
              properties: {
                warnMinYears: { type: "integer" },
                warnMaxYears: { type: "integer" }
              },
              required: ["warnMinYears", "warnMaxYears"]
            },
            then: {
              properties: {
                warnMinYears: { maximum: { $data: "1/warnMaxYears" } }
              }
            }
          },
          {
            if: {
              properties: {
                minYears: { type: "integer" },
                warnMinYears: { type: "integer" }
              },
              required: ["minYears", "warnMinYears"]
            },
            then: {
              properties: {
                warnMinYears: { minimum: { $data: "1/minYears" } }
              }
            }
          },
          {
            if: {
              properties: {
                maxYears: { type: "integer" },
                warnMaxYears: { type: "integer" }
              },
              required: ["maxYears", "warnMaxYears"]
            },
            then: {
              properties: {
                warnMaxYears: { maximum: { $data: "1/maxYears" } }
              }
            }
          }
        ]
      }
    };
  }
  async validateConfig(config) {
    const base = await super.validateConfig(config);
    if (!base.valid) return base;
    const c = config ?? {};
    const errors = [];
    const min = effectiveMinMonths(c);
    const max = effectiveMaxMonths(c);
    const wMin = toMonths(c.warnMinYears ?? null, c.warnMinMonths ?? null);
    const wMax = toMonths(c.warnMaxYears ?? null, c.warnMaxMonths ?? null);
    if (min !== null && max !== null && min > max) {
      errors.push(
        `Minimum age (${formatYM(min)}) must be less than or equal to maximum age (${formatYM(max)}).`
      );
    }
    if (wMin !== null && wMax !== null && wMin > wMax) {
      errors.push(
        `Warning minimum (${formatYM(wMin)}) must be less than or equal to warning maximum (${formatYM(wMax)}).`
      );
    }
    if (wMin !== null && min !== null && wMin < min) {
      errors.push(
        `Warning minimum (${formatYM(wMin)}) must be at or above the eligible minimum (${formatYM(min)}).`
      );
    }
    if (wMin !== null && max !== null && wMin > max) {
      errors.push(
        `Warning minimum (${formatYM(wMin)}) must be at or below the eligible maximum (${formatYM(max)}).`
      );
    }
    if (wMax !== null && max !== null && wMax > max) {
      errors.push(
        `Warning maximum (${formatYM(wMax)}) must be at or below the eligible maximum (${formatYM(max)}).`
      );
    }
    if (wMax !== null && min !== null && wMax < min) {
      errors.push(
        `Warning maximum (${formatYM(wMax)}) must be at or above the eligible minimum (${formatYM(min)}).`
      );
    }
    if (errors.length > 0) return { valid: false, errors };
    return { valid: true };
  }
  async evaluate(context, config) {
    const min = effectiveMinMonths(config);
    const max = effectiveMaxMonths(config);
    const wMin = toMonths(config.warnMinYears ?? null, config.warnMinMonths ?? null);
    const wMax = toMonths(config.warnMaxYears ?? null, config.warnMaxMonths ?? null);
    const subject = context.dependentContact;
    const subjectWorker = context.dependentWorker;
    const isDependent = context.relationship !== void 0;
    const dependentName = isDependent ? subject?.displayName?.trim() || [subject?.given, subject?.family].filter(Boolean).join(" ").trim() || subjectWorker.id : null;
    const prefix = (msg) => dependentName ? `Dependent ${dependentName}: ${msg}` : msg;
    if (min !== null && max !== null && min > max) {
      return {
        eligible: false,
        reason: `Invalid ageout config: minimum age (${formatYM(min)}) is greater than maximum age (${formatYM(max)})`
      };
    }
    if (wMin !== null && wMax !== null && wMin > wMax) {
      return {
        eligible: false,
        reason: `Invalid ageout config: warning minimum (${formatYM(wMin)}) is greater than warning maximum (${formatYM(wMax)})`
      };
    }
    if (wMin !== null && min !== null && wMin < min) {
      return {
        eligible: false,
        reason: `Invalid ageout config: warning minimum (${formatYM(wMin)}) is below the eligible minimum (${formatYM(min)})`
      };
    }
    if (wMin !== null && max !== null && wMin > max) {
      return {
        eligible: false,
        reason: `Invalid ageout config: warning minimum (${formatYM(wMin)}) is above the eligible maximum (${formatYM(max)})`
      };
    }
    if (wMax !== null && max !== null && wMax > max) {
      return {
        eligible: false,
        reason: `Invalid ageout config: warning maximum (${formatYM(wMax)}) is above the eligible maximum (${formatYM(max)})`
      };
    }
    if (wMax !== null && min !== null && wMax < min) {
      return {
        eligible: false,
        reason: `Invalid ageout config: warning maximum (${formatYM(wMax)}) is below the eligible minimum (${formatYM(min)})`
      };
    }
    if (min === null && max === null) {
      return {
        eligible: true,
        reason: "Ageout has no minimum or maximum configured (no age restriction)"
      };
    }
    const contact = context.dependentContact;
    if (!contact || !contact.birthDate) {
      return {
        eligible: false,
        reason: prefix("Worker has no date of birth on file")
      };
    }
    const ageMonths = computeAgeInMonths(
      contact.birthDate,
      context.asOfYear,
      context.asOfMonth
    );
    if (ageMonths === null) {
      return {
        eligible: false,
        reason: prefix(`Worker has an unparseable date of birth: ${contact.birthDate}`)
      };
    }
    const ageLabel = formatYM(Math.max(0, ageMonths));
    if (min !== null && ageMonths < min) {
      return {
        eligible: false,
        reason: prefix(`Worker is ${ageLabel} old, below minimum age of ${formatYM(min)}`)
      };
    }
    if (max !== null && ageMonths > max) {
      return {
        eligible: false,
        reason: prefix(`Worker is ${ageLabel} old, above maximum age of ${formatYM(max)}`)
      };
    }
    const rangeLabel = min !== null && max !== null ? `within range [${formatYM(min)}, ${formatYM(max)}]` : min !== null ? `at or above minimum age of ${formatYM(min)}` : `at or below maximum age of ${formatYM(max)}`;
    let warning;
    if (wMin !== null && ageMonths < wMin && min !== null) {
      warning = prefix(`Worker is ${ageLabel} old; approaching minimum age of ${formatYM(min)}`);
    } else if (wMin !== null && ageMonths < wMin) {
      warning = prefix(`Worker is ${ageLabel} old; below the warning minimum of ${formatYM(wMin)}`);
    } else if (wMax !== null && ageMonths > wMax && max !== null) {
      warning = prefix(`Worker is ${ageLabel} old; approaching maximum age of ${formatYM(max)}`);
    } else if (wMax !== null && ageMonths > wMax) {
      warning = prefix(`Worker is ${ageLabel} old; above the warning maximum of ${formatYM(wMax)}`);
    }
    return {
      eligible: true,
      reason: prefix(`Worker is ${ageLabel} old, ${rangeLabel}`),
      warning
    };
  }
};
var plugin4 = new AgeoutPlugin();
registerEligibilityPlugin(plugin4);

// server/plugins/trust/eligibility/plugins/cardcheck.ts
init_base();
init_registry();
init_database();
init_schema();
import { and, eq } from "drizzle-orm";
var CardcheckPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "cardcheck",
      name: "Cardcheck",
      description: "Worker must have a signed cardcheck of the specified definition to be eligible.",
      requiredComponent: "cardcheck",
      needsReadOnlyDb: true,
      configSchema: {
        type: "object",
        required: ["cardcheckDefinitionId"],
        properties: {
          cardcheckDefinitionId: {
            type: "string",
            title: "Cardcheck definition",
            description: "Worker must have a cardcheck of this definition with status 'signed' to be eligible.",
            minLength: 1,
            "x-options-resource": "cardcheck-definition"
          }
        }
      }
    };
  }
  async validateConfig(config) {
    const base = await super.validateConfig(config);
    if (!base.valid) return base;
    const c = config ?? {};
    if (!c.cardcheckDefinitionId || typeof c.cardcheckDefinitionId !== "string") {
      return { valid: false, errors: ["cardcheckDefinitionId is required"] };
    }
    const def = await storage.cardcheckDefinitions.getCardcheckDefinitionById(
      c.cardcheckDefinitionId
    );
    if (!def) {
      return {
        valid: false,
        errors: [`Unknown cardcheck definition: ${c.cardcheckDefinitionId}`]
      };
    }
    return { valid: true };
  }
  async evaluate(context, config) {
    const def = await storage.cardcheckDefinitions.getCardcheckDefinitionById(
      config.cardcheckDefinitionId
    );
    if (!def) {
      return {
        eligible: false,
        reason: `Configured cardcheck definition (${config.cardcheckDefinitionId}) no longer exists`
      };
    }
    const hasSigned = await storage.readOnly.query(async (client) => {
      const [row] = await client.select({ id: cardchecks.id }).from(cardchecks).where(
        and(
          eq(cardchecks.workerId, context.subscriberWorker.id),
          eq(cardchecks.cardcheckDefinitionId, config.cardcheckDefinitionId),
          eq(cardchecks.status, "signed")
        )
      ).limit(1);
      return !!row;
    });
    if (hasSigned) {
      return {
        eligible: true,
        reason: `Worker has a signed ${def.name} cardcheck`
      };
    }
    return {
      eligible: false,
      reason: `Worker has no signed ${def.name} cardcheck`
    };
  }
};
var plugin5 = new CardcheckPlugin();
registerEligibilityPlugin(plugin5);

// server/plugins/trust/eligibility/plugins/priorMonth.ts
init_base();
init_registry();
init_database();
var PriorMonthPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "priorMonth",
      name: "Prior month",
      description: "Eligible if the dependent had this same benefit in the immediately preceding month.",
      configSchema: {
        type: "object",
        properties: {}
      }
    };
  }
  async evaluate(context, _config) {
    if (!context.benefitId) {
      return {
        eligible: false,
        reason: `Prior month plugin requires benefitId in context`
      };
    }
    const priorMonth = context.asOfMonth === 1 ? 12 : context.asOfMonth - 1;
    const priorYear = context.asOfMonth === 1 ? context.asOfYear - 1 : context.asOfYear;
    const priorMonthName = new Date(priorYear, priorMonth - 1, 1).toLocaleString(
      "default",
      { month: "long" }
    );
    const subject = context.relationship ? "Dependent" : "Worker";
    const exists = await storage.trust.wmb.workerBenefitExists(
      context.dependentWorker.id,
      context.benefitId,
      priorMonth,
      priorYear
    );
    if (exists) {
      return {
        eligible: true,
        reason: `${subject} had this benefit in ${priorMonthName} ${priorYear}`
      };
    }
    return {
      eligible: false,
      reason: `${subject} had no benefit record for ${priorMonthName} ${priorYear}`
    };
  }
};
var plugin6 = new PriorMonthPlugin();
registerEligibilityPlugin(plugin6);

// server/plugins/trust/eligibility/plugins/linked.ts
init_base();
init_registry();
init_database();
var LinkedPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "linked",
      name: "Linked benefits",
      description: "Eligible if the dependent has any of the selected benefits in the as-of month.",
      configSchema: {
        type: "object",
        required: ["benefitIds"],
        properties: {
          benefitIds: {
            type: "array",
            title: "Linked benefits",
            description: "Dependent must have at least one of these benefits in the as-of month.",
            minItems: 1,
            items: {
              type: "string"
            },
            "x-options-resource": "trust-benefit"
          }
        }
      }
    };
  }
  async validateConfig(config) {
    const base = await super.validateConfig(config);
    if (!base.valid) return base;
    const c = config ?? {};
    if (!Array.isArray(c.benefitIds) || c.benefitIds.length === 0) {
      return { valid: false, errors: ["benefitIds must contain at least one benefit"] };
    }
    for (const id of c.benefitIds) {
      if (typeof id !== "string" || id.length === 0) {
        return { valid: false, errors: ["benefitIds entries must be non-empty strings"] };
      }
      const benefit = await storage.trustBenefits.getTrustBenefit(id);
      if (!benefit) {
        return { valid: false, errors: [`Unknown trust benefit: ${id}`] };
      }
    }
    return { valid: true };
  }
  async evaluate(context, config) {
    const monthName = new Date(context.asOfYear, context.asOfMonth - 1, 1).toLocaleString(
      "default",
      { month: "long" }
    );
    const subject = context.relationship ? "Dependent" : "Worker";
    if (!Array.isArray(config.benefitIds) || config.benefitIds.length === 0) {
      return {
        eligible: false,
        reason: "Linked plugin requires at least one benefit to be configured"
      };
    }
    const checkedNames = [];
    for (const benefitId of config.benefitIds) {
      const benefit = await storage.trustBenefits.getTrustBenefit(benefitId);
      if (!benefit) {
        checkedNames.push(`(unknown ${benefitId})`);
        continue;
      }
      checkedNames.push(benefit.name);
      const exists = await storage.trust.wmb.workerBenefitExists(
        context.dependentWorker.id,
        benefitId,
        context.asOfMonth,
        context.asOfYear
      );
      if (exists) {
        return {
          eligible: true,
          reason: `${subject} has linked benefit "${benefit.name}" in ${monthName} ${context.asOfYear}`
        };
      }
    }
    return {
      eligible: false,
      reason: `${subject} has none of the linked benefits in ${monthName} ${context.asOfYear} (checked: ${checkedNames.join(", ")})`
    };
  }
};
var plugin7 = new LinkedPlugin();
registerEligibilityPlugin(plugin7);

// server/plugins/trust/eligibility/plugins/election.ts
init_base();
init_registry();
init_database();
var ElectionPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "election",
      name: "Election",
      description: "Eligible when the subscriber's active trust election covers this benefit (and, for dependents, includes the subscriber\u2192dependent relationship).",
      requiredComponent: "trust.elections",
      configSchema: {
        type: "object",
        properties: {}
      }
    };
  }
  async evaluate(context, _config) {
    if (!context.benefitId) {
      return {
        eligible: false,
        reason: "Election plugin requires benefitId in context"
      };
    }
    const subscriberId = context.subscriberWorker.id;
    const asOfDate = new Date(context.asOfYear, context.asOfMonth, 0);
    const yr = asOfDate.getFullYear();
    const mo = String(asOfDate.getMonth() + 1).padStart(2, "0");
    const dy = String(asOfDate.getDate()).padStart(2, "0");
    const asOfYmd = `${yr}-${mo}-${dy}`;
    const monthName = new Date(context.asOfYear, context.asOfMonth - 1, 1).toLocaleString(
      "default",
      { month: "long" }
    );
    const election = await storage.workerTrustElections.getActiveByWorkerAsOf(
      subscriberId,
      asOfYmd
    );
    if (!election) {
      return {
        eligible: false,
        reason: `Subscriber has no active trust election as of ${monthName} ${context.asOfYear}`
      };
    }
    const benefitIds = election.benefitIds ?? [];
    if (!benefitIds.includes(context.benefitId)) {
      const benefit = await storage.trustBenefits.getTrustBenefit(context.benefitId);
      const benefitLabel = benefit?.name ?? context.benefitId;
      return {
        eligible: false,
        reason: `Active election does not cover benefit "${benefitLabel}"`
      };
    }
    const isDependentEval = !!context.relationship && context.dependentWorker.id !== subscriberId;
    if (isDependentEval) {
      const dependentId = context.dependentWorker.id;
      const relationshipIds = election.relationshipIds ?? [];
      let covered = false;
      for (const relId of relationshipIds) {
        const rel = await storage.workerRelations.get(relId);
        if (!rel) continue;
        const pair = /* @__PURE__ */ new Set([rel.worker1, rel.worker2]);
        if (pair.has(subscriberId) && pair.has(dependentId)) {
          covered = true;
          break;
        }
      }
      const contact = context.dependentContact;
      const fullName = contact ? [contact.given, contact.family].filter(Boolean).join(" ").trim() : "";
      const dependentLabel = fullName || contact?.displayName || dependentId;
      if (!covered) {
        return {
          eligible: false,
          reason: `Active election does not cover dependent ${dependentLabel}`
        };
      }
      return {
        eligible: true,
        reason: `Active election covers benefit and dependent ${dependentLabel}`
      };
    }
    return {
      eligible: true,
      reason: "Active election covers this benefit for the subscriber"
    };
  }
};
var plugin8 = new ElectionPlugin();
registerEligibilityPlugin(plugin8);

// server/plugins/trust/eligibility/plugins/relationshipType.ts
init_base();
init_registry();
init_database();
init_unified_options();
var unifiedOptionsStorage2 = createUnifiedOptionsStorage();
function endOfMonth(year, month) {
  const d = new Date(year, month - 1, 1);
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return d;
}
function formatDate(d) {
  return d.toISOString().split("T")[0];
}
async function lookupRelationTypeName(id) {
  const opt = await unifiedOptionsStorage2.get("worker-relation-type", id);
  return opt?.name ?? id;
}
async function lookupAllowedNames(ids) {
  if (ids.length === 0) return "(none)";
  const names = await Promise.all(ids.map(lookupRelationTypeName));
  return names.join(", ");
}
var RelationshipTypePlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "relationship-type",
      name: "Relationship Type",
      description: "Dependent is eligible only when its relationship to the subscriber is one of the configured types (active on the as-of date). Optionally allows the subscriber themselves (no relationship) to qualify.",
      configSchema: {
        type: "object",
        required: ["allowedRelationTypeIds", "allowSelf"],
        properties: {
          allowedRelationTypeIds: {
            type: "array",
            title: "Allowed relationship types",
            description: "An active relationship of one of these types between the subscriber and the dependent makes the dependent eligible.",
            items: { type: "string", format: "uuid" },
            uniqueItems: true,
            default: [],
            "x-options-resource": "worker-relation-type"
          },
          allowSelf: {
            type: "boolean",
            title: "Allow self (subscriber is the dependent)",
            description: "When enabled, the subscriber themselves passes this rule even when no relationship row exists.",
            default: false
          }
        }
      }
    };
  }
  async evaluate(context, config) {
    const allowed = config.allowedRelationTypeIds ?? [];
    const allowSelf = config.allowSelf === true;
    const isSelf = context.subscriberWorker.id === context.dependentWorker.id;
    if (isSelf) {
      if (allowSelf) {
        return {
          eligible: true,
          reason: "Subscriber is the dependent and self is allowed"
        };
      }
      return {
        eligible: false,
        reason: "Subscriber is the dependent and self is not allowed"
      };
    }
    const asOfDate = endOfMonth(context.asOfYear, context.asOfMonth);
    const asOfStr = formatDate(asOfDate);
    const relation = await storage.workerRelations.findActiveBetween(
      context.subscriberWorker.id,
      context.dependentWorker.id,
      asOfDate
    );
    if (!relation) {
      return {
        eligible: false,
        reason: `No active relationship between subscriber and dependent on ${asOfStr}`
      };
    }
    if (allowed.includes(relation.relationType)) {
      const typeName = await lookupRelationTypeName(relation.relationType);
      return {
        eligible: true,
        reason: `Active "${typeName}" relationship on ${asOfStr}`
      };
    }
    const [actualName, allowedNames] = await Promise.all([
      lookupRelationTypeName(relation.relationType),
      lookupAllowedNames(allowed)
    ]);
    return {
      eligible: false,
      reason: `Active relationship type "${actualName}" is not in the allowed list: ${allowedNames}`
    };
  }
};
var plugin9 = new RelationshipTypePlugin();
registerEligibilityPlugin(plugin9);

// server/plugins/trust/eligibility/plugins/sitespecific-bao-start-healthnet.ts
init_base();
init_registry();
init_database();
init_unified_options();
init_geocode();
var unifiedOptionsStorage3 = createUnifiedOptionsStorage();
function normalizeConfig(config) {
  const c = config ?? {};
  return {
    distanceMiles: c.geographic?.distanceMiles ?? c.distanceMiles,
    facilityIds: c.geographic?.facilityIds ?? c.facilityIds,
    healthnetBenefitId: c.healthnet?.benefitId,
    medicalBenefitTypeId: c.medical?.benefitTypeId,
    medicalMonths: c.medical?.months
  };
}
function isGeographicConfigured(n) {
  return typeof n.distanceMiles === "number" && n.distanceMiles > 0 && Array.isArray(n.facilityIds) && n.facilityIds.length > 0;
}
function isHealthnetConfigured(n) {
  return typeof n.healthnetBenefitId === "string" && n.healthnetBenefitId.length > 0;
}
function isMedicalConfigured(n) {
  return typeof n.medicalBenefitTypeId === "string" && n.medicalBenefitTypeId.length > 0 && typeof n.medicalMonths === "number" && Number.isInteger(n.medicalMonths) && n.medicalMonths >= 1;
}
function ymdFromYearMonth(asOfYear, asOfMonth) {
  const d = new Date(asOfYear, asOfMonth, 0);
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${dy}`;
}
async function getPrimaryCoords(contactId) {
  const addresses = await storage.contacts.addresses.getContactPostalByContact(contactId);
  const primary = addresses.find((a) => a.isPrimary && a.isActive);
  if (!primary) return { status: "no-address" };
  if (primary.latitude == null || primary.longitude == null) {
    return { status: "not-geocoded" };
  }
  return {
    status: "ok",
    coords: { latitude: primary.latitude, longitude: primary.longitude }
  };
}
function longestConsecutiveMonths(rows) {
  const ordinals = Array.from(
    new Set(rows.map((r) => r.year * 12 + (r.month - 1)))
  ).sort((a, b) => a - b);
  if (ordinals.length === 0) return 0;
  let longest = 1;
  let run = 1;
  for (let i = 1; i < ordinals.length; i++) {
    if (ordinals[i] === ordinals[i - 1] + 1) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }
  return longest;
}
var BaoStartHealthnetPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "sitespecific-bao-start-healthnet",
      name: "BAO - Start Healthnet",
      description: "A subscriber is eligible if they meet ANY ONE of the following criteria (criteria 1\u20133 are checked only when configured; criterion 4 is always checked):\n1. Geographic \u2014 primary address is more than the chosen distance from every selected site.\n2. Ever had HealthNet \u2014 the subscriber has at any point held the benefit designated as HealthNet.\n3. Continuous medical \u2014 the subscriber has held a benefit of the chosen Medical type for the required number of consecutive months at any point in their history.\n4. Employer immediate-eligibility (always checked) \u2014 the subscriber's employer is inside an immediate-eligibility window covering the evaluated date.",
      requiredComponent: "sitespecific.bao",
      configSchema: {
        type: "object",
        properties: {
          geographic: {
            type: "object",
            title: "Criterion 1 \u2014 Geographic distance",
            description: "Eligible if the worker's primary address is MORE than the chosen distance from every selected site. Leave the sites empty to skip this criterion.",
            properties: {
              distanceMiles: {
                type: "number",
                title: "Distance (miles)",
                description: "Worker is eligible only if their primary address is MORE than this many miles from every chosen site.",
                exclusiveMinimum: 0,
                default: 10
              },
              facilityIds: {
                type: "array",
                title: "Sites",
                description: "Choose one or more facilities. The worker must live more than the configured distance from every one of them.",
                items: {
                  type: "string"
                },
                "x-options-resource": "facility"
              }
            }
          },
          healthnet: {
            type: "object",
            title: "Criterion 2 \u2014 Ever had HealthNet",
            description: "Eligible if the worker has EVER held the benefit designated as HealthNet. Leave unset to skip this criterion.",
            properties: {
              benefitId: {
                type: "string",
                title: "HealthNet benefit",
                description: "Pick the single benefit that counts as HealthNet.",
                "x-options-resource": "trust-benefit"
              }
            }
          },
          medical: {
            type: "object",
            title: "Criterion 3 \u2014 Continuous medical coverage",
            description: "Eligible if the worker has held any benefit of the chosen Medical type for the required number of consecutive months at any point in their history. Set both fields to enable; leave unset to skip.",
            properties: {
              benefitTypeId: {
                type: "string",
                title: "Medical benefit type",
                description: "Pick the benefit type that counts as Medical.",
                "x-options-resource": "trust-benefit-type"
              },
              months: {
                type: "integer",
                title: "Required consecutive months",
                description: "How many unbroken months of medical coverage are required.",
                minimum: 1,
                default: 6
              }
            }
          }
        }
      }
    };
  }
  async validateConfig(config) {
    const base = await super.validateConfig(config);
    if (!base.valid) return base;
    const n = normalizeConfig(config);
    if (isGeographicConfigured(n)) {
      for (const id of n.facilityIds) {
        const facility = await storage.facilities.get(id);
        if (!facility) {
          return { valid: false, errors: [`Geographic criterion: unknown site (${id})`] };
        }
      }
    }
    if (isHealthnetConfigured(n)) {
      const benefit = await storage.trustBenefits.getTrustBenefit(n.healthnetBenefitId);
      if (!benefit) {
        return { valid: false, errors: [`HealthNet criterion: unknown benefit (${n.healthnetBenefitId})`] };
      }
    }
    if (isMedicalConfigured(n)) {
      const benefitType = await unifiedOptionsStorage3.get(
        "trust-benefit-type",
        n.medicalBenefitTypeId
      );
      if (!benefitType) {
        return {
          valid: false,
          errors: [`Medical criterion: unknown benefit type (${n.medicalBenefitTypeId})`]
        };
      }
    }
    return { valid: true };
  }
  /**
   * Evaluate the geographic criterion. Returns whether it is met plus a
   * human-readable reason. Missing/ungeocoded addresses (worker or site)
   * mean the criterion cannot be confirmed, so it is reported as not met
   * rather than throwing — other criteria may still grant eligibility.
   */
  async evaluateGeographic(contactId, distanceMiles, facilityIds) {
    const workerCoords = await getPrimaryCoords(contactId);
    if (workerCoords.status === "no-address") {
      return { met: false, reason: "worker has no primary address, so distance from the chosen sites cannot be determined" };
    }
    if (workerCoords.status === "not-geocoded") {
      return { met: false, reason: "worker's primary address has not been geocoded, so distance from the chosen sites cannot be determined" };
    }
    const measured = [];
    for (const facilityId of facilityIds) {
      const facility = await storage.facilities.get(facilityId);
      if (!facility) {
        return { met: false, reason: `configured site (${facilityId}) no longer exists, so the geographic criterion cannot be confirmed` };
      }
      const facilityCoords = await getPrimaryCoords(facility.contactId);
      if (facilityCoords.status === "no-address") {
        return { met: false, reason: `site "${facility.name}" has no address, so distance to it cannot be confirmed` };
      }
      if (facilityCoords.status === "not-geocoded") {
        return { met: false, reason: `site "${facility.name}" has not been geocoded, so distance to it cannot be confirmed` };
      }
      measured.push({
        name: facility.name,
        distance: distanceInMiles(workerCoords.coords, facilityCoords.coords)
      });
    }
    const nearest = measured.reduce((a, b) => b.distance < a.distance ? b : a);
    if (nearest.distance <= distanceMiles) {
      return {
        met: false,
        reason: `worker is ${nearest.distance.toFixed(1)} miles from ${nearest.name}, which is within the ${distanceMiles} mile limit`
      };
    }
    return {
      met: true,
      reason: `worker is more than ${distanceMiles} miles from all ${measured.length} chosen ${measured.length === 1 ? "site" : "sites"} (nearest: ${nearest.name} at ${nearest.distance.toFixed(1)} miles)`
    };
  }
  async evaluate(context, config) {
    const n = normalizeConfig(config);
    const geographic = isGeographicConfigured(n);
    const healthnet = isHealthnetConfigured(n);
    const medical = isMedicalConfigured(n);
    const failures = [];
    let history;
    const getHistory = async () => {
      if (history === void 0) {
        history = await storage.trust.wmb.getWorkerBenefits(
          context.subscriberWorker.id
        );
      }
      return history;
    };
    if (geographic) {
      const result = await this.evaluateGeographic(
        context.subscriberWorker.contactId,
        n.distanceMiles,
        n.facilityIds
      );
      if (result.met) {
        return { eligible: true, reason: `Eligible (geographic): ${result.reason}` };
      }
      failures.push(`Geographic: ${result.reason}`);
    }
    if (healthnet) {
      const rows = await getHistory();
      const hasHealthnet = rows.some((r) => r.benefitId === n.healthnetBenefitId);
      if (hasHealthnet) {
        return { eligible: true, reason: "Eligible (HealthNet): worker has previously held the designated HealthNet benefit" };
      }
      failures.push("HealthNet: worker has never held the designated HealthNet benefit");
    }
    if (medical) {
      const rows = await getHistory();
      const medicalRows = rows.filter((r) => r.benefit?.benefitType === n.medicalBenefitTypeId);
      const longestRun = longestConsecutiveMonths(medicalRows);
      if (longestRun >= n.medicalMonths) {
        return {
          eligible: true,
          reason: `Eligible (continuous medical): worker held the chosen medical benefit type for ${longestRun} consecutive months (needs ${n.medicalMonths})`
        };
      }
      failures.push(
        `Continuous medical: longest unbroken medical coverage is ${longestRun} ${longestRun === 1 ? "month" : "months"}, but ${n.medicalMonths} consecutive months are required`
      );
    }
    const employer = context.employer;
    if (!employer) {
      failures.push(
        "Employer immediate-eligibility: no employer could be resolved for the subscriber on the evaluated date"
      );
    } else {
      const asOfYmd = ymdFromYearMonth(context.asOfYear, context.asOfMonth);
      const window = await storage.baoImmediateEligibility.getByEmployerId(employer.id);
      if (window && window.startYmd <= asOfYmd && window.endYmd >= asOfYmd) {
        return {
          eligible: true,
          reason: `Eligible (employer immediate-eligibility): employer "${employer.name}" is within an immediate-eligibility window (${window.startYmd} \u2192 ${window.endYmd}) covering ${asOfYmd}`
        };
      }
      if (window) {
        failures.push(
          `Employer immediate-eligibility: employer "${employer.name}" has a window (${window.startYmd} \u2192 ${window.endYmd}) that does not cover ${asOfYmd}`
        );
      } else {
        failures.push(
          `Employer immediate-eligibility: employer "${employer.name}" has no immediate-eligibility window`
        );
      }
    }
    return {
      eligible: false,
      reason: `Not eligible \u2014 no criterion was met. ${failures.join(". ")}.`
    };
  }
};
var plugin10 = new BaoStartHealthnetPlugin();
registerEligibilityPlugin(plugin10);

// server/plugins/trust/eligibility/plugins/sitespecific-bao-start-kaiser.ts
init_base();
init_registry();
init_database();
init_unified_options();
var unifiedOptionsStorage4 = createUnifiedOptionsStorage();
var DEFAULT_MEDICAL_MONTHS = 24;
function normalizeConfig2(config) {
  const c = config ?? {};
  return {
    medicalBenefitTypeId: c.medical?.benefitTypeId,
    medicalMonths: c.medical?.months
  };
}
function isMedicalConfigured2(n) {
  return typeof n.medicalBenefitTypeId === "string" && n.medicalBenefitTypeId.length > 0 && typeof n.medicalMonths === "number" && Number.isInteger(n.medicalMonths) && n.medicalMonths >= 1;
}
function ymdFromYearMonth2(asOfYear, asOfMonth) {
  const d = new Date(asOfYear, asOfMonth, 0);
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${dy}`;
}
function toOrdinal(year, month) {
  return year * 12 + (month - 1);
}
function monthLabel(ordinal) {
  const year = Math.floor(ordinal / 12);
  const month = ordinal % 12 + 1;
  const name = new Date(2e3, month - 1, 1).toLocaleString("default", { month: "short" });
  return `${name} ${year}`;
}
var BaoStartKaiserPlugin = class extends EligibilityPlugin {
  constructor() {
    super(...arguments);
    this.metadata = {
      id: "sitespecific-bao-start-kaiser",
      name: "BAO - Start Kaiser",
      description: "A subscriber is eligible if they meet ANY ONE of the following criteria:\n1. Continuous medical (optional) \u2014 the subscriber held a benefit of the chosen Medical type in EVERY one of the preceding months (default 24) immediately before the evaluated date.\n2. Employer immediate-eligibility (always checked) \u2014 the subscriber's employer is inside an immediate-eligibility window covering the evaluated date.",
      requiredComponent: "sitespecific.bao",
      configSchema: {
        type: "object",
        properties: {
          medical: {
            type: "object",
            title: "Criterion 1 \u2014 Continuous medical coverage",
            description: "Eligible if the worker held any benefit of the chosen Medical type in EVERY one of the preceding months (counting back from the evaluated date). Set both fields to enable; leave unset to skip.",
            properties: {
              benefitTypeId: {
                type: "string",
                title: "Medical benefit type",
                description: "Pick the benefit type that counts as Medical.",
                "x-options-resource": "trust-benefit-type"
              },
              months: {
                type: "integer",
                title: "Required preceding months",
                description: "How many consecutive months immediately before the evaluated date must each have medical coverage.",
                minimum: 1,
                default: DEFAULT_MEDICAL_MONTHS
              }
            }
          }
        }
      }
    };
  }
  async validateConfig(config) {
    const base = await super.validateConfig(config);
    if (!base.valid) return base;
    const n = normalizeConfig2(config);
    if (isMedicalConfigured2(n)) {
      const benefitType = await unifiedOptionsStorage4.get(
        "trust-benefit-type",
        n.medicalBenefitTypeId
      );
      if (!benefitType) {
        return {
          valid: false,
          errors: [`Medical criterion: unknown benefit type (${n.medicalBenefitTypeId})`]
        };
      }
    }
    return { valid: true };
  }
  async evaluate(context, config) {
    const n = normalizeConfig2(config);
    const medical = isMedicalConfigured2(n);
    const failures = [];
    if (medical) {
      const rows = await storage.trust.wmb.getWorkerBenefits(
        context.subscriberWorker.id
      );
      const coveredOrdinals = new Set(
        rows.filter((r) => r.benefit?.benefitType === n.medicalBenefitTypeId).map((r) => toOrdinal(r.year, r.month))
      );
      const asOfOrdinal = toOrdinal(context.asOfYear, context.asOfMonth);
      const windowStart = asOfOrdinal - n.medicalMonths;
      const windowEnd = asOfOrdinal - 1;
      const missing = [];
      for (let ord = windowStart; ord <= windowEnd; ord++) {
        if (!coveredOrdinals.has(ord)) missing.push(ord);
      }
      if (missing.length === 0) {
        return {
          eligible: true,
          reason: `Eligible (continuous medical): worker held the chosen medical benefit type in every one of the ${n.medicalMonths} months preceding ${monthLabel(asOfOrdinal)} (${monthLabel(windowStart)} \u2192 ${monthLabel(windowEnd)})`
        };
      }
      const preview = missing.slice(0, 6).map(monthLabel).join(", ");
      const suffix = missing.length > 6 ? `, \u2026 (+${missing.length - 6} more)` : "";
      failures.push(
        `Continuous medical: ${missing.length} of the ${n.medicalMonths} preceding months had no medical coverage (missing: ${preview}${suffix})`
      );
    }
    const employer = context.employer;
    if (!employer) {
      failures.push(
        "Employer immediate-eligibility: no employer could be resolved for the subscriber on the evaluated date"
      );
    } else {
      const asOfYmd = ymdFromYearMonth2(context.asOfYear, context.asOfMonth);
      const window = await storage.baoImmediateEligibility.getByEmployerId(employer.id);
      if (window && window.startYmd <= asOfYmd && window.endYmd >= asOfYmd) {
        return {
          eligible: true,
          reason: `Eligible (employer immediate-eligibility): employer "${employer.name}" is within an immediate-eligibility window (${window.startYmd} \u2192 ${window.endYmd}) covering ${asOfYmd}`
        };
      }
      if (window) {
        failures.push(
          `Employer immediate-eligibility: employer "${employer.name}" has a window (${window.startYmd} \u2192 ${window.endYmd}) that does not cover ${asOfYmd}`
        );
      } else {
        failures.push(
          `Employer immediate-eligibility: employer "${employer.name}" has no immediate-eligibility window`
        );
      }
    }
    return {
      eligible: false,
      reason: `Not eligible \u2014 no criterion was met. ${failures.join(". ")}.`
    };
  }
};
var plugin11 = new BaoStartKaiserPlugin();
registerEligibilityPlugin(plugin11);

// server/plugins/trust/eligibility/index.ts
init_sitespecific_bao_buildup();
var kindRegistered = false;
function registerTrustEligibilityKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "trust-eligibility",
    registry: eligibilityPluginRegistry,
    label: "Trust Eligibility",
    description: "Rules that determine worker eligibility for trust benefits at election start and continuation.",
    // Mirror legacy auth on /api/eligibility-plugins: requireAccess("admin").
    requiredPolicy: "admin",
    // The trust-eligibility subsidiary table (plugin_configs_benefit_eligibility)
    // is owned by the trust.benefits component, so the rule engine only makes
    // sense — and only has a table to query — when trust benefits are enabled.
    requiredComponent: "trust.benefits",
    sortEntries: (a, b) => a.id.localeCompare(b.id),
    // Backs POST /api/plugins/trust-eligibility/:id/validate-config
    // (replaces the legacy POST /api/eligibility/validate-config).
    validateConfig: async (plugin12, config) => {
      return plugin12.validateConfig(config);
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "trust-eligibility",
    configSchema: z.object({
      ...baseConfigSchemaShape,
      policy: z.string().nullable().optional(),
      benefit: z.string().nullable().optional(),
      appliesTo: z.string().nullable().optional()
    }),
    searchParamsSchema: z.object({
      ...baseSearchSchemaShape,
      policy: z.string().nullable().optional(),
      benefit: z.string().nullable().optional(),
      appliesTo: z.string().nullable().optional()
    }),
    toRows: (input) => {
      const dataObj = input.data ?? {};
      const dataAppliesTo = dataObj.appliesTo;
      const appliesToArr = Array.isArray(dataAppliesTo) ? dataAppliesTo : typeof input.appliesTo === "string" && input.appliesTo.length > 0 ? input.appliesTo.split(",").map((s) => s.trim()).filter(Boolean) : [];
      const appliesTo = appliesToArr.length > 0 ? appliesToArr.join(",") : null;
      return {
        base: {
          pluginKind: "trust-eligibility",
          pluginId: input.pluginId,
          enabled: input.enabled,
          name: input.name,
          ordering: input.ordering,
          data: { ...dataObj, appliesTo: appliesToArr }
        },
        subsidiary: {
          policy: input.policy ?? null,
          benefit: input.benefit ?? null,
          appliesTo
        }
      };
    },
    envelopeFields: [
      {
        name: "policy",
        label: "Policy",
        type: "string",
        filterable: true,
        options: { endpoint: "/api/policies", valueKey: "id", labelKey: "name" }
      },
      {
        name: "benefit",
        label: "Benefit",
        type: "string",
        filterable: true,
        options: {
          endpoint: "/api/trust-benefits",
          valueKey: "id",
          labelKey: "name"
        }
      },
      {
        name: "appliesTo",
        label: "Applies To",
        type: "string",
        multiple: true,
        filterable: true,
        options: {
          choices: [
            { value: "start", label: "Start" },
            { value: "continue", label: "Continue" }
          ]
        }
      }
    ]
  });
  kindRegistered = true;
}

export {
  registerTrustEligibilityKind
};
