import {
  ensureSingletonPluginConfig,
  init_singleton_seeder
} from "./chunk-PQGL4OB5.js";
import {
  PluginRegistry,
  init_gating,
  init_registry,
  isPluginComponentEnabledAsync
} from "./chunk-ZCCRDS4B.js";
import {
  getConfigsForKind,
  getEnabledConfigsForKind,
  init_plugin_config_cache
} from "./chunk-OG3LKGEB.js";
import {
  init_storage,
  storage
} from "./chunk-ENP6X6TC.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/system/flood/types.ts
import { z } from "zod";
function floodConfigSchema(plugin) {
  return {
    type: "object",
    required: ["threshold", "windowSeconds"],
    additionalProperties: false,
    properties: {
      threshold: {
        type: "integer",
        minimum: 1,
        title: "Threshold",
        default: plugin.defaults.threshold,
        description: `Maximum events per window. Code default: ${plugin.defaults.threshold}.`
      },
      windowSeconds: {
        type: "integer",
        minimum: 1,
        title: "Window (seconds)",
        default: plugin.defaults.windowSeconds,
        description: `Counting window in seconds. Code default: ${plugin.defaults.windowSeconds}.`
      }
    }
  };
}
var floodSettingsSchema;
var init_types = __esm({
  "server/plugins/system/flood/types.ts"() {
    "use strict";
    floodSettingsSchema = z.object({
      threshold: z.number().int().positive(),
      windowSeconds: z.number().int().positive()
    });
  }
});

// server/plugins/system/flood/registry.ts
function registerFloodPlugin(plugin) {
  floodSettingsSchema.parse(plugin.defaults);
  floodPluginRegistry.register(plugin);
}
var floodPluginRegistry;
var init_registry2 = __esm({
  "server/plugins/system/flood/registry.ts"() {
    "use strict";
    init_registry();
    init_types();
    floodPluginRegistry = new PluginRegistry({
      kind: "flood",
      getMetadata: (plugin) => plugin,
      toManifestEntry: (plugin) => ({
        id: plugin.id,
        name: plugin.name,
        description: plugin.description,
        singleton: plugin.singleton,
        requiredComponent: plugin.requiredComponent,
        defaults: plugin.defaults,
        configSchema: plugin.configSchema?.() ?? floodConfigSchema(plugin),
        uiSchema: plugin.uiSchema?.()
      })
    });
  }
});

