#!/usr/bin/env tsx
/**
 * Check Storage Read-Cache Wiring
 *
 * Every `*ReadCacheConfig` value exported under `server/storage/` or
 * `components/<id>/server/storage/` must be passed to
 * `defineStorage({ ..., readCache: <config> })` in its own module.
 *
 * Without this check, declaring a read-cache config in a core or optional
 * component storage module and forgetting to wire it into `defineStorage`
 * would leave the config silently dormant.
 *
 * Usage: npx tsx scripts/dev/check-read-cache-wiring.ts
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const CORE_STORAGE_DIR = "server/storage";
const COMPONENTS_DIR = "components";
const CONFIG_NAME_RE = /ReadCacheConfig$/;

export interface ExportedReadCacheConfig {
  file: string;
  name: string;
  line: number;
}

export interface ReadCacheWiringViolation {
  file: string;
  line: number;
  name: string;
  message: string;
}

export interface ReadCacheWiringResult {
  discovered: ExportedReadCacheConfig[];
  wired: Array<{ file: string; name: string }>;
  violations: ReadCacheWiringViolation[];
}

function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

function unwrap(node: ts.Node): ts.Node {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    node = node.expression;
  }
  return node;
}

function hasExportModifier(node: ts.HasModifiers): boolean {
  return !!ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

function collectBindingIdentifiers(
  name: ts.BindingName,
  source: ts.SourceFile,
  file: string,
  out: ExportedReadCacheConfig[],
): void {
  if (ts.isIdentifier(name)) {
    if (CONFIG_NAME_RE.test(name.text)) {
      const { line } = source.getLineAndCharacterOfPosition(name.getStart(source));
      out.push({ file, name: name.text, line: line + 1 });
    }
    return;
  }
  for (const el of name.elements) {
    if (ts.isBindingElement(el)) {
      collectBindingIdentifiers(el.name, source, file, out);
    }
  }
}

/**
 * Find every `*ReadCacheConfig` value exported directly by a TypeScript source
 * file (ignores type/interface exports and pure re-exports `export ... from`).
 */
export function findExportedReadCacheConfigsInSource(
  file: string,
  content: string,
): ExportedReadCacheConfig[] {
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: ExportedReadCacheConfig[] = [];

  for (const stmt of source.statements) {
    if (ts.isVariableStatement(stmt) && hasExportModifier(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        collectBindingIdentifiers(decl.name, source, file, found);
      }
      continue;
    }

    if (
      ts.isExportDeclaration(stmt) &&
      !stmt.isTypeOnly &&
      !stmt.moduleSpecifier &&
      stmt.exportClause &&
      ts.isNamedExports(stmt.exportClause)
    ) {
      for (const el of stmt.exportClause.elements) {
        if (el.isTypeOnly) continue;
        if (CONFIG_NAME_RE.test(el.name.text)) {
          const { line } = source.getLineAndCharacterOfPosition(el.name.getStart(source));
          found.push({ file, name: el.name.text, line: line + 1 });
        }
      }
    }
  }

  return found;
}

function isRegistryImportSpecifier(specifier: string): boolean {
  return /(?:^|\/)registry(?:\.[cm]?[jt]s)?$/.test(specifier);
}

/**
 * Find `*ReadCacheConfig` identifiers wired directly inside a storage module's
 * own `defineStorage({ ..., readCache: <config> })` call.
 */
