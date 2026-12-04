import {
  filterTokenPreviewRecords,
  init_preview_entities
} from "./chunk-SZUHUHJ6.js";
import {
  init_preview_roots,
  listTokenPreviewRoots
} from "./chunk-XOK2DDUB.js";
import {
  init_sample_sets,
  listSampleSetChoicesForKind
} from "./chunk-6V6GCQTT.js";

// server/plugins/tokens/preview-seeds.ts
init_preview_roots();
init_sample_sets();
init_preview_entities();
var PREVIEW_SEED_RECORD_LIMIT = 20;
async function buildPreviewSeeds(ctx, options = {}) {
  const limit = options.limit ?? PREVIEW_SEED_RECORD_LIMIT;
  const supplied = options.recordsByRoot ?? {};
  if (!options.rootNames?.length) {
    throw new Error(
      "buildPreviewSeeds needs the complete list of roots this container states, by root name"
    );
  }
  const notes = options.emptyRecordsNotes ?? {};
  const roots = await Promise.all(
    listTokenPreviewRoots(options.rootNames ?? []).map(
      async (root) => {
        const own = supplied[root.name] ?? [];
        const gated = await filterTokenPreviewRecords(
          root.kind,
          own,
          limit,
          ctx
        );
        const records = gated.ok ? gated.records.map((r) => ({
          id: r.id,
          label: r.label,
          ...r.hint ? { hint: r.hint } : {},
          ...r.occurrenceIds?.length ? { occurrenceIds: r.occurrenceIds } : {}
        })) : [];
        return {
          name: root.name,
          kind: root.kind,
          label: root.label,
          samples: listSampleSetChoicesForKind(root.kind),
          records,
          ...records.length === 0 ? { noRecords: describeNoRecords(gated, notes[root.name]) } : {}
        };
      }
    )
  );
  return { roots };
}
function describeNoRecords(gated, note) {
  if (!gated.ok) {
    return { reason: "not-previewable", detail: gated.message };
  }
  if (gated.considered > 0) return { reason: "unreadable" };
  if (gated.missing > 0) return { reason: "records-gone" };
  return { reason: "none-supplied", ...note ? { note } : {} };
}

export {
  PREVIEW_SEED_RECORD_LIMIT,
  buildPreviewSeeds
};
