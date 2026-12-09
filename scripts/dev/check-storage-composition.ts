#!/usr/bin/env tsx
/**
 * Check Storage Composition
 *
 * Whether a storage's writes are audited, and whether its reads are cached,
 * is decided by the STORAGE LAYER: a storage module declares a
 * `*LoggingConfig` and/or a `*ReadCacheConfig`, and an assembly file applies
 * the matching wrapper once. There is exactly one wrapped instance per
 * module, published on the shared `storage` object.
 *
 *   assemblies:  server/storage/database.ts
 *                components/<component-id>/server/storage.ts
 *
 * A caller that calls the module's raw constructor instead gets an instance
 * with no wrappers at all. Nothing fails, nothing warns: the writes simply
 * never reach the admin log viewer, and the reads never see the
 * request-scoped cache (and can hand back rows a sibling read already
 * updated). Both are silent, and both are the layer's decision to make, not
 * the caller's.
 *
 * So a storage module that declares a config exposes two things:
 *
 *   create…StorageImpl()   the raw constructor — assembly-only
 *   create…Storage()       `return composedStoragePart("<key>")`, the one
 *                          wrapped instance, resolved lazily
 *
 * and this rule holds the line: a raw constructor is called only from an
 * assembly or from a test. Tests are a deliberate exception — several build
 * their own instance precisely to observe an unwrapped one, or to run without
 * the composed storage at all.
 *
 * Modules this project has not converted yet are listed in
 * scripts/dev/storage-composition-baseline.json. That list may only SHRINK:
 * a new bypass fails, and so does a baseline entry that no longer bypasses
 * anything (remove it in the same change that fixes it). docs/architecture/
 * storage-composition.md explains the exceptions that are unwrapped by
 * design and will never appear here.
 *
 * Run with:  npx tsx scripts/dev/check-storage-composition.ts
 *
 * Exits 0 on pass, 1 on violations.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

const BASELINE_FILE = "scripts/dev/storage-composition-baseline.json";
const WRAPPER_ALLOWLIST_FILE = "scripts/dev/storage-wrapper-allowlist.json";
const CONFIG_NAME_RE = /(LoggingConfig|ReadCacheConfig)$/;
const FACTORY_NAME_RE = /^create[A-Z]\w*Storage\w*$/;
/** `composedStoragePart("key")` or `getStorage(def)`, with or without an explicit type argument. */
const ACCESSOR_CALL = /(?:composedStoragePart|getStorage)\s*[<(]/;

const REGISTRY_FILE = "server/storage/registry.ts";
const WRAPPER_OWNERS = new Set([
  REGISTRY_FILE,
  "server/storage/middleware/logging.ts",
  "server/storage/middleware/read-cache.ts",
]);
const WRAPPER_NAMES = new Set(["withStorageLogging", "withStorageReadCache"]);

const SCANNED_PREFIXES = ["server/", "components/", "scripts/", "tests/", "shared/"];

export interface Bypass {
  factory: string;
  definedIn: string;
  file: string;
  line: number;
}

export interface DirectWrapperCall {
  wrapper: "withStorageLogging" | "withStorageReadCache";
  file: string;
  line: number;
}

export interface DisallowedGetStorageOption {
  file: string;
  line: number;
  callee: string;
}

function isAssembly(file: string): boolean {
  return (
    file === "server/storage/database.ts" ||
    /^components\/[^/]+\/server\/storage\.ts$/.test(file)
  );
}

function isTest(file: string): boolean {
  return /(^|\/)tests\//.test(file) || file.endsWith(".test.ts");
}

function scannedFiles(): string[] {
  const out = execSync("git ls-files && git ls-files --others --exclude-standard", {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const seen = new Set<string>();
  for (const line of out.split("\n")) {
    const file = line.trim();
    if (!file.endsWith(".ts")) continue;
    if (!SCANNED_PREFIXES.some((p) => file.startsWith(p))) continue;
    if (!existsSync(file)) continue;
    seen.add(file);
  }
  return [...seen].sort();
}

function parse(file: string, content: string): ts.SourceFile {
  return ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function isExported(node: ts.HasModifiers): boolean {
  return !!ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

/** Does this module declare that its writes are logged, or its reads cached? */
export function declaresStorageConfig(source: ts.SourceFile): boolean {
  for (const stmt of source.statements) {
    if (!ts.isVariableStatement(stmt) || !isExported(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && CONFIG_NAME_RE.test(decl.name.text)) return true;
    }
  }
  return false;
}

/**
 * Exported factories in a config-declaring module that build a storage
 * directly. A factory that hands back the composed instance is not raw.
 */
export function rawFactoriesIn(source: ts.SourceFile): string[] {
  const raw: string[] = [];
  for (const stmt of source.statements) {
    if (!ts.isFunctionDeclaration(stmt) || !stmt.name || !isExported(stmt)) continue;
    if (!FACTORY_NAME_RE.test(stmt.name.text)) continue;
    const body = stmt.body ? stmt.body.getText(source) : "";
    if (ACCESSOR_CALL.test(body)) continue;
    raw.push(stmt.name.text);
  }
  return raw;
}

/**
 * Every call of one of `names` in this file, with its line number.
 * Calls inside a `defineStorage(...)` declaration's `build` callback for a
 * factory defined in the same file are self-assembly, not a bypass.
 */
export function callsOf(
  source: ts.SourceFile,
  names: Set<string>,
  definedIn?: Map<string, string>,
  file?: string,
): Array<{ name: string; line: number }> {
  const found: Array<{ name: string; line: number }> = [];
  const visit = (node: ts.Node, insideDefineStorage: boolean): void => {
    const nowInDefine =
      insideDefineStorage ||
      (ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "defineStorage");
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
      const isSelfBuild =
        nowInDefine && definedIn !== undefined && file !== undefined && definedIn.get(node.expression.text) === file;
      if (!isSelfBuild) {
        const { line } = source.getLineAndCharacterOfPosition(node.expression.getStart(source));
        found.push({ name: node.expression.text, line: line + 1 });
      }
    }
    ts.forEachChild(node, (child) => visit(child, nowInDefine));
  };
  ts.forEachChild(source, (child) => visit(child, false));
  return found;
}

/**
 * Map local identifier names in `source` back to canonical target names,
 * covering both direct imports (`import { getStorage }`) and aliases
 * (`import { getStorage as gs }`).
 */
function localNamesFor(source: ts.SourceFile, canonicalNames: Set<string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const name of canonicalNames) map.set(name, name);

  for (const stmt of source.statements) {
    if (!ts.isImportDeclaration(stmt)) continue;
    const bindings = stmt.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const spec of bindings.elements) {
      const imported = spec.propertyName ? spec.propertyName.text : spec.name.text;
      if (canonicalNames.has(imported)) {
        map.set(spec.name.text, imported);
      }
    }
  }
  return map;
}

/**
 * Find any `getStorage(def, options)` call with more than one argument in a
 * single parsed source file. Passing an options object to disable logging or
 * read caching is strictly test-only.
 */
export function findDisallowedGetStorageOptionsInSource(
  source: ts.SourceFile,
  file: string,
): DisallowedGetStorageOption[] {
  if (isTest(file)) return [];
  const localNames = localNamesFor(source, new Set(["getStorage"]));
  const found: DisallowedGetStorageOption[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.arguments.length > 1) {
      let callee: string | undefined;
      if (ts.isIdentifier(node.expression) && localNames.has(node.expression.text)) {
        callee = node.expression.text;
      } else if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "getStorage"
      ) {
        callee = node.expression.getText(source);
      }
      if (callee) {
        const { line } = source.getLineAndCharacterOfPosition(node.expression.getStart(source));
        found.push({ file, line: line + 1, callee });
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return found;
}

/**
 * Find any direct `withStorageLogging(...)` or `withStorageReadCache(...)`
 * call in a single parsed source file. Outside `server/storage/registry.ts`
 * (and middleware/tests), storages should declare configs via `defineStorage`
 * rather than wrapping manually.
 */
export function findDirectWrapperCallsInSource(
  source: ts.SourceFile,
  file: string,
): DirectWrapperCall[] {
  if (isTest(file) || WRAPPER_OWNERS.has(file)) return [];
  const localNames = localNamesFor(source, WRAPPER_NAMES);
  const found: DirectWrapperCall[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      let canonical: string | undefined;
      if (ts.isIdentifier(node.expression)) {
        canonical = localNames.get(node.expression.text);
      } else if (
        ts.isPropertyAccessExpression(node.expression) &&
        WRAPPER_NAMES.has(node.expression.name.text)
      ) {
        canonical = node.expression.name.text;
      }
      if (canonical === "withStorageLogging" || canonical === "withStorageReadCache") {
        const { line } = source.getLineAndCharacterOfPosition(node.expression.getStart(source));
        found.push({ wrapper: canonical, file, line: line + 1 });
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return found;
}

export function scanStorageComposition(files: string[]): {
  bypasses: Bypass[];
  rawCount: number;
  moduleCount: number;
  disallowedOptions: DisallowedGetStorageOption[];
  directWrapperCalls: DirectWrapperCall[];
} {
  const definedIn = new Map<string, string>();
  const parsed = new Map<string, ts.SourceFile>();
  let moduleCount = 0;

  for (const file of files) {
    const source = parse(file, readFileSync(file, "utf8"));
    parsed.set(file, source);
    if (!declaresStorageConfig(source)) continue;
    moduleCount += 1;
    for (const name of rawFactoriesIn(source)) {
      if (!definedIn.has(name)) definedIn.set(name, file);
    }
  }

  const names = new Set(definedIn.keys());
  const bypasses: Bypass[] = [];
  const disallowedOptions: DisallowedGetStorageOption[] = [];
  const directWrapperCalls: DirectWrapperCall[] = [];

  for (const [file, source] of parsed) {
    if (!isAssembly(file) && !isTest(file)) {
      for (const call of callsOf(source, names, definedIn, file)) {
        bypasses.push({ factory: call.name, definedIn: definedIn.get(call.name)!, file, line: call.line });
      }
    }
    disallowedOptions.push(...findDisallowedGetStorageOptionsInSource(source, file));
    directWrapperCalls.push(...findDirectWrapperCallsInSource(source, file));
  }

  bypasses.sort((a, b) => a.factory.localeCompare(b.factory) || a.file.localeCompare(b.file) || a.line - b.line);
  disallowedOptions.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  directWrapperCalls.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return { bypasses, rawCount: names.size, moduleCount, disallowedOptions, directWrapperCalls };
}

export function findBypasses(files: string[]): { bypasses: Bypass[]; rawCount: number; moduleCount: number } {
  const { bypasses, rawCount, moduleCount } = scanStorageComposition(files);
  return { bypasses, rawCount, moduleCount };
}

function readBaseline(): Record<string, string[]> {
  if (!existsSync(BASELINE_FILE)) return {};
  const parsedBaseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as {
    allowed?: Record<string, string[]>;
  };
  return parsedBaseline.allowed ?? {};
}

function readWrapperAllowlist(): Set<string> {
  if (!existsSync(WRAPPER_ALLOWLIST_FILE)) return new Set();
  const parsedAllowlist = JSON.parse(readFileSync(WRAPPER_ALLOWLIST_FILE, "utf8")) as {
    allowed?: string[];
  };
  return new Set(parsedAllowlist.allowed ?? []);
}

function main(): void {
  const files = scannedFiles();
  const { bypasses, rawCount, moduleCount, disallowedOptions, directWrapperCalls } =
    scanStorageComposition(files);
  const baseline = readBaseline();
  const wrapperAllowlist = readWrapperAllowlist();

  const unlisted = bypasses.filter((b) => !(baseline[b.factory] ?? []).includes(b.file));

  const live = new Set(bypasses.map((b) => `${b.factory}\u0000${b.file}`));
  const stale: Array<{ factory: string; file: string }> = [];
  for (const [factory, entries] of Object.entries(baseline)) {
    for (const file of entries) {
      if (!live.has(`${factory}\u0000${file}`)) stale.push({ factory, file });
    }
  }

  const unlistedWrappers = directWrapperCalls.filter((w) => !wrapperAllowlist.has(w.file));
  const liveWrapperFiles = new Set(directWrapperCalls.map((w) => w.file));
  const staleWrapperFiles = [...wrapperAllowlist].filter((f) => !liveWrapperFiles.has(f)).sort();

  if (
    unlisted.length === 0 &&
    stale.length === 0 &&
    disallowedOptions.length === 0 &&
    unlistedWrappers.length === 0 &&
    staleWrapperFiles.length === 0
  ) {
    console.log(
      `[check-storage-composition] OK — ${moduleCount} storage modules declare a logging/read-cache config ` +
        `(${rawCount} raw constructors); every call outside an assembly or test is accounted for ` +
        `(${bypasses.length} baselined, ${liveWrapperFiles.size} wrapper-migration file(s) remaining).`,
    );
    process.exit(0);
  }

  const lines = ["", "[check-storage-composition] FAILED", ""];

  if (disallowedOptions.length > 0) {
    lines.push(
      "getStorage(def, options) was called with an options argument outside a test file.",
      "Disabling logging or read caching is strictly test-only; ordinary app code must",
      "call getStorage(def) with no options so it always receives the wrapped singleton.",
      "",
      ...disallowedOptions.map((d) => `  ${d.file}:${d.line}  ${d.callee}(..., options)`),
      "",
    );
  }

  if (unlistedWrappers.length > 0) {
    lines.push(
      "withStorageLogging() / withStorageReadCache() was called directly outside",
      `${REGISTRY_FILE}. Declare logging and readCache inside defineStorage(...) in the`,
      "storage module itself instead of applying wrappers manually.",
      "",
      ...unlistedWrappers.map((w) => `  ${w.file}:${w.line}  ${w.wrapper}()`),
      "",
    );
  }

  if (staleWrapperFiles.length > 0) {
    lines.push(
      `${WRAPPER_ALLOWLIST_FILE} lists files that no longer call withStorageLogging() or`,
      "withStorageReadCache() directly. The migration allowlist only shrinks: remove these",
      "entries in the change that migrated them.",
      "",
      ...staleWrapperFiles.map((f) => `  ${f}`),
      "",
    );
  }

  if (unlisted.length > 0) {
    lines.push(
      "A storage was built outside an assembly, so it carries neither the logging",
      "wrapper nor the read cache its own module declares. Its writes will not reach",
      "the admin log viewer and its reads will not share the request-scoped cache —",
      "silently, in both cases.",
      "",
      "Call the composed accessor instead: the same `create…Storage()` name without",
      "the `Impl` suffix returns the one wrapped instance. If the module has no",
      "composed home yet, give it one in the assembly for its owner:",
      "",
      "  core       server/storage/database.ts",
      "  component  components/<component-id>/server/storage.ts",
      "",
      ...unlisted.map(
        (b) => `  ${b.file}:${b.line}  ${b.factory}()\n      declared with a config in ${b.definedIn}`,
      ),
      "",
    );
  }

  if (stale.length > 0) {
    lines.push(
      `${BASELINE_FILE} lists call sites that no longer exist. The baseline only`,
      "shrinks: remove these entries in the change that fixed them.",
      "",
      ...stale.map((s) => `  ${s.factory}  ${s.file}`),
      "",
    );
  }

  console.error(lines.join("\n"));
  process.exit(1);
}

if (process.argv[1] && /check-storage-composition\.ts$/.test(process.argv[1])) {
  main();
}