export function findSelfWiredReadCacheConfigsInSource(
  file: string,
  content: string,
): Array<{ file: string; name: string }> {
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

  const defineStorageNames = new Set<string>(["defineStorage"]);
  const registryNamespaces = new Set<string>();
  const localToExportedNames = new Map<string, string[]>();

  for (const stmt of source.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const clause = stmt.importClause;
      if (!clause || clause.isTypeOnly || !clause.namedBindings) continue;
      if (!isRegistryImportSpecifier(stmt.moduleSpecifier.text)) continue;

      if (ts.isNamedImports(clause.namedBindings)) {
        for (const el of clause.namedBindings.elements) {
          if (el.isTypeOnly) continue;
          const importedName = (el.propertyName ?? el.name).text;
          if (importedName === "defineStorage") {
            defineStorageNames.add(el.name.text);
          }
        }
      } else if (ts.isNamespaceImport(clause.namedBindings)) {
        registryNamespaces.add(clause.namedBindings.name.text);
      }
      continue;
    }

    if (
      ts.isExportDeclaration(stmt) &&
      !stmt.isTypeOnly &&
      !stmt.moduleSpecifier &&
      stmt.exportClause &&
      ts.isNamedExports(stmt.exportClause)
    ) {
      for (const el of stmt.exportClause.elements) {
        if (el.isTypeOnly) continue;
        const localName = (el.propertyName ?? el.name).text;
        const exportedName = el.name.text;
        const existing = localToExportedNames.get(localName);
        if (existing) {
          existing.push(exportedName);
        } else {
          localToExportedNames.set(localName, [exportedName]);
        }
      }
    }
  }

  function isDefineStorageCallee(callee: ts.Expression): boolean {
    const target = unwrap(callee);
    if (ts.isIdentifier(target)) {
      return defineStorageNames.has(target.text);
    }
    if (
      ts.isPropertyAccessExpression(target) &&
      ts.isIdentifier(target.expression) &&
      registryNamespaces.has(target.expression.text) &&
      target.name.text === "defineStorage"
    ) {
      return true;
    }
    return false;
  }

  const wiredKeys = new Set<string>();
  const wired: Array<{ file: string; name: string }> = [];

  function recordWired(name: string): void {
    if (wiredKeys.has(name)) return;
    wiredKeys.add(name);
    wired.push({ file, name });
  }

  function visit(node: ts.Node): void {
    if (
      ts.isCallExpression(node) &&
      isDefineStorageCallee(node.expression) &&
      node.arguments.length >= 1
    ) {
      const arg = unwrap(node.arguments[0]);
      if (ts.isObjectLiteralExpression(arg)) {
        for (const prop of arg.properties) {
          if (
            ts.isPropertyAssignment(prop) &&
            ((ts.isIdentifier(prop.name) && prop.name.text === "readCache") ||
              (ts.isStringLiteral(prop.name) && prop.name.text === "readCache"))
          ) {
            const val = unwrap(prop.initializer);
            if (ts.isIdentifier(val)) {
              const exportedAliases = localToExportedNames.get(val.text);
              if (exportedAliases && exportedAliases.length > 0) {
                for (const alias of exportedAliases) {
                  recordWired(alias);
                }
              } else {
                recordWired(val.text);
              }
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return wired;
}

function findStorageTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      if (
        entry !== "node_modules" &&
        entry !== ".git" &&
        entry !== "dist" &&
        entry !== "tests" &&
        entry !== "__tests__"
      ) {
        findStorageTsFiles(fullPath, out);
      }
    } else if (entry.endsWith(".ts") && !entry.endsWith(".d.ts") && !entry.endsWith(".test.ts")) {
      out.push(fullPath);
    }
  }
  return out;
}

function collectStorageFiles(rootDir: string): string[] {
  const files: string[] = [];

  const coreStorageRoot = join(rootDir, CORE_STORAGE_DIR);
  if (existsSync(coreStorageRoot) && statSync(coreStorageRoot).isDirectory()) {
    files.push(...findStorageTsFiles(coreStorageRoot));
  }

  const componentsRoot = join(rootDir, COMPONENTS_DIR);
  if (existsSync(componentsRoot) && statSync(componentsRoot).isDirectory()) {
    for (const entry of readdirSync(componentsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const componentStorageRoot = join(componentsRoot, entry.name, "server", "storage");
      if (existsSync(componentStorageRoot) && statSync(componentStorageRoot).isDirectory()) {
        files.push(...findStorageTsFiles(componentStorageRoot));
      }
    }
  }

  return files.map((abs) => toPosix(relative(rootDir, abs))).sort();
}

export function checkReadCacheWiring(rootDir = process.cwd()): ReadCacheWiringResult {
  const files = collectStorageFiles(rootDir);

  const discovered: ExportedReadCacheConfig[] = [];
  const wired: Array<{ file: string; name: string }> = [];

  for (const file of files) {
    const content = readFileSync(join(rootDir, file), "utf8");
    discovered.push(...findExportedReadCacheConfigsInSource(file, content));
    wired.push(...findSelfWiredReadCacheConfigsInSource(file, content));
  }

  const wiredKeys = new Set(wired.map((entry) => `${entry.file}::${entry.name}`));
  const violations: ReadCacheWiringViolation[] = [];

  if (discovered.length === 0) {
    violations.push({
      file: CORE_STORAGE_DIR,
      line: 1,
      name: "<none>",
      message:
        `No *ReadCacheConfig exports were discovered under ${CORE_STORAGE_DIR}/ or ` +
        `${COMPONENTS_DIR}/*/server/storage/. Either all read-cache configs were removed or the scanner broke.`,
    });
  }

  for (const cfg of discovered) {
    const key = `${cfg.file}::${cfg.name}`;
    if (wiredKeys.has(key)) continue;

    violations.push({
      file: cfg.file,
      line: cfg.line,
      name: cfg.name,
      message:
        `${cfg.name} is exported from ${cfg.file} but is not passed to ` +
        `defineStorage({ ..., readCache: ${cfg.name} }) in that module.`,
    });
  }

  return { discovered, wired, violations };
}

function main(): void {
  const { discovered, wired, violations } = checkReadCacheWiring();

  if (violations.length === 0) {
    console.log(
      `[check-read-cache-wiring] OK — all ${discovered.length} *ReadCacheConfig export(s) ` +
        `across ${CORE_STORAGE_DIR}/ and ${COMPONENTS_DIR}/*/server/storage/ are wired into ` +
        `defineStorage({ readCache }) (${wired.length} wired).`,
    );
    return;
  }

  console.error(
    [
      `[check-read-cache-wiring] FAILED — ${violations.length} unwired read-cache config(s):`,
      ...violations.map((v) => `  ${v.file}:${v.line}  ${v.message}`),
      "",
      `Pass each read-cache config to defineStorage({ ..., readCache: <config> }) in its own storage module.`,
    ].join("\n"),
  );
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
