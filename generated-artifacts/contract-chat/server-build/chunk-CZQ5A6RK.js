import {
  init_component_cache,
  isComponentEnabledSync
} from "./chunk-ENP6X6TC.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/plugins/tokens/contexts.ts
function checkDeclaration(declaration) {
  if (!declaration.access) {
    throw new Error(
      `Token context "${declaration.id}" names no access policy. A context says who may write in it: the shared token-graph route is answering for surfaces gated three different ways and has no gate of its own.`
    );
  }
  if (declaration.rootNames.length === 0) {
    throw new Error(
      `Token context "${declaration.id}" names no roots. A context IS its root list: a surface with nothing to write tokens about has no editor to open.`
    );
  }
  const seen = /* @__PURE__ */ new Set();
  for (const name of declaration.rootNames) {
    if (seen.has(name)) {
      throw new Error(
        `Token context "${declaration.id}" names the root "${name}" twice; the list is what the author sees, top to bottom.`
      );
    }
    seen.add(name);
  }
}
function registerTokenContext(declaration) {
  const existing = declared.get(declaration.id);
  if (existing) {
    throw new Error(
      `Token context "${declaration.id}" is already declared ("${existing.name}"). Two surfaces sharing an id would each believe the other's roots were theirs.`
    );
  }
  checkDeclaration(declaration);
  declared.set(declaration.id, { ...declaration });
}
function registerTokenContextSource(generate) {
  sources.push(generate);
}
function listTokenContexts() {
  const contexts = [...declared.values()];
  const seen = new Set(declared.keys());
  for (const generate of sources) {
    for (const generated of generate()) {
      if (seen.has(generated.id)) continue;
      checkDeclaration(generated);
      seen.add(generated.id);
      contexts.push(generated);
    }
  }
  return contexts;
}
function getTokenContext(id) {
  const own = declared.get(id);
  if (own) return own;
  return listTokenContexts().find((context) => context.id === id);
}
function tokenContextRootNames(id) {
  const context = getTokenContext(id);
  if (!context) {
    throw new Error(
      `Unknown token context "${id}". A surface must declare its context before reading the roots it offers.`
    );
  }
  return [...context.rootNames];
}
function resolveTokenContextGate(id) {
  const context = getTokenContext(id);
  const off = context?.component !== void 0 && !isComponentEnabledSync(context.component);
  if (!context || off) {
    return {
      ok: false,
      status: 404,
      message: `This deployment offers no token context "${id}".`
    };
  }
  if (!context.access) {
    return {
      ok: false,
      status: 403,
      message: `Token context "${id}" states no access policy, so there is nobody it can be answered for.`
    };
  }
  return { ok: true, policyId: context.access };
}
var declared, sources;
var init_contexts = __esm({
  "server/plugins/tokens/contexts.ts"() {
    init_component_cache();
    declared = /* @__PURE__ */ new Map();
    sources = [];
  }
});

export {
  registerTokenContext,
  registerTokenContextSource,
  listTokenContexts,
  getTokenContext,
  tokenContextRootNames,
  resolveTokenContextGate,
  init_contexts
};
