import {
  init_core
} from "./chunk-DNYWIE5L.js";
import {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  registerPluginConfigAdapter
} from "./chunk-PQGL4OB5.js";
import {
  PluginRegistry
} from "./chunk-ZCCRDS4B.js";
import {
  registerPluginKind
} from "./chunk-BZPZVCX3.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  getRawProcessEnv,
  init_env_registry
} from "./chunk-LZMCWIKB.js";

// server/plugins/client-injection/index.ts
init_logger();
init_core();
import { z } from "zod";

// server/plugins/client-injection/registry.ts
init_core();
init_env_registry();
var clientInjectionRegistry = new PluginRegistry({
  kind: "client-injection",
  getMetadata: (p) => ({
    id: p.id,
    name: p.name,
    description: p.description ?? "",
    requiredComponent: p.requiredComponent,
    requiredPolicy: p.requiredPolicy,
    hidden: p.hidden
  }),
  toManifestEntry: (p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    slot: p.slot,
    kind: p.kind,
    order: p.order ?? 100,
    requiredComponent: p.requiredComponent
  })
});
function registerClientInjection(plugin) {
  clientInjectionRegistry.register(plugin);
}
async function resolveClientInjections(req) {
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const rows = await storage.pluginConfigs.getByKind("client-injection");
  const out = [];
  for (const row of rows) {
    if (!row.enabled) continue;
    const impl = clientInjectionRegistry.get(row.pluginId);
    if (!impl) continue;
    const data = row.data ?? {};
    const slot = data.slot ?? impl.slot;
    const kind = data.kind ?? impl.kind;
    let src = data.src ?? impl.src;
    let code = data.code ?? impl.code;
    let attrs = {
      ...impl.attrs ?? {},
      ...data.attrs ?? {}
    };
    if (impl.resolve) {
      const resolved = await impl.resolve({ req, env: getRawProcessEnv() });
      if (resolved === null || resolved === void 0) continue;
      if (resolved.src !== void 0) src = resolved.src;
      if (resolved.code !== void 0) code = resolved.code;
      if (resolved.attrs !== void 0) attrs = { ...attrs, ...resolved.attrs };
    }
    const needsSrc = kind === "js-src" || kind === "css-href";
    const needsCode = kind === "js-inline" || kind === "css-inline";
    if (needsSrc && !src) continue;
    if (needsCode && !code) continue;
    out.push({
      id: row.siriusId ?? row.id,
      slot,
      kind,
      src,
      code,
      attrs: Object.keys(attrs).length > 0 ? attrs : void 0,
      order: row.ordering ?? impl.order ?? 100
    });
  }
  out.sort((a, b) => a.order - b.order);
  return {
    head: out.filter((e) => e.slot === "head"),
    bodyEnd: out.filter((e) => e.slot === "bodyEnd")
  };
}

// server/plugins/client-injection/plugins/weglot-sdk.ts
var weglotSdkPlugin = {
  id: "weglot-sdk",
  name: "Weglot SDK",
  description: "Loads the Weglot translation SDK from the public CDN.",
  requiredComponent: "internationalization.weglot",
  slot: "head",
  kind: "js-src",
  src: "https://cdn.weglot.com/weglot.min.js",
  order: 10
};
registerClientInjection(weglotSdkPlugin);

// server/plugins/client-injection/plugins/weglot-init.ts
var weglotInitPlugin = {
  id: "weglot-init",
  name: "Weglot Initialization",
  description: "Initializes the Weglot SDK with the configured API key. Skipped when WEGLOT_API_KEY is not set.",
  requiredComponent: "internationalization.weglot",
  slot: "head",
  kind: "js-inline",
  order: 20,
  resolve: ({ env }) => {
    const apiKey = env.WEGLOT_API_KEY;
    if (!apiKey || apiKey.trim() === "") return null;
    const safe = JSON.stringify(apiKey);
    return {
      code: `(function(){function init(){if(window.Weglot&&!window.__weglotInitialized){window.Weglot.initialize({api_key:${safe}});window.__weglotInitialized=true;}}if(window.Weglot){init();}else{document.addEventListener('DOMContentLoaded',init);window.addEventListener('load',init);}})();`
    };
  }
};
registerClientInjection(weglotInitPlugin);

// server/plugins/client-injection/plugins/custom-css-inline.ts
var customCssInlinePlugin = {
  id: "custom-css-inline",
  name: "Custom inline CSS",
  description: "Inject admin-authored inline CSS into the <head> of every page.",
  slot: "head",
  kind: "css-inline",
  order: 200,
  configSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      code: {
        type: "string",
        title: "CSS",
        description: "Inline CSS rules rendered inside a <style> tag."
      }
    }
  },
  uiSchema: {
    code: { "ui:widget": "textarea", "ui:options": { rows: 8 } }
  }
};
registerClientInjection(customCssInlinePlugin);

// server/plugins/client-injection/plugins/custom-css-href.ts
var customCssHrefPlugin = {
  id: "custom-css-href",
  name: "Custom stylesheet",
  description: "Inject an external stylesheet (<link>) into the <head> of every page.",
  slot: "head",
  kind: "css-href",
  order: 201,
  configSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      src: {
        type: "string",
        title: "Stylesheet URL",
        description: "URL of the external stylesheet to load."
      }
    }
  }
};
registerClientInjection(customCssHrefPlugin);

