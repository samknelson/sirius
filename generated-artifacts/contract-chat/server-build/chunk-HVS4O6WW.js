import {
  PluginRegistry,
  init_registry
} from "./chunk-ZCCRDS4B.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/registry.ts
function onTokenPluginRegistered(listener) {
  registrationListeners.push(listener);
}
function registerTokenPlugin(plugin) {
  tokenPluginRegistry.register(plugin);
  registrations++;
  for (const listener of registrationListeners) listener(plugin);
}
function tokenRegistryVersion() {
  return registrations;
}
function bumpTokenRegistryVersion() {
  registrations++;
}
function segmentMatches(plugin, name, inputType) {
  return plugin.metadata.segmentName === name && (plugin.metadata.inputTypes.includes(inputType) || plugin.metadata.inputTypes.includes("*") && inputType !== "root" && inputType !== "value");
}
function preferHandWritten(matches) {
  return matches.find((p) => !p.metadata.generated) ?? matches[0];
}
function findSegmentPlugin(name, inputType) {
  return preferHandWritten(
    tokenPluginRegistry.listEnabledSync().filter((p) => segmentMatches(p, name, inputType))
  );
}
function findRegisteredSegmentPlugin(name, inputType) {
  return preferHandWritten(
    tokenPluginRegistry.list().filter((p) => segmentMatches(p, name, inputType))
  );
}
var tokenPluginRegistry, registrations, registrationListeners;
var init_registry2 = __esm({
  "server/plugins/tokens/registry.ts"() {
    "use strict";
    init_registry();
    tokenPluginRegistry = new PluginRegistry({
      kind: "token",
      getMetadata: (plugin) => plugin.metadata,
      toManifestEntry: (plugin) => plugin.metadata
    });
    registrations = 0;
    registrationListeners = [];
  }
});

export {
  tokenPluginRegistry,
  onTokenPluginRegistered,
  registerTokenPlugin,
  tokenRegistryVersion,
  bumpTokenRegistryVersion,
  findSegmentPlugin,
  findRegisteredSegmentPlugin,
  init_registry2 as init_registry
};
