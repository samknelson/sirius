#!/usr/bin/env npx tsx
/**
 * One-off inventory for the storage-composition guardrail work.
 * Lists every create*Storage factory, whether its module declares a
 * logging / read-cache config, whether an assembly composes it, and who
 * calls it outside an assembly.
 */
import { readdirSync, statSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

const SCAN_ROOTS = ["server", "components", "scripts", "tests"];
const files: string[] = [];
function walk(d: string) {
  for (const e of readdirSync(d)) {
    if (e === "node_modules" || e === ".git") continue;
    const p = join(d, e);
    const s = statSync(p);
    if (s.isDirectory()) walk(p);
    else if (p.endsWith(".ts") || p.endsWith(".tsx")) files.push(p);
  }
}
for (const r of SCAN_ROOTS) walk(r);

const isAssembly = (f: string) =>
  f === "server/storage/database.ts" ||
  /^components\/[^/]+\/server\/storage\.ts$/.test(f) ||
  f === "server/generated/component-storage.ts";

type Entry = {
  name: string;
  file: string;
  logging: boolean;
  readCache: boolean;
  composedIn: string[];
  callers: string[];
};
const byName = new Map<string, Entry>();

const src = new Map<string, string>();
for (const f of files) src.set(f, readFileSync(f, "utf8"));

for (const [f, text] of src) {
  if (!f.startsWith("server/storage/") && !/^components\/[^/]+\/server\/storage/.test(f)) continue;
  const re = /export (?:async )?function (create[A-Za-z0-9_]*Storage)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const name = m[1];
    if (name === "createStorage") continue;
    byName.set(name, {
      name,
      file: f,
      logging: /LoggingConfig\s*=\s*defineLoggingConfig/.test(text),
      readCache: /ReadCacheConfig\s*[:=]/.test(text),
      composedIn: [],
      callers: [],
    });
  }
}

for (const [f, text] of src) {
  for (const entry of byName.values()) {
    if (!text.includes(entry.name + "(")) continue;
    if (f === entry.file) {
      // self-reference inside the defining module is not a caller unless it calls itself
      const calls = text.split("\n").filter((l) => l.includes(entry.name + "(") && !l.includes("export function " + entry.name));
      if (calls.length === 0) continue;
    }
    if (isAssembly(f)) entry.composedIn.push(f);
    else entry.callers.push(f);
  }
}

const rows = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
const wrapped = rows.filter((r) => r.logging || r.readCache);
const lines: string[] = [];
lines.push(`total factories: ${rows.length}`);
lines.push(`declaring a logging/read-cache config: ${wrapped.length}`);
lines.push(`config-declaring, never composed: ${wrapped.filter((r) => r.composedIn.length === 0).length}`);
lines.push(`config-declaring, called outside an assembly: ${wrapped.filter((r) => r.callers.length > 0).length}`);
lines.push(`no config, called outside an assembly: ${rows.filter((r) => !r.logging && !r.readCache && r.callers.length > 0).length}`);
lines.push("");
lines.push("## Declares a config AND is called outside an assembly (the bypasses)");
for (const r of wrapped.filter((r) => r.callers.length > 0)) {
  lines.push(`- ${r.name} (${r.file}) log=${r.logging} cache=${r.readCache} composed=${r.composedIn.join(",") || "NONE"}`);
  for (const c of r.callers) lines.push(`    ${c}`);
}
lines.push("");
lines.push("## Declares a config and is NOT composed anywhere (dormant)");
for (const r of wrapped.filter((r) => r.composedIn.length === 0)) {
  lines.push(`- ${r.name} (${r.file}) log=${r.logging} cache=${r.readCache} callers=${r.callers.length}`);
}
lines.push("");
lines.push("## No config, called outside an assembly");
for (const r of rows.filter((r) => !r.logging && !r.readCache && r.callers.length > 0)) {
  lines.push(`- ${r.name} (${r.file}) composed=${r.composedIn.join(",") || "NONE"} callers=${r.callers.length}`);
}
const out = lines.join("\n");
writeFileSync("scratch/storage-composition/inventory.txt", out + "\n");
writeFileSync("scratch/storage-composition/inventory.json", JSON.stringify(rows, null, 2));
console.log(out);
