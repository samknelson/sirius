#!/usr/bin/env npx tsx
/**
 * One-off codemod for the storage-composition guardrail work.
 *
 * For each named factory: rename the raw constructor to `…Impl` everywhere it
 * is defined/composed/tested, then publish a same-named accessor that returns
 * the composed, wrapped singleton.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { relative, dirname, join } from "node:path";

type Conversion = { file: string; factory: string; key: string };

const CONVERSIONS: Conversion[] = [
  { file: "server/storage/dispatch/jobs.ts", factory: "createDispatchJobStorage", key: "dispatchJobs" },
  { file: "server/storage/dispatch/dispatches.ts", factory: "createDispatchStorage", key: "dispatches" },
  { file: "server/storage/dispatch/facility.ts", factory: "createDispatchJobFacilityStorage", key: "dispatchJobFacility" },
  { file: "server/storage/employers/companies.ts", factory: "createEmployerCompanyStorage", key: "employerCompanies" },
  { file: "server/storage/system/plugin-configs.ts", factory: "createPluginConfigStorage", key: "pluginConfigs" },
  { file: "server/storage/entity-notes.ts", factory: "createEntityNotesStorage", key: "entityNotes" },
  { file: "server/storage/worker-bans.ts", factory: "createWorkerBanStorage", key: "workerBans" },
  { file: "server/storage/system/variables.ts", factory: "createVariableStorage", key: "variables" },
  { file: "components/sitespecific.bao/server/storage/sitespecific/bao/note-tags.ts", factory: "createBaoNoteTagsStorage", key: "baoNoteTags" },
  { file: "components/bulk/server/storage/bulk/participants.ts", factory: "createBulkParticipantStorage", key: "bulkParticipants" },
  { file: "components/edls/server/storage/edls/crews.ts", factory: "createEdlsCrewsStorage", key: "edlsCrews" },
  { file: "components/dispatch.department/server/storage/dispatch/worker-departments.ts", factory: "createWorkerDispatchDepartmentStorage", key: "workerDispatchDepartments" },
  { file: "components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts", factory: "createWorkerDispatchDncStorage", key: "workerDispatchDnc" },
];

const ROOTS = ["server", "components", "scripts", "tests"];
const files: string[] = [];
function walk(d: string) {
  for (const e of readdirSync(d)) {
    if (e === "node_modules" || e === ".git") continue;
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts") || p.endsWith(".tsx")) files.push(p);
  }
}
for (const r of ROOTS) walk(r);

const isAssembly = (f: string) =>
  f === "server/storage/database.ts" || /^components\/[^/]+\/server\/storage\.ts$/.test(f);
const isTest = (f: string) => /(^|\/)tests\//.test(f) || f.endsWith(".test.ts");

function composedImportPath(from: string): string {
  let rel = relative(dirname(from), "server/storage/composed").replace(/\\/g, "/");
  if (!rel.startsWith(".")) rel = "./" + rel;
  return rel;
}

for (const { file, factory, key } of CONVERSIONS) {
  const impl = `${factory}Impl`;
  const original = readFileSync(file, "utf8");

  // The factory declares its own return type; reuse it for the accessor.
  const declaration = new RegExp(`export function ${factory}\\s*\\(([^)]*)\\)\\s*:\\s*([^\\{]+)\\{`);
  const match = original.match(declaration);
  if (!match) throw new Error(`${file}: could not find a typed declaration of ${factory}`);
  const returnType = match[2].trim();

  // 1. Rename every mention in the defining module.
  let next = original.replace(new RegExp(`\\b${factory}\\b`, "g"), impl);

  // 2. Import the accessor helper.
  const importLine = `import { composedStoragePart } from "${composedImportPath(file)}";`;
  if (!next.includes(importLine)) {
    const lastImport = [...next.matchAll(/^import .*?;$/gm)].pop();
    if (!lastImport) throw new Error(`${file}: no import to anchor on`);
    const at = lastImport.index! + lastImport[0].length;
    next = next.slice(0, at) + "\n" + importLine + next.slice(at);
  }

  // 3. Publish the accessor.
  next +=
    `\n/**\n` +
    ` * The composed \`storage.${key}\`: one instance, with the logging and\n` +
    ` * read-cache wrappers this module's configs ask for already applied.\n` +
    ` *\n` +
    ` * Call this rather than \`${impl}()\`, which is assembly-only — an\n` +
    ` * instance built here would silently skip them.\n` +
    ` */\n` +
    `export function ${factory}(): ${returnType} {\n` +
    `  return composedStoragePart("${key}");\n` +
    `}\n`;

  writeFileSync(file, next);

  // 4. Assemblies and tests want the raw constructor.
  for (const f of files) {
    if (f === file) continue;
    if (!isAssembly(f) && !isTest(f)) continue;
    const text = readFileSync(f, "utf8");
    if (!new RegExp(`\\b${factory}\\b`).test(text)) continue;
    writeFileSync(f, text.replace(new RegExp(`\\b${factory}\\b`, "g"), impl));
    console.log(`  ${isAssembly(f) ? "assembly" : "test"}: ${f}`);
  }
  console.log(`converted ${factory} -> storage.${key}`);
}
