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
const CONFIG_NAME_RE = /(LoggingConfig|ReadCacheConfig)$/;
const FACTORY_NAME_RE = /^create[A-Z]\w*Storage\w*$/;
/** `composedStoragePart("key")`, with or without an explicit type argument. */
const ACCESSOR_CALL = /composedStoragePart\s*[<(]/;

const SCANNED_PREFIXES = ["server/", "components/", "scripts/", "tests/", "shared/"];

export interface Bypass {
  factory: string;
  definedIn: string;
  file: string;
  line: number;
}

/**
 * Composite storage modules that assemble their own namespace.
 *
 * `storage.contacts.*` and `storage.ledger.*` have no top-level key of their
 * own: the composite module builds each sub-storage, applies the logging
 * config its namespace declares, and hands the finished object to
 * `server/storage/database.ts`. That makes the composite the assembly for its
 * parts, exactly as `database.ts` is for everything else. Calls to those
 * sub-factories from anywhere ELSE are still bypasses.
 */
const NAMESPACE_ASSEMBLIES = new Set([
  "server/storage/contacts.ts",
  "server/storage/ledger.ts",
]);

function isAssembly(file: string): boolean {
  return (
    file === "server/storage/database.ts" ||
    NAMESPACE_ASSEMBLIES.has(file) ||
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

/** Every call of one of `names` in this file, with its line number. */
export function callsOf(source: ts.SourceFile, names: Set<string>): Array<{ name: string; line: number }> {
  const found: Array<{ name: string; line: number }> = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
      const { line } = source.getLineAndCharacterOfPosition(node.expression.getStart(source));
      found.push({ name: node.expression.text, line: line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return found;
}

export function findBypasses(files: string[]): { bypasses: Bypass[]; rawCount: number; moduleCount: number } {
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
  for (const [file, source] of parsed) {
    if (isAssembly(file) || isTest(file)) continue;
    for (const call of callsOf(source, names)) {
      bypasses.push({ factory: call.name, definedIn: definedIn.get(call.name)!, file, line: call.line });
    }
  }

  bypasses.sort((a, b) => a.factory.localeCompare(b.factory) || a.file.localeCompare(b.file) || a.line - b.line);
  return { bypasses, rawCount: names.size, moduleCount };
}

function readBaseline(): Record<string, string[]> {
  if (!existsSync(BASELINE_FILE)) return {};
  const parsedBaseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as {
    allowed?: Record<string, string[]>;
  };
  return parsedBaseline.allowed ?? {};
}

function main(): void {
  const files = scannedFiles();
  const { bypasses, rawCount, moduleCount } = findBypasses(files);
  const baseline = readBaseline();

  const unlisted = bypasses.filter((b) => !(baseline[b.factory] ?? []).includes(b.file));

  const live = new Set(bypasses.map((b) => `${b.factory}\u0000${b.file}`));
  const stale: Array<{ factory: string; file: string }> = [];
  for (const [factory, entries] of Object.entries(baseline)) {
    for (const file of entries) {
      if (!live.has(`${factory}\u0000${file}`)) stale.push({ factory, file });
    }
  }

  if (unlisted.length === 0 && stale.length === 0) {
    console.log(
      `[check-storage-composition] OK — ${moduleCount} storage modules declare a logging/read-cache config ` +
        `(${rawCount} raw constructors); every call outside an assembly or test is accounted for ` +
        `(${bypasses.length} baselined).`,
    );
    process.exit(0);
  }

  const lines = ["", "[check-storage-composition] FAILED", ""];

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
