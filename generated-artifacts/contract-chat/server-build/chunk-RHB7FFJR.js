import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/utils/content-disposition.ts
function buildContentDisposition(disposition, rawName) {
  let name = rawName.replace(/[\x00-\x1f\x7f]/g, "").trim();
  if (!name) name = "download";
  const asciiFallback = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_").trim() || "download";
  const encoded = encodeRfc5987(name);
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
function encodeRfc5987(value) {
  return encodeURIComponent(value).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}
var init_content_disposition = __esm({
  "server/utils/content-disposition.ts"() {
    "use strict";
  }
});

export {
  buildContentDisposition,
  init_content_disposition
};
