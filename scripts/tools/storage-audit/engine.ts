/**
 * Source-only storage consumer analysis. Application modules are NEVER loaded.
 * A deliberately bounded abstract value is a map of property paths to concrete
 * implementation IDs. TypeScript supplies lexical symbols, not a full typecheck.
 */
import ts from "typescript";
import { readFileSync } from "node:fs";
import { resolve, dirname, relative } from "node:path";
import { CORE_COMPONENT_PATHS } from "../component-audit-ownership";

export type Location = { file: string; line: number; column: number };
export type Evidence = Location & { kind: string; context: string; text: string };
export type Method = {
  id: string; name: string; owner: string; implementation: Location;
  canonicalIdentity: string | null;
  contracts: Location[]; aliases: string[]; exposure: string;
  callers: Evidence[]; uncertainties: Evidence[]; classification: string;
  confidence: string;
};
type Value = Map<string, Set<string>>;
const empty = (): Value => new Map();
function merge(...values: Value[]): Value {
  const out = empty();
  for (const value of values) for (const [key, ids] of value) {
    const set = out.get(key) ?? new Set<string>();
    for (const id of ids) set.add(id);
    out.set(key, set);
  }
  return out;
}
function child(value: Value, name: string): Value {
  const out = empty();
  for (const [path, ids] of value) {
    if (path === name) out.set("", ids);
    else if (path.startsWith(name + ".")) out.set(path.slice(name.length + 1), ids);
  }
  return out;
}
function prefix(value: Value, name: string): Value {
  return new Map([...value].map(([path, ids]) => [name + (path ? "." + path : ""), ids]));
}
function overlay(base: Value, patch: Value): Value {
  const keys = new Set([...patch.keys()].map(k => k.split(".")[0]));
  return merge(new Map([...base].filter(([k]) => !keys.has(k.split(".")[0]))), patch);
}
function unwrap(n: ts.Node): ts.Node {
  while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) ||
    ts.isTypeAssertionExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n)) n = n.expression;
  return n;
}
export function isStorageFile(file: string): boolean {
  return /^(?:server\/storage\/|components\/[^/]+\/server\/storage(?:\/|\.))/.test(file) &&
    !/\/(?:middleware|utils)\//.test(file);
}
export function context(file: string): string {
  if (/(?:^|\/)(?:tests?|__tests__|fixtures)\//.test(file) || /\.(?:test|spec)\./.test(file)) return "test";
  if (/(?:^|\/)(?:scripts|oneoffs?|migrations?)\//.test(file)) return "tool/oneoff/migration";
  if (isStorageFile(file)) return "internal-storage";
  return "production";
}

export function analyze(root: string, files: string[], contents?: Map<string, string>) {
  const options: ts.CompilerOptions = {
    lib: ["lib.es2023.d.ts"], types: [], noResolve: false, allowJs: true, checkJs: false,
    target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.Preserve,
    strictNullChecks: true, skipLibCheck: true,
  };
  const sources = new Map(files.map(file => {
    const path = resolve(root, file);
    return [path, ts.createSourceFile(path, contents?.get(file) ?? readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest, true, /\.[cm]?jsx$/.test(file) || file.endsWith(".tsx") ? ts.ScriptKind.TSX :
        /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS)] as const;
  }));
  const host = ts.createCompilerHost(options);
  const originalGetSourceFile = host.getSourceFile;
  const originalReadFile = host.readFile;
  const originalFileExists = host.fileExists;
  const libDirectory = dirname(ts.getDefaultLibFilePath(options));
  host.getSourceFile = (path, version, onError) => sources.get(resolve(path)) ??
    (dirname(resolve(path)) === libDirectory ? originalGetSourceFile(path, version, onError) : undefined);
  host.fileExists = path => sources.has(resolve(path)) ||
    dirname(resolve(path)) === libDirectory && originalFileExists(path);
  host.readFile = path => sources.get(resolve(path))?.text ??
    (dirname(resolve(path)) === libDirectory ? originalReadFile(path) : undefined);
  const missingImports = new Set<string>();
  host.resolveModuleNames = (names, containing) => names.map(name => {
    let base: string | undefined;
    if (name.startsWith(".")) base = resolve(dirname(containing), name);
    else if (name.startsWith("@shared/")) base = resolve(root, "shared", name.slice(8));
    else if (name.startsWith("@/")) base = resolve(root, "client/src", name.slice(2));
    if (!base) return undefined; // external dependencies intentionally opaque
    const bare = base.replace(/\.[cm]?jsx?$/, "");
    const path = [base, bare + ".ts", bare + ".tsx", bare + ".mts", bare + ".cts",
      bare + ".js", bare + ".mjs", bare + "/index.ts", bare + "/index.tsx", bare + "/index.js"]
      .find(p => sources.has(p));
    if (!path) { missingImports.add(`${relative(root, containing)} -> ${name}`); return undefined; }
    return { resolvedFileName: path };
  });
  const program = ts.createProgram([...sources.keys()], options, host);
  const checker = program.getTypeChecker();
  const fileOf = (n: ts.Node) => relative(root, n.getSourceFile().fileName).replaceAll("\\", "/");
  const loc = (n: ts.Node): Location => {
    const p = n.getSourceFile().getLineAndCharacterOfPosition(n.getStart());
    return { file: fileOf(n), line: p.line + 1, column: p.character + 1 };
  };
  const symbol = (n: ts.Node): ts.Symbol | undefined => {
    let s = checker.getSymbolAtLocation(n);
    if (s && (s.flags & ts.SymbolFlags.Alias)) s = checker.getAliasedSymbol(s);
    return s;
  };
  const nodes: ts.Node[] = [];
  const visit = (n: ts.Node) => { nodes.push(n); ts.forEachChild(n, visit); };
  for (const s of sources.values()) visit(s);
  const errors = program.getSyntacticDiagnostics().map(d => ({
    file: d.file ? relative(root, d.file.fileName) : "", message: ts.flattenDiagnosticMessageText(d.messageText, "\n"),
    start: d.start,
  }));
  const methods = new Map<string, Method>();
  const implementations = new Map<ts.Node, string>();
  const symbols = new Map<ts.Symbol, Value>();
  const typeMethods = new Map<ts.Symbol, Set<string>>();
  // Instantiated generic members have fresh symbols but share declarations.
  const declarationMethods = new Map<ts.Declaration, Set<string>>();
  const typeCache = new Map<ts.Type, Value>();
  const factoryCache = new Map<ts.Node, Value>();
  const objectCache = new Map<ts.Node, Value>();
  const unsupported: (Location & { reason: string; text: string })[] = [];
  const factoryNodes = nodes.filter((n): n is ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression =>
    (ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n)) &&
    isStorageFile(fileOf(n)) &&
    /^(?:create.*(?:Storage(?:Impl|Internal)?|Queries)|withAuditedPluginConfigBulkOperations)$/.test(ts.isFunctionDeclaration(n) ? n.name?.text ?? "" :
      ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name) ? n.parent.name.text : ""));
  const storageFactories = new Set<ts.Node>(factoryNodes);
  const allFactories = new Set<ts.Node>(factoryNodes);
  for (const n of nodes) if (ts.isFunctionDeclaration(n) &&
    fileOf(n) === "server/generated/component-storage.ts" && n.name?.text === "createComponentStorage") allFactories.add(n);
  function implementation(n: ts.Node, name: string): Value {
    if (!isStorageFile(fileOf(n))) return empty();
    let id = implementations.get(n);
    if (!id) {
      const l = loc(n); id = `${l.file}:${l.line}:${l.column}:${name}`;
      implementations.set(n, id);
      methods.set(id, {
        id, name, owner: /^components\/([^/]+)\//.exec(l.file)?.[1] ??
          [...CORE_COMPONENT_PATHS].sort((a, b) => b[0].length - a[0].length).find(([p]) => l.file.startsWith(p))?.[1] ?? "core",
        implementation: l, canonicalIdentity: null, contracts: [], aliases: [], exposure: "unmapped",
        callers: [], uncertainties: [], classification: "", confidence: "",
      });
    }
    return new Map([["", new Set([id])]]);
  }
  function constant(n: ts.Node | undefined): string | undefined {
    if (!n) return;
    n = unwrap(n);
    if (ts.isStringLiteralLike(n) || ts.isNumericLiteral(n) || ts.isIdentifier(n) && ts.isPropertyAssignment(n.parent) && n.parent.name === n) return n.text;
    if (ts.isIdentifier(n)) {
      const d = symbol(n)?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d) && d.initializer &&
        ts.isVariableDeclarationList(d.parent) && (d.parent.flags & ts.NodeFlags.Const) &&
        ts.isStringLiteralLike(d.initializer)) return d.initializer.text;
    }
  }
  const nameOf = (n: ts.PropertyName) => ts.isComputedPropertyName(n) ? constant(n.expression) :
    ts.isIdentifier(n) || ts.isStringLiteralLike(n) || ts.isNumericLiteral(n) ? n.text : undefined;
  function typeValue(t: ts.Type, depth = 0, seen = new Set<ts.Type>()): Value {
    if (depth === 0 && typeCache.has(t)) return typeCache.get(t)!;
    if (depth > 5 || seen.has(t) || (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))) return empty();
    seen.add(t);
    if (t.isUnionOrIntersection()) return merge(...t.types.map(x => typeValue(x, depth, new Set(seen))));
    const values: Value[] = [];
    for (const p of t.getProperties()) {
      const ids = new Set([...(typeMethods.get(p) ?? []),
        ...(p.declarations ?? []).flatMap(d => [...(declarationMethods.get(d) ?? [])])]);
      if (ids.size) values.push(new Map([[p.name, ids]]));
      else if (depth < 5 && p.declarations?.[0] && !p.name.startsWith("__")) {
        const pt = checker.getTypeOfSymbolAtLocation(p, p.declarations[0]);
        if (!pt.getCallSignatures().length) values.push(prefix(typeValue(pt, depth + 1, new Set(seen)), p.name));
      }
    }
    const result = merge(...values);
    if (depth === 0) typeCache.set(t, result);
    return result;
  }
  function bindType(t: ts.Type, value: Value, depth = 0) {
    if (depth > 5) return;
    if (t.isUnionOrIntersection()) { for (const part of t.types) bindType(part, value, depth + 1); return; }
    for (const p of t.getProperties()) {
      const v = child(value, p.name);
      if (!v.size) continue;
      const ids = v.get("");
      if (ids) {
        const set = typeMethods.get(p) ?? new Set<string>();
        let changed = false;
        for (const id of ids) {
          if (!set.has(id)) changed = true;
          set.add(id);
          for (const d of p.declarations ?? []) {
            const ds = declarationMethods.get(d) ?? new Set<string>();
            if (!ds.has(id)) changed = true;
            ds.add(id); declarationMethods.set(d, ds);
            const l = loc(d), m = methods.get(id)!;
            if (!m.contracts.some(x => JSON.stringify(x) === JSON.stringify(l))) m.contracts.push(l);
          }
        }
        typeMethods.set(p, set);
        if (changed) typeCache.clear();
      } else if (p.declarations?.[0]) bindType(checker.getTypeOfSymbolAtLocation(p, p.declarations[0]), v, depth + 1);
    }
  }
  function returns(fn: ts.Node): ts.Expression[] {
    const out: ts.Expression[] = [];
    if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return [fn.body];
    const walk = (n: ts.Node) => {
      if (n !== fn && ts.isFunctionLike(n)) return;
      if (ts.isReturnStatement(n) && n.expression) out.push(n.expression);
      ts.forEachChild(n, walk);
    };
    walk(fn); return out;
  }
  function value(n: ts.Node | undefined, seen = new Set<ts.Node>(), collecting = false): Value {
    if (!n || seen.has(n) || seen.size > 40) return empty();
    n = unwrap(n); seen = new Set(seen).add(n);
    if (ts.isIdentifier(n)) {
      const s = symbol(n), known = s && symbols.get(s);
      if (known) return known;
      const d = s?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d) && d.initializer) {
        const v = value(d.initializer, seen, collecting);
        if (v.size) return v;
      }
      if (d && ts.isBindingElement(d) && ts.isObjectBindingPattern(d.parent)) {
        const owner = d.parent.parent;
        if (ts.isVariableDeclaration(owner)) return child(value(owner.initializer, seen), (d.propertyName ?? d.name).getText());
      }
      return typeValue(checker.getTypeAtLocation(n));
    }
    if (n.kind === ts.SyntaxKind.ThisKeyword) {
      let parent = n.parent;
      // Arrow callbacks inherit this; an intervening options literal does not
      // become their receiver. Only an actual object method owns object-this.
      while (parent && !ts.isMethodDeclaration(parent) && !ts.isFunctionExpression(parent) &&
        !ts.isFunctionDeclaration(parent) && !ts.isClassDeclaration(parent)) parent = parent.parent;
      if (parent && ts.isMethodDeclaration(parent) && ts.isObjectLiteralExpression(parent.parent)) {
        const object = parent.parent;
        return objectCache.get(object) ?? value(object, seen, true);
      }
      return typeValue(checker.getTypeAtLocation(n));
    }
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
      const name = ts.isPropertyAccessExpression(n) ? n.name.text : constant(n.argumentExpression);
      if (name !== undefined) {
        const v = child(value(n.expression, seen, collecting), name);
        if (v.size) return v;
      }
      return typeValue(checker.getTypeAtLocation(n));
    }
    if (ts.isConditionalExpression(n)) return merge(value(n.whenTrue, seen, collecting), value(n.whenFalse, seen, collecting));
    if (ts.isBinaryExpression(n) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(n.operatorToken.kind))
      return merge(value(n.left, seen, collecting), value(n.right, seen, collecting));
    if (ts.isObjectLiteralExpression(n)) {
      if (!collecting) return objectCache.get(n) ?? empty();
      let out = empty();
      for (const p of n.properties) {
        if (ts.isSpreadAssignment(p)) { out = overlay(out, value(p.expression, seen, collecting)); continue; }
        const name = p.name && nameOf(p.name);
        if (!name) { unsupported.push({ ...loc(p), reason: "nonconstant object key", text: p.getText().slice(0, 180) }); continue; }
        let v = empty();
        if (ts.isMethodDeclaration(p) && p.body) v = implementation(p, name);
        if (ts.isPropertyAssignment(p)) {
          if (ts.isArrowFunction(p.initializer) || ts.isFunctionExpression(p.initializer)) v = implementation(p.initializer, name);
          else {
            const d = ts.isIdentifier(p.initializer) ? symbol(p.initializer)?.valueDeclaration : undefined;
            if (d && ts.isFunctionDeclaration(d) && isStorageFile(fileOf(d))) v = implementation(d, name);
            else v = value(p.initializer, seen, collecting);
          }
        }
        if (ts.isShorthandPropertyAssignment(p)) {
          const s = checker.getShorthandAssignmentValueSymbol(p);
          const d = s?.valueDeclaration;
          if (d && ts.isFunctionDeclaration(d)) v = implementation(d, name);
          else if (d && ts.isVariableDeclaration(d) && d.initializer &&
            (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) v = implementation(d.initializer, name);
          else v = d && ts.isVariableDeclaration(d) ? value(d.initializer, seen, collecting) : empty();
        }
        // Object spreads obey last-property wins, not name-only merging.
        for (const k of [...out.keys()]) if (k === name || k.startsWith(name + ".")) out.delete(k);
        out = merge(out, prefix(v, name));
      }
      objectCache.set(n, out);
      const contextual = checker.getContextualType(n);
      if (contextual) bindType(contextual, out);
      return out;
    }
    if (ts.isCallExpression(n)) {
      const e = unwrap(n.expression);
      const calledName = symbol(e)?.name ?? (ts.isIdentifier(e) ? e.text : "");
      if (ts.isPropertyAccessExpression(e) && e.name.text === "bind") return value(e.expression, seen);
      const d = symbol(e)?.valueDeclaration;
      // Unlike logging's transparent proxy, this wrapper supplies new concrete
      // methods. Evaluate its returned spread with the actual wrapped receiver.
      if (calledName === "withAuditedPluginConfigBulkOperations" && d &&
        ts.isFunctionDeclaration(d) && d.parameters[0] && ts.isIdentifier(d.parameters[0].name)) {
        const p = symbol(d.parameters[0].name), actual = value(n.arguments[0], seen, collecting);
        const old = p && symbols.get(p);
        if (p) symbols.set(p, actual);
        const out = merge(...returns(d).map(r => value(r, seen, true)));
        if (p) { if (old) symbols.set(p, old); else symbols.delete(p); }
        return out;
      }
      if (d && allFactories.has(d)) {
        if (factoryCache.has(d)) return factoryCache.get(d)!;
        factoryCache.set(d, empty()); // cycle guard
        const out = merge(...returns(d).map(r => value(r, seen, true)));
        factoryCache.set(d, out);
        if (ts.isFunctionDeclaration(d)) {
          const sig = checker.getSignatureFromDeclaration(d);
          if (sig) bindType(checker.getReturnTypeOfSignature(sig), out);
        }
        return out;
      }
      if (calledName === "withStorageLogging")
        return value(n.arguments[0], seen, collecting);
      if (calledName === "optionalComponentStorage" && n.arguments[2]) {
        const ns = constant(n.arguments[2]);
        if (ns) return child(value(n.arguments[0], seen), ns);
      }
      return typeValue(checker.getTypeAtLocation(n));
    }
    return typeValue(checker.getTypeAtLocation(n));
  }
  function expose(v: Value, base: string, status: string) {
    for (const [path, ids] of v) for (const id of ids) {
      const m = methods.get(id)!;
      const alias = base + (path ? "." + path : "");
      if (!m.aliases.includes(alias)) m.aliases.push(alias);
      if (status === "assembled" || m.exposure === "unmapped") m.exposure = status;
    }
  }
  for (const f of factoryNodes) {
    const v = merge(...returns(f).map(r => value(r, new Set(), true)));
    factoryCache.set(f, v);
    const sig = checker.getSignatureFromDeclaration(f);
    if (sig) bindType(checker.getReturnTypeOfSignature(sig), v);
    expose(v, `${fileOf(f)}#${ts.isFunctionDeclaration(f) ? f.name?.text : f.parent.getText().split("=")[0].trim()}`, "factory-only");
  }
  // Standalone object stores (not just the DatabaseStorage aggregate).
  for (const n of nodes) if (ts.isVariableDeclaration(n) && n.initializer && ts.isIdentifier(n.name) &&
    isStorageFile(fileOf(n)) && /Storage$/.test(n.name.text)) {
    const v = value(n.initializer, new Set(), true);
    const s = symbol(n.name); if (s) symbols.set(s, v);
    const statement = n.parent.parent;
    if (ts.isVariableStatement(statement) && ts.isSourceFile(statement.parent))
      expose(v, `${fileOf(n)}#${n.name.text}`, "standalone");
  }
  // Resolve constructor-assigned namespaces; this includes spread/nested stores.
  let aggregate = empty();
  for (const n of nodes) if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isPropertyAccessExpression(n.left) && n.left.expression.kind === ts.SyntaxKind.ThisKeyword &&
    fileOf(n) === "server/storage/database.ts") {
    const v = value(n.right, new Set(), true);
    aggregate = overlay(aggregate, prefix(v, n.left.name.text));
    expose(v, `storage.${n.left.name.text}`, "assembled");
    bindType(checker.getTypeAtLocation(n.left), v);
  }
  for (const n of nodes) if (ts.isFunctionDeclaration(n) && n.name?.text === "createComponentStorage" &&
    fileOf(n) === "server/generated/component-storage.ts") {
    const v = merge(...returns(n).map(r => value(r, new Set(), true)));
    factoryCache.set(n, v); expose(v, "storage", "assembled");
    aggregate = merge(v, aggregate);
  }
  for (const n of nodes) if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) &&
    n.name.text === "storage" && fileOf(n) === "server/storage/database.ts") {
    const s = symbol(n.name); if (s) symbols.set(s, aggregate);
  }
  // Keep object methods missed by supported construction visible. Config hooks
  // are not public storage methods; only methods beneath recognized factories
  // or objects with a Storage-suffixed variable enter this fallback inventory.
  for (const n of nodes) if (ts.isMethodDeclaration(n) && n.body && isStorageFile(fileOf(n)) && !implementations.has(n)) {
    let p: ts.Node | undefined = n.parent;
    while (p && !storageFactories.has(p)) p = p.parent;
    if (p) {
      implementation(n, n.name.getText());
      unsupported.push({ ...loc(n), reason: "method beneath factory not mapped to a returned surface (may be private)", text: n.name.getText() });
    }
  }
  const calls = nodes.filter(ts.isCallExpression);
  // Propagate actual storage arguments into injected contracts. Unioning is
  // conservative across call sites, but never uses method names globally.
  let converged = false, passes = 0;
  for (; passes < 8; passes++) {
    const before = [...symbols.values()].reduce((n, v) => n + [...v.values()].reduce((a, s) => a + s.size, 0), 0) +
      [...typeMethods.values()].reduce((n, s) => n + s.size, 0);
    for (const call of calls) {
      // Transparent forwarding does not turn all wrapped members into consumers.
      if (symbol(call.expression)?.name === "withStorageLogging") continue;
      const sig = checker.getResolvedSignature(call), d = sig?.declaration;
      if (!d || !("parameters" in d)) continue;
      for (let i = 0; i < call.arguments.length; i++) {
        const param = d.parameters[i];
        if (!param || !ts.isIdentifier(param.name)) continue;
        const v = value(call.arguments[i]);
        if (!v.size) continue;
        const s = symbol(param.name);
        if (s) symbols.set(s, merge(symbols.get(s) ?? empty(), v));
        bindType(checker.getTypeAtLocation(param), v);
      }
    }
    const after = [...symbols.values()].reduce((n, v) => n + [...v.values()].reduce((a, s) => a + s.size, 0), 0) +
      [...typeMethods.values()].reduce((n, s) => n + s.size, 0);
    if (before === after) { converged = true; break; }
  }
  const evidence = (n: ts.Node, kind: string): Evidence => ({
    ...loc(n), kind, context: context(fileOf(n)), text: n.getText().replace(/\s+/g, " ").slice(0, 240),
  });
  const dynamics: Evidence[] = [];
  function add(v: Value, e: Evidence, uncertain = false) {
    for (const ids of v.values()) for (const id of ids) {
      const list = uncertain ? methods.get(id)!.uncertainties : methods.get(id)!.callers;
      if (!list.some(x => x.file === e.file && x.line === e.line && x.column === e.column && x.kind === e.kind)) list.push(e);
    }
  }
  function typeOnly(n: ts.Node): boolean {
    for (let p: ts.Node | undefined = n; p; p = p.parent) {
      if (ts.isTypeNode(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
      if (ts.isStatement(p) || ts.isFunctionLike(p)) return false;
    }
    return false;
  }
  for (const n of nodes) {
    if (typeOnly(n)) continue;
    if (ts.isElementAccessExpression(n) && constant(n.argumentExpression) === undefined) {
      const v = value(n.expression);
      if (v.size) { const e = evidence(n, "unknown-key-access"); dynamics.push(e); add(v, e, true); }
    }
    if (ts.isCallExpression(n)) {
      const e = unwrap(n.expression);
      let v = value(e);
      let kind = "direct-call";
      if (ts.isPropertyAccessExpression(e) && ["call", "apply", "bind"].includes(e.name.text)) {
        v = value(e.expression); kind = e.name.text === "bind" ? "bound-callback/reference" : "direct-call";
      }
      const leaf = v.get("");
      if (leaf) add(new Map([["", leaf]]), evidence(n, kind));
      if (ts.isPropertyAccessExpression(e) && e.expression.getText() === "Reflect" &&
        ["get", "ownKeys"].includes(e.name.text) && n.arguments[0]) {
        const base = value(n.arguments[0]), key = constant(n.arguments[1]);
        const evi = evidence(n, key === undefined ? "reflective-access" : "reflective-constant-access");
        if (base.size) { dynamics.push(evi); add(key === undefined ? base : child(base, key), evi, true); }
      }
      // Passing a store object to an opaque function can hide dynamic consumers.
      const sig = checker.getResolvedSignature(n);
      n.arguments.forEach((arg, i) => {
        const av = value(arg);
        if (!av.size || av.has("")) return;
        const param = sig?.declaration && "parameters" in sig.declaration ? sig.declaration.parameters[i] : undefined;
        const callee = e.getText();
        if (/^(?:withStorageLogging|withAuditedPluginConfigBulkOperations|optionalComponentStorage)$/.test(callee)) return;
        if (!param || checker.getTypeAtLocation(param).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
          const ev = evidence(arg, "escaped-storage-object"); dynamics.push(ev); add(av, ev, true);
        }
      });
    }
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n) || ts.isIdentifier(n)) {
      if (ts.isIdentifier(n) && ((ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) ||
        ("name" in n.parent && n.parent.name === n))) continue;
      const p = n.parent;
      // Forwarding a method into a returned store is API assembly, not use.
      if (ts.isPropertyAssignment(p) && p.initializer === n &&
        ts.isObjectLiteralExpression(p.parent) && objectCache.has(p.parent)) continue;
      if (ts.isReturnStatement(p)) continue;
      if (ts.isCallExpression(p) && p.expression === n ||
        ts.isPropertyAccessExpression(p) && ["bind", "call", "apply"].includes(p.name.text)) continue;
      if (ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) continue;
      const v = value(n), ids = v.get("");
      if (ids) add(new Map([["", ids]]), evidence(n,
        ts.isTypeOfExpression(p) ? "method-presence-inspection" : "callback/reference"), ts.isTypeOfExpression(p));
    }
  }
  // The logging middleware synthesizes before-hooks from a configured getter.
  // Plain methods: {...} keys alone are NOT consumers. A declared default getter
  // is uncertain until wiring and per-method override conditions are proven.
  for (const n of calls) if (ts.isIdentifier(n.expression) && n.expression.text === "defineLoggingConfig") {
    const arg = n.arguments[0];
    if (!arg || !ts.isObjectLiteralExpression(arg)) continue;
    const props = new Map(arg.properties.filter(ts.isPropertyAssignment).map(p => [p.name.getText(), p.initializer]));
    const getter = constant(props.get("getter")) ?? "get";
    const generic = n.typeArguments?.[0];
    if (!generic) continue;
    const v = child(typeValue(checker.getTypeFromTypeNode(generic)), getter);
    if (v.size) { const e = evidence(n, "synthesized-logging-getter-conditional"); dynamics.push(e); add(v, e, true); }
  }
  const sorted = [...methods.values()].sort((a, b) => a.id.localeCompare(b.id, "en"));
  const storageSyntax = new Map<string, ts.Node[]>();
  for (const n of nodes) if ((ts.isMethodDeclaration(n) && !!n.body ||
    ts.isPropertyAssignment(n) && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))) &&
    isStorageFile(fileOf(n))) {
    const file = fileOf(n);
    const list = storageSyntax.get(file) ?? []; list.push(n); storageSyntax.set(file, list);
  }
  for (const m of sorted) {
    m.aliases.sort(); m.contracts.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
    m.canonicalIdentity = m.aliases.find(a => a.startsWith("storage.")) ??
      m.aliases.find(a => a.startsWith(m.implementation.file + "#")) ?? m.aliases[0] ?? null;
    for (const list of [m.callers, m.uncertainties]) list.sort((a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column || a.kind.localeCompare(b.kind));
    const direct = m.callers.filter(c => c.kind === "direct-call");
    m.classification = direct.some(c => c.context === "production") ? "production consumers" :
      m.callers.some(c => c.kind !== "direct-call") ? "callback/reference consumers" :
      direct.some(c => c.context === "internal-storage") ? "internal-storage-only" :
      direct.some(c => c.context === "tool/oneoff/migration") ? "tool/oneoff/migration-only" :
      direct.length ? "test-only" : m.uncertainties.length || m.exposure === "unmapped" ? "unresolved dynamic" : "no caller found";
    m.confidence = m.uncertainties.length || m.exposure === "unmapped" ? "limited: unresolved construction/access" :
      m.callers.length ? "observed source consumer (not reachability)" : "candidate within supported analysis only";
  }
  return {
    methods: sorted, errors, converged, passes: passes + 1,
    coverage: {
      files: files.length, factories: factoryNodes.length, implementations: methods.size,
      unmapped: sorted.filter(m => m.exposure === "unmapped").length,
      sourceFiles: files, missingLocalImports: [...missingImports].sort(),
      unsupported: [...new Map(unsupported.map(x => [JSON.stringify(x), x])).values()],
      storageFiles: files.filter(isStorageFile).map(file => ({
        file,
        factories: factoryNodes.filter(n => fileOf(n) === file).map(n => loc(n)),
        implementations: sorted.filter(m => m.implementation.file === file).map(m => m.id),
        unclaimedMethodSyntax: (storageSyntax.get(file) ?? []).filter(n =>
          !implementations.has(n) &&
          !(ts.isPropertyAssignment(n) && implementations.has(n.initializer)))
          .map(n => ({ ...loc(n), name: "name" in n && n.name ? (n.name as ts.Node).getText() : "",
            reason: "not mapped to supported returned storage API; includes hooks, helpers and unsupported definitions" })),
      })),
      dynamicSites: [...new Map(dynamics.map(x => [JSON.stringify(x), x])).values()],
      standardLibraries: program.getSourceFiles().filter(s => !sources.has(resolve(s.fileName))).map(s => s.fileName.split("/").pop()).sort(),
      externalDependencies: "opaque: standard ES types only; no external package types loaded",
    },
  };
}
