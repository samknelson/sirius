#!/usr/bin/env tsx
/**
 * PostgreSQL diagnostics belong to shared/utils/database-error.ts. Business
 * decisions (SQLSTATE/constraint comparisons) still belong to the caller.
 *
 * This is a source rule, not a typecheck: a file-local symbol table follows
 * const aliases, destructuring and imported helper names without loading the
 * application or resolving its optional components. Comments and strings are
 * not code. Filesystem/vendor codes are not SQLSTATEs and remain unrestricted.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const HELPER = "shared/utils/database-error.ts";
const SQLSTATE = /^(?:[0-9]{2}|F0|HV|P0|XX)[0-9A-Z]{3}$/;
const PG_FIELDS = new Set(["constraint", "sqlState", "sqlstate"]);
type Origin = { inspected: boolean; field?: string };
export interface Violation { file: string; line: number; text: string }

function unwrap(node: ts.Node): ts.Node {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node)) node = node.expression;
  return node;
}

function property(node: ts.Node): { object: ts.Expression; name: string } | undefined {
  if (ts.isPropertyAccessExpression(node)) return { object: node.expression, name: node.name.text };
  if (ts.isElementAccessExpression(node) && node.argumentExpression &&
    ts.isStringLiteralLike(node.argumentExpression)) {
    return { object: node.expression, name: node.argumentExpression.text };
  }
}

/** Exported for inexpensive, temporary source probes; no separate test gate. */
export function inspectSource(file: string, content: string): Violation[] {
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true,
    /\.[jt]sx$/.test(file) ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const host = ts.createCompilerHost({ noLib: true, noResolve: true });
  host.getSourceFile = (name) => name === file ? source : undefined;
  const program = ts.createProgram([file], { noLib: true, noResolve: true, allowJs: true }, host);
  const checker = program.getTypeChecker();
  const symbol = (node: ts.Node) => checker.getSymbolAtLocation(node);

  function isHelperModule(node: ts.Node): boolean {
    if (!ts.isStringLiteral(node)) return false;
    if (node.text === "@shared/utils/database-error") return true;
    return node.text.startsWith(".") &&
      resolve(dirname(file), node.text).replace(/\.[cm]?[jt]s$/, "") === resolve(HELPER).slice(0, -3);
  }

  function imported(node: ts.Node, name: string): boolean {
    node = unwrap(node);
    const access = property(node);
    if (access?.name === name) {
      return !!symbol(access.object)?.declarations?.some((d) =>
        ts.isNamespaceImport(d) && isHelperModule(d.parent.parent.moduleSpecifier));
    }
    if (ts.isQualifiedName(node) && node.right.text === name) {
      return !!symbol(node.left)?.declarations?.some((d) =>
        ts.isNamespaceImport(d) && isHelperModule(d.parent.parent.moduleSpecifier));
    }
    return !!symbol(node)?.declarations?.some((d) =>
      ts.isImportSpecifier(d) && (d.propertyName ?? d.name).text === name &&
      isHelperModule(d.parent.parent.parent.moduleSpecifier));
  }

  function infoType(node: ts.TypeNode | undefined): boolean {
    if (!node) return false;
    if (ts.isParenthesizedTypeNode(node)) return infoType(node.type);
    if (ts.isUnionTypeNode(node)) {
      return node.types.some(infoType) && node.types.every((t) =>
        infoType(t) || t.kind === ts.SyntaxKind.UndefinedKeyword ||
        (ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword));
    }
    return ts.isTypeReferenceNode(node) && imported(node.typeName, "DatabaseErrorInfo");
  }

  function constant(declaration: ts.VariableDeclaration | ts.BindingElement): boolean {
    let node: ts.Node = declaration;
    while (ts.isBindingElement(node) || ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node)) {
      node = node.parent;
    }
    return ts.isVariableDeclaration(node) && ts.isVariableDeclarationList(node.parent) &&
      !!(node.parent.flags & ts.NodeFlags.Const);
  }

  function origin(node: ts.Node, seen = new Set<ts.Node>()): Origin | undefined {
    node = unwrap(node);
    if (seen.has(node)) return undefined;
    seen.add(node);
    if (ts.isCallExpression(node) && imported(node.expression, "getDatabaseError")) {
      return { inspected: true };
    }
    if (ts.isBinaryExpression(node) && [
      ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken,
    ].includes(node.operatorToken.kind)) {
      const left = origin(node.left, new Set(seen));
      const right = origin(node.right, new Set(seen));
      // Follow fallback chains, but never let an inspected branch bless a raw
      // branch. This catches `err.code ?? err.cause?.code` as well as aliases.
      if (left && right && left.field === right.field) {
        return { inspected: left.inspected && right.inspected, field: left.field };
      }
      const value = left ?? right;
      const fallback = unwrap(left ? node.right : node.left);
      const emptyFallback = ts.isStringLiteralLike(fallback) || ts.isNumericLiteral(fallback) ||
        fallback.kind === ts.SyntaxKind.NullKeyword ||
        (ts.isIdentifier(fallback) && fallback.text === "undefined");
      return value ? { ...value, inspected: value.inspected && emptyFallback } : undefined;
    }
    const access = property(node);
    if (access) {
      const base = origin(access.object, seen);
      return { inspected: base?.inspected === true && !base.field, field: access.name };
    }
    if (!ts.isIdentifier(node)) return undefined;
    const declaration = symbol(node)?.valueDeclaration;
    if (!declaration) return undefined;
    if (ts.isParameter(declaration) && infoType(declaration.type)) return { inspected: true };
    if (ts.isVariableDeclaration(declaration) && declaration.initializer && constant(declaration)) {
      return origin(declaration.initializer, seen);
    }
    if (ts.isBindingElement(declaration) && constant(declaration) &&
      ts.isObjectBindingPattern(declaration.parent)) {
      const owner = declaration.parent.parent;
      const base = ts.isVariableDeclaration(owner) && owner.initializer
        ? origin(owner.initializer, seen) : undefined;
      const key = declaration.propertyName ?? declaration.name;
      if (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) {
        return { inspected: base?.inspected === true && !base.field, field: key.text };
      }
    }
    return undefined;
  }

  function hasSqlstate(node: ts.Node, seen = new Set<ts.Node>()): boolean {
    node = unwrap(node);
    if (seen.has(node)) return false;
    seen.add(node);
    if (ts.isStringLiteralLike(node)) return SQLSTATE.test(node.text);
    if (ts.isIdentifier(node)) {
      const d = symbol(node)?.valueDeclaration;
      return !!d && ts.isVariableDeclaration(d) && constant(d) && !!d.initializer &&
        hasSqlstate(d.initializer, seen);
    }
    if (ts.isArrayLiteralExpression(node)) return node.elements.some((e) => hasSqlstate(e, new Set(seen)));
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "Set") {
      return !!node.arguments?.some((arg) => hasSqlstate(arg, new Set(seen)));
    }
    return false;
  }

  const violations = new Map<number, Violation>();
  function report(node: ts.Node): void {
    const start = node.getStart(source);
    violations.set(start, {
      file,
      line: source.getLineAndCharacterOfPosition(start).line + 1,
      text: node.getText(source).replace(/\s+/g, " ").slice(0, 160),
    });
  }
  function checkCode(node: ts.Node): void {
    const value = origin(node);
    if (value && !value.inspected && value.field === "code") report(node);
  }
  function visit(node: ts.Node): void {
    // PostgreSQL-specific fields do not need a SQLSTATE literal to identify
    // them; code alone is ambiguous (ENOENT, Stripe, HTTP, domain errors).
    const access = property(node);
    if (access && PG_FIELDS.has(access.name) && !origin(node)?.inspected) report(node);
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const key = node.propertyName ?? node.name;
      if ((ts.isIdentifier(key) || ts.isStringLiteralLike(key)) && PG_FIELDS.has(key.text) &&
        !origin(node.name)?.inspected) report(node);
    }
    if (ts.isBinaryExpression(node) && [
      ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ].includes(node.operatorToken.kind)) {
      if (hasSqlstate(node.left)) checkCode(node.right);
      if (hasSqlstate(node.right)) checkCode(node.left);
    }
    if (ts.isSwitchStatement(node) && node.caseBlock.clauses.some((c) =>
      ts.isCaseClause(c) && hasSqlstate(c.expression))) checkCode(node.expression);
    if (ts.isCallExpression(node)) {
      const call = property(node.expression);
      if (call && ["includes", "indexOf", "has"].includes(call.name) &&
        hasSqlstate(call.object)) node.arguments.forEach(checkCode);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return [...violations.values()];
}