// server/flood/service.ts
async function resolveConfig(plugin, config) {
  if (!await isPluginComponentEnabledAsync(plugin)) return { enabled: false, reason: "component-disabled" };
  if (!config.enabled) return { enabled: false, reason: "disabled" };
  return { enabled: true, plugin, config, ...floodSettingsSchema.parse(config.data) };
}
async function resolveSingleton(eventName) {
  const plugin = floodPluginRegistry.get(eventName);
  if (!plugin) throw new Error(`Unknown flood event: ${eventName}`);
  if (!plugin.singleton) throw new Error(`Flood plugin "${eventName}" requires a configuration instance`);
  if (!await isPluginComponentEnabledAsync(plugin)) return { enabled: false, reason: "component-disabled" };
  const configs = await getConfigsForKind("flood");
  const config = configs.find((row) => row.config.pluginId === eventName)?.config ?? (await ensureSingletonPluginConfig("flood", eventName))?.config;
  if (!config) throw new Error(`No configuration or default for flood event: ${eventName}`);
  return resolveConfig(plugin, config);
}
async function checkResolved(event, context) {
  if (!event.enabled) return { allowed: true, skipped: true, reason: event.reason };
  const identifier = event.plugin.getIdentifier(context, event.config.data);
  const count = await storage.flood.countEventsInWindow(
    event.config.id,
    identifier,
    new Date(Date.now() - event.windowSeconds * 1e3)
  );
  return {
    allowed: count < event.threshold,
    count,
    threshold: event.threshold,
    windowSeconds: event.windowSeconds,
    identifier,
    pluginConfigurationId: event.config.id
  };
}
async function recordResolved(event, identifier) {
  await storage.flood.recordFloodEvent(
    event.config.id,
    event.plugin.id,
    identifier,
    new Date(Date.now() + event.windowSeconds * 1e3)
  );
}
function refuse(eventName, result) {
  if (!result.allowed) throw new FloodError(
    eventName,
    result.count,
    result.threshold,
    result.windowSeconds,
    result.pluginConfigurationId
  );
}
async function checkFlood(eventName, context) {
  return checkResolved(await resolveSingleton(eventName), context);
}
async function recordFloodEvent(eventName, context) {
  const event = await resolveSingleton(eventName);
  if (event.enabled) await recordResolved(event, event.plugin.getIdentifier(context, event.config.data));
}
async function enforceFloodLimit(eventName, context) {
  const event = await resolveSingleton(eventName);
  const result = await checkResolved(event, context);
  if (result.skipped) return;
  if (!result.allowed) {
    logger.warn("Flood limit exceeded", {
      service: "flood-service",
      event: eventName,
      identifier: result.identifier,
      count: result.count,
      threshold: result.threshold
    });
    refuse(eventName, result);
  }
  if (event.enabled) await recordResolved(event, result.identifier);
}
async function enforceConfiguredFloodLimits(context) {
  const { runOutsideTransaction } = await import("./transaction-context-RWGVGO2I.js");
  await runOutsideTransaction(async () => {
    const configs = await getEnabledConfigsForKind("flood");
    const permitted = [];
    for (const { config } of configs) {
      const plugin = floodPluginRegistry.get(config.pluginId);
      if (!plugin?.matches || plugin.singleton || !config.enabled || !await isPluginComponentEnabledAsync(plugin) || !plugin.matches(config.data, context)) continue;
      const event = await resolveConfig(plugin, config);
      if (!event.enabled) continue;
      const result = await checkResolved(event, context);
      refuse(plugin.id, result);
      if (!result.skipped) permitted.push({ event, identifier: result.identifier });
    }
    for (const { event, identifier } of permitted) await recordResolved(event, identifier);
  });
}
async function resolveFloodIdentifierNames(events) {
  const results = /* @__PURE__ */ new Map();
  let configs;
  try {
    configs = await getConfigsForKind("flood");
  } catch {
    return results;
  }
  for (const row of events) {
    const key = `${row.pluginConfigurationId}:${row.identifier}`;
    if (results.has(key)) continue;
    const plugin = floodPluginRegistry.get(row.event);
    const config = configs.find((c) => c.config.id === row.pluginConfigurationId)?.config;
    if (!plugin?.resolveIdentifierName || !config?.enabled) continue;
    try {
      if (!await isPluginComponentEnabledAsync(plugin)) continue;
      const label = await plugin.resolveIdentifierName(row.identifier);
      if (label) results.set(key, label);
    } catch {
    }
  }
  return results;
}
var FloodError;
var init_service = __esm({
  "server/flood/service.ts"() {
    init_registry2();
    init_types();
    init_gating();
    init_plugin_config_cache();
    init_singleton_seeder();
    init_storage();
    init_logger();
    FloodError = class extends Error {
      constructor(eventName, count, threshold, windowSeconds, pluginConfigurationId) {
        super(`Flood limit exceeded for ${eventName}: ${count}/${threshold} events in ${windowSeconds} seconds`);
        this.eventName = eventName;
        this.count = count;
        this.threshold = threshold;
        this.windowSeconds = windowSeconds;
        this.pluginConfigurationId = pluginConfigurationId;
        this.name = "FloodError";
      }
    };
  }
});

export {
  floodSettingsSchema,
  floodConfigSchema,
  init_types,
  floodPluginRegistry,
  registerFloodPlugin,
  init_registry2 as init_registry,
  FloodError,
  checkFlood,
  recordFloodEvent,
  enforceFloodLimit,
  enforceConfiguredFloodLimits,
  resolveFloodIdentifierNames,
  init_service
};
