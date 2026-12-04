import {
  init_registry,
  tokenPluginRegistry
} from "./chunk-HVS4O6WW.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/preview-entities.ts
function collectPreviewEntities() {
  const map = /* @__PURE__ */ new Map();
  for (const plugin of tokenPluginRegistry.list()) {
    const source = plugin.metadata.previewEntity;
    if (!source) continue;
    const kind = plugin.metadata.outputType;
    if (map.has(kind)) {
      throw new Error(
        `Two token plugins declare a preview entity source for kind "${kind}" (${plugin.metadata.id} is the second) \u2014 declare it once, on the plugin that owns the kind.`
      );
    }
    map.set(kind, {
      pluginId: plugin.metadata.id,
      source,
      requiredComponent: source.requiredComponent ?? plugin.metadata.requiredComponent
    });
  }
  return map;
}
function validateTokenPreviewEntities() {
  return collectPreviewEntities().size;
}
function recipientContactIdForEntity(entity) {
  const of = collectPreviewEntities().get(entity.kind)?.source.recipientContactIdOf;
  const id = of?.(entity.row);
  return typeof id === "string" && id ? id : void 0;
}
function listTokenPreviewEntityKinds() {
  return [...collectPreviewEntities().keys()].sort();
}
function describeTokenPreviewEntities() {
  return [...collectPreviewEntities().entries()].map(([kind, entry]) => ({
    kind,
    pluginId: entry.pluginId,
    gate: entry.source.gate,
    requiredComponent: entry.requiredComponent,
    hasLoad: typeof entry.source.load === "function"
  })).sort((a, b) => a.kind.localeCompare(b.kind));
}
function accessChecker(ctx) {
  if (ctx.checkAccess) return ctx.checkAccess;
  return async (policy, entityId) => {
    const { checkAccessInline } = await import("./access-policy-evaluator-TKCTWLRS.js");
    return checkAccessInline(ctx.req, policy, entityId);
  };
}
async function componentAllows(entry) {
  if (!entry.requiredComponent) return true;
  const { isComponentEnabled } = await import("./components-5OVL6EZ5.js");
  return isComponentEnabled(entry.requiredComponent);
}
async function gateAllows(gate, check, subjectId, routeAnswer) {
  if (gate.scope === "route") {
    return routeAnswer ?? check(gate.policy);
  }
  if (!subjectId) {
    return { granted: false, reason: "Record has nothing to authorize against" };
  }
  return check(gate.policy, subjectId);
}
async function filterTokenPreviewRecords(kind, candidates, limit, ctx) {
  const entry = collectPreviewEntities().get(kind);
  if (!entry) {
    return {
      ok: false,
      status: 400,
      message: `Records of kind "${kind}" cannot be used as a preview context`
    };
  }
  if (!await componentAllows(entry)) {
    return { ok: true, records: [], considered: 0, missing: 0 };
  }
  const check = accessChecker(ctx);
  const gate = entry.source.gate;
  if (gate.scope === "route") {
    const answer = await check(gate.policy);
    if (!answer.granted) {
      return { ok: true, records: [], considered: candidates.length, missing: 0 };
    }
  }
  const named = await nameCandidates(entry, candidates, ctx);
  const missing = candidates.length - named.length;
  if (gate.scope === "route") {
    return {
      ok: true,
      records: named.slice(0, limit),
      considered: named.length,
      missing
    };
  }
  const verdicts = await Promise.all(
    named.map(
      (record) => gateAllows(gate, check, record.gateEntityId ?? record.id).then(
        (r) => r.granted
      )
    )
  );
  const records = named.filter((_, i) => verdicts[i]).slice(0, limit);
  return { ok: true, records, considered: named.length, missing };
}
async function nameCandidates(entry, candidates, ctx) {
  const resolved = await Promise.all(
    candidates.map(async (record) => {
      if (record.label !== void 0) {
        return record;
      }
      try {
        const loaded = await entry.source.load(ctx.storage, record.id);
        if (!loaded) return null;
        return {
          ...record,
          label: loaded.label,
          gateEntityId: record.gateEntityId ?? loaded.gateEntityId
        };
      } catch (error) {
        const { logger } = await import("./logger-NU5VDMNX.js");
        logger.warn("Token preview candidate failed to load", {
          service: "token-preview",
          pluginId: entry.pluginId,
          recordId: record.id,
          error: error instanceof Error ? error.message : String(error)
        });
        return null;
      }
    })
  );
  return resolved.filter((r) => r !== null);
}
async function resolveTokenPreviewEntity(kind, id, ctx) {
  const entry = collectPreviewEntities().get(kind);
  if (!entry) {
    return {
      ok: false,
      status: 400,
      message: `Records of kind "${kind}" cannot be used as a preview context`
    };
  }
  if (!await componentAllows(entry)) {
    return {
      ok: false,
      status: 400,
      message: `Records of kind "${kind}" cannot be used as a preview context`
    };
  }
  const check = accessChecker(ctx);
  const gate = entry.source.gate;
  if (gate.scope === "route") {
    const answer = await check(gate.policy);
    if (!answer.granted) {
      return {
        ok: false,
        status: 403,
        message: answer.reason || "You may not preview against that record"
      };
    }
  }
  const loaded = await entry.source.load(ctx.storage, id);
  if (!loaded) {
    return { ok: false, status: 404, message: "Record not found" };
  }
  if (gate.scope === "record") {
    const answer = await gateAllows(
      gate,
      check,
      loaded.gateEntityId ?? id
    );
    if (!answer.granted) {
      return {
        ok: false,
        status: 403,
        message: answer.reason || "You may not preview against that record"
      };
    }
  }
  return { ok: true, entity: loaded.entity, label: loaded.label };
}
async function listPickableTokenPreviewKinds() {
  const out = /* @__PURE__ */ new Set();
  for (const [kind, entry] of collectPreviewEntities()) {
    if (await componentAllows(entry)) out.add(kind);
  }
  return out;
}
var init_preview_entities = __esm({
  "server/plugins/tokens/preview-entities.ts"() {
    init_registry();
  }
});

export {
  validateTokenPreviewEntities,
  recipientContactIdForEntity,
  listTokenPreviewEntityKinds,
  describeTokenPreviewEntities,
  filterTokenPreviewRecords,
  resolveTokenPreviewEntity,
  listPickableTokenPreviewKinds,
  init_preview_entities
};
