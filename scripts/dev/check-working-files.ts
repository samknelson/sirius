/**
 * One working-material root. No DB, source imports, Docker daemon or new gate.
 * Docker companion ignores replace the parent baseline; inspect every variant.
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { matchesGlob } from "node:path";

const errors: string[] = [];
// Deliberately retained audit records are not optional generated output.
execFileSync(process.execPath, ["scripts/dev/check-security-audits.mjs"], { stdio: "inherit" });
const roots = new Set([
  ".agents", ".cache", ".canvas", ".config", ".conversation", ".data", ".git", ".github",
  ".local", ".upm", "artifacts", "build", "client", "components", "deploy",
  "dist", "docker", "docs", "migrations", "node_modules", "scratch",
  "scripts", "server", "shared", "tests",
]);
for (const entry of readdirSync(".", { withFileTypes: true })) {
  // An empty directory (the workspace platform creates some) holds no working
  // files. Anything inside it, hidden or nested, makes it subject to the rule.
  if (entry.isDirectory() && !roots.has(entry.name) && readdirSync(entry.name).length > 0) {
    errors.push(entry.name === "attached_assets"
      ? "New chat uploads: run npx tsx scripts/tools/retain-uploads.ts, review privacy, then stage scratch/uploads."
      : `${entry.name}/ is not an approved root. Put working files in scratch/; ask the owner before adding a root directory.`);
  }
}

function regular(path: string): string | undefined {
  if (!existsSync(path) || !lstatSync(path).isFile()) {
    errors.push(`${path} must be an ordinary file, not a symlink.`);
    return undefined;
  }
  return readFileSync(path, "utf8");
}

const marker = regular("scratch/.dockerignore");
if (marker?.trim() !== "*") errors.push("scratch/.dockerignore must contain *.");
const publish = regular(".replitignore");
if (!publish?.split(/\r?\n/).includes("/scratch/")) {
  errors.push(".replitignore must explicitly exclude /scratch/.");
}
// Fail on broad Git ignores, including global/info rules and nested ignores.
// These paths need not exist: --no-index checks rules, not current tracking.
for (const file of ["REPORT.md", "evidence.json", "REPORT.html", "evidence.tar.gz"]) {
  try {
    execFileSync("git", ["check-ignore", "--no-index", `scratch/__retention_probe__/${file}`], { stdio: "pipe" });
    errors.push(`scratch/${file} would be ignored. Retained work must be tracked by default.`);
  } catch (error) {
    if ((error as { status?: number }).status !== 1) throw error;
  }
}
const tracked = execFileSync("git", ["ls-files", "--stage", "-z", "--", "scratch"], { encoding: "utf8" });
if (tracked.split("\0").some(line => line.startsWith("160000 "))) {
  errors.push("scratch contains a Git link. Retain actual report/evidence blobs, not nested-repository pointers.");
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if ([".git", ".local", ".cache", "node_modules", "scratch", "dist", ".data", ".config", ".upm"].includes(entry.name)) return [];
    const path = dir === "." ? entry.name : `${dir}/${entry.name}`;
    if (entry.isDirectory()) return walk(path);
    return entry.isFile() && (entry.name === ".dockerignore" || entry.name.endsWith(".dockerignore")) ? [path] : [];
  });
}
const ignores = walk(".");
for (const path of ignores) {
  const content = regular(path);
  if (!content) continue;
  const rules = content.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith("#"));
  if (!rules.includes("/scratch/")) errors.push(`${path} must explicitly exclude /scratch/.`);
  // Synthetic paths catch common later negations that undo the exclusion.
  // Full Docker context verification is performed separately, not simulated here.
  for (const probe of ["scratch/retention-sentinel.md", "scratch/nested/evidence.json", "scratch/source.ts"]) {
    let excluded = false;
    for (const raw of rules) {
      const negated = raw.startsWith("!");
      const rule = (negated ? raw.slice(1) : raw).replace(/^\/+|\/+$/g, "");
      if (rule && (probe === rule || matchesGlob(probe, rule) || matchesGlob(probe, `${rule}/**`))) excluded = !negated;
    }
    if (!excluded) errors.push(`${path} may re-include ${probe}; exclude scratch after allowlist exceptions.`);
  }
}
if (!ignores.length) errors.push("No Docker ignore variants found.");
if (errors.length) {
  console.error("[working-files] FAILED:\n" + errors.map(error => `  - ${error}`).join("\n"));
  process.exit(1);
}
console.log(`[working-files] OK — one working root; Git retention; publish exclusion; ${ignores.length} Docker ignore files.`);
