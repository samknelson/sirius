import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, posix, resolve } from "node:path";
import ts from "typescript";
import { discoverComponentDirectories } from "../optional-components";

export interface Changes {
  paths: string[];
  removed: string[];
  removedEdges: string[];
  declarations: string[];
  componentChanges: string[];
}

function git(args: string[]): string {
  const result = spawnSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0 || result.error) {
    throw new Error(`git ${args.join(" ")} failed: ${result.error?.message ?? result.stderr.trim()}`);
  }
  return result.stdout;
}

const nul = (value: string) => value.split("\0").filter(Boolean);
const owner = (file: string) => /^components\/([^/]+)\//.exec(file)?.[1];

/** Compare merge-base AND current declarations, including old definition paths. */
export function validateBase(base: string): string {
  return git(["merge-base", base, "HEAD"]).trim();
}

export function readChanges(base: string, mergeBase = validateBase(base)): Changes {
  const paths = [...new Set([
    ...nul(git(["diff", "--no-renames", "--name-only", "-z", `${base}...HEAD`])),
    ...nul(git(["diff", "--no-renames", "--name-only", "-z"])),
    ...nul(git(["diff", "--no-renames", "--cached", "--name-only", "-z"])),
    ...nul(git(["ls-files", "-z", "--others", "--exclude-standard"])),
  ])].sort();
  const baseFiles = new Set(nul(git(["ls-tree", "-r", "--name-only", "-z", mergeBase])));
  const declarations = new Set(["shared/components.ts"]);
  const baseComponents = new Set<string>();
  for (const file of baseFiles) {
    if (!/^components\/[^/]+\/component\.json$/.test(file)) continue;
    baseComponents.add(owner(file)!);
    declarations.add(file);
    const manifest = JSON.parse(git(["show", `${mergeBase}:${file}`]));
    if (manifest.definition) declarations.add(posix.join(dirname(file), manifest.definition));
  }
  // Uses the existing parser/validation; never infer dependencies from ID dots.
  const current = discoverComponentDirectories(resolve("."));
  for (const component of current) {
    declarations.add(`${component.directory}/component.json`);
    if (component.definition) declarations.add(component.definition);
  }
  const currentIds = new Set(current.map(component => component.id));
  const componentChanges = [
    ...[...baseComponents].filter(id => !currentIds.has(id)).map(id => `removed ${id} (base declaration retained for fallback)`),
    ...[...currentIds].filter(id => !baseComponents.has(id)).map(id => `added ${id}`),
  ];
  const removed = paths.filter(file => baseFiles.has(file) && !existsSync(file));
  // Also retain staged/intermediate deletions even if a path was recreated.
  for (const args of [
    ["diff", "--no-renames", "--diff-filter=D", "--name-only", "-z", `${base}...HEAD`],
    ["diff", "--no-renames", "--diff-filter=D", "--name-only", "-z"],
    ["diff", "--no-renames", "--cached", "--diff-filter=D", "--name-only", "-z"],
  ]) removed.push(...nul(git(args)));
  const removedEdges = paths.filter(file => {
    if (!/\.[cm]?[jt]sx?$/.test(file) || !baseFiles.has(file)) return false;
    const before = dependencySpecifiers(file, git(["show", `${mergeBase}:${file}`]));
    const after = dependencySpecifiers(file, existsSync(file) ? readFileSync(file, "utf8") : "");
    return [...before].some(specifier => !after.has(specifier));
  });
  return {
    paths, removed: [...new Set(removed)].sort(), removedEdges,
    declarations: paths.filter(file => declarations.has(file)), componentChanges,
  };
}

/** Compare module edges, not changed exported declarations or incidental strings. */
export function dependencySpecifiers(file: string, source: string): Set<string> {
  const specifiers = new Set<string>();
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const add = (node: ts.Node | undefined) => {
    if (node && ts.isStringLiteralLike(node)) specifiers.add(node.text);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    if (ts.isExternalModuleReference(node)) add(node.expression);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) add(node.argument.literal);
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require"))) add(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return specifiers;
}

const BROAD_IMPACT = [
  /^(package(?:-lock)?\.json|vitest(?:\.[^.]+)*\.config\.ts|vite\.config\.ts|tsconfig(?:\.[^.]+)?\.json)$/,
  /^shared\/schema(?:\/|\.|$)/,
  /^server\/plugins\/_core\//,
  /^server\/app-init\.ts$/,
  /^server\/storage\/(?:database|transaction-context)(?:\/|\.|$)/,
  /^tests\/(?:setup|helpers)(?:\/|\.|$)/,
  /^scripts\/(?:optional-components\.ts|tools\/test-affected[^/]*)$/,
  /^scripts\/migrate\/generated-components\.ts$/,
  /^(?:shared|server|client\/src)\/generated\//,
];

