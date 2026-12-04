import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/utils/timezone.ts
import { z } from "zod";
function parseTimeZonePolicy(value) {
  const parsed = timeZonePolicySchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_TIMEZONE_POLICY;
}
function isValidTimeZone(name) {
  if (typeof name !== "string" || name.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
function getRuntimeTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
var DEFAULT_TIMEZONE_POLICY, TIMEZONE_POLICY_VARIABLE_NAME, timeZonePolicySchema, userTimeZoneInputSchema;
var init_timezone = __esm({
  "shared/utils/timezone.ts"() {
    "use strict";
    DEFAULT_TIMEZONE_POLICY = {
      allowUserTimezones: false
    };
    TIMEZONE_POLICY_VARIABLE_NAME = "timezone_settings";
    timeZonePolicySchema = z.object({
      allowUserTimezones: z.boolean()
    });
    userTimeZoneInputSchema = z.union([z.string(), z.null()]).transform((v) => {
      const trimmed = typeof v === "string" ? v.trim() : "";
      return trimmed === "" ? null : trimmed;
    }).refine((v) => v === null || isValidTimeZone(v), {
      message: "Not a time zone this runtime recognises (expected an IANA name such as America/New_York)"
    });
  }
});

export {
  DEFAULT_TIMEZONE_POLICY,
  TIMEZONE_POLICY_VARIABLE_NAME,
  timeZonePolicySchema,
  parseTimeZonePolicy,
  userTimeZoneInputSchema,
  isValidTimeZone,
  getRuntimeTimeZone,
  init_timezone
};
