import {
  init_html,
  sanitizeHtml
} from "./chunk-HB67I5JM.js";
import {
  init_delivery_fields,
  isSafeRelativePath
} from "./chunk-YNIAVKDD.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/delivery/shape.ts
function shapeRenderedValue(spec, rendered) {
  let value = rendered;
  if (spec.trim) value = value.trim();
  if (spec.syntax === "html") {
    value = sanitizeHtml(value, "rich-document");
  }
  if (spec.safety === "relative-url") {
    value = isSafeRelativePath(value) ? value : "";
  }
  return value;
}
var init_shape = __esm({
  "server/delivery/shape.ts"() {
    init_html();
    init_delivery_fields();
    init_delivery_fields();
  }
});

export {
  shapeRenderedValue,
  init_shape
};