// These are reader families, not a second list of tests. Discovery remains Vitest's.
// The broad family patterns cover variable paths / directory enumeration as well
// as literal reads, including newly added suites in those settled subject areas.
const READER_FAMILIES = [
  { tests: /^tests\/help\//, inputs: /^(?:server\/help\/|docs\/in-app-help|client\/src\/App\.tsx$|components\/[^/]+\/(?:server\/help\/|client\/src\/))/ },
  { tests: /^tests\/configuration\/navigation-layout/, inputs: /^client\/src\/(?:App\.tsx$|config\/|components\/layouts\/)/ },
  { tests: /^tests\/ledger\//, inputs: /^(?:client\/src\/(?:components\/(?:ledger|entity-files)\/|pages\/(?:ledger\/|.*(?:ledger|payment)))|server\/(?:modules\/(?:ledger\/|entity-files|files)|services\/entity-files\/|storage\/ledger))/ },
  { tests: /^tests\/comm\//, inputs: /^(?:server\/(?:modules\/(?:comm|bulk\/)|services\/(?:comm|letter|postal)|plugins\/event-notifier\/)|shared\/.*(?:comm|letter)|tests\/comm\/fixtures\/)/ },
  { tests: /^tests\/privacy\//, inputs: /^client\/src\// },
  { tests: /^tests\/migrations\//, inputs: /^(?:scripts\/migrate\/|server\/storage\/|shared\/entity-metadata)/ },
  { tests: /^tests\/wizards\/entity-files-guard/, inputs: /^server\/(?:modules\/entity-files|services\/entity-files\/|storage\/wizards)/ },
  { tests: /^tests\/dashboard\/wmb-scan-status-links/, inputs: /^(?:client\/src\/|server\/plugins\/dashboard\/|components\/[^/]+\/.*dashboard)/ },
  { tests: /^tests\/workers\/worker-sirius-id-authority/, inputs: /^scripts\/migrate\/core\// },
  { tests: /^tests\/components\/optional-component-maintenance-guards/, inputs: /^components\/[^/]+\/server\// },
  { tests: /^components\/[^/]+\/tests\/s1-migration\//, inputs: /^scripts\/s1-migration\// },
  { tests: /^components\/[^/]+\/tests\/removability\//, inputs: /^(?:client\/|server\/|shared\/|scripts\/|docs\/|tests\/|\.gitignore$|\.replit|package|vitest|vite|tsconfig)/ },
];

/** Literal file/URL inputs in a known reader; not an import graph replacement. */
function literalInputs(file: string, source: string): string[] {
  const inputs: string[] = [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node)) {
      const value = node.text.replaceAll("\\", "/");
      if (/^(?:client|server|shared|scripts|docs|tests|components)\//.test(value)) inputs.push(value);
      if (value.startsWith(".")) inputs.push(posix.normalize(posix.join(dirname(file), value)));
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return inputs;
}

export function supplementSelection(
  changes: Changes,
  tests: string[],
  readSource: (file: string) => string = file => readFileSync(file, "utf8"),
) {
  const fullReasons = [
    ...changes.paths.filter(file => BROAD_IMPACT.some(pattern => pattern.test(file))).map(file => `broad input: ${file}`),
    ...changes.removed.map(file => `deleted path; old dependency edges cannot be proven: ${file}`),
    ...changes.removedEdges.map(file => `removed dependency/source edge: ${file}`),
    ...changes.declarations.map(file => `base/current component declaration: ${file}`),
    ...changes.componentChanges.map(change => `component discovery changed: ${change}`),
  ];
  const reasons = new Map<string, string[]>();
  for (const file of tests) {
    const selected: string[] = [];
    if (changes.paths.includes(file)) selected.push("changed test file (including staged/untracked)");
    const source = readSource(file);
    if (/\b(?:readFile(?:Sync)?|readdir(?:Sync)?)\b/.test(source)) {
      const inputs = literalInputs(file, source);
      for (const changed of changes.paths) {
        if (inputs.some(input => changed === input || changed.startsWith(`${input}/`))) {
          selected.push(`filesystem reader literal: ${changed}`);
        } else if (owner(file) && owner(file) === owner(changed)) {
          selected.push(`owned filesystem reader: ${changed}`);
        } else if (READER_FAMILIES.some(family => family.tests.test(file) && family.inputs.test(changed))) {
          selected.push(`filesystem/discovery reader family: ${changed}`);
        }
      }
    }
    if (selected.length) reasons.set(file, [...new Set(selected)]);
  }
  return { fullReasons, reasons };
}
