import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/auth/auth-settings.ts
import { z } from "zod";
async function getAuthSettings(storage) {
  const variable = await storage.variables.getByName(AUTH_SETTINGS_VARIABLE);
  if (!variable) return DEFAULT_AUTH_SETTINGS;
  const parsed = authSettingsSchema.safeParse(variable.value);
  return parsed.success ? parsed.data : DEFAULT_AUTH_SETTINGS;
}
function getProvisioningMode(settings, provider) {
  const mode = settings.provisioning[provider];
  return mode ?? "reject";
}
var AUTH_SETTINGS_VARIABLE, PROVISIONABLE_PROVIDERS, provisioningModeSchema, samlRoleMappingSchema, authSettingsSchema, DEFAULT_AUTH_SETTINGS;
var init_auth_settings = __esm({
  "server/auth/auth-settings.ts"() {
    "use strict";
    AUTH_SETTINGS_VARIABLE = "auth_settings";
    PROVISIONABLE_PROVIDERS = ["saml", "clerk", "replit", "okta", "oauth"];
    provisioningModeSchema = z.enum(["reject", "create"]);
    samlRoleMappingSchema = z.object({
      /** SAML assertion attribute name (e.g. "groups", "department"). */
      attribute: z.string().trim().min(1),
      /** Expected value; null = any non-empty value counts as a match. */
      value: z.string().trim().min(1).nullable().default(null),
      /** Role id to grant while the mapping matches. */
      roleId: z.string().trim().min(1)
    });
    authSettingsSchema = z.object({
      provisioning: z.record(z.enum(PROVISIONABLE_PROVIDERS), provisioningModeSchema).default({}),
      samlRoleMappings: z.array(samlRoleMappingSchema).default([])
    });
    DEFAULT_AUTH_SETTINGS = {
      provisioning: {},
      samlRoleMappings: []
    };
  }
});

export {
  AUTH_SETTINGS_VARIABLE,
  authSettingsSchema,
  getAuthSettings,
  getProvisioningMode,
  init_auth_settings
};
