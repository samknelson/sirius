import {
  init_registry,
  tokenPluginRegistry
} from "./chunk-HVS4O6WW.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/preview-roots.ts
function listTokenPreviewRoots(rootNames = []) {
  const plugins = tokenPluginRegistry.listEnabledSync();
  const roots = [];
  for (const name of rootNames) {
    if (roots.some((r) => r.name === name)) continue;
    const meta = plugins.find(
      (p) => p.metadata.segmentName === name && p.metadata.inputTypes.includes("root") && // A seedless root (system values) has no record behind it.
      !p.metadata.seedless
    )?.metadata;
    if (!meta) continue;
    roots.push({
      name: meta.segmentName,
      kind: meta.outputType,
      label: meta.name,
      recipientRooted: Boolean(meta.recipientRooted)
    });
  }
  return roots;
}
var init_preview_roots = __esm({
  "server/plugins/tokens/preview-roots.ts"() {
    init_registry();
  }
});

export {
  listTokenPreviewRoots,
  init_preview_roots
};
