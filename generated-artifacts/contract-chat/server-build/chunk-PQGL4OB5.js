import {
  getPluginKind,
  init_kinds,
  listPluginKinds
} from "./chunk-BZPZVCX3.js";
import {
  init_request_context,
  withFrameworkWrite
} from "./chunk-7WLAAWRF.js";
import {
  init_logger,
  logger
} from "./chunk-AVL3XPEQ.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/_core/config-adapter.ts
import { z } from "zod";
function defaultHydrate(envelope) {
  const { config, subsidiary } = envelope;
  const sub = subsidiary ? { ...subsidiary } : {};
  delete sub.id;
  return { ...config, ...sub };
}
function registerPluginConfigAdapter(adapter) {
  if (ADAPTERS.has(adapter.pluginKind)) {
    throw new Error(`Plugin config adapter for '${adapter.pluginKind}' already registered`);
  }
  ADAPTERS.set(adapter.pluginKind, adapter);
}
function getPluginConfigAdapter(pluginKind) {
  return ADAPTERS.get(pluginKind);
}
function listPluginConfigAdapters() {
  return Array.from(ADAPTERS.keys());
}
var baseConfigSchemaShape, baseSearchSchemaShape, ADAPTERS;
var init_config_adapter = __esm({
  "server/plugins/_core/config-adapter.ts"() {
    "use strict";
    baseConfigSchemaShape = {
      pluginId: z.string().min(1),
      name: z.string().nullable().optional(),
      enabled: z.boolean().optional().default(false),
      // Treat a blank/whitespace-only sirius_id as null so it is never used as a
      // DOM element id and multiple unset rows don't collide on the unique index.
      siriusId: z.preprocess(
        (v) => typeof v === "string" && v.trim() === "" ? null : v,
        z.string().trim().min(1).nullable().optional()
      ),
      ordering: z.number().int().optional().default(0),
      data: z.unknown().optional().default({})
    };
    baseSearchSchemaShape = {
      pluginId: z.string().optional(),
      enabled: z.boolean().optional(),
      siriusId: z.string().optional()
    };
    ADAPTERS = /* @__PURE__ */ new Map();
  }
});

// server/plugins/_core/singleton-seeder.ts
async function ensureSingletonPluginConfig(kind, pluginId) {
  const registration = getPluginKind(kind);
  const adapter = getPluginConfigAdapter(kind);
  const plugin = registration?.registry.get(pluginId);
  if (!registration || !adapter?.seedDefault || !plugin || !registration.registry.getMetadata(plugin).singleton) {
    throw new Error(`Not a seedable singleton: ${kind}/${pluginId}`);
  }
  const { storage } = await import("./storage-MCQFE7ZS.js");
  const { runInTransaction, runOutsideTransaction } = await import("./transaction-context-RWGVGO2I.js");
  const { SingletonViolationError } = await import("./plugin-configs-7GPS7MNY.js");
  return runOutsideTransaction(async () => {
    const existing = await storage.pluginConfigs.getByKindAndPlugin(kind, pluginId);
    if (existing.length) return { config: existing[0], created: false };
    const flat = adapter.seedDefault(plugin);
    if (!flat) return null;
    const { base, subsidiary } = adapter.toRows(flat);
    base.siriusId = flat.siriusId ?? null;
    try {
      const config = await withFrameworkWrite(() => runInTransaction(async () => {
        const row = await storage.pluginConfigs.create(base);
        if (subsidiary) await storage.pluginConfigs.upsertSubsidiary(kind, { id: row.id, ...subsidiary });
        return row;
      }));
      return { config, created: true };
    } catch (error) {
      if (!(error instanceof SingletonViolationError)) throw error;
      const winner = await storage.pluginConfigs.getByKindAndPlugin(kind, pluginId);
      if (!winner.length) throw error;
      return { config: winner[0], created: false };
    }
  });
}
async function bootstrapSingletonPluginConfigs() {
  logger.info("Bootstrapping singleton plugin configs", { service: "singleton-seeder" });
  let created = 0, skipped = 0, errors = 0;
  for (const kind of listPluginKinds()) {
    const registration = getPluginKind(kind);
    const adapter = getPluginConfigAdapter(kind);
    if (!registration || !adapter?.seedDefault) continue;
    for (const plugin of registration.registry.list()) {
      const meta = registration.registry.getMetadata(plugin);
      if (!meta.singleton) continue;
      try {
        if ((await ensureSingletonPluginConfig(kind, meta.id))?.created) created++;
        else skipped++;
      } catch (error) {
        errors++;
        logger.error(`Failed to seed singleton plugin config: ${meta.id}`, {
          service: "singleton-seeder",
          kind,
          pluginId: meta.id,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }
  logger.info("Singleton plugin config bootstrap completed", { service: "singleton-seeder", created, skipped, errors });
}
var init_singleton_seeder = __esm({
  "server/plugins/_core/singleton-seeder.ts"() {
    "use strict";
    init_logger();
    init_request_context();
    init_kinds();
    init_config_adapter();
  }
});

export {
  baseConfigSchemaShape,
  baseSearchSchemaShape,
  defaultHydrate,
  registerPluginConfigAdapter,
  getPluginConfigAdapter,
  listPluginConfigAdapters,
  init_config_adapter,
  ensureSingletonPluginConfig,
  bootstrapSingletonPluginConfigs,
  init_singleton_seeder
};