function isScanned(file: string): boolean {
  return /^(?:server|shared|client|components|scripts)\//.test(file) &&
    /\.[cm]?[jt]sx?$/.test(file) && !/\.d\.[cm]?ts$/.test(file) &&
    !/(?:^|\/)(?:tests?|__tests__|__fixtures__|fixtures|archive|archived|node_modules|dist)\//.test(file) &&
    !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file) &&
    file !== HELPER;
}

function main(): void {
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).split("\0");
  const violations: Violation[] = [];
  let scanned = 0;
  for (const file of new Set(files)) {
    if (!isScanned(file) || !existsSync(file)) continue;
    const content = readFileSync(file, "utf8");
    scanned++;
    if (/\b(?:code|constraint|sqlState|sqlstate)\b/.test(content)) {
      violations.push(...inspectSource(file, content));
    }
  }
  if (!violations.length) {
    console.log(`[check-database-error-inspection] OK — ${scanned} production-source files scanned.`);
    return;
  }
  console.error([
    "[check-database-error-inspection] FAILED",
    ...violations.map((v) => `  ${v.file}:${v.line}  ${v.text}`),
    "",
    `Obtain PostgreSQL diagnostics through getDatabaseError(error) from ${HELPER}.`,
    "Compare the returned code/constraint in the business caller; do not inspect raw errors or cause chains.",
    "Filesystem and vendor error codes are not PostgreSQL SQLSTATEs and are not restricted.",
  ].join("\n"));
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
