import {
  init_template_schema,
  stampNotifierTemplateIds
} from "./chunk-ULCNOTWH.js";
import {
  getTokenContextRoot,
  init_context_roots,
  registerTokenContextRoot
} from "./chunk-SJYM5MQC.js";
import {
  init_registry,
  tokenPluginRegistry
} from "./chunk-HVS4O6WW.js";
import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  PluginRegistry
} from "./chunk-ZCCRDS4B.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/event-notifier/registry.ts
function registerEventNotifier(plugin) {
  if (!plugin.tokenTemplates && typeof plugin.getMessage !== "function") {
    throw new Error(
      `Event notifier "${plugin.id}" must declare tokenTemplates or implement getMessage`
    );
  }
  if (plugin.tokenTemplates) {
    registerRecordRoots(plugin);
    if (stampNotifierTemplateIds(plugin.configSchema, plugin.id) === 0) {
      throw new Error(
        `Event notifier "${plugin.id}" declares tokenTemplates but its configSchema has no message-template channel groups; build the block with templatesSchemaBlock().`
      );
    }
  }
  eventNotifierRegistry.register(plugin);
}
function registerRecordRoots(plugin) {
  const roots = plugin.tokenTemplates.roots;
  if (!Array.isArray(roots) || roots.length === 0) {
    throw new Error(
      `Event notifier "${plugin.id}" declares tokenTemplates with no record roots; declare at least one root naming the record its messages are about.`
    );
  }
  const seen = /* @__PURE__ */ new Set();
  for (const root of roots) {
    if (seen.has(root.name)) {
      throw new Error(
        `Event notifier "${plugin.id}" declares the record root "${root.name}" twice.`
      );
    }
    seen.add(root.name);
    if (!getTokenContextRoot(root.name)) {
      const clash = tokenPluginRegistry.list().find(
        (p) => p.metadata.segmentName === root.name && p.metadata.inputTypes.includes("root")
      );
      if (clash) {
        throw new Error(
          `Event notifier "${plugin.id}" declares the record root "${root.name}", which is already the "${clash.metadata.name}" root (${clash.metadata.id}). Pick a name that says what the record is.`
        );
      }
    }
    registerTokenContextRoot({
      name: root.name,
      kind: root.kind,
      label: root.label,
      description: root.description,
      fields: root.fields,
      // A related record seeded alongside the notifier's own belongs to
      // whichever component owns its kind, not to the (often narrower)
      // component gating this notifier — see NotifierRecordRoot.
      requiredComponent: root.requiredComponent ?? plugin.requiredComponent
    });
  }
}
var eventNotifierRegistry;
var init_registry2 = __esm({
  "server/plugins/event-notifier/registry.ts"() {
    init_core();
    init_context_roots();
    init_registry();
    init_template_schema();
    eventNotifierRegistry = new PluginRegistry({
      kind: "event-notifier",
      getMetadata: (p) => ({
        id: p.id,
        name: p.name,
        description: p.description ?? "",
        requiredComponent: p.requiredComponent,
        requiredPolicy: p.requiredPolicy,
        hidden: p.hidden,
        needsReadOnlyDb: p.needsReadOnlyDb
      }),
      toManifestEntry: (p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        order: p.order ?? 100,
        requiredComponent: p.requiredComponent,
        needsReadOnlyDb: p.needsReadOnlyDb
      })
    });
  }
});

export {
  eventNotifierRegistry,
  registerEventNotifier,
  init_registry2 as init_registry
};
