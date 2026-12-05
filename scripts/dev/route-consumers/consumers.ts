import ts from "typescript";
import { isFn, location, owner, prop, scope, Sources, unwrap, walk, type Fn, type Location, type Value } from "./source";

export interface Consumer extends Location {
  id: number; kind: "http" | "page"; method: string; path: string | null;
  dynamic: boolean; sink: string; scope: ReturnType<typeof scope>;
}
export interface Gap extends Location { reason: string }
export function normalize(path: string): string | null {
  // Do not convert arbitrary remote URLs into same-origin consumers.
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  return path.split(/[?#](?!\})/)[0].replace(/\/+/g, "/").replace(/\/$/, "") || "/";
}
export function consumers(sources: Sources, files: string[], env: Map<ts.Node, Value[]>) {
  const found: Consumer[] = [], gaps: Gap[] = [];
  // One bounded wrapper hop. Follow a URL argument into a declared fetch/API
  // sink, including an injectable transport whose default is global fetch.
  const wrappers = new Map<Fn, { url: ts.Node; method?: ts.Node; defaultMethod: string }[]>();
  const wrapperNames = new Set<string>();
  for (const file of files) walk(sources.source(file)!, n => {
    if (!ts.isCallExpression(n)) return;
    const f = owner(n);
    if (!f || !ts.isIdentifier(n.expression)) return;
    const b = sources.binding(n.expression, n.expression.text);
    const injectedFetch = b && ts.isParameter(b) && b.initializer?.getText() === "fetch";
    const directFetch = n.expression.text === "fetch" && !b;
    const api = n.expression.text === "apiRequest" && b && ts.isImportSpecifier(b);
    if (!injectedFetch && !directFetch && !api) return;
    const url = n.arguments[api ? 1 : 0];
    if (!url) return;
    let dependsOnParameter = false;
    walk(url, p => { if (ts.isIdentifier(p) && f.parameters.includes(sources.binding(p, p.text) as ts.ParameterDeclaration)) dependsOnParameter = true; });
    if (!dependsOnParameter) return;
    const options = !api && n.arguments[1] ? sources.resolve(n.arguments[1]) : undefined;
    const method = api ? n.arguments[0] : prop(options, "method");
    const opaque = !!n.arguments[1] && !api && (!options || !ts.isObjectLiteralExpression(options) || options.properties.some(ts.isSpreadAssignment));
    if (!wrappers.has(f)) wrappers.set(f, []);
    wrappers.get(f)!.push({ url, method, defaultMethod: opaque ? "UNKNOWN" : "GET" });
    const fnName = f.name?.getText() ?? (ts.isVariableDeclaration(f.parent) ? f.parent.name.getText() : "");
    if (fnName) wrapperNames.add(fnName);
  });
  const add = (n: ts.Node, expression: ts.Node | undefined, kind: Consumer["kind"], method: string, sink: string, supplied?: Value[]) => {
    const values = supplied ?? sources.values(expression, env);
    const paths = values.map(v => ({ ...v, path: normalize(v.text) })).filter(v => v.path);
    if (!paths.length) {
      gaps.push({ ...location(n), reason: `${sink}: unresolved or non-local target${expression ? ` (${expression.getText().slice(0, 100)})` : ""}` });
      return;
    }
    for (const v of paths) found.push({ id: found.length, ...location(n), kind, method, path: v.path!,
      dynamic: v.dynamic || method === "UNKNOWN", sink, scope: scope(n.getSourceFile().fileName) });
  };
  function queryValues(n: ts.Node | undefined): Value[] {
    if (!n) return [];
    n = sources.resolve(n);
    if (!ts.isArrayLiteralExpression(n) || !n.elements.length) return [];
    let values = sources.values(n.elements[0], env);
    // serializeQueryKey: [base, object] means search params, not path segments.
    // For an opaque second value preserve BOTH possible shapes as possible
    // observations, never silently assume it must be a path segment.
    const second = n.elements[1] && sources.resolve(n.elements[1]);
    const opaqueSecond = n.elements.length === 2 && second && !ts.isObjectLiteralExpression(second) &&
      sources.values(n.elements[1], env).length === 0;
    const objectAlternative = opaqueSecond ? values.map(v => ({ ...v, dynamic: true })) : [];
    const parts = n.elements.length === 2 && second && ts.isObjectLiteralExpression(second) ? [] : n.elements.slice(1);
    for (const p of parts) {
      const next = sources.values(p, env);
      values = values.flatMap(a => (next.length ? next : [{ text: "{?}", dynamic: true }])
        .map(b => ({ text: `${a.text}/${b.text}`, dynamic: a.dynamic || b.dynamic }))).slice(0, 32);
    }
    return [...objectAlternative, ...values];
  }
  const name = (n: ts.Node) => ts.isPropertyAccessExpression(n) ? n.name.text : n.getText();
  for (const file of files) {
    const s = sources.source(file)!;
    const visit = (n: ts.Node): void => {
      if (ts.isCallExpression(n)) {
        const callee = name(n.expression);
        const b = ts.isIdentifier(n.expression) ? sources.binding(n.expression, n.expression.text) : undefined;
        const maybeApi = callee === "apiRequest" || b && ts.isImportSpecifier(b) && (b.propertyName ?? b.name).text === "apiRequest";
        const resolved = maybeApi ? sources.resolve(n.expression) : undefined;
        const apiHelper = resolved && isFn(resolved) && resolved.getSourceFile().fileName === "client/src/lib/queryClient.ts" &&
          resolved.name?.getText() === "apiRequest";
        const importedName = b && ts.isImportSpecifier(b) ? (b.propertyName ?? b.name).text : callee;
        if (!apiHelper && wrapperNames.has(importedName)) {
          const f = sources.resolve(n.expression);
          if (isFn(f) && wrappers.has(f)) {
            const bound = new Map(env);
            f.parameters.forEach((p, i) => bound.set(p, sources.values(n.arguments[i], env)));
            for (const w of wrappers.get(f)!) {
              const methods = w.method ? sources.values(w.method, bound) : [];
              for (const m of methods.length ? methods : [{ text: w.defaultMethod, dynamic: w.defaultMethod === "UNKNOWN" }]) {
                add(n, w.url, "http", m.text.toUpperCase(), `request-wrapper:${importedName}`, sources.values(w.url, bound));
              }
            }
          }
        }
        if (apiHelper) {
          const methods = sources.values(n.arguments[0], env);
          for (const method of methods.length ? methods : [{ text: "UNKNOWN", dynamic: true }]) {
            add(n, n.arguments[1], "http", method.text.toUpperCase(), "apiRequest");
          }
        } else if (callee === "fetch" && (n.expression.getText() === "fetch" && !sources.binding(n.expression, "fetch") ||
          /^(?:window|globalThis)\.fetch$/.test(n.expression.getText()))) {
          const options = n.arguments[1] && sources.resolve(n.arguments[1]);
          const method = prop(options, "method");
          // An opaque options value or spread may carry a method: absence of a
          // visible property does not establish GET.
          const opaqueOptions = !!n.arguments[1] && (!options || !ts.isObjectLiteralExpression(options) ||
            options.properties.some(p => ts.isSpreadAssignment(p) && (!method || p.pos > method.pos)));
          const methods = opaqueOptions ? [] : method ? sources.values(method, env) : [{ text: "GET", dynamic: false }];
          for (const m of methods.length ? methods : [{ text: "UNKNOWN", dynamic: true }]) add(n, n.arguments[0], "http", m.text.toUpperCase(), "fetch");
        }
        if (["useQuery", "useInfiniteQuery", "fetchQuery", "prefetchQuery", "ensureQueryData"].includes(callee)) {
          const options = n.arguments[0] && sources.resolve(n.arguments[0]);
          const key = prop(options, "queryKey"), fn = prop(options, "queryFn");
          if (key && (!fn || /getQueryFn/.test(fn.getText()))) {
            add(n, key, "http", "GET", "default-query-function", queryValues(key));
          }
        }
        if (["navigate", "setLocation", "redirect", "replace", "assign", "open", "pushState", "replaceState"].includes(callee)) {
          const expr = n.expression.getText();
          const browserSink = ["navigate", "setLocation"].includes(callee) ||
            /^(?:window\.)?(?:location|history)\./.test(expr) || /^(?:window\.)?open$/.test(expr);
          const serverRedirect = callee === "redirect" && /^(?:res|response)\./.test(expr);
          if (browserSink || serverRedirect) {
            const arg = ["pushState", "replaceState"].includes(callee) ? n.arguments[2]
              : serverRedirect && n.arguments.length > 1 ? n.arguments[1] : n.arguments[0];
            add(n, arg, "page", "GET", serverRedirect ? "server-redirect" : "navigation");
            // Browser navigation can also consume a server HTTP GET download/public URL.
            add(n, arg, "http", "GET", serverRedirect ? "server-redirect" : "navigation");
          }
        }
      }
      if (ts.isJsxAttribute(n) && ["href", "to", "action", "src"].includes(n.name.getText()) && n.initializer) {
        const v = ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer;
        const tag = n.parent.parent;
        const tagName = (ts.isJsxOpeningElement(tag) || ts.isJsxSelfClosingElement(tag)) ? tag.tagName.getText() : "";
        if (n.name.getText() === "src" && !["iframe", "img", "script"].includes(tagName)) return;
        const formMethod = n.name.getText() === "action" && (ts.isJsxOpeningElement(tag) || ts.isJsxSelfClosingElement(tag))
          ? tag.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.getText() === "method") : undefined;
        const method = formMethod && ts.isJsxAttribute(formMethod) && formMethod.initializer
          ? sources.values(ts.isJsxExpression(formMethod.initializer) ? formMethod.initializer.expression : formMethod.initializer, env)[0]?.text.toUpperCase() ?? "UNKNOWN" : "GET";
        add(n, v, "http", method, `jsx-${n.name.getText()}`);
        if (n.name.getText() !== "src" && method === "GET") add(n, v, "page", method, `jsx-${n.name.getText()}`);
      }
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        /^(?:window\.)?location(?:\.href)?$/.test(n.left.getText())) {
        add(n, n.right, "page", "GET", "location-assignment");
        add(n, n.right, "http", "GET", "location-assignment");
      }
      if (ts.isPropertyAssignment(n)) {
        const key = n.name.getText().replace(/^["']|["']$/g, "");
        const object = n.parent;
        // Route objects have a page/component field; never consume their own path.
        const declaration = !!prop(object, "page") || !!prop(object, "component") && key === "path" && file.endsWith("contributions.tsx");
        const registry = /(?:navigation-registry|contributions|tabs|menu|record-go|entity-location)/.test(file) ||
          !!prop(object, "label") || !!prop(object, "title");
        if (["href", "hrefTemplate", "url", "linkUrl", "redirect", "path", "basePath"].includes(key) && !declaration &&
          (key !== "path" && key !== "basePath" || registry)) {
          let v: ts.Node = n.initializer;
          const f = sources.resolve(v);
          if (isFn(f) && f.body) {
            if (!ts.isBlock(f.body)) v = f.body;
            else {
              const returns: ts.Expression[] = [];
              walk(f.body, r => { if (ts.isReturnStatement(r) && r.expression) returns.push(r.expression); });
              for (const r of returns) {
                add(n, r, "page", "GET", `registry-${key}`);
                add(n, r, "http", "GET", `registry-${key}`);
              }
              return;
            }
          }
          const templates = key === "hrefTemplate" ? sources.values(v, env).map(v => ({
            text: v.text.replace(/\{[A-Za-z]\w*\}/g, "{?}"), dynamic: /\{[A-Za-z]\w*\}/.test(v.text) || v.dynamic,
          })) : undefined;
          add(n, v, "page", "GET", `registry-${key}`, templates);
          add(n, v, "http", "GET", `registry-${key}`, templates);
        }
      }
    };
    walk(s, visit);
  }
  return { consumers: found, unresolvedConsumers: gaps };
}

/** No wildcard/bare dynamic target can establish consumption of a family. */
const segmentCache = new Map<string, string[]>();
export function segments(path: string): string[] {
  let result = segmentCache.get(path);
  if (!result) { result = path.split("/").filter(Boolean); segmentCache.set(path, result); }
  return result;
}
export function match(route: string, target: string): "exact" | "possible" | undefined {
  const r = segments(route), t = segments(target);
  if (route.includes("*") || target.includes("*") || r.length !== t.length) return;
  let possible = false, anchors = 0;
  for (let i = 0; i < r.length; i++) {
    if (r[i] === t[i] && !r[i].includes("{?}")) { if (!r[i].startsWith(":")) anchors++; continue; }
    const dynamic = (s: string) => s.startsWith(":") || s.includes("{?}") || /[()[\]?+]/.test(s);
    if (!dynamic(r[i]) && !dynamic(t[i])) return;
    // Keep static portions of interpolated segments (foo-${id}.pdf).
    const shape = (s: string, v: string) => {
      if (!s.includes("{?}")) return true;
      const [first, ...rest] = s.split("{?}");
      return v.startsWith(first) && v.endsWith(rest.at(-1) ?? "");
    };
    if (!dynamic(t[i]) && !shape(r[i], t[i]) || !dynamic(r[i]) && !shape(t[i], r[i])) return;
    possible = true;
  }
  if (!anchors && r.length) return;
  return possible ? "possible" : "exact";
}
