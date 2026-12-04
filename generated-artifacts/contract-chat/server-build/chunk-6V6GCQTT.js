import {
  init_tokens,
  normalizeFieldName
} from "./chunk-YZ7A4MSR.js";
import {
  init_registry,
  tokenPluginRegistry
} from "./chunk-HVS4O6WW.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/sample-sets.ts
function collect() {
  const map = /* @__PURE__ */ new Map();
  for (const plugin of tokenPluginRegistry.list()) {
    const sets = plugin.metadata.sampleSets;
    if (!sets || sets.length === 0) continue;
    const kind = plugin.metadata.outputType;
    const existing = map.get(kind);
    if (existing) {
      throw new Error(
        `Two token plugins declare sample sets for kind "${kind}" (${existing.pluginId} and ${plugin.metadata.id}) \u2014 declare them once, on the plugin that owns the kind.`
      );
    }
    map.set(kind, { pluginId: plugin.metadata.id, sets });
  }
  return map;
}
function getSampleSetsForKind(kind) {
  return collect().get(kind)?.sets ?? [];
}
function resolveSampleSet(kind, sampleSetId) {
  const sets = getSampleSetsForKind(kind);
  if (sets.length === 0) return void 0;
  return sampleSetId && sets.find((s) => s.id === sampleSetId) || sets[0];
}
function sampleSetValue(kind, sampleSetId, key) {
  const set = resolveSampleSet(kind, sampleSetId);
  if (!set) return void 0;
  const wanted = normalizeFieldName(key);
  for (const [name, value] of Object.entries(set.values)) {
    if (normalizeFieldName(name) === wanted) return value || void 0;
  }
  return void 0;
}
function listSampleSetChoicesForKind(kind) {
  const sets = getSampleSetsForKind(kind);
  if (sets.length === 0) {
    return [{ id: DEFAULT_SAMPLE_SET_ID, label: "Sample data" }];
  }
  return sets.map((set) => ({ id: set.id, label: set.label }));
}
function validateTokenSampleSets() {
  const map = collect();
  for (const [kind, { pluginId, sets }] of map) {
    const seen = /* @__PURE__ */ new Set();
    for (const set of sets) {
      if (!set.id?.trim() || !set.label?.trim()) {
        throw new Error(
          `${pluginId}: a sample set for kind "${kind}" is missing an id or label.`
        );
      }
      if (seen.has(set.id)) {
        throw new Error(
          `${pluginId}: duplicate sample set id "${set.id}" for kind "${kind}".`
        );
      }
      seen.add(set.id);
    }
  }
  return Array.from(map.keys()).sort();
}
function listSampleSetDeclarations() {
  const plugins = tokenPluginRegistry.list();
  return Array.from(collect(), ([kind, { pluginId, sets }]) => ({
    kind,
    plugin: plugins.find((p) => p.metadata.id === pluginId),
    sets
  }));
}
var DEFAULT_SAMPLE_SET_ID;
var init_sample_sets = __esm({
  "server/plugins/tokens/sample-sets.ts"() {
    init_tokens();
    init_registry();
    DEFAULT_SAMPLE_SET_ID = "sample";
  }
});

export {
  getSampleSetsForKind,
  resolveSampleSet,
  sampleSetValue,
  listSampleSetChoicesForKind,
  DEFAULT_SAMPLE_SET_ID,
  validateTokenSampleSets,
  listSampleSetDeclarations,
  init_sample_sets
};
