#!/usr/bin/env tsx
/**
 * Check Core Storage Read-Cache Wiring
 *
 * Every `*ReadCacheConfig` value exported under `server/storage/` must be
 * passed to `withStorageReadCache(..., <config>)` in `server/storage/database.ts`.
 *
 * Without this check, adding a new read-cache declaration to a core storage
 * module and forgetting to wrap its factory in `DatabaseStorage` would pass
 * silently.
 *
 * Usage: npx tsx scripts/dev/check-read-cache-wiring.ts
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const STORAGE_DIR = "server/storage";
const DATABASE_FILE = "server/storage/database.ts";
const READ_CACHE_MIDDLEWARE = "server/storage/middleware/read-cache.ts";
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

function resolveRelativeModule(
  fromFile: string,
  specifier: string,
  rootDir: string,
): string | null {
  if (!specifier.startsWith(".")) return null;
  const baseAbs = resolve(rootDir, dirname(fromFile), specifier.replace(/\.[cm]?[jt]s$/, ""));
  const candidates = [`${baseAbs}.ts`, join(baseAbs, "index.ts")];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return toPosix(relative(rootDir, candidate));
    }
  }
  return toPosix(relative(rootDir, `${baseAbs}.ts`));
}

/**
 * Inspect `server/storage/database.ts` source and return every imported config
 * passed as the second argument to `withStorageReadCache(...)`.
 */
