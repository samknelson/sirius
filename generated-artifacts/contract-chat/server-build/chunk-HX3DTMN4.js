import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/utils/html/escape.ts
function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
var init_escape = __esm({
  "shared/utils/html/escape.ts"() {
    "use strict";
  }
});

export {
  escapeHtml,
  init_escape
};
