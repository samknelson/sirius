import {
  dispatchStatusEnum,
  init_schema
} from "./chunk-FJFQW5GF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/modules/dispatch/seniority-reset-config.ts
import { z } from "zod";
async function getSeniorityResetSettings(storage) {
  const variable = await storage.variables.getByName(VARIABLE_NAME);
  if (!variable) return DEFAULT_SETTINGS;
  try {
    return dispatchSeniorityResetSettingsSchema.parse(variable.value);
  } catch {
    return DEFAULT_SETTINGS;
  }
}
var VARIABLE_NAME, dispatchStatusSchema, dispatchSeniorityResetSettingsSchema, DEFAULT_SETTINGS;
var init_seniority_reset_config = __esm({
  "server/modules/dispatch/seniority-reset-config.ts"() {
    "use strict";
    init_schema();
    VARIABLE_NAME = "dispatch_seniority_reset_settings";
    dispatchStatusSchema = z.enum(dispatchStatusEnum);
    dispatchSeniorityResetSettingsSchema = z.object({
      triggerStatuses: z.array(dispatchStatusSchema).default(["notified"])
    });
    DEFAULT_SETTINGS = {
      triggerStatuses: ["notified"]
    };
  }
});

// server/modules/worker-ban-config.ts
import { z as z2 } from "zod";
async function getWorkerBanNotificationConfig(storage) {
  const variable = await storage.variables.getByName(VARIABLE_NAME2);
  if (!variable) {
    return DEFAULT_CONFIG;
  }
  try {
    return workerBanNotificationConfigSchema.parse(variable.value);
  } catch {
    return DEFAULT_CONFIG;
  }
}
var VARIABLE_NAME2, workerBanNotificationConfigSchema, DEFAULT_CONFIG;
var init_worker_ban_config = __esm({
  "server/modules/worker-ban-config.ts"() {
    "use strict";
    VARIABLE_NAME2 = "worker_ban_notifications";
    workerBanNotificationConfigSchema = z2.object({
      email: z2.boolean().default(false),
      sms: z2.boolean().default(false),
      inApp: z2.boolean().default(false)
    });
    DEFAULT_CONFIG = {
      email: false,
      sms: false,
      inApp: false
    };
  }
});

export {
  dispatchSeniorityResetSettingsSchema,
  getSeniorityResetSettings,
  init_seniority_reset_config,
  workerBanNotificationConfigSchema,
  getWorkerBanNotificationConfig,
  init_worker_ban_config
};
