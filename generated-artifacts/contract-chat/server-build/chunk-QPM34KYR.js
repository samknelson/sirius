import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  PluginRegistry
} from "./chunk-ZCCRDS4B.js";

// server/plugins/web-service/registry.ts
init_core();

// server/plugins/web-service/types.ts
var WEB_SERVICE_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

// server/plugins/web-service/registry.ts
var webServiceRegistry = new PluginRegistry({
  kind: "web-service",
  getMetadata: (p) => ({
    id: p.id,
    name: p.name,
    description: p.description ?? "",
    requiredComponent: p.requiredComponent,
    requiredPolicy: p.requiredPolicy,
    hidden: p.hidden,
    needsReadOnlyDb: p.needsReadOnlyDb,
    // A web service plugin is deliberately NOT a singleton: the point of the
    // kind is that one plugin can back many independently addressable
    // services.
    singleton: false
  }),
  toManifestEntry: (p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    order: p.order ?? 100,
    requiredComponent: p.requiredComponent,
    configSchema: p.configSchema,
    uiSchema: p.uiSchema,
    operations: p.operations.map((op) => ({
      name: op.name,
      methods: op.methods,
      description: op.description,
      requestSchema: op.requestSchema,
      responseSchema: op.responseSchema
    }))
  })
});
var OPERATION_NAME_RE = /^[a-z0-9][a-z0-9_.-]*$/;
function registerWebServicePlugin(plugin) {
  if (!Array.isArray(plugin.operations) || plugin.operations.length === 0) {
    throw new Error(
      `Web service plugin "${plugin.id}" declares no operations; a service with nothing to call is unreachable.`
    );
  }
  const seen = /* @__PURE__ */ new Set();
  for (const op of plugin.operations) {
    if (!OPERATION_NAME_RE.test(op.name)) {
      throw new Error(
        `Web service plugin "${plugin.id}" declares the operation name "${op.name}", which is not a valid URL segment (lowercase letters, digits, "_", "." and "-", starting with a letter or digit).`
      );
    }
    if (seen.has(op.name)) {
      throw new Error(
        `Web service plugin "${plugin.id}" declares the operation "${op.name}" twice.`
      );
    }
    seen.add(op.name);
    if (!Array.isArray(op.methods) || op.methods.length === 0) {
      throw new Error(
        `Web service operation "${plugin.id}.${op.name}" declares no HTTP methods.`
      );
    }
    for (const method of op.methods) {
      if (!WEB_SERVICE_METHODS.includes(method)) {
        throw new Error(
          `Web service operation "${plugin.id}.${op.name}" declares the unsupported method "${method}".`
        );
      }
    }
    if (typeof op.handler !== "function") {
      throw new Error(
        `Web service operation "${plugin.id}.${op.name}" has no handler.`
      );
    }
  }
  webServiceRegistry.register(plugin);
}
function findWebServiceOperation(plugin, name) {
  return plugin.operations.find((op) => op.name === name);
}

export {
  WEB_SERVICE_METHODS,
  webServiceRegistry,
  registerWebServicePlugin,
  findWebServiceOperation
};
