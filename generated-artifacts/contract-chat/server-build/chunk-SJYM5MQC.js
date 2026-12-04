import {
  bumpTokenRegistryVersion,
  init_registry,
  registerTokenPlugin,
  tokenPluginRegistry
} from "./chunk-HVS4O6WW.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/context-roots.ts
function registerTokenContextRoot(declaration) {
  const existing = declarations.get(declaration.name);
  if (existing) {
    if (existing.kind !== declaration.kind) {
      throw new Error(
        `Token root "${declaration.name}" is already declared for entity kind "${existing.kind}"; it cannot also mean "${declaration.kind}". Two surfaces seeding different kinds must use different root names.`
      );
    }
    if (existing.requiredComponent !== declaration.requiredComponent) {
      throw new Error(
        `Token root "${declaration.name}" is already declared behind component "${existing.requiredComponent ?? "(none)"}"; it cannot also require "${declaration.requiredComponent ?? "(none)"}". Surfaces sharing a root name must gate it the same way, or use different root names.`
      );
    }
    let added = false;
    for (const field of declaration.fields ?? []) {
      if (!existing.fields.includes(field)) {
        existing.fields.push(field);
        added = true;
      }
    }
    if (added) bumpTokenRegistryVersion();
    return;
  }
  const taken = tokenPluginRegistry.list().find(
    (p) => p.metadata.segmentName === declaration.name && p.metadata.inputTypes.includes("root")
  );
  if (taken) {
    throw new Error(
      `Token root "${declaration.name}" is already the "${taken.metadata.name}" root (${taken.metadata.id}); a named record root cannot shadow it. Pick a name that says what the record is.`
    );
  }
  const entry = {
    ...declaration,
    fields: [...declaration.fields ?? []]
  };
  declarations.set(entry.name, entry);
  registerTokenPlugin({
    metadata: {
      id: `${CONTEXT_ROOT_PLUGIN_PREFIX}${entry.name}`,
      name: entry.label,
      description: entry.description ?? `The ${entry.label.toLowerCase()} this message is about`,
      segmentName: entry.name,
      inputTypes: ["root"],
      outputType: entry.kind,
      contextRoot: true,
      // The kind's columns come from its descriptor plugin; this root
      // contributes only the merged extras the surface declared.
      entityFields: entry.fields,
      requiredComponent: entry.requiredComponent
    },
    async resolve(_entity, _args, ctx) {
      return ctx.roots[entry.name] ?? null;
    }
  });
}
function listTokenContextRoots() {
  return Array.from(declarations.values());
}
function getTokenContextRoot(name) {
  return declarations.get(name);
}
var declarations, CONTEXT_ROOT_PLUGIN_PREFIX;
var init_context_roots = __esm({
  "server/plugins/tokens/context-roots.ts"() {
    "use strict";
    init_registry();
    declarations = /* @__PURE__ */ new Map();
    CONTEXT_ROOT_PLUGIN_PREFIX = "token.context_root.";
  }
});

export {
  registerTokenContextRoot,
  listTokenContextRoots,
  getTokenContextRoot,
  init_context_roots
};
