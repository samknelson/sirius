import {
  eventBus,
  init_event_bus,
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  init_configuration_revisions,
  readConfigurationSnapshot
} from "./chunk-3S4U5QUF.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/_core/plugin-config-cache.ts
async function build(kind, enabledOnly) {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const envelopes = await readConfigurationSnapshot(() => storage.pluginConfigs.search(kind, enabledOnly ? { enabled: true } : {}));
  logger.info("Plugin-config cache rebuilt", {
    service: SERVICE,
    kind,
    configs: envelopes.length
  });
  return envelopes;
}
async function getEnabledConfigsForKind(kind) {
  return readConfigs(kind, true);
}
async function getConfigsForKind(kind) {
  return readConfigs(kind, false);
}
async function readConfigs(kind, enabledOnly) {
  const key = enabledOnly ? kind : `${kind}\0all`;
  const cached = cache.get(key);
  if (cached) return cached;
  const inFlight = loading.get(key);
  if (inFlight) return inFlight;
  const gen = generation.get(kind) ?? 0;
  generation.set(kind, gen);
  const promise = build(kind, enabledOnly).then((built) => {
    if ((generation.get(kind) ?? 0) === gen) cache.set(key, built);
    if (loading.get(key) === promise) loading.delete(key);
    if ((generation.get(kind) ?? 0) !== gen) return readConfigs(kind, enabledOnly);
    return built;
  }).catch((error) => {
    if (loading.get(key) === promise) loading.delete(key);
    throw error;
  });
  loading.set(key, promise);
  return promise;
}
function invalidatePluginConfigCache(kind) {
  cache.delete(kind);
  loading.delete(kind);
  cache.delete(`${kind}\0all`);
  loading.delete(`${kind}\0all`);
  generation.set(kind, (generation.get(kind) ?? 0) + 1);
}
function invalidateAllPluginConfigCaches() {
  for (const kind of generation.keys()) {
    invalidatePluginConfigCache(kind);
  }
}
function initializePluginConfigCache() {
  if (initialized) return;
  eventBus.on({
    name: "plugin-config-cache:invalidate",
    description: "Invalidate the shared plugin-config cache slice for the saved kind.",
    event: "plugin.config.saved" /* PLUGIN_CONFIG_SAVED */,
    handler: async (payload) => {
      invalidatePluginConfigCache(payload.kind);
    }
  });
  initialized = true;
  logger.info("Plugin-config cache initialized", { service: SERVICE });
}
var SERVICE, cache, loading, generation, initialized;
var init_plugin_config_cache = __esm({
  "server/plugins/_core/plugin-config-cache.ts"() {
    init_event_bus();
    init_logger();
    init_configuration_revisions();
    SERVICE = "plugin-config-cache";
    cache = /* @__PURE__ */ new Map();
    loading = /* @__PURE__ */ new Map();
    generation = /* @__PURE__ */ new Map();
    initialized = false;
  }
});

export {
  getEnabledConfigsForKind,
  getConfigsForKind,
  invalidatePluginConfigCache,
  invalidateAllPluginConfigCaches,
  initializePluginConfigCache,
  init_plugin_config_cache
};
