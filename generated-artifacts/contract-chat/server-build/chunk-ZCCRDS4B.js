import {
  checkAccessInline,
  init_access_policy_evaluator
} from "./chunk-AEREPK3C.js";
import {
  init_component_cache,
  isComponentEnabledSync
} from "./chunk-ENP6X6TC.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/_core/gating.ts
async function isComponentEnabled(componentId) {
  const { isComponentEnabled: check } = await import("./components-5OVL6EZ5.js");
  return check(componentId);
}
function isPluginComponentEnabledSync(meta) {
  if (!meta.requiredComponent) return true;
  return isComponentEnabledSync(meta.requiredComponent);
}
async function isPluginComponentEnabledAsync(meta) {
  if (!meta.requiredComponent) return true;
  return isComponentEnabled(meta.requiredComponent);
}
async function isPluginVisibleToUser(meta, req) {
  if (meta.requiredPolicy) {
    const result = await checkAccessInline(req, meta.requiredPolicy);
    if (!result.granted) {
      return { ok: false, status: 403, message: result.reason || "Access denied" };
    }
  }
  return { ok: true };
}
async function enforcePluginGating(meta, req) {
  if (meta.requiredComponent) {
    const enabled = await isComponentEnabled(meta.requiredComponent);
    if (!enabled) {
      return {
        ok: false,
        status: 403,
        message: `Component '${meta.requiredComponent}' not enabled`
      };
    }
  }
  return isPluginVisibleToUser(meta, req);
}
async function enforceKindGating(opts, req) {
  if (opts.requiredComponent) {
    const enabled = await isComponentEnabled(opts.requiredComponent);
    if (!enabled) {
      return {
        ok: false,
        status: 403,
        message: `Component '${opts.requiredComponent}' not enabled`
      };
    }
  }
  return isPluginVisibleToUser({ id: "", name: "", description: "", requiredPolicy: opts.requiredPolicy }, req);
}
var init_gating = __esm({
  "server/plugins/_core/gating.ts"() {
    "use strict";
    init_component_cache();
    init_access_policy_evaluator();
  }
});

// server/plugins/_core/registry.ts
var PluginRegistry;
var init_registry = __esm({
  "server/plugins/_core/registry.ts"() {
    "use strict";
    init_logger();
    init_gating();
    PluginRegistry = class {
      constructor(options) {
        this.options = options;
        this.plugins = /* @__PURE__ */ new Map();
      }
      register(plugin) {
        const meta = this.options.getMetadata(plugin);
        const existing = this.plugins.get(meta.id);
        if (existing) {
          if (this.options.allowOverwrite) {
            logger.warn(
              `Plugin '${meta.id}' (kind=${this.options.kind}) already registered, overwriting`,
              { service: "plugin-registry" }
            );
          } else {
            throw new Error(
              `Plugin '${meta.id}' (kind=${this.options.kind}) is already registered`
            );
          }
        }
        this.plugins.set(meta.id, plugin);
      }
      get(id) {
        return this.plugins.get(id);
      }
      has(id) {
        return this.plugins.has(id);
      }
      list() {
        return Array.from(this.plugins.values());
      }
      listIds() {
        return Array.from(this.plugins.keys());
      }
      getMetadata(plugin) {
        return this.options.getMetadata(plugin);
      }
      /**
       * Synchronously filter plugins whose required component is enabled.
       * Relies on the component cache being warm.
       */
      listEnabledSync() {
        return this.list().filter((p) => isPluginComponentEnabledSync(this.options.getMetadata(p)));
      }
      /**
       * Async variant. Useful where the component cache may not yet be warm.
       */
      async listEnabledAsync() {
        const out = [];
        for (const p of this.list()) {
          if (await isPluginComponentEnabledAsync(this.options.getMetadata(p))) {
            out.push(p);
          }
        }
        return out;
      }
      /**
       * Returns plugins that pass BOTH component gating AND the per-user
       * access policy filter. Used by the unified manifest endpoint.
       */
      async listVisibleTo(req) {
        const enabled = await this.listEnabledAsync();
        const visible = [];
        for (const p of enabled) {
          const result = await isPluginVisibleToUser(this.options.getMetadata(p), req);
          if (result.ok) visible.push(p);
        }
        return visible;
      }
      /**
       * Build the manifest entry for a single plugin via the kind-supplied
       * formatter.
       */
      toManifestEntry(plugin) {
        return this.options.toManifestEntry(plugin);
      }
      isEnabledSync(id) {
        const p = this.get(id);
        if (!p) return false;
        return isPluginComponentEnabledSync(this.options.getMetadata(p));
      }
      async isEnabledAsync(id) {
        const p = this.get(id);
        if (!p) return false;
        return isPluginComponentEnabledAsync(this.options.getMetadata(p));
      }
    };
  }
});

export {
  isPluginComponentEnabledSync,
  isPluginComponentEnabledAsync,
  isPluginVisibleToUser,
  enforcePluginGating,
  enforceKindGating,
  init_gating,
  PluginRegistry,
  init_registry
};
