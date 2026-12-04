import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  PluginRegistry,
  isPluginComponentEnabledSync
} from "./chunk-ZCCRDS4B.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/worker-bans/actions.ts
function getBannableActionName(id) {
  return BANNABLE_ACTIONS.find((a) => a.id === id)?.name ?? id;
}
var BANNABLE_ACTIONS;
var init_actions = __esm({
  "server/plugins/worker-bans/actions.ts"() {
    "use strict";
    BANNABLE_ACTIONS = [
      {
        id: "dispatch.accept",
        name: "Accepting dispatch jobs"
      },
      {
        id: "dispatch.eba",
        name: "Being listed as Employed but Available"
      }
    ];
  }
});

// server/plugins/worker-bans/registry.ts
function pluginToMetadata(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    requiredComponent: p.requiredComponent,
    hidden: p.hidden,
    singleton: true
  };
}
function pluginToManifestEntry(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    componentId: p.requiredComponent ?? "",
    componentEnabled: isPluginComponentEnabledSync(p),
    actions: p.actions,
    actionNames: p.actions.map(getBannableActionName),
    argumentSchema: p.argumentSchema,
    unconditional: !p.matches
  };
}
function registerWorkerBanPlugin(plugin) {
  workerBanPluginRegistry.register(plugin);
  logger.info(`Worker-ban plugin registered: ${plugin.id}`, {
    service: "worker-ban-registry"
  });
}
var WorkerBanPluginRegistry, workerBanPluginRegistry;
var init_registry = __esm({
  "server/plugins/worker-bans/registry.ts"() {
    init_logger();
    init_core();
    init_actions();
    WorkerBanPluginRegistry = class extends PluginRegistry {
      constructor() {
        super({
          kind: "worker-ban",
          getMetadata: pluginToMetadata,
          toManifestEntry: pluginToManifestEntry,
          allowOverwrite: true
        });
      }
    };
    workerBanPluginRegistry = new WorkerBanPluginRegistry();
  }
});

export {
  BANNABLE_ACTIONS,
  getBannableActionName,
  init_actions,
  workerBanPluginRegistry,
  registerWorkerBanPlugin,
  init_registry
};