// server/plugins/client-injection/plugins/custom-js-inline.ts
var customJsInlinePlugin = {
  id: "custom-js-inline",
  name: "Custom inline JavaScript",
  description: "Inject admin-authored inline JavaScript into every page.",
  slot: "bodyEnd",
  kind: "js-inline",
  order: 202,
  configSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      slot: {
        type: "string",
        title: "Placement",
        enum: ["head", "bodyEnd"],
        enumNames: ["In <head>", "Before </body>"],
        default: "bodyEnd"
      },
      code: {
        type: "string",
        title: "JavaScript",
        description: "Inline script body rendered inside a <script> tag."
      }
    }
  },
  uiSchema: {
    code: { "ui:widget": "textarea", "ui:options": { rows: 8 } }
  }
};
registerClientInjection(customJsInlinePlugin);

// server/plugins/client-injection/plugins/custom-js-href.ts
var customJsHrefPlugin = {
  id: "custom-js-href",
  name: "Custom script",
  description: "Inject an external script (<script src>) into every page.",
  slot: "bodyEnd",
  kind: "js-src",
  order: 203,
  configSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      slot: {
        type: "string",
        title: "Placement",
        enum: ["head", "bodyEnd"],
        enumNames: ["In <head>", "Before </body>"],
        default: "bodyEnd"
      },
      src: {
        type: "string",
        title: "Script URL",
        description: "URL of the external script to load."
      }
    }
  }
};
registerClientInjection(customJsHrefPlugin);

// server/plugins/client-injection/index.ts
var kindRegistered = false;
function registerClientInjectionKind() {
  if (kindRegistered) return;
  registerPluginKind({
    kind: "client-injection",
    registry: clientInjectionRegistry,
    label: "Client Injections",
    // Editing what scripts/styles render in every visitor's browser is an
    // admin-only capability, so the manifest + generic CRUD routes are gated
    // on the admin policy (mirrors charge / dispatch-eligibility). The public
    // resolved-manifest endpoint below stays auth-only so non-admins still get
    // their injections.
    requiredPolicy: "admin",
    sortEntries: (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    // Resolve the manifest's `enabled` flag and the per-impl settings form
    // schema from the unified `plugin_configs` store. A plugin may have several
    // rows; the canonical one for the manifest flag is the first by
    // (ordering, id) — matching the dashboard kind.
    decorateEntries: async (entries) => {
      const { storage } = await import("./storage-MCQFE7ZS.js");
      const configs = await storage.pluginConfigs.getByKind("client-injection");
      const firstByPlugin = /* @__PURE__ */ new Map();
      for (const c of configs) {
        const cur = firstByPlugin.get(c.pluginId);
        if (!cur || c.ordering < cur.ordering || c.ordering === cur.ordering && c.id < cur.id) {
          firstByPlugin.set(c.pluginId, c);
        }
      }
      return entries.map((entry) => {
        const row = firstByPlugin.get(entry.id);
        const impl = clientInjectionRegistry.get(entry.id);
        return {
          ...entry,
          enabled: row ? row.enabled : false,
          configSchema: impl?.configSchema,
          uiSchema: impl?.uiSchema
        };
      });
    },
    // Validate a unified plugin_configs `data` payload against the impl's own
    // JSON schema (when it declares one). Impls without a schema (e.g. the
    // Weglot init, whose output is fully computed) accept any data.
    validateConfig: async (plugin, config) => {
      if (!plugin.configSchema) return { valid: true };
      const { validateAgainstSchema } = await import("./json-schema-validator-3OCVYHDP.js");
      const result = validateAgainstSchema(plugin.configSchema, config ?? {});
      return { valid: result.valid, errors: result.errors };
    }
  });
  registerPluginConfigAdapter({
    pluginKind: "client-injection",
    configSchema: z.object({ ...baseConfigSchemaShape }),
    searchParamsSchema: z.object({ ...baseSearchSchemaShape }),
    toRows: (input) => ({
      base: {
        pluginKind: "client-injection",
        pluginId: input.pluginId,
        enabled: input.enabled,
        name: input.name,
        ordering: input.ordering,
        data: input.data
      }
    })
  });
  kindRegistered = true;
}
function initializeClientInjectionPluginSystem() {
  registerClientInjectionKind();
  logger.info("Client-injection plugins registered", {
    service: "client-injection-plugins",
    plugins: clientInjectionRegistry.listIds()
  });
}
function registerClientInjectionManifestRoute(app, requireAuth) {
  app.get(
    "/api/plugins/client-injection/resolved",
    requireAuth,
    async (req, res) => {
      try {
        const resolved = await resolveClientInjections(req);
        res.setHeader("Cache-Control", "no-store");
        res.json(resolved);
      } catch (error) {
        logger.error("Failed to resolve client injections", {
          service: "client-injection-plugins",
          error: error instanceof Error ? error.message : String(error)
        });
        res.status(500).json({ message: "Failed to resolve client injections" });
      }
    }
  );
}

export {
  clientInjectionRegistry,
  registerClientInjection,
  initializeClientInjectionPluginSystem,
  registerClientInjectionManifestRoute
};