export function findWiredReadCacheConfigsInSource(
  databaseFile: string,
  content: string,
  rootDir: string,
): {
  importedKeys: Set<string>;
  wired: Array<{ file: string; name: string }>;
} {
  const source = ts.createSourceFile(
    databaseFile,
    content,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

  const namedImports = new Map<string, { file: string; name: string }>();
  const namespaceImports = new Map<string, string>();
  const wrapperNames = new Set<string>();
  const wrapperNamespaces = new Set<string>();
  const importedKeys = new Set<string>();

  for (const stmt of source.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const clause = stmt.importClause;
    if (!clause || clause.isTypeOnly || !clause.namedBindings) continue;

    const resolvedFile = resolveRelativeModule(databaseFile, stmt.moduleSpecifier.text, rootDir);
    if (!resolvedFile) continue;

    if (ts.isNamedImports(clause.namedBindings)) {
      for (const el of clause.namedBindings.elements) {
        if (el.isTypeOnly) continue;
        const importedName = (el.propertyName ?? el.name).text;
        const localName = el.name.text;
        namedImports.set(localName, { file: resolvedFile, name: importedName });
        importedKeys.add(`${resolvedFile}::${importedName}`);
        if (resolvedFile === READ_CACHE_MIDDLEWARE && importedName === "withStorageReadCache") {
          wrapperNames.add(localName);
        }
      }
    } else if (ts.isNamespaceImport(clause.namedBindings)) {
      const localNs = clause.namedBindings.name.text;
      namespaceImports.set(localNs, resolvedFile);
      if (resolvedFile === READ_CACHE_MIDDLEWARE) {
        wrapperNamespaces.add(localNs);
      }
    }
  }

  const wiredKeys = new Set<string>();
  const wired: Array<{ file: string; name: string }> = [];

  function isWrapperCall(callee: ts.Expression): boolean {
    const target = unwrap(callee);
    if (ts.isIdentifier(target)) return wrapperNames.has(target.text);
    if (
      ts.isPropertyAccessExpression(target) &&
      ts.isIdentifier(target.expression) &&
      wrapperNamespaces.has(target.expression.text) &&
      target.name.text === "withStorageReadCache"
    ) {
      return true;
    }
    return false;
  }

  function recordWired(file: string, name: string): void {
    const key = `${file}::${name}`;
    if (wiredKeys.has(key)) return;
    wiredKeys.add(key);
    wired.push({ file, name });
  }

  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && isWrapperCall(node.expression) && node.arguments.length >= 2) {
      const configArg = unwrap(node.arguments[1]);
      if (ts.isIdentifier(configArg)) {
        const entry = namedImports.get(configArg.text);
        if (entry) recordWired(entry.file, entry.name);
      } else if (ts.isPropertyAccessExpression(configArg) && ts.isIdentifier(configArg.expression)) {
        const nsFile = namespaceImports.get(configArg.expression.text);
        if (nsFile) recordWired(nsFile, configArg.name.text);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return { importedKeys, wired };
}

function findStorageTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      if (entry !== "node_modules" && entry !== ".git" && entry !== "dist") {
        findStorageTsFiles(fullPath, out);
      }
    } else if (entry.endsWith(".ts") && !entry.endsWith(".d.ts")) {
      out.push(fullPath);
    }
  }
  return out;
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
  const wiredKeys = new Set<string>();
  const wired: Array<{ file: string; name: string }> = [];

  function visit(node: ts.Node): void {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "defineStorage" &&
      node.arguments.length >= 1
    ) {
      const arg = unwrap(node.arguments[0]);
      if (ts.isObjectLiteralExpression(arg)) {
        for (const prop of arg.properties) {
          if (
            ts.isPropertyAssignment(prop) &&
            ts.isIdentifier(prop.name) &&
            prop.name.text === "readCache"
          ) {
            const val = unwrap(prop.initializer);
            if (ts.isIdentifier(val) && !wiredKeys.has(val.text)) {
              wiredKeys.add(val.text);
              wired.push({ file, name: val.text });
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

export function checkCoreReadCacheWiring(rootDir = process.cwd()): ReadCacheWiringResult {
  const storageRoot = join(rootDir, STORAGE_DIR);
  const databasePath = join(rootDir, DATABASE_FILE);

  const files = findStorageTsFiles(storageRoot)
    .map((abs) => toPosix(relative(rootDir, abs)))
    .filter((rel) => rel !== DATABASE_FILE)
    .sort();

  const discovered: ExportedReadCacheConfig[] = [];
  const selfWired: Array<{ file: string; name: string }> = [];
  for (const file of files) {
    const content = readFileSync(join(rootDir, file), "utf8");
    discovered.push(...findExportedReadCacheConfigsInSource(file, content));
    selfWired.push(...findSelfWiredReadCacheConfigsInSource(file, content));
  }

  const databaseContent = readFileSync(databasePath, "utf8");
  const { importedKeys, wired: dbWired } = findWiredReadCacheConfigsInSource(
    DATABASE_FILE,
    databaseContent,
    rootDir,
  );
  const wired = [...dbWired, ...selfWired];
  const wiredKeys = new Set(wired.map((entry) => `${entry.file}::${entry.name}`));

  const violations: ReadCacheWiringViolation[] = [];

  if (discovered.length === 0) {
    violations.push({
      file: STORAGE_DIR,
      line: 1,
      name: "<none>",
      message:
        `No *ReadCacheConfig exports were discovered under ${STORAGE_DIR}/. ` +
        `Either all read-cache configs were removed or the scanner broke.`,
    });
  }

  for (const cfg of discovered) {
    const key = `${cfg.file}::${cfg.name}`;
    if (wiredKeys.has(key)) continue;

    const hint = importedKeys.has(key)
      ? `${cfg.name} is imported in ${DATABASE_FILE} but is not passed to withStorageReadCache(..., ${cfg.name}).`
      : `${cfg.name} is exported from ${cfg.file} but is not wired through withStorageReadCache(..., ${cfg.name}) in ${DATABASE_FILE}.`;

    violations.push({
      file: cfg.file,
      line: cfg.line,
      name: cfg.name,
      message: hint,
    });
  }

  return { discovered, wired, violations };
}

function main(): void {
  const { discovered, wired, violations } = checkCoreReadCacheWiring();

  if (violations.length === 0) {
    console.log(
      `[check-read-cache-wiring] OK — all ${discovered.length} core *ReadCacheConfig export(s) ` +
        `under ${STORAGE_DIR}/ are passed to withStorageReadCache in ${DATABASE_FILE} ` +
        `(${wired.length} wired).`,
    );
    return;
  }

  console.error(
    [
      `[check-read-cache-wiring] FAILED — ${violations.length} unwired core read-cache config(s):`,
      ...violations.map((v) => `  ${v.file}:${v.line}  ${v.message}`),
      "",
      `Wrap the corresponding storage factory with withStorageReadCache(create...Storage(), <config>) in ${DATABASE_FILE}.`,
    ].join("\n"),
  );
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
