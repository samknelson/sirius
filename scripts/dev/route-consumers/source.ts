/** Bounded syntax resolution only. Never import application modules. */
import ts from "typescript";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, posix, resolve } from "node:path";

export interface Location { file: string; line: number; expression: string }
export interface Value { text: string; dynamic: boolean }
export type Scope = "runtime" | "test" | "tool" | "documentation" | "generated";
export const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const sorted = (a: Iterable<string>) => [...new Set(a)].sort(compare);
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function scope(file: string): Scope {
  if (file.startsWith("docs/")) return "documentation";
  if (/(?:^|\/)(?:tests?|__tests__|fixtures|__fixtures__)\//.test(file) || /\.(?:test|spec)\./.test(file)) return "test";
  if (/(?:^|\/)generated\//.test(file)) return "generated";
  if (/(?:^|\/)scripts\//.test(file)) return "tool";
  return /\.(?:md|ya?ml|json|sh|html)$/.test(file) ? "documentation" : "runtime";
}
export function unwrap(n: ts.Node): ts.Node {
  while (ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isParenthesizedExpression(n) ||
    ts.isNonNullExpression(n) || ts.isAwaitExpression(n) || ts.isTypeAssertionExpression(n)) n = n.expression;
  return n;
}
export function walk(n: ts.Node, visit: (n: ts.Node) => void): void {
  visit(n); ts.forEachChild(n, c => walk(c, visit));
}
export function prop(n: ts.Node | undefined, name: string): ts.Expression | undefined {
  if (!n) return;
  n = unwrap(n);
  if (ts.isObjectLiteralExpression(n)) {
    const p = n.properties.find(p => p.name?.getText().replace(/^["']|["']$/g, "") === name);
    if (p && ts.isPropertyAssignment(p)) return p.initializer;
    if (p && ts.isShorthandPropertyAssignment(p)) return p.name;
  }
}
export type Fn = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction | ts.MethodDeclaration;
export function isFn(n: ts.Node): n is Fn {
  return ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);
}
export function owner(n: ts.Node): Fn | undefined {
  for (let p = n.parent; p; p = p.parent) if (isFn(p)) return p;
}
export function location(n: ts.Node): Location {
  const s = n.getSourceFile();
  return { file: s.fileName, line: s.getLineAndCharacterOfPosition(n.getStart(s)).line + 1,
    expression: n.getText(s).replace(/\s+/g, " ").slice(0, 220) };
}
export interface Unit { source: ts.SourceFile; text: string; bindings: Map<ts.Node, Map<string, ts.Node>> }
export class Sources {
  units = new Map<string, Unit>();
  resolutionGaps = new Map<string, Location & { reason: string }>();
  manifests: { file: string; startup?: string; contributions?: string; client?: string }[] = [];
  constructor(readonly root: string, readonly files: Map<string, string>) {
    // Independently enumerate physical components, never use a generated allowlist.
    const directory = resolve(root, "components");
    if (existsSync(directory)) for (const d of readdirSync(directory, { withFileTypes: true }).filter(d => d.isDirectory()).sort((a, b) => compare(a.name, b.name))) {
      const file = `components/${d.name}/component.json`;
      if (!files.has(file)) throw new Error(`Component manifest not enumerated: ${file}`);
      const m = JSON.parse(files.get(file)!);
      const target = (value?: string) => {
        if (!value) return undefined;
        const path = posix.normalize(`components/${d.name}/${value}`);
        if (!path.startsWith(`components/${d.name}/`) || !files.has(path)) throw new Error(`Missing/invalid manifest source: ${path}`);
        return path;
      };
      this.manifests.push({ file, startup: target(m.startup), contributions: target(m.contributions), client: target(m.client) });
    }
  }
  source(file: string): ts.SourceFile | undefined {
    if (!this.files.has(file)) return;
    if (!this.units.has(file)) {
      const text = this.files.get(file)!;
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true,
        file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const errors = (source as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics;
      if (errors.length) throw new Error(`Parse failure in ${file}: ${ts.flattenDiagnosticMessageText(errors[0].messageText, " ")}`);
      const bindings = new Map<ts.Node, Map<string, ts.Node>>();
      const add = (container: ts.Node, name: string, node: ts.Node) => {
        if (!bindings.has(container)) bindings.set(container, new Map());
        bindings.get(container)!.set(name, node);
      };
      const container = (n: ts.Node): ts.Node => {
        for (let p = n.parent; p; p = p.parent) if (ts.isBlock(p) || isFn(p) || ts.isSourceFile(p)) return p;
        return source;
      };
      walk(source, n => {
        if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) add(container(n), n.name.text, n);
        if (ts.isParameter(n) && ts.isIdentifier(n.name)) add(n.parent, n.name.text, n);
        if (ts.isFunctionDeclaration(n) && n.name) add(container(n), n.name.text, n);
        if (ts.isImportSpecifier(n) || ts.isNamespaceImport(n) || ts.isImportClause(n) && n.name) add(source, n.name!.text, n);
        if (ts.isBindingElement(n) && ts.isIdentifier(n.name)) add(container(n), n.name.text, n);
      });
      this.units.set(file, { source, text, bindings });
    }
    return this.units.get(file)!.source;
  }
  module(from: string, spec: string): string | undefined {
    let path = spec.startsWith(".") ? posix.normalize(`${posix.dirname(from)}/${spec}`)
      : spec.startsWith("@/") ? `client/src/${spec.slice(2)}`
        : spec.startsWith("@shared/") ? `shared/${spec.slice(8)}` : undefined;
    if (!path) return;
    path = path.replace(/\.js$/, "");
    return [path, ...[".ts", ".tsx", ".mts", ".js", ".jsx", "/index.ts", "/index.tsx"].map(e => path + e)].find(p => this.files.has(p));
  }
  binding(n: ts.Node, name: string): ts.Node | undefined {
    const bindings = this.units.get(n.getSourceFile().fileName)!.bindings;
    for (let p: ts.Node | undefined = n; p; p = p.parent) {
      const result = bindings.get(p)?.get(name);
      if (result) return result;
    }
  }
  exported(file: string, name: string, depth = 0): ts.Node | undefined {
    if (depth > 8) return;
    const s = this.source(file);
    if (!s) return;
    for (const statement of s.statements) {
      if (ts.isExportAssignment(statement) && name === "default") return this.resolve(statement.expression, depth + 1);
      if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
        const next = this.module(file, statement.moduleSpecifier.text);
        if (!next) continue;
        if (!statement.exportClause) {
          const value = this.exported(next, name, depth + 1);
          if (value) return value;
        } else if (ts.isNamedExports(statement.exportClause)) {
          const e = statement.exportClause.elements.find(e => e.name.text === name);
          if (e) return this.exported(next, (e.propertyName ?? e.name).text, depth + 1);
        }
      }
      if (ts.isFunctionDeclaration(statement) && (statement.name?.text === name ||
        name === "default" && statement.modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword))) return statement;
      if (ts.isVariableStatement(statement)) for (const d of statement.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.name.text === name && d.initializer) return this.resolve(d.initializer, depth + 1);
      }
    }
  }
  resolve(n: ts.Node, depth = 0): ts.Node {
    n = unwrap(n);
    if (depth > 8) { this.gap(n, "Import/alias resolution depth exceeded 8"); return n; }
    if (ts.isIdentifier(n)) {
      const b = this.binding(n, n.text);
      if (!b) return n;
      if (ts.isVariableDeclaration(b) && b.initializer) {
        // Mutable values are never substituted as constants.
        if (!(b.parent.flags & ts.NodeFlags.Const)) return n;
        return this.resolve(b.initializer, depth + 1);
      }
      if (ts.isFunctionDeclaration(b)) return b;
      if (ts.isImportSpecifier(b)) {
        const spec = b.parent.parent.parent.moduleSpecifier;
        const target = ts.isStringLiteral(spec) && this.module(n.getSourceFile().fileName, spec.text);
        return target ? this.exported(target, (b.propertyName ?? b.name).text, depth + 1) ?? n : n;
      }
      if (ts.isImportClause(b) && b.name) {
        const spec = b.parent.moduleSpecifier;
        const target = ts.isStringLiteral(spec) && this.module(n.getSourceFile().fileName, spec.text);
        return target ? this.exported(target, "default", depth + 1) ?? n : n;
      }
      if (ts.isBindingElement(b) && ts.isObjectBindingPattern(b.parent)) {
        const d = b.parent.parent;
        if (ts.isVariableDeclaration(d) && d.initializer) {
          const init = unwrap(d.initializer);
          if (ts.isCallExpression(init) && init.expression.kind === ts.SyntaxKind.ImportKeyword && init.arguments[0] && ts.isStringLiteral(init.arguments[0])) {
            const target = this.module(n.getSourceFile().fileName, init.arguments[0].text);
            if (target) return this.exported(target, (b.propertyName ?? b.name).getText(), depth + 1) ?? n;
          }
        }
      }
    }
    if (ts.isPropertyAccessExpression(n)) {
      if (ts.isIdentifier(n.expression)) {
        const b = this.binding(n, n.expression.text);
        if (b && ts.isNamespaceImport(b)) {
          const spec = b.parent.parent.moduleSpecifier;
          const target = ts.isStringLiteral(spec) && this.module(n.getSourceFile().fileName, spec.text);
          if (target) return this.exported(target, n.name.text, depth + 1) ?? n;
        }
      }
      const value = prop(this.resolve(n.expression, depth + 1), n.name.text);
      if (value) return this.resolve(value, depth + 1);
    }
    return n;
  }
  values(node: ts.Node | undefined, env = new Map<ts.Node, Value[]>(), depth = 0): Value[] {
    if (!node) return [];
    if (depth > 10) { this.gap(node, "Expression resolution depth exceeded 10"); return []; }
    node = unwrap(node);
    if (env.has(node)) return env.get(node)!;
    if (ts.isIdentifier(node)) {
      const b = this.binding(node, node.text);
      if (b && env.has(b)) return env.get(b)!;
      // A finite for-of loop is a bounded source of path alternatives.
      if (b && ts.isVariableDeclaration(b) && ts.isVariableDeclarationList(b.parent) && ts.isForOfStatement(b.parent.parent)) {
        const a = this.resolve(b.parent.parent.expression);
        if (ts.isArrayLiteralExpression(a)) return this.bounded(a.elements.flatMap(e => {
          const v = this.values(e, env, depth + 1);
          return v.length ? v : [{ text: "{?}", dynamic: true }];
        }), node);
      }
    }
    const n = this.resolve(node);
    if (n !== node) return this.values(n, env, depth + 1);
    if (ts.isStringLiteralLike(n) || ts.isNumericLiteral(n)) return [{ text: n.text, dynamic: false }];
    if (ts.isConditionalExpression(n)) return this.bounded([n.whenTrue, n.whenFalse].flatMap(branch => {
      const v = this.values(branch, env, depth + 1);
      return v.length ? v : [{ text: "{?}", dynamic: true }];
    }), n);
    const join = (a: Value[], b: Value[]) => this.bounded(a.flatMap(x => b.map(y => ({ text: x.text + y.text, dynamic: x.dynamic || y.dynamic }))), n);
    if (ts.isTemplateExpression(n)) {
      let values: Value[] = [{ text: n.head.text, dynamic: false }];
      for (const span of n.templateSpans) values = join(values,
        (this.values(span.expression, env, depth + 1).length ? this.values(span.expression, env, depth + 1) : [{ text: "{?}", dynamic: true }])
          .map(v => ({ text: v.text + span.literal.text, dynamic: v.dynamic })));
      return values;
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const a = this.values(n.left, env, depth + 1), b = this.values(n.right, env, depth + 1);
      return a.length || b.length ? join(a.length ? a : [{ text: "{?}", dynamic: true }], b.length ? b : [{ text: "{?}", dynamic: true }]) : [];
    }
    if (ts.isCallExpression(n)) {
      if (["encodeURIComponent", "String"].includes(n.expression.getText())) return this.values(n.arguments[0], env, depth + 1);
      const f = this.resolve(n.expression);
      if (isFn(f) && f.body) {
        // Only trivial single-expression/single-return helpers: no execution.
        const body = ts.isBlock(f.body) && f.body.statements.length === 1 && ts.isReturnStatement(f.body.statements[0])
          ? f.body.statements[0].expression : !ts.isBlock(f.body) ? f.body : undefined;
        if (body) {
          const bound = new Map(env);
          f.parameters.forEach((p, i) => bound.set(p, this.values(n.arguments[i], env, depth + 1)));
          return this.values(body, bound, depth + 1);
        }
      }
    }
    return [];
  }
  gap(n: ts.Node, reason: string): void {
    const at = location(n);
    this.resolutionGaps.set(`${at.file}:${at.line}:${reason}`, { ...at, reason });
  }
  bounded(values: Value[], n: ts.Node): Value[] {
    if (values.length > 32) this.gap(n, `${values.length} value alternatives exceed limit 32; remaining alternatives unresolved`);
    return values.length > 32 ? [...values.slice(0, 32), { text: "{?}", dynamic: true }] : values;
  }
}

export function readSources(root: string): Map<string, string> {
  const files = new Map<string, string>();
  const roots = ["server", "client", "shared", "components", "scripts", "tests", "docs", "deploy", "docker", ".github"];
  const skip = new Set(["node_modules", ".git", ".cache", "dist", "build", ".local"]);
  const visit = (path: string) => {
    for (const d of readdirSync(resolve(root, path), { withFileTypes: true }).sort((a, b) => compare(a.name, b.name))) {
      const p = `${path}/${d.name}`;
      if (d.isDirectory() && !skip.has(d.name) && p !== "docs/audits/routes") visit(p);
      else if (d.isFile() && (/\.[cm]?[jt]sx?$/.test(p) && !/\.d\.ts$/.test(p) || /\.(md|json|ya?ml|sh|html)$/.test(p)) &&
        !p.includes("/route-consumers/") && !/scripts\/(?:tools\/audit-routes|dev\/check-route-consumers)\.ts$/.test(p) &&
        !p.includes("tests/architecture/route-consumers")) files.set(p, readFileSync(resolve(root, p), "utf8"));
    }
  };
  for (const path of roots) if (existsSync(resolve(root, path))) visit(path);
  return files;
}
