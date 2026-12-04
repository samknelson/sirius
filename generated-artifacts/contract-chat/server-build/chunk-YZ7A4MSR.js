import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/tokens/index.ts
function parseTokenChain(expr) {
  const s = expr.trim();
  if (!s) return { ok: false, error: "empty token" };
  const segments = [];
  let i = 0;
  const nameRe = /[a-zA-Z_][a-zA-Z0-9_]*/y;
  while (i < s.length) {
    nameRe.lastIndex = i;
    const nm = nameRe.exec(s);
    if (!nm) return { ok: false, error: `expected segment name at position ${i}` };
    const name = nm[0];
    i = nameRe.lastIndex;
    const args = {};
    if (s[i] === "(") {
      i++;
      while (s[i] !== ")") {
        while (s[i] === " " || s[i] === ",") i++;
        if (s[i] === ")") break;
        nameRe.lastIndex = i;
        const an = nameRe.exec(s);
        if (!an) return { ok: false, error: `expected argument name in ${name}(...)` };
        const argName = an[0];
        i = nameRe.lastIndex;
        while (s[i] === " ") i++;
        if (s[i] !== "=") return { ok: false, error: `expected '=' after ${name}(${argName}` };
        i++;
        while (s[i] === " ") i++;
        if (s[i] !== '"') return { ok: false, error: `argument ${argName} must be a quoted string` };
        i++;
        let value = "";
        while (i < s.length && s[i] !== '"') {
          if (s[i] === "\\" && i + 1 < s.length) {
            value += s[i + 1];
            i += 2;
          } else {
            value += s[i];
            i++;
          }
        }
        if (s[i] !== '"') return { ok: false, error: `unterminated string in ${name}(${argName}=...)` };
        i++;
        args[argName] = value;
        while (s[i] === " ") i++;
        if (s[i] !== "," && s[i] !== ")") {
          return { ok: false, error: `expected ',' or ')' in ${name}(...)` };
        }
      }
      i++;
    }
    segments.push({ name, args });
    if (i >= s.length) break;
    if (s[i] !== ".") return { ok: false, error: `unexpected '${s[i]}' at position ${i}` };
    i++;
    if (i >= s.length) return { ok: false, error: "trailing '.'" };
  }
  if (segments.length === 0) return { ok: false, error: "empty token" };
  if (segments.length > MAX_CHAIN_DEPTH) {
    return { ok: false, error: `chain exceeds max depth of ${MAX_CHAIN_DEPTH}` };
  }
  return { ok: true, segments };
}
function extractTokenExpressions(template) {
  if (!template) return [];
  const found = /* @__PURE__ */ new Set();
  for (const m of template.matchAll(TOKEN_PATTERN)) {
    found.add(m[1]);
  }
  return Array.from(found);
}
function normalizeFieldName(name) {
  return name.replace(/_/g, "").toLowerCase();
}
function validateChain(segments, specs, fields) {
  let currentType = "root";
  for (const seg of segments) {
    const spec = specs.find(
      (sp) => sp.name === seg.name && (sp.inputTypes.includes(currentType) || sp.inputTypes.includes("*") && currentType !== "root" && currentType !== "value")
    );
    if (!spec) {
      const anyName = specs.some((sp) => sp.name === seg.name);
      return {
        ok: false,
        error: anyName ? `'${seg.name}' cannot follow a ${currentType === "root" ? "chain start" : `'${currentType}'`} segment` : `unknown segment '${seg.name}'`
      };
    }
    const argSpecs = spec.args || {};
    for (const key of Object.keys(seg.args)) {
      if (!argSpecs[key]) {
        return { ok: false, error: `unknown argument '${key}' on '${seg.name}'` };
      }
    }
    for (const [key, as] of Object.entries(argSpecs)) {
      if (as.required && seg.args[key] === void 0 && as.default === void 0) {
        return { ok: false, error: `missing required argument '${key}' on '${seg.name}'` };
      }
      const supplied = seg.args[key];
      if (supplied !== void 0 && as.choices) {
        if (!as.choices.some((c) => c.value === supplied)) {
          return {
            ok: false,
            error: `'${supplied}' is not a valid ${key} on '${seg.name}' (expected one of: ${as.choices.map((c) => c.value).join(", ")})`
          };
        }
      }
    }
    if (seg.name === "field" && seg.args.name !== void 0 && fields) {
      const catalog = fields[currentType];
      if (catalog && !catalog.open) {
        const wanted = normalizeFieldName(seg.args.name);
        if (!catalog.names.some((n) => normalizeFieldName(n) === wanted)) {
          return {
            ok: false,
            error: `'${seg.args.name}' is not a field of ${currentType}`
          };
        }
      }
    }
    currentType = spec.outputType;
  }
  if (currentType !== "value") {
    let defaultLeaf;
    for (const sp of specs) {
      if (sp.defaultLeaf && sp.outputType === currentType) {
        defaultLeaf = sp.defaultLeaf;
        break;
      }
    }
    if (defaultLeaf !== void 0) {
      if (fields) {
        const catalog = fields[currentType];
        if (catalog && !catalog.open) {
          const wanted = normalizeFieldName(defaultLeaf);
          if (!catalog.names.some((n) => normalizeFieldName(n) === wanted)) {
            return {
              ok: false,
              error: `default field '${defaultLeaf}' is not a field of ${currentType}`
            };
          }
        }
      }
      return { ok: true, outputType: "value" };
    }
    return {
      ok: false,
      error: `chain ends in '${currentType}' \u2014 add a segment that produces a value`
    };
  }
  return { ok: true, outputType: currentType };
}
function analyzeTemplateTokens(template, specs, fields) {
  const valid = [];
  const invalid = [];
  for (const expr of extractTokenExpressions(template)) {
    const parsed = parseTokenChain(expr);
    if (!parsed.ok) {
      invalid.push({ expr, error: parsed.error });
      continue;
    }
    const v = validateChain(parsed.segments, specs, fields);
    if (!v.ok) {
      invalid.push({ expr, error: v.error });
      continue;
    }
    valid.push(expr);
  }
  return { valid, invalid };
}
var MAX_CHAIN_DEPTH, TOKEN_PATTERN;
var init_tokens = __esm({
  "shared/tokens/index.ts"() {
    MAX_CHAIN_DEPTH = 6;
    TOKEN_PATTERN = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*(?:\((?:[^()"]|"(?:[^"\\]|\\.)*")*\))?(?:\.[a-zA-Z_][a-zA-Z0-9_]*(?:\((?:[^()"]|"(?:[^"\\]|\\.)*")*\))?)*)\s*\}\}/g;
  }
});

export {
  MAX_CHAIN_DEPTH,
  TOKEN_PATTERN,
  parseTokenChain,
  extractTokenExpressions,
  normalizeFieldName,
  validateChain,
  analyzeTemplateTokens,
  init_tokens
};
