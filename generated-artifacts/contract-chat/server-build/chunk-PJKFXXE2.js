import {
  MEDIUM_NAMES,
  init_delivery_fields
} from "./chunk-YNIAVKDD.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/token-contexts.ts
function tokenContextDetail(declaration) {
  return {
    rootNames: [...declaration.rootNames],
    media: [...declaration.media]
  };
}
function readTokenContext(entry) {
  const detail = entry?.detail;
  if (!entry || !detail) return void 0;
  const { rootNames, media } = detail;
  if (!Array.isArray(rootNames) || rootNames.length === 0) return void 0;
  if (!rootNames.every((name) => typeof name === "string")) {
    return void 0;
  }
  return {
    id: entry.id,
    name: entry.name,
    ...entry.description ? { description: entry.description } : {},
    rootNames: [...rootNames],
    media: (Array.isArray(media) ? media : []).filter(
      (medium) => MEDIUM_NAMES.includes(medium)
    )
  };
}
function findTokenContext(entries, id) {
  return readTokenContext(entries?.find((entry) => entry.id === id));
}
function composeTokenContextId(scope) {
  return `compose-${scope}`;
}
function notifierTokenContextId(pluginId) {
  return `notifier-${pluginId}`;
}
var BULK_MESSAGE_TOKEN_CONTEXT;
var init_token_contexts = __esm({
  "shared/token-contexts.ts"() {
    init_delivery_fields();
    BULK_MESSAGE_TOKEN_CONTEXT = "bulk-message";
  }
});

export {
  tokenContextDetail,
  readTokenContext,
  findTokenContext,
  BULK_MESSAGE_TOKEN_CONTEXT,
  composeTokenContextId,
  notifierTokenContextId,
  init_token_contexts
};
