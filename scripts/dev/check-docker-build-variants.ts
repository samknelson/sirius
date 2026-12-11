/** Dockerfile-specific ignore files REPLACE, rather than extend, any root ignore. */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";

const authoritative = "docker/Dockerfile.universal";
const baselinePath = `${authoritative}.dockerignore`;
// Universal retains HTA; other application variants omit it.
const htaSuffix = [
  "",
  "# HTA is retained by Universal only",
  "components/sitespecific/hta",
  "components/sitespecific.hta",
  "",
].join("\n");
// Keep this short, explicit list in sync with the operator documentation.
const freemanSuffix = [
  "",
  "# Freeman-only source exclusions (review changes explicitly)",
  "components/grievance*",
  "components/*sftp*",
  "components/*edi*",
  "components/worker.login",
  "components/sitespecific.gbhet*",
  "components/sitespecific.bao*",
  "components/employer.login",
  "components/trust*",
  "components/contract.chat*",
  "",
].join("\n");
const t631Suffix = [
  "",
  "# T631-only source exclusions (review changes explicitly)",
  "components/sitespecific.gbhet*",
  "",
].join("\n");
const gbhetLegalSuffix = [
  "",
  "# GBHET Legal source exclusions (review changes explicitly)",
  "components/sitespecific.freeman",
  "components/sitespecific.freeman.authorization",
  "components/sitespecific.freeman.edls_migrate",
  "components/sitespecific.t631",
  "components/sitespecific.t631.client",
  "components/sitespecific.t631.interviews",
  "",
].join("\n");
const variants = [
  { path: authoritative, suffix: "", rules: "" },
  { path: "docker/Dockerfile.freeman", suffix: htaSuffix + freemanSuffix, rules: "HTA exclusions and nine approved Freeman rules" },
  { path: "docker/Dockerfile.bao", suffix: htaSuffix, rules: "HTA exclusions" },
  { path: "docker/Dockerfile.t631", suffix: htaSuffix + t631Suffix, rules: "HTA exclusions and one approved T631 rule" },
  { path: "docker/Docker.gbhet-legal", suffix: htaSuffix + gbhetLegalSuffix, rules: "HTA exclusions and six approved site-specific rules" },
];

const errors: string[] = [];
if (!lstatSync("docker", { throwIfNoEntry: false })?.isDirectory()) {
  errors.push("docker/ must exist as an ordinary directory (not a symlink).");
}
// Include new, untracked source files, but not ignored dependencies/working copies.
const sourceFiles = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).split("\0").filter(Boolean);
const allowed = new Set([
  ...variants.flatMap(v => [v.path, `${v.path}.dockerignore`]),
  "Dockerfile", ".dockerignore",
  "docker/Dockerfile.bao-migration", "docker/Dockerfile.bao-migration.dockerignore",
  "docker/Dockerfile.pdf", "docker/Dockerfile.pdf.dockerignore",
  "scratch/.dockerignore",
]);
for (const path of sourceFiles) {
  const name = path.split("/").at(-1)!;
  if (/^(?:Dockerfile(?:[.-].*)?|Docker\..+|(?:.*\.)?dockerignore)$/i.test(name) &&
      lstatSync(path, { throwIfNoEntry: false }) && !allowed.has(path)) {
    errors.push(`${path} is misplaced or undeclared. Deployment recipes and ignores belong in docker/, apart from the root Universal fallback, and must be declared in this checker.`);
  }
}
function ordinaryFile(path: string): Buffer | undefined {
  if (!existsSync(path) || !lstatSync(path).isFile()) {
    errors.push(`${path} must exist as an ordinary file (not a symlink).`);
    return undefined;
  }
  return readFileSync(path);
}

