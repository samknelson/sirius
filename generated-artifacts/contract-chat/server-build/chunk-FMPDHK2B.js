import {
  getEnvironmentVariable,
  init_env_registry
} from "./chunk-LZMCWIKB.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/lib/base-url.ts
function absoluteBaseUrl() {
  return getEnvironmentVariable("PUBLIC_URL");
}
function absoluteUrl(relative) {
  return `${absoluteBaseUrl()}${relative}`;
}
var init_base_url = __esm({
  "server/lib/base-url.ts"() {
    init_env_registry();
  }
});

export {
  absoluteBaseUrl,
  absoluteUrl,
  init_base_url
};
