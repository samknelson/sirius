/**
 * Read-only source audit. Does not import the application, query a database,
 * modify dependencies or infer runtime enabled-state.
 * Run: npx tsx scripts/tools/audit-components.ts
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { auditComponentTableLinks, coreComponentDeclarations, discoverComponentDirectories } from "../optional-components";
import { CORE_COMPONENT_PATHS, CORE_STORAGE_OWNERS } from "./component-audit-ownership";

type Scope = "runtime" | "tool" | "migration" | "test" | "generated";
type Edge = { from: string | null; to: string; kind: string; file: string; line: number; symbol: string; scope: Scope; coreFile: boolean; declared: boolean; optionalDeclared: boolean };
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const sorted = (items: Iterable<string>) => [...new Set(items)].sort(compare);
const hash = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const slash = (s: string) => s.split(sep).join("/");
const ownTools = new Set(["scripts/tools/audit-components.ts", "scripts/tools/component-audit-ownership.ts"]);
// Owner explicitly excludes these retired migration tools from dependency review.
// Keep their rows, declarations and raw evidence; never weaken discovery/lint.
const dependencyReviewIgnored = new Set(["sitespecific.bao.s1migration", "sitespecific.freeman.edls_migrate"]);
const git = (root: string, args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }).trim();

export function componentAudit(root: string, files: string[]) {
  const core = coreComponentDeclarations(root);
  const directories = discoverComponentDirectories(root);
  const byId = new Map(directories.map(d => [d.id, d]));
  const definitions = new Map([...core].map(([id, d]) => [id, d.dependsOn]));
  for (const d of directories) definitions.set(d.id, d.dependsOn);
  const optionalReferences = new Map([...core].map(([id, d]) => [id, d.optionalReferences]));
  for (const d of directories) optionalReferences.set(d.id, d.optionalReferences);
  const definitionFiles = new Set(["shared/components.ts", ...directories.flatMap(d => d.definition ? [d.definition] : [])]);
  const ids = sorted(definitions.keys());
  const parsed = new Map<string, ts.SourceFile>();
  const text = (file: string) => readFileSync(resolve(root, file), "utf8");
  function source(file: string) {
    let s = parsed.get(file);
    if (!s) {
      s = ts.createSourceFile(file, text(file), ts.ScriptTarget.Latest, true,
        file.endsWith("x") ? ts.ScriptKind.TSX : file.endsWith(".json") ? ts.ScriptKind.JSON : ts.ScriptKind.TS);
      parsed.set(file, s);
    }
    return s;
  }
  const schemaOwners = new Map([...core].filter(([, d]) => d.schemaPath).map(([id, d]) => [d.schemaPath!, id]));
  const prefixes = CORE_COMPONENT_PATHS.filter(([, id]) => definitions.has(id)).sort((a, b) => b[0].length - a[0].length);
  const owner = (file: string): string | null => {
    const directory = /^components\/([^/]+)\//.exec(file)?.[1];
    return directory && definitions.has(directory) ? directory : schemaOwners.get(file) ?? prefixes.find(([p]) => file.startsWith(p))?.[1] ?? null;
  };
  function scope(file: string): Scope {
    if (file.includes("/generated/") || file === "scripts/migrate/generated-components.ts") return "generated";
    if (/(?:^|\/)tests?\//.test(file) || /\.(test|spec)\./.test(file)) return "test";
    if (/(?:^|\/)scripts\/migrate\//.test(file)) return "migration";
    return file.startsWith("scripts/") || file.includes("/scripts/") ? "tool" : "runtime";
  }
  const scanned = sorted(files.filter(f => /\.(?:[cm]?[jt]sx?|json)$/.test(f) &&
    !f.endsWith(".d.ts") && !ownTools.has(f) && existsSync(resolve(root, f)) &&
    (!f.endsWith(".json") || /^components\/[^/]+\/component\.json$/.test(f))));
  const edges: Edge[] = [], unresolvedImports: { file: string; line: number; specifier: string }[] = [];
  const assetImports: { file: string; line: number; specifier: string }[] = [];
  const excludedLiterals: { file: string; line: number; value: string; reason: string }[] = [];
  const seen = new Set<string>();
  function add(from: string | null, to: string | undefined, kind: string, file: string, line: number, symbol: string) {
    if (!to || !definitions.has(to) || from === to || ownTools.has(file)) return;
    const edge = { from, to, kind, file, line, symbol, scope: scope(file), coreFile: !file.startsWith("components/"), declared: from ? definitions.get(from)!.includes(to) : false, optionalDeclared: from ? optionalReferences.get(from)!.includes(to) : false };
    const key = JSON.stringify(edge);
    if (!seen.has(key)) { seen.add(key); edges.push(edge); }
  }
  const config = ts.readConfigFile(resolve(root, "tsconfig.json"), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
  const converted = ts.convertCompilerOptionsFromJson(config.config.compilerOptions ?? {}, root);
  if (converted.errors.length) throw new Error("Cannot parse TypeScript compiler options for import resolution.");
  const options = converted.options;
  options.pathsBasePath = root;
  const resolution = ts.createModuleResolutionCache(root, s => s, options);
  function target(file: string, specifier: string) {
    const result = ts.resolveModuleName(specifier, resolve(root, file), options, ts.sys, resolution).resolvedModule;
    return result && !result.isExternalLibraryImport ? slash(relative(root, result.resolvedFileName)) : undefined;
  }
  // Resolve named/default imports through compatibility re-export barrels.
  // Never turn an import of a generic aggregate into dependencies on all children.
  const exportCache = new Map<string, Set<string>>();
  function exportOwners(file: string, name: string, visiting = new Set<string>()): Set<string> {
    const key = `${file}:${name}`;
    if (visiting.has(key)) return new Set();
    if (exportCache.has(key)) return exportCache.get(key)!;
    visiting = new Set(visiting).add(key);
    const found = new Set<string>();
    for (const statement of source(file).statements) {
      if (ts.isExportDeclaration(statement)) {
        const module = statement.moduleSpecifier;
        const next = module && ts.isStringLiteral(module) ? target(file, module.text) : undefined;
        if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
          for (const e of statement.exportClause.elements) if (e.name.text === name) {
            if (next) for (const id of exportOwners(next, e.propertyName?.text ?? e.name.text, visiting)) found.add(id);
            else if (owner(file)) found.add(owner(file)!);
          }
        } else if (next) for (const id of exportOwners(next, name, visiting)) found.add(id);
      } else {
        const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
        const exported = modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
        const isDefault = modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword);
        const named = "name" in statement && statement.name && ts.isIdentifier(statement.name as ts.Node)
          ? (statement.name as ts.Identifier).text : undefined;
        const variable = ts.isVariableStatement(statement) && statement.declarationList.declarations.some(d => ts.isIdentifier(d.name) && d.name.text === name);
        if ((exported && (named === name || variable || (isDefault && name === "default"))) ||
            (ts.isExportAssignment(statement) && name === "default")) {
          const id = owner(file);
          if (id) found.add(id);
        }
      }
    }
    exportCache.set(key, found);
    return found;
  }
  const namespaces = new Map(Object.entries(CORE_STORAGE_OWNERS).filter(([, id]) => definitions.has(id)));
  const namespaceConflicts = new Set<string>();
  for (const d of directories) if (d.storage) {
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionDeclaration(node) && node.name?.text === "createStorage" && node.body) {
        for (const statement of node.body.statements) if (ts.isReturnStatement(statement) && statement.expression && ts.isObjectLiteralExpression(statement.expression)) {
          for (const p of statement.expression.properties) if (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) {
            const name = p.name.text;
            if (namespaces.has(name) && namespaces.get(name) !== d.id) namespaceConflicts.add(name);
            else namespaces.set(name, d.id);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source(d.storage));
  }
  for (const name of namespaceConflicts) namespaces.delete(name);
  for (const file of scanned) {
    const s = source(file), from = owner(file);
    const line = (node: ts.Node) => s.getLineAndCharacterOfPosition(node.getStart(s)).line + 1;
    const namespaceBindings = new Map<string, string>();
    for (const statement of s.statements) if (ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) && statement.importClause?.namedBindings &&
      ts.isNamespaceImport(statement.importClause.namedBindings)) {
      const resolved = target(file, statement.moduleSpecifier.text);
      if (resolved) namespaceBindings.set(statement.importClause.namedBindings.name.text, resolved);
    }
    const recordImport = (node: ts.Node, specifier: string, kind: string, names: string[]) => {
      if (/\.(?:css|scss|sass|less|svg|png|jpe?g|webp|gif|woff2?|ttf)(?:\?.*)?$/.test(specifier)) {
        assetImports.push({ file, line: line(node), specifier });
        return;
      }
      const resolved = target(file, specifier);
      if (!resolved) {
        if (/^\.|^@\//.test(specifier) || specifier.startsWith("@shared/")) unresolvedImports.push({ file, line: line(node), specifier });
        return;
      }
      const directOwner = owner(resolved);
      if (directOwner) add(from, directOwner, kind, file, line(node), specifier);
      else for (const name of names) for (const id of exportOwners(resolved, name)) add(from, id, `${kind}-via-barrel`, file, line(node), `${specifier}#${name}`);
    };
    const visit = (node: ts.Node): void => {
      if (definitionFiles.has(file) && ts.isPropertyAssignment(node) &&
          ["dependsOnComponents", "optionalReferences"].includes(node.name.getText(s).replaceAll('"', "").replaceAll("'", ""))) return;
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const clause = node.importClause, bindings = clause?.namedBindings;
        const names = [...(clause?.name ? ["default"] : []),
          ...(bindings && ts.isNamedImports(bindings) ? bindings.elements.map(e => e.propertyName?.text ?? e.name.text) : [])];
        const typeOnly = clause?.isTypeOnly || (bindings && ts.isNamedImports(bindings) && !clause?.name && bindings.elements.length > 0 && bindings.elements.every(e => e.isTypeOnly));
        recordImport(node, node.moduleSpecifier.text, typeOnly ? "type-import" : "import", names);
      }
      if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        const resolved = target(file, node.moduleSpecifier.text);
        if (resolved && owner(resolved)) add(from, owner(resolved)!, node.isTypeOnly ? "type-reexport" : "reexport", file, line(node), node.moduleSpecifier.text);
      }
      if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(s) === "require") &&
          node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
        recordImport(node, node.arguments[0].text, node.expression.kind === ts.SyntaxKind.ImportKeyword ? "dynamic-import" : "require", []);
      }
      if (ts.isPropertyAccessExpression(node) && namespaces.has(node.name.text)) {
        const base = node.expression.getText(s);
        if (/(?:^|\.)(?:storage|Storage)$/.test(base)) add(from, namespaces.get(node.name.text), "storage", file, line(node), node.getText(s));
      }
      if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && namespaceBindings.has(node.expression.text)) {
        for (const id of exportOwners(namespaceBindings.get(node.expression.text)!, node.name.text)) {
          add(from, id, "namespace-import-via-barrel", file, line(node), node.getText(s));
        }
      }
      if (ts.isQualifiedName(node) && ts.isIdentifier(node.left) && namespaceBindings.has(node.left.text)) {
        for (const id of exportOwners(namespaceBindings.get(node.left.text)!, node.right.text)) {
          add(from, id, "type-import-via-barrel", file, line(node), node.getText(s));
        }
      }
      if (ts.isElementAccessExpression(node) && node.argumentExpression && ts.isStringLiteral(node.argumentExpression)) {
        const base = node.expression.getText(s);
        if (/(?:^|\.)(?:storage|Storage)$/.test(base)) add(from, namespaces.get(node.argumentExpression.text), "storage", file, line(node), node.getText(s));
      }
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && definitions.has(node.text) &&
          !((ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent)) && node.parent.moduleSpecifier === node) &&
          !(ts.isCallExpression(node.parent) && (node.parent.expression.kind === ts.SyntaxKind.ImportKeyword || node.parent.expression.getText(s) === "require"))) {
        if (node.text === "debug" && /\/(?:logger|logs)\.[cm]?[jt]sx?$/.test(file)) {
          excludedLiterals.push({ file, line: line(node), value: node.text, reason: "Logging-level vocabulary, not the debug component" });
        } else add(from, node.text, "id-mention", file, line(node), node.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(s);
  }
  for (const link of auditComponentTableLinks(root)) {
    const match = /^(.*):(\d+)$/.exec(link.where);
    if (match) add(link.from ?? owner(match[1]), link.owner, `table-${link.kind}`, match[1], Number(match[2]), link.table);
  }
  const active = (e: Edge) => e.scope === "runtime" || e.scope === "tool";
  const rows = ids.map(id => {
    const directory = byId.get(id);
    const owned = scanned.filter(f => f.startsWith(`components/${id}/`) && scope(f) === "runtime" && !f.endsWith("component.json"));
    const inbound = edges.filter(e => e.to === id && e.coreFile && active(e));
    const outgoing = edges.filter(e => e.from === id && active(e));
    const ignored = dependencyReviewIgnored.has(id);
    const undeclared = ignored ? [] : sorted(outgoing.filter(e => !e.declared && !e.optionalDeclared).map(e => e.to));
    const optionalObserved = sorted(outgoing.filter(e => e.optionalDeclared).map(e => e.to));
    const optionalStructural = sorted(outgoing.filter(e => e.optionalDeclared && e.kind !== "id-mention").map(e => e.to));
    const mentionOnly = undeclared.filter(to => outgoing.filter(e => e.to === to).every(e => e.kind === "id-mention"));
    const toolsOnly = undeclared.filter(to => outgoing.filter(e => e.to === to).every(e => e.scope === "tool"));
    const status = !directory || (directory.coreRegistered && !owned.length) ? "Not moved"
      : directory.coreRegistered || inbound.length ? "Moved but still referenced in core" : "Fully moved out of core";
    const notes = [
      directory ? `${owned.length} runtime source files in directory` : "Definition/implementation remains in core",
      ...(directory?.coreRegistered ? ["Core-registered transition"] : []),
      ...(inbound.length ? [`Core references: ${inbound.filter(e => e.scope === "runtime").length} runtime, ${inbound.filter(e => e.scope === "tool").length} tools`] : []),
      ...(mentionOnly.length ? [`ID mentions only: ${mentionOnly.join(", ")}`] : []),
      ...(toolsOnly.length ? [`Tools only: ${toolsOnly.join(", ")}`] : []),
      ...(optionalStructural.length ? [`Optional structural coupling still observed (declaration is not a safety exemption): ${optionalStructural.join(", ")}`] : []),
      ...(ignored ? ["Dependency review permanently excluded by owner; raw references retained in evidence"] : []),
    ];
    return { id, status, declared: sorted(definitions.get(id)!), optional: sorted(optionalReferences.get(id)!), optionalObserved, optionalStructural, undeclared, mentionOnly, toolsOnly, dependencyReviewIgnored: ignored, notes,
      directory: directory?.directory ?? null, coreRegistered: directory?.coreRegistered ?? false,
      runtimeFilesInDirectory: owned.length, coreReferenceCount: inbound.length };
  });
  edges.sort((a, b) => compare(a.from ?? "", b.from ?? "") || compare(a.to, b.to) || compare(a.file, b.file) || a.line - b.line || compare(a.kind, b.kind));
  return { rows, edges, unresolvedImports, assetImports, excludedLiterals, namespaceConflicts: sorted(namespaceConflicts),
    coreOwnershipPrefixes: prefixes, storageNamespaces: Object.fromEntries(namespaces),
    sources: scanned.map(path => ({ path, sha256: hash(readFileSync(resolve(root, path))) })) };
}

export async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const index = resolve(root, "docs/audits/components/README.md");
  if (!existsSync(index)) throw new Error("Retained audit entry point missing; restore docs/audits/components/README.md.");
  if (!readFileSync(index, "utf8").includes("<!-- latest -->")) throw new Error("Audit index is missing its latest-report marker.");
  const revision = git(root, ["rev-parse", "HEAD"]);
  const files = git(root, ["ls-files", "--", "components", "server", "shared", "client/src", "scripts", "tests"]).split("\n");
  const audit = componentAudit(root, files);
  if (git(root, ["rev-parse", "HEAD"]) !== revision) throw new Error("HEAD changed during the audit. Rerun against a stable snapshot.");
  for (const item of audit.sources) if (hash(readFileSync(resolve(root, item.path))) !== item.sha256) throw new Error(`Source changed during audit: ${item.path}`);
  const date = new Date().toISOString().slice(0, 10);
  const base = `docs/audits/components/${date}-${revision.slice(0, 12)}`;
  let output = base, suffix = 2;
  while (existsSync(resolve(root, output))) output = `${base}-${suffix++}`;
  mkdirSync(resolve(root, output), { recursive: true });
  const metadata = { date, revision, workingTreeChanges: git(root, ["diff", "--name-only", "HEAD"]).split("\n").filter(Boolean),
    filesScanned: audit.sources.length, components: audit.rows.length };
  const intro = `# Component relocation and dependency audit\n\nDate: ${date}. Reviewed revision: \`${revision}\`.\n\n${audit.rows.length} components; ${audit.sources.length} source files scanned. Source-only structural audit, not enabled-state or removal/startup verification.\n\nWorking-tree changes at scan time: ${metadata.workingTreeChanges.length ? metadata.workingTreeChanges.join(", ") : "none"}.\n\n`;
  const rules = `## Reading the table

- **Fully moved out of core:** a component directory with runtime source, no core registration and no observed non-generated core runtime/tool references.
- **Moved but still referenced in core:** directory source exists, but core registration or core code references remain. A reference may be a legitimate guard/compatibility link, not a removal blocker.
- **Not moved:** no directory, or only a transitional manifest without runtime implementation.
- **Required dependencies:** direct top-level \`dependsOnComponents\` only. Parents/transitive dependencies are not treated as direct declarations.
- **Undeclared dependencies / references:** observed imports (including types/barrels), storage/table use, or exact component-ID literals absent from BOTH the required and optional lists. **?** means only ID mentions were found: a review candidate, not proof of functional dependency. Other links also require checking runtime guards before changing declarations.
- Runtime and tool code determine the table. Generated bridges, tests and historical migrations are retained in evidence but do not determine status/dependency cells. Comments/docs/scratch are not scanned. The audit generator excludes itself. Logging-level \`debug\` literals in logger/logs modules are classified separately, not mistaken for the debug component.
- Unmoved core ownership uses declared schema paths and an explicit longest-prefix map. Shared core files with no defensible owner stay unattributed; the evidence retains their inbound references instead of inventing component dependencies.
- Dynamic/computed imports/IDs, storage aliases/destructuring and non-literal SQL may escape detection. See JSON evidence for unresolved imports and namespace ambiguities. A blank cell is “none detected,” not a proof of independence.

`;
  const optionalRules = `## Optional-reference declarations\n\n- **Required dependencies** are direct \`dependsOnComponents\` prerequisites. **Uses if available** lists direct \`optionalReferences\`; these never block enable/disable, source discovery or migration ordering.\n- Undeclared cells exclude both declaration lists. Optional observations remain in evidence with \`optionalDeclared: true\`; the existing \`declared\` flag means required only. Rows expose \`optionalObserved\` and \`optionalStructural\` separately. A declaration does not prove runtime guards or safe source removal and does not exempt imports, SQL or foreign keys from existing checks.\n- Optional targets may be absent. Optional reciprocal links are not mandatory dependency cycles. Definition metadata is not counted as executable evidence.\n\n`;
  const headers = ["Component", "Status", "Required dependencies", "Uses if available", "Undeclared dependencies / references", "Notes"];
  const cells = audit.rows.map(r => [r.id, r.status, r.declared.join(", ") || "—", r.optional.join(", ") || "—",
    r.dependencyReviewIgnored ? "Ignored by owner" : r.undeclared.map(id => id + (r.mentionOnly.includes(id) ? " ?" : "")).join(", ") || "—", r.notes.join("; ")]);
  const markdown = intro + rules + optionalRules + `## Components\n\n| ${headers.join(" | ")} |\n| ${headers.map(() => "---").join(" | ")} |\n` +
    cells.map(row => `| ${row.map(v => v.replaceAll("|", "\\|").replaceAll("\n", " ")).join(" | ")} |`).join("\n") +
    `\n\n## Coverage limits\n\nUnresolved code imports: ${audit.unresolvedImports.length} (${audit.unresolvedImports.filter(i => i.file.startsWith("components/") && !i.file.includes("/scripts/") && !i.file.includes("/tests/")).length} in component runtime source). Asset imports classified separately: ${audit.assetImports.length}. Ambiguous storage namespaces omitted: ${audit.namespaceConflicts.length}. All locations are retained in evidence; unresolved paths are not silently treated as independent.\n` +
    "\n## Reproduce and inspect\n\nRun `npx tsx scripts/tools/audit-components.ts` from the repository. Every run saves a new snapshot; no prior audit is overwritten. `report.json` contains the same rows, and `evidence.json` contains file/line/type for every observation plus ownership rules, exclusions and source hashes. Commit the actual snapshot files after reviewing them; HTML/Library metadata alone is not retention.\n";
  const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Component audit</title><style>body{font:14px/1.5 system-ui;margin:24px;color:#17202a}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccd4dd;padding:8px;text-align:left;vertical-align:top}th{background:#edf2f7;position:sticky;top:0}td:first-child{font-family:monospace}pre{white-space:pre-wrap;font:inherit}tr:nth-child(even){background:#f8fafc}</style><pre>${escape(intro + rules + optionalRules)}</pre><table><thead><tr>${headers.map(h => `<th>${escape(h)}</th>`).join("")}</tr></thead><tbody>${cells.map(row => `<tr>${row.map(c => `<td>${escape(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></html>\n`;
  const outputs: Record<string, string> = {
    "REPORT.md": markdown, "REPORT.html": html,
    "report.json": JSON.stringify({ ...metadata, rows: audit.rows }, null, 2) + "\n",
    "evidence.json": JSON.stringify({ ...metadata, ...audit, rows: undefined }, null, 2) + "\n",
  };
  for (const [name, content] of Object.entries(outputs)) writeFileSync(resolve(root, output, name), content, { flag: "wx" });
  writeFileSync(resolve(root, output, "manifest.json"), JSON.stringify({ revision, files: Object.entries(outputs).map(([path, bytes]) => ({
    path, bytes: Buffer.byteLength(bytes), sha256: hash(bytes),
  })) }, null, 2) + "\n", { flag: "wx" });
  for (const name of [...Object.keys(outputs), "manifest.json"]) {
    try {
      execFileSync("git", ["check-ignore", "--no-index", "--", `${output}/${name}`], { cwd: root, stdio: "pipe" });
      throw new Error(`Report would be Git-ignored: ${output}/${name}. Fix retention before treating this run as delivered.`);
    } catch (error) {
      if ((error as { status?: number }).status !== 1) throw error;
    }
  }
  const current = readFileSync(index, "utf8");
  const link = `[${date} — ${revision.slice(0, 12)}${suffix > 2 ? ` (run ${suffix - 1})` : ""}](${output.split("/").at(-1)}/REPORT.md) · [HTML](${output.split("/").at(-1)}/REPORT.html)`;
  writeFileSync(index, current.replace(/<!-- latest -->[\s\S]*?<!-- \/latest -->/, `<!-- latest -->\n${link}\n<!-- /latest -->`) + `\n- ${link}\n`);
  console.log(JSON.stringify({ output, ...metadata, statuses: Object.fromEntries([...new Set(audit.rows.map(r => r.status))].map(s => [s, audit.rows.filter(r => r.status === s).length])), observedEdges: audit.edges.length, unresolvedImports: audit.unresolvedImports.length,
    retention: `Files are not Git-retained until committed. Stage ${output}/ and docs/audits/components/README.md, then commit.` }, null, 2));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
