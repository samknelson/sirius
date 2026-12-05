#!/usr/bin/env tsx
/** Source-only; no application, env-registry, integration or database imports. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { analyze } from "../dev/route-consumers/analyze";
import { hash, readSources, sorted } from "../dev/route-consumers/source";
import { renderReport, type Metadata } from "../dev/route-consumers/report";

export const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const scannerFiles = [
  "scripts/dev/route-consumers/source.ts", "scripts/dev/route-consumers/consumers.ts",
  "scripts/dev/route-consumers/analyze.ts", "scripts/dev/route-consumers/report.ts",
  "scripts/tools/audit-routes.ts", "scripts/dev/check-route-consumers.ts",
];
export function runAudit(root = ROOT) {
  const files = readSources(root);
  for (const required of ["server/routes.ts", "server/app-init.ts", "client/src/App.tsx", "client/src/lib/queryClient.ts"]) {
    if (!files.has(required)) throw new Error(`Required source entry missing: ${required}`);
  }
  const audit = analyze(root, files);
  if (!audit.routes.length) throw new Error("No route declarations discovered; inspect scanner/source compatibility");
  return audit;
}
export function main() {
  const git = (args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trim();
  const revision = git(["rev-parse", "HEAD"]), date = new Date().toISOString().slice(0, 10);
  const scannerSources = scannerFiles.map(file => ({ file, sha256: hash(readFileSync(resolve(ROOT, file), "utf8")) }));
  const audit = runAudit();
  const included = new Set([...audit.sources.map(s => s.file), ...scannerFiles, "scripts/dev/lint.ts", "package.json"]);
  const dirty = sorted([...git(["diff", "--name-only", "HEAD"]).split("\n"),
    ...git(["ls-files", "--others", "--exclude-standard"]).split("\n")].filter(p => included.has(p)));
  const meta: Metadata = { date, revision, workingTreeChanges: dirty, scannerSources,
    sourceDigest: hash(JSON.stringify(audit.sources)) };
  if (git(["rev-parse", "HEAD"]) !== revision) throw new Error("HEAD changed during scan; rerun on a stable checkout");
  for (const s of [...audit.sources, ...scannerSources]) if (!existsSync(resolve(ROOT, s.file)) ||
    hash(readFileSync(resolve(ROOT, s.file), "utf8")) !== s.sha256) throw new Error(`Source changed during scan: ${s.file}`);
  const currentFiles = [...readSources(ROOT).keys()];
  if (hash(JSON.stringify(currentFiles.sort())) !== hash(JSON.stringify(audit.sources.map(s => s.file).sort()))) throw new Error("Source file set changed during scan");
  const base = `docs/audits/routes/${date}-${revision.slice(0, 12)}`;
  let output = base, suffix = 2;
  while (existsSync(resolve(ROOT, output))) output = `${base}-${suffix++}`;
  mkdirSync(resolve(ROOT, output), { recursive: true });
  const outputs = { "REPORT.md": renderReport(audit, meta), "inventory.json": JSON.stringify({ ...meta, ...audit }, null, 2) + "\n" };
  for (const [name, bytes] of Object.entries(outputs)) {
    const path = `${output}/${name}`;
    try {
      execFileSync("git", ["check-ignore", "--no-index", "--", path], { cwd: ROOT, stdio: "pipe" });
      throw new Error(`Audit output is ignored: ${path}`);
    } catch (e) { if ((e as { status?: number }).status !== 1) throw e; }
    writeFileSync(resolve(ROOT, path), bytes, { flag: "wx" });
  }
  writeFileSync(resolve(ROOT, output, "manifest.json"), JSON.stringify({
    revision, files: Object.entries(outputs).map(([file, content]) => ({ file, bytes: Buffer.byteLength(content), sha256: hash(content) })),
  }, null, 2) + "\n", { flag: "wx" });
  const index = resolve(ROOT, "docs/audits/routes/README.md");
  writeFileSync(index, readFileSync(index, "utf8") + `\n- [${date} — ${revision.slice(0, 12)}${suffix > 2 ? ` (run ${suffix - 1})` : ""}](${output.split("/").at(-1)}/REPORT.md) · [Inventory](${output.split("/").at(-1)}/inventory.json)\n`);
  console.log(`[audit-routes] Retained ${output}/\n${JSON.stringify(audit.summary, null, 2)}\nCommit the actual report, inventory, manifest and index. Missing consumers are not deletion clearance.`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error("[audit-routes] FAILED:", error); process.exitCode = 1; }
}