const recipe = ordinaryFile(authoritative);
const baseline = ordinaryFile(baselinePath);
// The root pair is a supported default for callers that do not select -f.
for (const [path, source, expected] of [
  ["Dockerfile", authoritative, recipe],
  [".dockerignore", baselinePath, baseline],
] as const) {
  const copy = ordinaryFile(path);
  if (expected && copy && !expected.equals(copy)) {
    errors.push(`${path} must be byte-identical to ${source}. Restore the default fallback with: cp ${source} ${path}`);
  }
}
// Independently pin the complete baseline: comparing companions alone would let
// an omission copied to every variant pass. Review shared rule changes explicitly.
const baselineRules = [
  "node_modules", "dist", "server/public", ".git", ".gitignore", ".github",
  ".replit", "replit.nix", ".config", ".upm", ".cache", ".canvas", ".agents",
  ".local", ".data", "generated-icon.png", ".env", ".env.*", "attached_assets",
  "/scratch/", "/generated-artifacts/", "/exports/", "/screenshots/", "docs",
  "design_guidelines.md", "*.md", "Dockerfile", ".dockerignore", "/docker/",
  ".DS_Store", "*.tar.gz", "*.log", ".drizzle-runtime.json", ".drizzle-runtime-schema.ts",
];
const activeRules = (contents: string) => contents.split("\n").map(line => line.trim()).filter(line => line && !line.startsWith("#"));
if (baseline && JSON.stringify(activeRules(baseline.toString())) !== JSON.stringify(baselineRules)) {
  errors.push(`${baselinePath} must retain exactly the complete approved application baseline.`);
}
if (baseline && !baseline.toString().endsWith("\n")) {
  errors.push(`${baselinePath} must end with a newline before appending variant rules.`);
}

for (const path of variants.slice(1).map(v => v.path)) {
  const copy = ordinaryFile(path);
  if (recipe && copy && !recipe.equals(copy)) {
    errors.push(`${path} differs from ${authoritative}. Update the universal recipe, then run: cp ${authoritative} ${path}`);
  }
}

for (const variant of variants) {
  const path = `${variant.path}.dockerignore`;
  const ignore = ordinaryFile(path);
  if (!ignore || !baseline) continue;
  const expected = Buffer.concat([baseline, Buffer.from(variant.suffix)]);
  if (!ignore.equals(expected)) {
    errors.push(
      `${path} must contain the complete, unchanged ${baselinePath} baseline` +
      (variant.suffix ? ` followed by exactly the ${variant.rules}.` : " with no additional rules.") +
      ` Copy ${baselinePath} to ${path}` +
      (variant.suffix ? ` and append the documented suffix for ${variant.path}.` : ".") +
      " See docs/operations/docker-build-variants.md; Docker does not merge ignore files.",
    );
  }
}

// The BAO one-off S1 migration image is intentionally independent from the web
// runtime recipe (prod deps + isolated tsx, no web build toolchain), while its
// companion ignore matches BAO's complete baseline plus HTA exclusions.
ordinaryFile("docker/Dockerfile.bao-migration");
const baoMigrationIgnore = ordinaryFile("docker/Dockerfile.bao-migration.dockerignore");
if (baoMigrationIgnore && baseline) {
  const expected = Buffer.concat([baseline, Buffer.from(htaSuffix)]);
  if (!baoMigrationIgnore.equals(expected)) {
    errors.push(
      `docker/Dockerfile.bao-migration.dockerignore must contain the complete, unchanged ${baselinePath} baseline followed by exactly the HTA exclusions.` +
      ` Copy ${baselinePath} to docker/Dockerfile.bao-migration.dockerignore and append the HTA exclusions.`,
    );
  }
}

// The PDF image is intentionally independent: it copies only its public fixture.
ordinaryFile("docker/Dockerfile.pdf");
const pdfIgnore = ordinaryFile("docker/Dockerfile.pdf.dockerignore");
if (pdfIgnore && JSON.stringify(activeRules(pdfIgnore.toString())) !== JSON.stringify([
  "**", "!docker/", "!docker/pdf-smoke.mjs",
  "components/sitespecific/hta", "components/sitespecific.hta", "/scratch/",
])) {
  errors.push("docker/Dockerfile.pdf.dockerignore must retain exactly its fixture-only allowlist and explicit exclusions.");
}
const scratchMarker = ordinaryFile("scratch/.dockerignore");
if (scratchMarker && scratchMarker.toString() !== "*\n") {
  errors.push("scratch/.dockerignore must contain only * followed by a newline.");
}

if (errors.length) {
  console.error("[docker-build-variants] FAILED:\n" + errors.map(e => `  - ${e}`).join("\n"));
  process.exit(1);
}
console.log("[docker-build-variants] OK — centralized recipes and root Universal fallback match; application baselines and approved exclusions are complete; PDF allowlist is intact.");
