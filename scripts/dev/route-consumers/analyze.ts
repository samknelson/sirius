import ts from "typescript";
import { consumers, match, normalize, segments, type Consumer, type Gap } from "./consumers";
import { compare, hash, isFn, location, owner, prop, scope, sorted, Sources, unwrap, walk, type Fn, type Location, type Value } from "./source";

export interface Route extends Location {
  id: string; kind: "http" | "page"; method: string | null; path: string | null;
  pathExpression: string; dynamic: boolean;
  registration: "mounted" | "unmounted" | "unresolved";
  registrationEvidence: Location[]; registrationReason: string;
  classification: "consumer-exact" | "consumer-possible" | "secondary-only" | "external-entry" | "no-consumer" | "unresolved";
  confidence: "high" | "medium" | "low"; consumers: { id: number; match: "exact" | "possible" }[];
  secondaryReferences: Location[]; externalEvidence: (Location & { reason: string })[];
}
interface Decl { node: ts.Node; route: Route; receiver?: ts.Node; fn?: Fn }
interface Mount extends Location { router: ts.Node; receiver: ts.Node; prefix: string | null; fn?: Fn }
interface Call { node: ts.CallExpression; fn?: Fn; target: Fn; evidence?: Location }
const verbs = new Set(["get", "post", "put", "patch", "delete", "head", "options", "all"]);
const runtime = (file: string) => scope(file) === "runtime";
function registrationOwner(n: ts.Node): Fn | undefined {
  // Immediate array callbacks execute within their owner; arbitrary callbacks do not.
  let f = owner(n);
  while (f && (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) && ts.isCallExpression(f.parent) &&
    ts.isPropertyAccessExpression(f.parent.expression) && ["forEach", "map"].includes(f.parent.expression.name.text)) f = owner(f);
  return f;
}
export function analyze(root: string, files: Map<string, string>) {
  const sources = new Sources(root, files);
  const allCode = sorted([...files.keys()].filter(f => /\.[cm]?[jt]sx?$/.test(f) && !/\.d\.ts$/.test(f)));
  // Cheap syntax-vocabulary prefilter. Imported constants/helpers are still read
  // lazily by the resolver, including files that do not contain this vocabulary.
  const code = allCode.filter(f => /\b(?:Express|Router|ComponentStartup|registerReadRoutes|registerRoutes|registerEarlyRoutes|bootstrapApp|setupAuth|startApp|apiRequest|fetch|queryKey|navigate|setLocation|href|hrefTemplate|linkUrl|operations)\b|<Route\b|(?:path|url|redirect|basePath)\s*:/.test(files.get(f)!));
  const declarations: Decl[] = [], mounts: Mount[] = [], calls: Call[] = [];
  const excluded: Gap[] = [], unresolvedSurfaces: Gap[] = [];
  const functions = new Set<Fn>(), callbackGet = new Set<ts.Node>();
  const hostHooks = new Map<string, ts.CallExpression>(), manifestHooks = new Set<Fn>();
  const env = new Map<ts.Node, Value[]>();
  const key = (n: ts.Node) => `${n.getSourceFile().fileName}:${n.pos}`;
  const binding = (n: ts.Node): ts.Node => ts.isIdentifier(n) ? sources.binding(n, n.text) ?? n : sources.resolve(n);
  const receiver = (n: ts.Node): ts.Node | undefined => {
    n = unwrap(n);
    if (ts.isIdentifier(n)) {
      const b = binding(n);
      if (ts.isParameter(b) && (/\b(?:Express|Router|Application)\b/.test(b.type?.getText() ?? "") ||
        ["app", "router"].includes(b.name.getText()))) return b;
      const resolved = sources.resolve(n);
      if (ts.isCallExpression(resolved) && /^(?:express|Router|express\.Router)$/.test(resolved.expression.getText())) return resolved;
      if (["app", "router"].includes(n.text)) return b;
    }
  };
  // Resolve cross-file functions and constant argument alternatives before extracting paths.
  for (const file of code) {
    const s = sources.source(file)!;
    walk(s, n => {
      if (isFn(n)) functions.add(n);
      if (file === "server/routes.ts" && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) &&
        ["registerRoutes", "registerEarlyRoutes"].includes(n.expression.name.text)) {
        for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
          if (ts.isForOfStatement(p) && p.expression.getText() === "componentStartups") hostHooks.set(n.expression.name.text, n);
        }
      }
      if (ts.isCallExpression(n) && (
        /^(?:register|setup|start|bootstrap|install)/.test(n.expression.getText()) ||
        n.arguments.some(a => ts.isIdentifier(a) && receiver(a)))) {
        const target = sources.resolve(n.expression);
        if (isFn(target)) {
          calls.push({ node: n, fn: registrationOwner(n), target });
          if (runtime(file)) target.parameters.forEach((p, i) => {
            const values = sources.values(n.arguments[i]);
            if (values.length) env.set(p, [...(env.get(p) ?? []), ...values].slice(0, 32));
          });
        }
      }
      // The oneoff framework delegates a GET registrar, not an Express object.
      if (ts.isPropertyAssignment(n) && n.name.getText() === "registerReadRoutes") {
        const target = sources.resolve(n.initializer);
        if (isFn(target) && target.parameters[0]) callbackGet.add(target.parameters[0]);
        unresolvedSurfaces.push({ ...location(n), reason: "Oneoff GET registrar callback; literal declarations inventoried, runtime plugin availability unresolved" });
      }
    });
  }
  const roots = new Map<Fn, Location[]>();
  const seed = (f: ts.Node | undefined, evidence: Location) => {
    if (f && isFn(f)) roots.set(f, [...(roots.get(f) ?? []), evidence]);
  };
  for (const c of calls) {
    // Entry/bootstrap calls are evidence, not a name-only declaration assumption.
    if (["server/index.ts", "server/production-entry.ts"].includes(c.node.getSourceFile().fileName) &&
      (!c.fn || ["startApp", "bootstrapApp", "setupVite", "serveStatic"].includes(c.node.expression.getText()))) seed(c.target, location(c.node));
  }
  // bootstrapApp is passed through the production worker loader on some builds.
  const boot = sources.exported("server/app-init.ts", "bootstrapApp");
  if (boot && !roots.has(boot as Fn) && calls.some(c => c.target === boot)) seed(boot, location(calls.find(c => c.target === boot)!.node));
  const generated = files.get("server/generated/component-startups.ts") ?? "";
  const browserGenerated = files.get("client/src/generated/component-contributions.ts") ?? "";
  const componentEvidence = new Map<string, Location[]>();
  for (const m of sources.manifests) {
    if (m.startup) for (const name of ["registerRoutes", "registerEarlyRoutes"]) {
      const f = sources.exported(m.startup, name);
      if (f && isFn(f)) {
        manifestHooks.add(f);
        const host = hostHooks.get(name);
        if (host) calls.push({ node: host, fn: registrationOwner(host), target: f,
          evidence: { file: m.file, line: 1, expression: `manifest startup ${m.startup}; host contribution.${name}(app); generated corroboration=${generated.includes(m.startup.replace(/\.tsx?$/, ""))}` } });
        else unresolvedSurfaces.push({ ...location(f), reason: `Manifest startup ${name} has no modeled host invocation` });
      }
    }
    if (m.client) componentEvidence.set(m.client, [{ file: m.file, line: 1,
      expression: `manifest client ${m.client}; App maps contribution.routes; generated corroboration=${browserGenerated.includes(m.client.replace(/\.tsx?$/, ""))}` }]);
  }
  // Parent-child delegation graph; never mark a separately stored callback mounted.
  const reached = new Map(roots);
  for (let depth = 0; depth < 12; depth++) {
    let changed = false;
    for (const c of calls) if (c.fn && reached.has(c.fn) && !reached.has(c.target)) {
      reached.set(c.target, [...reached.get(c.fn)!.slice(0, 4), location(c.node), ...(c.evidence ? [c.evidence] : [])]); changed = true;
    }
    if (!changed) break;
    if (depth === 11) unresolvedSurfaces.push({ file: "server/app-init.ts", line: 1, expression: "registration graph",
      reason: "Registration propagation reached depth limit 12; unreached functions remain unresolved/unmounted, never inferred mounted" });
  }
  const incoming = new Set(calls.map(c => c.target));
  function status(n: ts.Node): Pick<Route, "registration" | "registrationEvidence" | "registrationReason"> {
    const f = registrationOwner(n), file = n.getSourceFile().fileName;
    if (f && reached.has(f)) return { registration: "mounted", registrationEvidence: reached.get(f)!,
      registrationReason: "Bounded call chain from server entry or manifest startup; conditional/role/component gates not evaluated" };
    if (!f && ["server/index.ts", "server/production-entry.ts"].includes(file)) return { registration: "mounted",
      registrationEvidence: [location(n)], registrationReason: "Server entry top-level registration" };
    const uncertain = !!f && (incoming.has(f) || manifestHooks.has(f) || ts.isMethodDeclaration(f) ||
      !ts.isFunctionDeclaration(f) || callbackGet.has(f.parameters[0]));
    return { registration: uncertain ? "unresolved" : "unmounted", registrationEvidence: f ? [location(f)] : [],
      registrationReason: uncertain ? "Stored callback, class/provider dispatch or disconnected call chain; registration unresolved"
        : "No call from modeled registration roots detected; not proof this declaration is unreachable" };
  }
  const add = (n: ts.Node, pathNode: ts.Node | undefined, kind: Route["kind"], method: string | null, recv?: ts.Node,
    special?: Pick<Route, "registration" | "registrationEvidence" | "registrationReason">) => {
    const resolved = pathNode && sources.resolve(pathNode);
    const values = resolved && ts.isArrayLiteralExpression(resolved)
      ? resolved.elements.flatMap(e => { const v = sources.values(e, env); return v.length ? v : [{ text: "{?}", dynamic: true }]; }) : sources.values(pathNode, env);
    for (const v of values.length ? values : [{ text: "", dynamic: true }]) {
      const path = v.text === "*" ? "*" : normalize(v.text);
      const route: Route = { ...location(n), id: "", kind, method, path,
        pathExpression: pathNode?.getText().slice(0, 300) ?? "(no path)", dynamic: v.dynamic,
        ...(special ?? status(n)), classification: "unresolved", confidence: "low",
        consumers: [], secondaryReferences: [], externalEvidence: [] };
      declarations.push({ node: n, route, receiver: recv, fn: registrationOwner(n) });
    }
  };
  for (const file of code) {
    const s = sources.source(file)!;
    walk(s, n => {
      if (ts.isCallExpression(n)) {
        let method: string | undefined, recv: ts.Node | undefined, pathNode: ts.Node | undefined;
        let expr = unwrap(n.expression);
        if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
          const object = expr.expression;
          recv = receiver(object);
          const methods = ts.isPropertyAccessExpression(expr) ? [expr.name.text]
            : sources.values(expr.argumentExpression, env).map(v => v.text);
          // Express router.route(path).get(...).post(...)
          let chain = object;
          while (ts.isCallExpression(chain) && ts.isPropertyAccessExpression(chain.expression) &&
            verbs.has(chain.expression.name.text)) chain = chain.expression.expression;
          if (!recv && ts.isCallExpression(chain) && ts.isPropertyAccessExpression(chain.expression) &&
            chain.expression.name.text === "route") {
            recv = receiver(chain.expression.expression); pathNode = chain.arguments[0];
          }
          if (recv) {
            if (!runtime(file)) {
              if (methods.some(m => verbs.has(m))) excluded.push({ ...location(n), reason: `${scope(file)} route fixture/declaration, not production inventory` });
              return;
            }
            for (method of methods) if (verbs.has(method)) {
              // Express app.get(setting) is not a route declaration.
              if (!pathNode && n.arguments.length < 2) continue;
              let routePath = pathNode ?? n.arguments[0];
              // Preserve correlation in app[preview ? "post" : "put"]
              // (preview ? `${path}/preview` : path), not a cross product.
              if (ts.isElementAccessExpression(expr) && expr.argumentExpression && routePath) {
                const verbChoice = unwrap(expr.argumentExpression), pathChoice = unwrap(routePath);
                if (ts.isConditionalExpression(verbChoice) && ts.isConditionalExpression(pathChoice) &&
                  verbChoice.condition.getText() === pathChoice.condition.getText()) {
                  const trueMethods = sources.values(verbChoice.whenTrue, env).map(v => v.text);
                  const falseMethods = sources.values(verbChoice.whenFalse, env).map(v => v.text);
                  if (trueMethods.includes(method) && !falseMethods.includes(method)) routePath = pathChoice.whenTrue;
                  if (falseMethods.includes(method) && !trueMethods.includes(method)) routePath = pathChoice.whenFalse;
                }
              }
              add(n, routePath, "http", method.toUpperCase(), recv);
            }
            if (!methods.length) unresolvedSurfaces.push({ ...location(n), reason: "Computed Express method unresolved" });
            if ((!methods.length || methods.includes("{?}")) && n.arguments.length >= 2 && ts.isElementAccessExpression(expr)) {
              add(n, pathNode ?? n.arguments[0], "http", "UNKNOWN", recv);
            }
            if (methods.includes("use")) {
              const prefix = sources.values(n.arguments[0], env);
              for (const arg of n.arguments.slice(prefix.length ? 1 : 0)) {
                const r = sources.resolve(arg);
                if (receiver(arg)) {
                  for (const p of prefix.length ? prefix : [{ text: "", dynamic: false }]) mounts.push({
                    ...location(n), router: receiver(arg)!, receiver: recv, prefix: p.dynamic ? null : p.text, fn: registrationOwner(n) });
                } else if (!ts.isArrowFunction(r) && !ts.isFunctionExpression(r)) {
                  excluded.push({ ...location(arg), reason: "Express use middleware/non-router argument; not a route declaration (opaque router factories remain a coverage gap)" });
                }
              }
              if (prefix.some(p => p.text === "*")) excluded.push({ ...location(n), reason: "SPA/middleware catch-all, not a page route or consumer" });
            }
          }
        } else if (ts.isIdentifier(expr) && callbackGet.has(binding(expr)) && runtime(file)) {
          add(n, n.arguments[0], "http", "GET", undefined, { registration: "unresolved",
            registrationEvidence: [location(binding(expr))], registrationReason: "Oneoff registerReadRoutes GET callback; dispatcher offers it, plugin registration/availability not proven" });
        }
      }
      if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && /(?:^|\.)Route$/.test(n.tagName.getText())) {
        const p = n.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.getText() === "path");
        if (!runtime(file)) { excluded.push({ ...location(n), reason: "Non-production browser route fixture" }); return; }
        if (!p || !ts.isJsxAttribute(p) || !p.initializer) { excluded.push({ ...location(n), reason: "Wouter no-path fallback, no identifiable declared URL" }); return; }
        const expr = ts.isJsxExpression(p.initializer) ? p.initializer.expression : p.initializer;
        const projection = expr?.getText() === "route.path" || expr?.getText() === "path" &&
          owner(n)?.parent.getText().includes("componentBrowserContributions");
        if (projection && file === "client/src/App.tsx") {
          excluded.push({ ...location(n), reason: "Component route projection; inventory derives declarations independently from physical manifests" }); return;
        }
        add(n, expr, "page", null, undefined, file === "client/src/App.tsx" ? {
          registration: "mounted", registrationEvidence: [location(n)], registrationReason: "Main Wouter switch declaration; auth/conditional rendering not evaluated",
        } : { registration: "unresolved", registrationEvidence: [location(n)], registrationReason: "Nested/non-main Wouter declaration; render ancestry not proven" });
      }
      if (ts.isPropertyAssignment(n) && n.name.getText() === "path" && prop(n.parent, "page") && runtime(file)) {
        // Only the component routes array is a route declaration.
        let p: ts.Node | undefined = n.parent;
        while (p && !(ts.isPropertyAssignment(p) && p.name.getText() === "routes")) p = p.parent;
        const browserHost = /componentBrowserContributions[\s\S]*?\.routes/.test(files.get("client/src/App.tsx") ?? "") &&
          /<Route\b[^>]*path=\{(?:path|route\.path)\}/.test(files.get("client/src/App.tsx") ?? "");
        if (p) add(n, n.initializer, "page", null, undefined, {
          registration: componentEvidence.has(file) && browserHost ? "mounted" : "unresolved",
          registrationEvidence: componentEvidence.get(file) ?? [location(n)],
          registrationReason: componentEvidence.has(file) && browserHost ? "Physical manifest browser contribution rendered by App; component gates not evaluated" : "Contribution without direct manifest ownership or recognized host renderer; registration unresolved",
        });
      }
    });
  }
  // Prefix the few Router mounts present, including cross-file default exports.
  function prefixes(recv: ts.Node, seen = new Set<ts.Node>()): { path: string | null; evidence: Location[]; mounted: boolean }[] {
    if (seen.has(recv) || seen.size > 8) return [{ path: null, evidence: [], mounted: false }];
    seen = new Set(seen).add(recv);
    const ms = mounts.filter(m => m.router === recv);
    if (!ms.length) {
      const isRouter = ts.isCallExpression(recv) && /Router/.test(recv.expression.getText()) ||
        ts.isParameter(recv) && /\bRouter\b/.test(recv.type?.getText() ?? "");
      return [{ path: isRouter ? null : "", evidence: [], mounted: !isRouter }];
    }
    return ms.flatMap(m => prefixes(m.receiver, seen).map(p => ({
      path: p.path === null || m.prefix === null ? null : `${p.path}/${m.prefix}`.replace(/\/+/g, "/").replace(/\/$/, ""),
      evidence: [...p.evidence, locationFrom(m)], mounted: p.mounted && statusNode(m).registration === "mounted",
    })));
  }
  const locationFrom = (m: Mount): Location => ({ file: m.file, line: m.line, expression: m.expression });
  const statusNode = (m: Mount) => m.fn && reached.has(m.fn) ? { registration: "mounted" } : { registration: "unresolved" };
  const routes: Route[] = [];
  for (const d of declarations) {
    for (const prefix of d.receiver ? prefixes(d.receiver) : [{ path: "", evidence: [], mounted: true }]) {
      const r = { ...d.route, registrationEvidence: [...d.route.registrationEvidence, ...prefix.evidence] };
      if (prefix.path === null) { r.path = null; r.registration = "unresolved"; r.registrationReason += "; router mount prefix unresolved"; }
      else if (prefix.path && r.path) r.path = normalize(`${prefix.path}/${r.path}`);
      if (!prefix.mounted && r.registration === "mounted") { r.registration = "unresolved"; r.registrationReason += "; mount registration unresolved"; }
      routes.push(r);
    }
  }
  const consumerData = consumers(sources, code, env);
  const runtimeConsumers = consumerData.consumers.filter(c => c.scope === "runtime");
  const runtimeBuckets = new Map<string, Consumer[]>();
  for (const c of runtimeConsumers) if (c.path) {
    const k = `${c.kind}:${segments(c.path).length}`;
    if (!runtimeBuckets.has(k)) runtimeBuckets.set(k, []);
    runtimeBuckets.get(k)!.push(c);
  }
  const secondary = new Map<string, Location[]>();
  // Test/tool/docs references are search evidence only, never proof of use.
  for (const [file, text] of files) if (scope(file) !== "runtime") {
    const lines = text.split("\n");
    lines.forEach((line, i) => {
      const paths = line.match(/\/[a-zA-Z0-9_][a-zA-Z0-9_/:.${}?*+-]*/g) ?? [];
      for (const path of paths) {
        const p = normalize(path.replace(/[.;]+$/, ""));
        if (!p) continue;
        if (!secondary.has(p)) secondary.set(p, []);
        secondary.get(p)!.push({ file, line: i + 1, expression: line.trim().slice(0, 220) });
      }
    });
  }
  const secondaryBuckets = new Map<number, [string, Location[]][]>();
  for (const [path, refs] of secondary) {
    const length = segments(path).length;
    if (!secondaryBuckets.has(length)) secondaryBuckets.set(length, []);
    secondaryBuckets.get(length)!.push([path, refs]);
  }
  const external = (r: Route): Route["externalEvidence"] => {
    const reasons: string[] = [];
    if (r.file === "server/modules/webservices/index.ts" && r.path?.includes(":configRef/:operation")) reasons.push("External service dispatcher; plugin configuration/alias and operation are runtime data; see web-service operation declarations");
    if (/server\/auth\/providers\/(?:saml|okta|replit)\.ts$/.test(r.file) &&
      (r.path === null || /(?:callback|saml\/(?:login|metadata|complete))/.test(r.path))) reasons.push("Identity-provider callback/metadata/login entry; provider configuration and external IdP clients not visible to this scan");
    if (["/api/callback", "/api/login", "/api/logout", "/api/auth/saml/callback"].includes(r.path ?? "") && r.file === "server/auth/index.ts") reasons.push("Authentication provider redirect entry; external IdP redirect and existing sessions are not in-repository consumers");
    if (r.file === "server/modules/ledger/payment-attempts.ts" && r.path === "/api/ledger/payment-gateways/:gatewayConfigId/webhook") reasons.push("Payment gateway webhook contract; remote delivery configuration must be verified, declaration does not prove traffic");
    if (r.file === "server/services/boot/status-http.ts") reasons.push("Boot status/probe address declared in BOOT_STATUS_PATHS; deployment callers may live outside this repository");
    if (r.file === "server/modules/comm.ts" && /^\/api\/comm\/statuscallback(?:\/|$)/.test(r.path ?? "")) reasons.push("Communication delivery-status callback; sender supplies status callback to vendor; external vendor configuration/traffic not observed");
    return reasons.map(reason => ({ file: r.file, line: r.line, expression: r.pathExpression, reason }));
  };
  const dedup = new Map<string, Route>();
  for (const r of routes) {
    r.id = `${r.file}:${r.line}:${r.kind}:${r.method ?? "PAGE"}:${r.path ?? r.pathExpression}`;
    if (dedup.has(r.id)) continue;
    r.externalEvidence = external(r);
    if (r.path) {
      for (const c of runtimeBuckets.get(`${r.kind}:${segments(r.path).length}`) ?? []) {
        if (!c.path || c.kind !== r.kind || r.kind === "http" && c.method !== r.method && r.method !== "ALL" && c.method !== "UNKNOWN") continue;
        const matched = match(r.path, c.path);
        if (matched) r.consumers.push({ id: c.id, match: c.dynamic || r.dynamic || c.method === "UNKNOWN" ? "possible" : matched });
      }
      r.secondaryReferences = [...(secondary.get(r.path) ?? [])];
      if (r.path.includes(":") || r.path.includes("{?}")) for (const [path, refs] of secondaryBuckets.get(segments(r.path).length) ?? []) {
        if (path !== r.path && match(r.path, path)) r.secondaryReferences.push(...refs);
      }
      // Include recognized non-production sinks for parameterized paths.
      for (const c of consumerData.consumers) if (c.scope !== "runtime" && c.path && c.kind === r.kind &&
        (r.kind === "page" || c.method === r.method || r.method === "ALL") && match(r.path, c.path)) r.secondaryReferences.push(c);
    }
    r.classification = r.consumers.some(c => c.match === "exact") ? "consumer-exact" : r.consumers.length ? "consumer-possible"
      : r.externalEvidence.length ? "external-entry" : !r.path || r.dynamic || r.method === "UNKNOWN" || r.registration === "unresolved" || /[*()[\]]/.test(r.path)
        ? "unresolved" : r.secondaryReferences.length ? "secondary-only" : "no-consumer";
    r.confidence = r.classification === "consumer-exact" && r.registration === "mounted" ? "high"
      : r.classification === "unresolved" ? "low" : "medium";
    dedup.set(r.id, r);
  }
  // Every operation declaration is retained, rather than pretending the dispatcher is exhaustive.
  const pluginOperations: (Location & { reason: string; operations: { name: string; methods: string[]; declaration: Location }[] })[] = [];
  for (const file of code.filter(f => runtime(f) && /web-service/.test(f))) {
    walk(sources.source(file)!, n => {
      if (ts.isPropertyAssignment(n) && n.name.getText() === "operations" &&
        ts.isCallExpression(n.parent.parent) && /registerWebServicePlugin/.test(n.parent.parent.expression.getText())) {
        const array = sources.resolve(n.initializer);
        const operations = ts.isArrayLiteralExpression(array) ? array.elements.map(e => ({
          name: sources.values(prop(e, "name"), env)[0]?.text ?? `UNRESOLVED: ${prop(e, "name")?.getText() ?? e.getText().slice(0, 100)}`,
          methods: (() => { const m = prop(e, "methods"); const a = m && sources.resolve(m); return a && ts.isArrayLiteralExpression(a) ? a.elements.flatMap(e => sources.values(e, env).map(v => v.text)) : ["UNRESOLVED"]; })(),
          declaration: location(e),
        })) : [];
        pluginOperations.push({
          ...location(n), operations, reason: "Web-service operation declaration; public configRef/alias is runtime data, not a statically enumerable URL" });
      }
    });
  }
  const result = [...dedup.values()].sort((a, b) => compare(a.kind, b.kind) || compare(a.path ?? "~", b.path ?? "~") ||
    compare(a.method ?? "", b.method ?? "") || compare(a.file, b.file) || a.line - b.line);
  const counts = (field: "classification" | "registration" | "kind") => Object.fromEntries(sorted(result.map(r => r[field])).map(k => [k, result.filter(r => r[field] === k).length]));
  return {
    schemaVersion: 1, routes: result, ...consumerData, excluded, unresolvedSurfaces, pluginOperations,
    components: sources.manifests, summary: { total: result.length, classification: counts("classification"), registration: counts("registration"), kind: counts("kind"),
      files: files.size, codeFiles: code.length, consumers: consumerData.consumers.length, unresolvedConsumers: consumerData.unresolvedConsumers.length,
      excluded: excluded.length, unresolvedSurfaces: unresolvedSurfaces.length, pluginOperationDeclarations: pluginOperations.length },
    resolutionGaps: [...sources.resolutionGaps.values()],
    coverage: {
      syntaxCandidates: code, syntaxPrefilterExcluded: allCode.filter(f => !code.includes(f)),
      lazilyParsedFiles: sorted(sources.units.keys()),
      note: "Vocabulary-prefiltered files remain in source hashes and secondary literal searches; imported constants are parsed lazily. Unsupported syntax is not proof of no routes.",
      limits: { registrationDepth: 12, expressionDepth: 10, importDepth: 8, valueAlternatives: 32 },
    },
    sources: [...files].map(([file, text]) => ({ file, sha256: hash(text) })).sort((a, b) => compare(a.file, b.file)),
  };
}
export type Audit = ReturnType<typeof analyze>;
