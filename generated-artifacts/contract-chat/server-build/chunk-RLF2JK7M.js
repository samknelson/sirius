import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_configuration_revisions,
  readConfigurationSnapshot
} from "./chunk-3S4U5QUF.js";
import {
  init_env_registry,
  setEnvironmentVariableOverrideSource
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/env-overrides.ts
function envOverrideVariableName(name) {
  return `${ENV_OVERRIDE_PREFIX}${name}`;
}
function isEnvOverrideVariableName(rowName) {
  return rowName.startsWith(ENV_OVERRIDE_PREFIX) && rowName.length > ENV_OVERRIDE_PREFIX.length;
}
function invalidateEnvOverrideSnapshot() {
  generation++;
}
async function peekEnvOverride(name) {
  try {
    const row = await storage.variables.getByName(envOverrideVariableName(name));
    return typeof row?.value === "string" && row.value !== "" ? row.value : void 0;
  } catch {
    return void 0;
  }
}
async function refreshEnvOverrides() {
  const current = ++generation;
  const rows = await readConfigurationSnapshot(() => storage.variables.getByNamePrefix(ENV_OVERRIDE_PREFIX));
  const next = /* @__PURE__ */ new Map();
  for (const row of rows) {
    if (!isEnvOverrideVariableName(row.name)) continue;
    if (typeof row.value === "string") {
      next.set(row.name.slice(ENV_OVERRIDE_PREFIX.length), row.value);
    }
  }
  if (current === generation) cache = next;
}
function getEnvOverrideMap() {
  return cache;
}
async function initEnvOverrides() {
  await refreshEnvOverrides();
  setEnvironmentVariableOverrideSource((name) => cache.get(name));
  logger.info("Environment-variable overrides initialized", {
    source: "startup",
    count: cache.size
  });
}
var ENV_OVERRIDE_PREFIX, cache, generation;
var init_env_overrides = __esm({
  "server/services/env-overrides.ts"() {
    init_storage();
    init_logger();
    init_env_registry();
    init_configuration_revisions();
    ENV_OVERRIDE_PREFIX = "ENV_";
    cache = /* @__PURE__ */ new Map();
    generation = 0;
  }
});

export {
  ENV_OVERRIDE_PREFIX,
  envOverrideVariableName,
  isEnvOverrideVariableName,
  invalidateEnvOverrideSnapshot,
  peekEnvOverride,
  refreshEnvOverrides,
  getEnvOverrideMap,
  initEnvOverrides,
  init_env_overrides
};
