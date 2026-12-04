import { readComponentDeveloperChecks } from "../optional-components";
/** Dockerfile-specific ignore files REPLACE, rather than extend, .dockerignore. */
import { existsSync, lstatSync, readFileSync } from "node:fs";

const authoritative = "docker/Dockerfile.universal";
// Root/default and Universal are identical; other application variants omit HTA.
const htaSuffix = [
  "",
  "# HTA is retained by Universal and the identical default root build only",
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
const variants = [
  { path: authoritative, suffix: "", rules: "" },
  { path: "docker/Dockerfile.freeman", suffix: htaSuffix + freemanSuffix, rules: "HTA exclusions and nine approved Freeman rules" },
  { path: "docker/Dockerfile.bao", suffix: htaSuffix, rules: "HTA exclusions" },
  { path: "docker/Dockerfile.t631", suffix: htaSuffix + t631Suffix, rules: "HTA exclusions and one approved T631 rule" },
  ...readComponentDeveloperChecks().dockerBuildVariants.map(variant => ({
    ...variant, suffix: htaSuffix + variant.suffix, rules: `HTA exclusions and ${variant.rules}`,
  })),
];

const errors: string[] = [];
function ordinaryFile(path: string): Buffer | undefined {
  if (!existsSync(path) || !lstatSync(path).isFile()) {
    errors.push(`${path} must exist as an ordinary file (not a symlink).`);
    return undefined;
  }
  return readFileSync(path);
}

const recipe = ordinaryFile(authoritative);
const baseline = ordinaryFile(".dockerignore");
if (baseline && !baseline.toString().endsWith("\n")) {
  errors.push(".dockerignore must end with a newline before appending variant rules.");
}

for (const path of ["Dockerfile", ...variants.slice(1).map(v => v.path)]) {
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
      `${path} must contain the complete, unchanged .dockerignore baseline` +
      (variant.suffix ? ` followed by exactly the ${variant.rules}.` : " with no additional rules.") +
      ` Copy .dockerignore to ${path}` +
      (variant.suffix ? ` and append the documented suffix for ${variant.path}.` : ".") +
      " See docs/docker-build-variants.md; Docker does not merge ignore files.",
    );
  }
}

// A root companion would silently override the authoritative default baseline.
if (existsSync("Dockerfile.dockerignore")) {
  errors.push("Remove Dockerfile.dockerignore: default-root builds must use the authoritative .dockerignore baseline.");
}

if (errors.length) {
  console.error("[docker-build-variants] FAILED:\n" + errors.map(e => `  - ${e}`).join("\n"));
  process.exit(1);
}
console.log("[docker-build-variants] OK — all installed recipes match; all companion ignores include the complete baseline.");
