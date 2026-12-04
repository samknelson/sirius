import {
  TIMEZONE_POLICY_VARIABLE_NAME,
  init_timezone,
  timeZonePolicySchema
} from "./chunk-J777U6HF.js";
import {
  SESSION_IDLE_TIMEOUT_VARIABLE,
  init_session_idle_timeout,
  sessionIdleTimeoutSchema
} from "./chunk-M5UZXJZK.js";
import {
  TERMINOLOGY_VARIABLE_NAME,
  TERM_REGISTRY,
  init_terminology,
  init_terminology2,
  invalidateTerminologyCache,
  loadTerminology,
  terminologySchema
} from "./chunk-66XM3XX4.js";
import {
  authSettingsSchema,
  init_auth_settings
} from "./chunk-RYGLEAUU.js";
import {
  dispatchSeniorityResetSettingsSchema,
  init_seniority_reset_config,
  init_worker_ban_config,
  workerBanNotificationConfigSchema
} from "./chunk-7QGZEDYB.js";
import {
  entityFilesConfigSchema,
  entityNotesConfigSchema,
  init_config,
  init_config2
} from "./chunk-AUPSOE3E.js";
import {
  init_html,
  sanitizeHtml
} from "./chunk-HB67I5JM.js";
import {
  init_components,
  isComponentEnabled
} from "./chunk-MDAB2VDS.js";
import {
  buildContext,
  checkAccess,
  init_access_policy_evaluator
} from "./chunk-AEREPK3C.js";
import {
  ENV_RELEASE_SENTINEL,
  init_env_registry,
  isEnvironmentVariableSecret
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/modules/dispatch/eba-config.ts
import { z } from "zod";
async function getEbaSettings(storage) {
  const variable = await storage.variables.getByName(VARIABLE_NAME);
  if (!variable) return DEFAULT_SETTINGS;
  try {
    return dispatchEbaSettingsSchema.parse(variable.value);
  } catch {
    return DEFAULT_SETTINGS;
  }
}
var VARIABLE_NAME, dispatchEbaSettingsSchema, DEFAULT_SETTINGS;
var init_eba_config = __esm({
  "server/modules/dispatch/eba-config.ts"() {
    "use strict";
    VARIABLE_NAME = "dispatch_eba_settings";
    dispatchEbaSettingsSchema = z.object({
      advanceDays: z.number().int().min(1).max(365).default(30)
    });
    DEFAULT_SETTINGS = {
      advanceDays: 30
    };
  }
});

// server/modules/dispatch/dnc-config.ts
import { z as z2 } from "zod";
var dispatchDncNotificationConfigSchema;
var init_dnc_config = __esm({
  "server/modules/dispatch/dnc-config.ts"() {
    "use strict";
    dispatchDncNotificationConfigSchema = z2.object({
      email: z2.boolean().default(false),
      sms: z2.boolean().default(false),
      inApp: z2.boolean().default(false)
    });
  }
});

// server/modules/system/variable-registry.ts
import { z as z3 } from "zod";
function buildEnvOverrideEntry(rowName) {
  const envName = rowName.slice(ENV_OVERRIDE_ROW_PREFIX.length);
  return {
    // Values may hold secrets (e.g. ENV_PROVIDER_SECRET): redact generic
    // reads when the underlying env declaration is marked secret. Unknown
    // (unregistered) names are redacted defensively.
    redactRead: (value) => isEnvironmentVariableSecret(envName) ? "[redacted]" : value,
    schema: z3.string().min(1, "An override value must be a non-empty string").refine((v) => v !== ENV_RELEASE_SENTINEL, {
      message: "The release sentinel cannot be stored as an override"
    }),
    onWrite: async () => {
      const { refreshEnvOverrides } = await import("./env-overrides-EDDIZZXJ.js");
      await refreshEnvOverrides();
    }
  };
}
function resolveEntry(name) {
  const entry = VARIABLE_REGISTRY[name];
  if (entry) return entry;
  if (name.startsWith(ENV_OVERRIDE_ROW_PREFIX) && name.length > ENV_OVERRIDE_ROW_PREFIX.length) {
    return buildEnvOverrideEntry(name);
  }
  return void 0;
}
function getVariableRegistryEntry(name) {
  return resolveEntry(name);
}
async function checkTier(req, tier, component) {
  if (tier !== "public") {
    const context = await buildContext(req);
    if (!context.user) {
      return { granted: false, status: 401, message: "Authentication required" };
    }
    if (component && !await isComponentEnabled(component)) {
      return { granted: false, status: 403, message: "Access denied" };
    }
    const result = await checkAccess(tier, context.user);
    if (!result.granted) {
      return { granted: false, status: 403, message: "Access denied" };
    }
    return { granted: true };
  }
  if (component && !await isComponentEnabled(component)) {
    return { granted: false, status: 403, message: "Access denied" };
  }
  return { granted: true };
}
async function checkVariableReadAccess(req, name) {
  const entry = resolveEntry(name);
  return checkTier(req, entry?.readTier ?? "admin", entry?.component);
}
async function checkVariableWriteAccess(req, name) {
  const entry = resolveEntry(name);
  const tier = entry?.writeTier ?? "admin";
  return checkTier(req, tier === "public" ? "admin" : tier, entry?.component);
}
function validateVariableValue(name, value) {
  const entry = resolveEntry(name);
  if (!entry?.schema) {
    return { ok: true, value };
  }
  const result = entry.schema.safeParse(value);
  if (!result.success) {
    return { ok: false, errors: result.error.errors };
  }
  return { ok: true, value: result.data };
}
function redactVariableForRead(variable) {
  const entry = resolveEntry(variable.name);
  if (!entry?.redactRead) return variable;
  return { ...variable, value: entry.redactRead(variable.value) };
}
async function runVariableOnWrite(name) {
  await resolveEntry(name)?.onWrite?.();
}
var terminologyValueSchema, VARIABLE_REGISTRY, ENV_OVERRIDE_ROW_PREFIX;
var init_variable_registry = __esm({
  "server/modules/system/variable-registry.ts"() {
    init_terminology();
    init_access_policy_evaluator();
    init_components();
    init_eba_config();
    init_seniority_reset_config();
    init_dnc_config();
    init_worker_ban_config();
    init_config();
    init_config2();
    init_auth_settings();
    init_session_idle_timeout();
    init_env_registry();
    init_terminology2();
    init_html();
    init_timezone();
    terminologyValueSchema = terminologySchema.transform((terms) => {
      const valid = {};
      for (const [key, form] of Object.entries(terms)) {
        if (key in TERM_REGISTRY) {
          valid[key] = {
            singular: form.singular.trim(),
            plural: form.plural.trim()
          };
        }
      }
      return valid;
    });
    VARIABLE_REGISTRY = {
      // Role assignments for externally scoped users (admin read/write).
      // The generic variable routes own persistence for the Roles page tabs.
      worker_user_roles_required: {
        schema: z3.array(z3.string()).transform((ids) => Array.from(new Set(ids)))
      },
      worker_user_roles_optional: {
        schema: z3.array(z3.string()).transform((ids) => Array.from(new Set(ids)))
      },
      employer_user_roles_required: {
        schema: z3.array(z3.string()).transform((ids) => Array.from(new Set(ids)))
      },
      employer_user_roles_optional: {
        schema: z3.array(z3.string()).transform((ids) => Array.from(new Set(ids)))
      },
      trust_provider_user_roles_required: {
        schema: z3.array(z3.string()).transform((ids) => Array.from(new Set(ids)))
      },
      trust_provider_user_roles_optional: {
        schema: z3.array(z3.string()).transform((ids) => Array.from(new Set(ids)))
      },
      // Staff-readable, gated by the grievance component (deadline coloring)
      "grievance.deadline_thresholds": { readTier: "staff", component: "grievance" },
      // Dispatch-owned settings (component-gated in both directions)
      dispatch_eba_settings: {
        readTier: "authenticated",
        component: "dispatch",
        schema: dispatchEbaSettingsSchema
      },
      dispatch_seniority_reset_settings: {
        component: "dispatch",
        schema: dispatchSeniorityResetSettingsSchema.transform((v) => ({
          triggerStatuses: Array.from(new Set(v.triggerStatuses))
        }))
      },
      dispatch_dnc_notifications: {
        component: "dispatch",
        schema: dispatchDncNotificationConfigSchema
      },
      // Teamsters 631: member-status option IDs to sync (admin read/write,
      // gated by the sitespecific.t631.client component). Stored by option ID
      // so renaming a status does not lose the selection.
      "sitespecific.t631.ms_to_sync": {
        component: "sitespecific.t631.client",
        schema: z3.array(z3.string()).transform((ids) => Array.from(new Set(ids)))
      },
      // Worker ban notification settings (admin read/write)
      worker_ban_notifications: { schema: workerBanNotificationConfigSchema },
      // Auth settings: provisioning modes + SAML role mappings (admin read/write).
      // Role existence is additionally validated by PUT /api/admin/auth-settings.
      auth_settings: { schema: authSettingsSchema },
      [SESSION_IDLE_TIMEOUT_VARIABLE]: { schema: sessionIdleTimeoutSchema },
      // Entity file attachments framework: per-context {file_system, directory,
      // allowed?} map (admin read/write). Validated against the registered
      // contexts (unknown ids / unknown directory tokens are rejected).
      entity_files_config: { schema: entityFilesConfigSchema },
      // Entity notes framework: the areas notes are switched on for (admin
      // read/write). A context's PRESENCE is the setting; unknown ids rejected.
      entity_notes_config: { schema: entityNotesConfigSchema },
      // Worker TOS absence banner HTML (any authenticated user can read,
      // staff can write; gated by the worker.tos component)
      "worker.tos.absent_banner": {
        readTier: "authenticated",
        writeTier: "staff",
        component: "worker.tos",
        schema: z3.string()
      },
      // Fully public — needed by logged-out pages (login screen, header badge)
      system_mode: {
        readTier: "public",
        schema: z3.enum(["dev", "test", "live", "maintenance"]),
        // Refresh the in-memory maintenance flag (and recycle idle pool
        // connections) after a system_mode write commits. Dynamic import to
        // avoid a module cycle with the storage layer.
        onWrite: async () => {
          const { refreshMaintenanceFlag } = await import("./maintenance-mode-WCEQXR45.js");
          await refreshMaintenanceFlag();
        }
      },
      site_name: { readTier: "public", schema: z3.string() },
      site_title: { readTier: "public", schema: z3.string().max(50) },
      site_footer: { readTier: "public", schema: z3.string() },
      login_page_title: { readTier: "public", schema: z3.string() },
      // Defense in depth: sanitize at write time so raw API submissions can't
      // persist unsafe markup; the client also sanitizes before rendering.
      login_page_intro: {
        readTier: "public",
        schema: z3.string().transform((html) => html ? sanitizeHtml(html, "rich-document") : html)
      },
      [TERMINOLOGY_VARIABLE_NAME]: {
        readTier: "public",
        schema: terminologyValueSchema,
        onWrite: async () => {
          invalidateTerminologyCache();
          await loadTerminology();
        }
      },
      // Site policy for personal time zones. Any authenticated user may read it
      // because it is half of the decision every date display makes (the other
      // half is their own zone); admins write it.
      //
      // Turning it OFF genuinely changes what people see rather than just hiding
      // the picker: the resolver ignores a stored personal zone entirely, so a
      // site that declares "everyone works in site time" gets that, instead of
      // leaving previously saved choices quietly in force.
      [TIMEZONE_POLICY_VARIABLE_NAME]: {
        readTier: "authenticated",
        schema: timeZonePolicySchema
      },
      // Selected main-menu plugin id (Site Configuration → Main menu).
      // Any authenticated user may read it; admins write it. The /api/menu
      // resolver falls back to "default" for unset/unknown values.
      site_menu_plugin: { readTier: "authenticated", schema: z3.string() }
    };
    ENV_OVERRIDE_ROW_PREFIX = "ENV_";
  }
});

export {
  getEbaSettings,
  init_eba_config,
  getVariableRegistryEntry,
  checkVariableReadAccess,
  checkVariableWriteAccess,
  validateVariableValue,
  redactVariableForRead,
  runVariableOnWrite,
  init_variable_registry
};
