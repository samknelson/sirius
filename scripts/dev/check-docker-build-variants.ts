#!/usr/bin/env npx tsx
/** Dockerfile-specific ignore files REPLACE, rather than extend, .dockerignore. */
import { existsSync, lstatSync, readFileSync } from "node:fs";

const authoritative = "docker/Dockerfile.universal";
const variants = ["universal", "freeman", "bao", "t631"];
// Keep this short, explicit list in sync with the operator documentation.
const freemanSuffix = [
  "",
  "# Freeman-only source exclusions (review changes explicitly)",
  "components/grievance*",
  "components/*sftp*",
  "components/*edi*",
  "components/worker.login",
  "",
].join("\n");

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

for (const path of ["Dockerfile", ...variants.slice(1).map(v => `docker/Dockerfile.${v}`)]) {
  const copy = ordinaryFile(path);
  if (recipe && copy && !recipe.equals(copy)) {
    errors.push(`${path} differs from ${authoritative}. Update the universal recipe, then run: cp ${authoritative} ${path}`);
  }
}

for (const variant of variants) {
  const path = `docker/Dockerfile.${variant}.dockerignore`;
  const ignore = ordinaryFile(path);
  if (!ignore || !baseline) continue;
  const expected = Buffer.concat([baseline, Buffer.from(variant === "freeman" ? freemanSuffix : "")]);
  if (!ignore.equals(expected)) {
    errors.push(
      `${path} must contain the complete, unchanged .dockerignore baseline` +
      (variant === "freeman" ? " followed by exactly the four approved Freeman rules." : " with no additional rules.") +
      ` Copy .dockerignore to ${path}` +
      (variant === "freeman" ? " and append the documented Freeman suffix." : ".") +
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
console.log("[docker-build-variants] OK — five identical recipes; four complete baseline ignores; only Freeman excludes components.");
