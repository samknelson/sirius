import {
  getRuntimeTimeZone,
  init_timezone,
  isValidTimeZone
} from "./chunk-J777U6HF.js";
import {
  getEnvironmentVariable,
  init_env_registry,
  isEnvironmentVariableSetInProcess,
  setEnvironmentVariable
} from "./chunk-LZMCWIKB.js";

// server/config/system-timezone.ts
init_env_registry();
init_timezone();
function getSystemTimeZone() {
  return getRuntimeTimeZone();
}
function applySystemTimeZone(fallback) {
  const fromEnvironment = isEnvironmentVariableSetInProcess("TZ") ? getEnvironmentVariable("TZ")?.trim() || void 0 : void 0;
  const fromStore = fromEnvironment ? void 0 : getEnvironmentVariable("TZ")?.trim() || fallback?.()?.trim() || void 0;
  const configured = fromEnvironment ?? fromStore;
  if (!configured) {
    return { zone: getRuntimeTimeZone(), configured: false, changed: false };
  }
  if (!isValidTimeZone(configured)) {
    throw new Error(
      `TZ is set to "${configured}", which is not a time zone this runtime recognises. Use an IANA name such as "America/New_York" or "UTC". Refusing to start: an unrecognised zone is silently ignored by the runtime, which would leave the site running in UTC while appearing to be configured otherwise.`
    );
  }
  const before = getRuntimeTimeZone();
  setEnvironmentVariable("TZ", configured, fromEnvironment ? "environment" : "override");
  const after = getRuntimeTimeZone();
  return { zone: after, configured: true, changed: after !== before };
}

export {
  getSystemTimeZone,
  applySystemTimeZone
};
