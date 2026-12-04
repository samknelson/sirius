import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/lib/json-schema-validator.ts
import Ajv from "ajv";
import addFormats from "ajv-formats";
function compile(schema) {
  const cached = compiledCache.get(schema);
  if (cached) return cached;
  const fn = ajv.compile(schema);
  compiledCache.set(schema, fn);
  return fn;
}
function validateAgainstSchema(schema, payload) {
  const validate = compile(schema);
  const ok = validate(payload);
  if (ok) return { valid: true };
  return {
    valid: false,
    errors: (validate.errors ?? []).map(formatAjvError)
  };
}
function formatAjvError(err) {
  const where = err.instancePath || "/";
  return `${where} ${err.message ?? "is invalid"}`;
}
var ajv, compiledCache;
var init_json_schema_validator = __esm({
  "server/lib/json-schema-validator.ts"() {
    ajv = new Ajv({
      allErrors: true,
      strict: false,
      useDefaults: true,
      removeAdditional: false,
      $data: true
    });
    addFormats(ajv);
    compiledCache = /* @__PURE__ */ new WeakMap();
  }
});

export {
  validateAgainstSchema,
  init_json_schema_validator
};
