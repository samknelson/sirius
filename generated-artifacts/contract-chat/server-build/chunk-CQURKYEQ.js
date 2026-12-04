import {
  PUBLIC_URL_LOCAL_FALLBACK,
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/services/comm/callback-handlers/url-builder.ts
function getPublicBaseUrl() {
  const url = getEnvironmentVariable("PUBLIC_URL");
  if (!url || url === PUBLIC_URL_LOCAL_FALLBACK) return void 0;
  return url;
}
function buildStatusCallbackUrl(commId) {
  const baseUrl = getPublicBaseUrl();
  if (!baseUrl) {
    console.warn(
      "No public URL available for status callback - set PUBLIC_URL (or run on a platform that provides a public domain)"
    );
    return void 0;
  }
  return `${baseUrl}/api/comm/statuscallback/${commId}`;
}
var init_url_builder = __esm({
  "server/services/comm/callback-handlers/url-builder.ts"() {
    "use strict";
    init_env_registry();
  }
});

export {
  getPublicBaseUrl,
  buildStatusCallbackUrl,
  init_url_builder
};
