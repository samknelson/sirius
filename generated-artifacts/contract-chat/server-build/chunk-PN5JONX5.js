import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/types.ts
function tokenEntityOf(entity, kind) {
  const e = entity;
  return e && typeof e === "object" && e.kind === kind && e.row ? e : null;
}
async function memo(ctx, key, fn) {
  if (ctx.cache.has(key)) return ctx.cache.get(key);
  const v = await fn();
  ctx.cache.set(key, v);
  return v;
}
var init_types = __esm({
  "server/plugins/tokens/types.ts"() {
    "use strict";
  }
});

export {
  tokenEntityOf,
  memo,
  init_types
};
