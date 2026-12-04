import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  init_json_schema_validator,
  validateAgainstSchema
} from "./chunk-4IM5HZUL.js";
import {
  PluginRegistry
} from "./chunk-ZCCRDS4B.js";
import {
  init_database,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/trust/eligibility/types.ts
import { z } from "zod";
var baseEligibilityConfigSchema;
var init_types = __esm({
  "server/plugins/trust/eligibility/types.ts"() {
    "use strict";
    baseEligibilityConfigSchema = z.object({
      appliesTo: z.array(z.enum(["start", "continue"])).min(1, "Must apply to at least one scan type")
    });
  }
});

// server/plugins/trust/eligibility/base.ts
var EligibilityPlugin;
var init_base = __esm({
  "server/plugins/trust/eligibility/base.ts"() {
    "use strict";
    init_types();
    init_json_schema_validator();
    EligibilityPlugin = class {
      async validateConfig(config) {
        const baseResult = baseEligibilityConfigSchema.safeParse(config);
        if (!baseResult.success) {
          return {
            valid: false,
            errors: baseResult.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`)
          };
        }
        const pluginResult = validateAgainstSchema(this.metadata.configSchema, config);
        if (!pluginResult.valid) {
          return { valid: false, errors: pluginResult.errors };
        }
        return { valid: true };
      }
      appliesToScanType(config, scanType) {
        return config.appliesTo.includes(scanType);
      }
    };
  }
});

// server/plugins/trust/eligibility/registry.ts
function pluginToBaseMetadata(p) {
  return {
    id: p.metadata.id,
    name: p.metadata.name,
    description: p.metadata.description,
    requiredComponent: p.metadata.requiredComponent,
    needsReadOnlyDb: p.metadata.needsReadOnlyDb
  };
}
function pluginToManifestEntry(p) {
  return {
    id: p.metadata.id,
    name: p.metadata.name,
    description: p.metadata.description,
    configSchema: p.metadata.configSchema,
    requiredComponent: p.metadata.requiredComponent,
    needsReadOnlyDb: p.metadata.needsReadOnlyDb
  };
}
function registerEligibilityPlugin(plugin2) {
  eligibilityPluginRegistry.register(plugin2);
}
function getEligibilityPlugin(id) {
  return eligibilityPluginRegistry.get(id);
}
function getAllEligibilityPlugins() {
  return eligibilityPluginRegistry.getAll();
}
var EligibilityPluginRegistry, eligibilityPluginRegistry;
var init_registry = __esm({
  "server/plugins/trust/eligibility/registry.ts"() {
    "use strict";
    init_logger();
    init_core();
    EligibilityPluginRegistry = class extends PluginRegistry {
      constructor() {
        super({
          kind: "trust-eligibility",
          getMetadata: pluginToBaseMetadata,
          toManifestEntry: pluginToManifestEntry
        });
      }
      register(plugin2) {
        super.register(plugin2);
        logger.info(`Registered eligibility plugin: ${plugin2.metadata.id}`, {
          service: "eligibility-plugin-registry"
        });
      }
      getAll() {
        return this.list().map((plugin2) => ({
          id: plugin2.metadata.id,
          plugin: plugin2,
          metadata: plugin2.metadata
        }));
      }
      getAllFiltered(enabledComponents) {
        return this.getAll().filter((p) => {
          const required = p.metadata.requiredComponent;
          if (!required) return true;
          return enabledComponents.includes(required);
        });
      }
      getAllIds() {
        return this.listIds();
      }
      isPluginEnabled(id, enabledComponents) {
        const plugin2 = this.get(id);
        if (!plugin2) return false;
        const required = plugin2.metadata.requiredComponent;
        if (!required) return true;
        return enabledComponents.includes(required);
      }
    };
    eligibilityPluginRegistry = new EligibilityPluginRegistry();
  }
});

// server/plugins/trust/eligibility/plugins/sitespecific-bao-buildup.ts
function readThresholdFromMs(ms) {
  const value = ms?.data?.sitespecific?.bao?.threshold;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : void 0;
}
function lastDayOfMonthYmd(year, month) {
  const d = new Date(year, month, 0);
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${dy}`;
}
function monthName(month) {
  return new Date(2e3, month - 1, 1).toLocaleString("default", { month: "long" });
}
function toOrdinal(year, month) {
  return year * 12 + (month - 1);
}
function fromOrdinal(ord) {
  return { year: Math.floor(ord / 12), month: ord % 12 + 1 };
}
async function resolveThreshold(workerId, employerId, asOfYmd, defaultThreshold) {
  if (!employerId) return { threshold: defaultThreshold, resolved: false };
  const employer = await storage.employers.getEmployer(employerId);
  const industryId = employer?.industryId;
  if (!industryId) return { threshold: defaultThreshold, resolved: false };
  const history = await storage.workerMsh.getWorkerMsh(workerId);
  const asOf = history.find(
    (row) => row.industryId === industryId && typeof row.date === "string" && row.date <= asOfYmd
  );
  if (!asOf) return { threshold: defaultThreshold, resolved: false };
  const threshold = readThresholdFromMs(asOf.ms);
  if (threshold === void 0) return { threshold: defaultThreshold, resolved: false };
  return { threshold, resolved: true };
}
async function fetchBuildupStatus(workerId, asOf, options = {}) {
  const defaultThreshold = options.defaultThreshold ?? DEFAULT_THRESHOLD;
  const buildupMonths = options.buildupMonths ?? DEFAULT_BUILDUP_MONTHS;
  const breakMonths = options.breakMonths ?? DEFAULT_BREAK_MONTHS;
  const warningBreakCount = options.warningBreakCount ?? DEFAULT_WARNING_BREAK_COUNT;
  const asofYear = asOf.year;
  const asofMonth = asOf.month;
  const benefitOrdinal = toOrdinal(asofYear, asofMonth) - (options.isElection ? 0 : 3);
  const { year: threemonthsprevYear, month: threemonthsprevMonth } = fromOrdinal(benefitOrdinal);
  const asOfYmd = lastDayOfMonthYmd(asofYear, asofMonth);
  const { threshold, resolved } = await resolveThreshold(
    workerId,
    options.threshold === void 0 ? options.employerId : void 0,
    asOfYmd,
    defaultThreshold
  );
  const effectiveThreshold = options.threshold ?? threshold;
  const thresholdResolved = options.threshold !== void 0 ? true : resolved;
  const monthlyRows = await storage.workerHours.getWorkerHoursMonthly(workerId);
  const hoursByOrdinal = /* @__PURE__ */ new Map();
  let earliestHoursOrdinal;
  for (const row of monthlyRows) {
    const year = Number(row.year);
    const month = Number(row.month);
    if (!Number.isFinite(year) || !Number.isFinite(month)) continue;
    const ord = toOrdinal(year, month);
    const hrs = Number(row.totalHours) || 0;
    hoursByOrdinal.set(ord, (hoursByOrdinal.get(ord) ?? 0) + hrs);
    if (earliestHoursOrdinal === void 0 || ord < earliestHoursOrdinal) {
      earliestHoursOrdinal = ord;
    }
  }
  const base = {
    success: false,
    reason: "",
    threshold: effectiveThreshold,
    thresholdResolved,
    asofMonth,
    asofYear,
    threemonthsprevMonth,
    threemonthsprevYear,
    threemonthsprevNonzero: false,
    threemonthsprevElig: false,
    buildupCount: 0,
    breakCount: 0,
    currentBuildupCount: 0,
    currentBuildupOver: false,
    currentBreakCount: 0,
    currentBreakOver: false,
    currentBreakFirstYear: 0,
    currentBreakFirstMonth: 0,
    currentBreakFirstHrs: 0,
    warning: false,
    hasHours: false,
    monthDetails: []
  };
  if (earliestHoursOrdinal === void 0 || earliestHoursOrdinal > benefitOrdinal) {
    return {
      ...base,
      reason: `No hours entries found at or before ${monthName(threemonthsprevMonth)} ${threemonthsprevYear} (threshold ${effectiveThreshold}).`
    };
  }
  let buildupCount = 0;
  let breakCount = 0;
  let currentBuildupCount = 0;
  let currentBuildupOver = false;
  let currentBreakCount = 0;
  let currentBreakOver = false;
  let currentBreakFirstYear = 0;
  let currentBreakFirstMonth = 0;
  let currentBreakFirstHrs = 0;
  let threemonthsprevNonzero = false;
  let threemonthsprevElig = false;
  const monthDetails = [];
  let outcome;
  for (let ord = benefitOrdinal; ord >= earliestHoursOrdinal; ord--) {
    const { year: y, month: m } = fromOrdinal(ord);
    const hrs = hoursByOrdinal.get(ord) ?? 0;
    monthDetails.push({ year: y, month: m, hours: hrs });
    const atOrAbove = hrs >= effectiveThreshold;
    if (m === threemonthsprevMonth && y === threemonthsprevYear) {
      if (hrs > 0) threemonthsprevNonzero = true;
      if (atOrAbove) threemonthsprevElig = true;
    }
    if (atOrAbove) {
      currentBreakOver = true;
    } else if (!currentBreakOver) {
      currentBreakCount++;
      currentBreakFirstYear = y;
      currentBreakFirstMonth = m;
      currentBreakFirstHrs = hrs;
    }
    if (atOrAbove) {
      if (!currentBuildupOver) currentBuildupCount++;
    } else {
      currentBuildupOver = true;
    }
    buildupCount = atOrAbove ? buildupCount + 1 : 0;
    breakCount = atOrAbove ? 0 : breakCount + 1;
    if (buildupCount >= buildupMonths) {
      let reason = `Buildup complete (threshold ${effectiveThreshold}): ${buildupMonths} consecutive months at or above threshold, most recently starting ${monthName(m)} ${y}.`;
      reason += currentBreakCount > 0 ? ` There have since been ${currentBreakCount} month(s) of low hours.` : " There are no subsequent low-hours months.";
      outcome = { success: true, reason };
      break;
    }
    if (breakCount >= breakMonths) {
      outcome = {
        success: false,
        reason: `Break complete (threshold ${effectiveThreshold}): ${breakMonths} consecutive months below threshold starting ${monthName(m)} ${y} (${Math.round(hrs)} hrs).`
      };
      break;
    }
  }
  if (!outcome) {
    outcome = {
      success: false,
      reason: `No completed buildup (threshold ${effectiveThreshold}) found at or before ${monthName(threemonthsprevMonth)} ${threemonthsprevYear}.`
    };
  }
  const warning = warningBreakCount > 0 && currentBreakCount >= warningBreakCount;
  return {
    success: outcome.success,
    reason: outcome.reason,
    threshold: effectiveThreshold,
    thresholdResolved,
    asofMonth,
    asofYear,
    threemonthsprevMonth,
    threemonthsprevYear,
    threemonthsprevNonzero,
    threemonthsprevElig,
    buildupCount,
    breakCount,
    currentBuildupCount,
    currentBuildupOver,
    currentBreakCount,
    currentBreakOver,
    currentBreakFirstYear,
    currentBreakFirstMonth,
    currentBreakFirstHrs,
    warning,
    hasHours: true,
    monthDetails
  };
}
var DEFAULT_THRESHOLD, DEFAULT_BUILDUP_MONTHS, DEFAULT_BREAK_MONTHS, DEFAULT_WARNING_BREAK_COUNT, BaoBuildupPlugin, plugin;
var init_sitespecific_bao_buildup = __esm({
  "server/plugins/trust/eligibility/plugins/sitespecific-bao-buildup.ts"() {
    "use strict";
    init_base();
    init_registry();
    init_database();
    DEFAULT_THRESHOLD = 100;
    DEFAULT_BUILDUP_MONTHS = 3;
    DEFAULT_BREAK_MONTHS = 12;
    DEFAULT_WARNING_BREAK_COUNT = 10;
    BaoBuildupPlugin = class extends EligibilityPlugin {
      constructor() {
        super(...arguments);
        this.metadata = {
          id: "sitespecific-bao-buildup",
          name: "BAO - Buildup",
          description: "A subscriber is eligible once they have completed buildup: at least the configured number of consecutive months (default 3) with hours at or above the threshold, counting back from the benefit month (the as-of month for elections, otherwise three months earlier). The threshold is resolved per worker from the employer's industry and the worker's member status in that industry as of the evaluated date (defaulting to 100 when none is set). A subscriber is ineligible if hours stayed below threshold for the configured number of consecutive months (default 12) before any buildup completed. A long current low-hours stretch is reported as a non-blocking warning.",
          requiredComponent: "sitespecific.bao",
          configSchema: {
            type: "object",
            properties: {
              defaultThreshold: {
                type: "integer",
                title: "Default hours threshold",
                description: "Used when no threshold is configured on the worker's member status for the employer's industry.",
                minimum: 0,
                default: DEFAULT_THRESHOLD
              },
              buildupMonths: {
                type: "integer",
                title: "Buildup months",
                description: "Consecutive months at or above the threshold required to complete buildup.",
                minimum: 1,
                default: DEFAULT_BUILDUP_MONTHS
              },
              breakMonths: {
                type: "integer",
                title: "Break months",
                description: "Consecutive months below the threshold that complete a break and make the worker ineligible.",
                minimum: 1,
                default: DEFAULT_BREAK_MONTHS
              },
              warningBreakCount: {
                type: "integer",
                title: "Warning break count",
                description: "When the current run of low-hours months reaches this length, a non-blocking warning is added. Set to 0 to disable.",
                minimum: 0,
                default: DEFAULT_WARNING_BREAK_COUNT
              }
            }
          }
        };
      }
      async evaluate(context, config) {
        if (!context.employer) {
          return {
            eligible: false,
            reason: "No employer could be resolved for the subscriber on the evaluated date, so the hours threshold cannot be determined."
          };
        }
        const status = await fetchBuildupStatus(
          context.subscriberWorker.id,
          { year: context.asOfYear, month: context.asOfMonth },
          {
            isElection: context.scanType === "start",
            employerId: context.employer.id,
            defaultThreshold: config.defaultThreshold ?? DEFAULT_THRESHOLD,
            buildupMonths: config.buildupMonths ?? DEFAULT_BUILDUP_MONTHS,
            breakMonths: config.breakMonths ?? DEFAULT_BREAK_MONTHS,
            warningBreakCount: config.warningBreakCount ?? DEFAULT_WARNING_BREAK_COUNT
          }
        );
        const result = {
          eligible: status.success,
          reason: status.reason
        };
        if (status.warning) {
          result.warning = `Current low-hours stretch is ${status.currentBreakCount} month(s) (since ${monthName(status.currentBreakFirstMonth)} ${status.currentBreakFirstYear}).`;
        }
        return result;
      }
    };
    plugin = new BaoBuildupPlugin();
    registerEligibilityPlugin(plugin);
  }
});

export {
  baseEligibilityConfigSchema,
  init_types,
  EligibilityPlugin,
  init_base,
  eligibilityPluginRegistry,
  registerEligibilityPlugin,
  getEligibilityPlugin,
  getAllEligibilityPlugins,
  init_registry,
  fetchBuildupStatus,
  init_sitespecific_bao_buildup
};
