/**
 * Retained audit delivery check. Built-in Node modules only; no DB/network.
 * Shared by the existing architecture gate and automatic post-merge setup.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { posix } from "node:path";

const root = "docs/audits/security";
const committed = process.argv.includes("--committed");
const seen = new Set();
const git = args => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
function safePath(path) {
  if (typeof path !== "string" || !path.startsWith(`${root}/`) || path.includes("\\") || posix.normalize(path) !== path) {
    throw new Error(`Unsafe audit path: ${String(path)}`);
  }
  const parts = path.split("/");
  for (let i = 1; i <= parts.length; i++) {
    if (lstatSync(parts.slice(0, i).join("/")).isSymbolicLink()) throw new Error(`Audit symlink refused: ${path}`);
  }
  if (!lstatSync(path).isFile()) throw new Error(`Audit must be an ordinary file: ${path}`);
}
function check(path) {
  if (seen.has(path)) return readFileSync(path);
  safePath(path);
  try {
    git(["check-ignore", "--no-index", "--", path]);
    throw new Error(`Audit file is Git-ignored: ${path}`);
  } catch (error) {
    if (error.status !== 1) throw error;
  }
  if (!/^100644 |^100755 /.test(git(["ls-files", "--stage", "--", path]))) {
    throw new Error(`Audit file is not tracked as an ordinary blob: ${path}`);
  }
  const bytes = readFileSync(path);
  if (committed) {
    if (!/^100644 blob |^100755 blob /.test(git(["ls-tree", "HEAD", "--", path]))) throw new Error(`Audit is absent from committed HEAD: ${path}`);
    const blob = execFileSync("git", ["show", `HEAD:${path}`], { maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    if (!blob.equals(bytes)) throw new Error(`Audit bytes differ from committed HEAD: ${path}`);
  }
  seen.add(path);
  return bytes;
}
try {
  check(`${root}/README.md`);
  const index = JSON.parse(check(`${root}/retention-index.json`));
  if (index.version !== 1 || !Array.isArray(index.assessments) || !index.assessments.length) throw new Error("Empty or invalid retained-audit index");
  for (const item of index.assessments) {
    if (!/^\d{4}-\d{2}-\d{2}-[a-f0-9]{12}$/.test(item.id) || item.manifest !== `${item.id}/manifest.json`) throw new Error("Invalid audit index entry");
    const dir = `${root}/${item.id}`;
    const manifest = JSON.parse(check(`${root}/${item.manifest}`));
    if (manifest.version !== 1 || !Array.isArray(manifest.files) || !manifest.files.length) throw new Error(`Empty/invalid manifest: ${dir}`);
    const names = new Set();
    for (const file of manifest.files) {
      if (typeof file.path !== "string" || posix.isAbsolute(file.path) || file.path.split("/").some(p => p === ".." || p === "." || p === "")) throw new Error(`Invalid manifest path: ${dir}`);
      if (names.has(file.path)) throw new Error(`Duplicate manifest path: ${file.path}`);
      names.add(file.path);
      const bytes = check(`${dir}/${file.path}`);
      if (bytes.length !== file.bytes || createHash("sha256").update(bytes).digest("hex") !== file.sha256) throw new Error(`Audit checksum mismatch: ${dir}/${file.path}`);
    }
    for (const required of ["REPORT.md", "REPORT.html", "findings.json", "coverage.md", "commands.md", "probe.txt"]) {
      if (!names.has(required)) throw new Error(`Missing mandatory audit deliverable: ${dir}/${required}`);
    }
    const findings = JSON.parse(check(`${dir}/findings.json`));
    if (["completed", "completed_with_limitations"].includes(findings.status)) {
      const receipt = JSON.parse(check(`${dir}/retention-verification.json`));
      if (receipt.status !== "verified" || receipt.reviewedApplicationRevision !== manifest.sourceRevision) {
        throw new Error(`Completed audit requires its verified retention receipt: ${dir}`);
      }
    }
    // Unlisted receipts must still be committed; unlisted evidence is a failure.
    function extras(path, prefix = "") {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const name = `${prefix}${entry.name}`;
        if (entry.isDirectory()) extras(`${path}/${entry.name}`, `${name}/`);
        else {
          check(`${path}/${entry.name}`);
          if (!names.has(name) && name !== "manifest.json" && name !== "retention-verification.json") throw new Error(`Unmanifested audit evidence: ${path}/${entry.name}`);
        }
      }
    }
    extras(dir);
  }
  console.log(`[security-audits] OK — ${index.assessments.length} retained assessment(s), ${seen.size} ordinary ${committed ? "committed" : "tracked"} files; full manifest hashes verified.`);
} catch (error) {
  console.error(`[security-audits] FAILED: ${error.message}`);
  process.exit(1);
}
