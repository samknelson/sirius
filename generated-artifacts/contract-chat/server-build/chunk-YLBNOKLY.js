import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/system-mode.ts
async function getSystemMode(strict = false) {
  try {
    const modeVar = await storage.variables.getByName("system_mode");
    if (modeVar && typeof modeVar.value === "string") {
      const mode = modeVar.value;
      if (VALID_MODES.includes(mode)) {
        return mode;
      }
    }
    if (strict && modeVar) throw new Error("Stored system_mode is not a valid mode");
    return "dev";
  } catch (error) {
    if (strict) throw error;
    console.error("Failed to get system mode, defaulting to 'dev':", error);
    return "dev";
  }
}
function isMaintenanceMode(mode) {
  return mode === "maintenance";
}
var VALID_MODES;
var init_system_mode = __esm({
  "server/services/system-mode.ts"() {
    "use strict";
    init_storage();
    VALID_MODES = ["dev", "test", "live", "maintenance"];
  }
});

export {
  getSystemMode,
  isMaintenanceMode,
  init_system_mode
};
