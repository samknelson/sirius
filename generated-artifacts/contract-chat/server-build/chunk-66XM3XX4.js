import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_configuration_revisions,
  readConfigurationSnapshot
} from "./chunk-3S4U5QUF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/terminology.ts
import { z } from "zod";
function termDefaultsDetail(defaults) {
  return { defaultSingular: defaults.singular, defaultPlural: defaults.plural };
}
function getDefaultTerminology() {
  const defaults = {};
  for (const [key, def] of Object.entries(TERM_REGISTRY)) {
    defaults[key] = { ...def.defaults };
  }
  return defaults;
}
function mergeTerminology(customTerms) {
  const defaults = getDefaultTerminology();
  if (!customTerms) return defaults;
  const merged = { ...defaults };
  for (const [key, form] of Object.entries(customTerms)) {
    if (key in TERM_REGISTRY && form) {
      merged[key] = {
        singular: form.singular || defaults[key].singular,
        plural: form.plural || defaults[key].plural
      };
    }
  }
  return merged;
}
var termFormSchema, terminologySchema, TERM_REGISTRY, TERMINOLOGY_VARIABLE_NAME;
var init_terminology = __esm({
  "shared/terminology.ts"() {
    "use strict";
    termFormSchema = z.object({
      singular: z.string().min(1, "Singular form is required"),
      plural: z.string().min(1, "Plural form is required")
    });
    terminologySchema = z.record(z.string(), termFormSchema);
    TERM_REGISTRY = {
      steward: {
        key: "steward",
        label: "Steward",
        description: "Union representative assigned to workers (e.g., Shop Steward, Building Rep)",
        defaults: {
          singular: "Shop Steward",
          plural: "Shop Stewards"
        }
      },
      worker: {
        key: "worker",
        label: "Worker",
        description: "Individual employees or members (e.g., Worker, Member, Employee)",
        defaults: {
          singular: "Worker",
          plural: "Workers"
        }
      },
      employer: {
        key: "employer",
        label: "Employer",
        description: "Organizations that employ workers (e.g., Employer, School, Company)",
        defaults: {
          singular: "Employer",
          plural: "Employers"
        }
      },
      seniorityDate: {
        key: "seniorityDate",
        label: "Seniority Date",
        description: 'The date used to rank workers for dispatch ordering (formerly shown as "Last Offer Date")',
        defaults: {
          singular: "Seniority Date",
          plural: "Seniority Dates"
        }
      }
    };
    TERMINOLOGY_VARIABLE_NAME = "site_terminology";
  }
});

// server/modules/terminology.ts
async function loadTerminology() {
  const current = ++generation;
  const variable = await readConfigurationSnapshot(() => storage.variables.getByName(TERMINOLOGY_VARIABLE_NAME));
  let customTerms = null;
  if (variable && variable.value) {
    try {
      const parsed = typeof variable.value === "string" ? JSON.parse(variable.value) : variable.value;
      const result = terminologySchema.safeParse(parsed);
      if (result.success) {
        customTerms = result.data;
      }
    } catch (e) {
      console.warn("Invalid terminology data in variables, using defaults");
    }
  }
  const loaded = mergeTerminology(customTerms);
  if (current === generation) terminologyCache = loaded;
  return getCachedTerminology();
}
function getCachedTerminology() {
  return terminologyCache || getDefaultTerminology();
}
function invalidateTerminologyCache() {
  generation++;
}
var terminologyCache, generation;
var init_terminology2 = __esm({
  "server/modules/terminology.ts"() {
    init_storage();
    init_configuration_revisions();
    init_terminology();
    terminologyCache = null;
    generation = 0;
  }
});

export {
  terminologySchema,
  TERM_REGISTRY,
  TERMINOLOGY_VARIABLE_NAME,
  termDefaultsDetail,
  init_terminology,
  loadTerminology,
  getCachedTerminology,
  invalidateTerminologyCache,
  init_terminology2
};
