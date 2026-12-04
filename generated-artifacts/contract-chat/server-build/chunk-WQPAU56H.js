import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  PluginRegistry
} from "./chunk-ZCCRDS4B.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";

// server/plugins/system/oneoff/registry.ts
init_logger();
init_core();
var oneoffPluginRegistry = new PluginRegistry({
  kind: "oneoff",
  getMetadata: (plugin) => plugin.metadata,
  toManifestEntry: (plugin) => ({
    ...plugin.metadata,
    actions: plugin.actions.map(({ id, label, description, destructive, background }) => ({
      id,
      label,
      description,
      destructive,
      background
    }))
  })
});
function registerOneoffPlugin(plugin) {
  oneoffPluginRegistry.register(plugin);
  logger.info(`Registered oneoff plugin: ${plugin.metadata.id}`, {
    service: "oneoff-registry"
  });
}
function getOneoffPlugin(id) {
  return oneoffPluginRegistry.get(id);
}

export {
  oneoffPluginRegistry,
  registerOneoffPlugin,
  getOneoffPlugin
};
