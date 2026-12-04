import {
  authoredFieldValue,
  init_delivery_fields
} from "./chunk-YNIAVKDD.js";

// server/modules/template-preview.ts
init_delivery_fields();
function rootRecordId(seeds, name) {
  const id = seeds.find((seed) => seed.name === name)?.entity.row.id;
  return typeof id === "string" ? id : null;
}
async function renderTemplatePreview({
  storage,
  fields: specs,
  templates,
  rootNames = [],
  contactId,
  seeds: seedsIn,
  sampleSetIds,
  sample = true
}) {
  const { listTokenPreviewRoots } = await import("./preview-roots-INPEGPEV.js");
  const availableRoots = listTokenPreviewRoots(rootNames);
  const seeds = [...seedsIn ?? []];
  const seededContact = seeds.find(
    (seed) => seed.entity.kind === "contact"
  )?.entity;
  const { recipientContactIdForEntity } = await import("./preview-entities-FO3JHI5Y.js");
  const addressee = seeds.map((seed) => recipientContactIdForEntity(seed.entity)).find((id) => typeof id === "string");
  const recipientContactId = contactId ?? (typeof seededContact?.row.id === "string" ? seededContact.row.id : void 0) ?? addressee;
  const previewRoots = availableRoots.map((root) => ({
    name: root.name,
    kind: root.kind,
    label: root.label,
    recordId: rootRecordId(seeds, root.name),
    real: seeds.some((seed) => seed.name === root.name) || root.recipientRooted && Boolean(recipientContactId)
  }));
  const useSample = !previewRoots.some((r) => r.real);
  const { renderTokens, createTokenEvalContext } = await import("./tokens-ADNHQDQD.js");
  const { applyFieldEligibility, shapeRenderedValue, tokenCleanerFor } = await import("./shape-JJQ56GIJ.js");
  const cache = /* @__PURE__ */ new Map();
  const fields = {};
  for (const spec of specs) {
    const template = authoredFieldValue(spec, templates[spec.key]);
    if (template === void 0) continue;
    if (spec.tokenized === false) {
      fields[spec.key] = {
        rendered: shapeRenderedValue(spec, template),
        unknownTokens: [],
        missingValues: [],
        emptyValues: []
      };
      continue;
    }
    const ctx = createTokenEvalContext(storage, recipientContactId, {
      sample,
      sampleSetIds,
      cache,
      seeds
    });
    const result = await renderTokens(template, ctx, {
      strictUnknown: true,
      // The destination's own cleaning function, read from the same
      // declaration delivery reads it from.
      clean: tokenCleanerFor(spec) ?? void 0
    });
    fields[spec.key] = {
      rendered: shapeRenderedValue(spec, result.output),
      unknownTokens: result.unknownTokens,
      missingValues: result.missingValues,
      emptyValues: result.emptyValues
    };
  }
  const rendered = {};
  for (const [key, field] of Object.entries(fields)) rendered[key] = field.rendered;
  const inPlay = specs.filter((spec) => spec.key in fields);
  const eligibility = applyFieldEligibility(inPlay, rendered);
  for (const key of Object.keys(fields)) {
    if (!(key in eligibility.values)) delete fields[key];
  }
  return {
    sample: useSample,
    roots: previewRoots,
    contactId: recipientContactId ?? null,
    fields,
    deliverable: eligibility.deliverable
  };
}

export {
  renderTemplatePreview
};
