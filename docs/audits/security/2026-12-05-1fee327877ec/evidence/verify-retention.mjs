// Run after committing the completed archive; commit the generated receipt next.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
const root = process.cwd();
const path = "docs/audits/security/2026-12-05-1fee327877ec";
const git = args => execFileSync("git", args, { maxBuffer: 16 * 1024 * 1024 });
const commit = git(["rev-parse", "HEAD"]).toString().trim();
const branch = git(["branch", "--show-current"]).toString().trim();
execFileSync(process.execPath, ["scripts/dev/check-security-audits.mjs", "--committed"], { stdio: "inherit" });
const report = git(["show", `${commit}:${path}/REPORT.md`]);
assert.ok(report.equals(readFileSync(`${path}/REPORT.md`)));
const html = git(["show", `${commit}:${path}/REPORT.html`]).toString();
const escaped = report.toString().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
assert.ok(html.includes(`<pre>${escaped}</pre>`), "HTML must retain the complete readable report");
assert.equal(/<script\b|<link\b|<iframe\b/i.test(html), false);
const cache = resolve("scratch/.cache/security-review-delivery");
mkdirSync(cache, { recursive: true });
const fresh = mkdtempSync(join(cache, "final-extraction-"));
let files = 0;
try {
  execFileSync("tar", ["-x", "-C", fresh], {
    input: git(["archive", commit, "docs/audits/security", "scripts/dev/check-security-audits.mjs"]),
  });
  const manifest = JSON.parse(readFileSync(join(fresh, path, "manifest.json")));
  for (const entry of manifest.files) {
    const bytes = readFileSync(join(fresh, path, entry.path));
    assert.equal(bytes.length, entry.bytes, entry.path);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.sha256, entry.path);
    files++;
  }
  assert.ok(readFileSync(join(fresh, path, "REPORT.md")).equals(report));
  assert.equal(readFileSync(join(fresh, path, "REPORT.html"), "utf8"), html);
  assert.equal(JSON.parse(readFileSync(join(fresh, path, "findings.json"))).findings.length, 6);
  const fixtureGit = args => execFileSync("env", ["DANGEROUSLY_ALLOW_GIT=1", "git", ...args], { cwd: fresh, stdio: "pipe" });
  fixtureGit(["init", "-b", "main"]);
  fixtureGit(["add", "."]);
  fixtureGit(["-c", "user.name=Audit Fixture", "-c", "user.email=audit@example.invalid",
    "-c", "core.hooksPath=/dev/null", "commit", "-m", "Verify extracted committed audit bytes"]);
  execFileSync(process.execPath, ["scripts/dev/check-security-audits.mjs", "--committed"], { cwd: fresh, stdio: "inherit" });
} finally { rmSync(fresh, { recursive: true, force: true }); }
writeFileSync(`${path}/retention-verification.json`, JSON.stringify({
  status: "verified",
  reviewedApplicationRevision: "1fee327877ec22238945f018540f6d4ac02eb7b6",
  verifiedArchiveCommit: commit,
  verifiedBranch: branch,
  workspace: root,
  report: { path: `${path}/REPORT.md`, bytes: report.length,
    sha256: createHash("sha256").update(report).digest("hex"), fullCommittedReadBack: true },
  freshExtraction: { source: "git archive of verifiedArchiveCommit", manifestFilesVerified: files,
    fullMarkdownAndHtmlMatched: true, structuredFindings: 6, ownGitCommittedCheckPassed: true },
  checkpoints: { starterCommit: "35a2cf44f", starterCommittedCheckAndFreshExtractionPassedBeforeScans: true,
    scannerEvidenceCommit: "bf6496b50" },
  integration: { assignedWorkspaceWasMain: branch === "main",
    mainCommittedReadBackPassed: branch === "main",
    futurePostMergeGuard: "node scripts/dev/check-security-audits.mjs --committed",
    futureIntegrationNotClaimedInAdvance: true },
  receiptPolicy: "Generated after verification and committed separately. It and the manifest are excluded from self-hashing; committed byte checks still cover them.",
}, null, 2) + "\n");
console.log(`PASS: full ${report.length}-byte report read from ${branch}; ${files} manifest entries survived fresh Git extraction.`);
