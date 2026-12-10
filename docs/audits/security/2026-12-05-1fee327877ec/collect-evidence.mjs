// Normalize scanner evidence and inventory the pinned source; no network/DB.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(fileURLToPath(import.meta.url));
const evidence = join(root, "evidence");
const revision = "1fee327877ec22238945f018540f6d4ac02eb7b6";
const git = args => execFileSync("git", args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
const source = path => git(["show", `${revision}:${path}`]);
const paths = git(["ls-tree", "-r", "--name-only", revision]).trim().split("\n");
const lock = JSON.parse(source("package-lock.json")).packages;
const counts = rows => rows.reduce((out, key) => ((out[key] = (out[key] ?? 0) + 1), out), {});
const save = (name, data) => writeFileSync(join(evidence, name), JSON.stringify(data, null, 2) + "\n");
const dependencies = readdirSync(evidence).filter(p => /^dependency-results-\d+\.json$/.test(p)).sort().flatMap(p => JSON.parse(readFileSync(join(evidence, p))));
const triaged = dependencies.map(item => {
  const actual = Object.entries(lock).filter(([path, value]) => path.endsWith(`node_modules/${item.package.name}`) && value.version === item.package.version);
  return { id: item.id, package: item.package.name, version: item.package.version, severity: item.severity.level,
    reportedLockfiles: item.filePaths, npmMatches: actual.map(([path, data]) => ({ path, dev: data.dev === true })),
    classification: actual.length ? actual.some(([, data]) => !data.dev) ? "npm-runtime-installed; exploitability-not-proven" : "npm-dev-only" : "not-in-authoritative-npm-resolution",
    fix: item.fix, affectedVersions: item.affectedVersions,
    aliases: item.details?.aliases, description: item.details?.description?.slice(0, 2200),
    references: item.details?.references?.filter(r => r.type === "ADVISORY").slice(0, 3),
    scanner: item.source };
});
const unique = [...new Map(triaged.filter(i => i.npmMatches.length).map(i => [i.id, i])).values()];
save("dependency-triage.json", { sourceRevision: revision, authority: "package-lock.json (npm ci)",
  rawRecords: triaged.length, rawClassificationCounts: counts(triaged.map(i => i.classification)),
  uniqueNpmAdvisoryVersions: unique.length,
  uniqueNpmSeverities: counts(unique.map(i => i.severity)),
  uniqueNpmClasses: counts(unique.map(i => i.classification)),
  uniqueRuntimeSeverities: counts(unique.filter(i => i.classification.startsWith("npm-runtime")).map(i => i.severity)),
  deduplication: "Advisory ID includes package/version. Identical records repeated across npm and pnpm are counted once; a package advisory is not a confirmed application exploit.",
  findings: triaged });
// Replace very long advisory prose with normalized records, preserving every
// advisory ID, affected version/range, fix, lockfile attribution and source.
for (const name of readdirSync(evidence).filter(p => /^dependency-results-\d+\.json$/.test(p))) {
  const rows = JSON.parse(readFileSync(join(evidence, name)));
  writeFileSync(join(evidence, name), JSON.stringify(rows.map(({ details, ...item }) => ({ ...item,
    details: { aliases: details?.aliases, description: details?.description?.slice(0, 2200),
      references: details?.references?.filter(r => r.type === "ADVISORY").slice(0, 3) },
  })), null, 2) + "\n");
}
const privacy = JSON.parse(readFileSync(join(evidence, "privacy-scan.json")));
save("privacy-triage.json", { findings: privacy.vulnerabilities.map(item => ({
  hash: item.hash, severity: item.severity, location: item.location, message: item.message,
  classification: item.location.path.includes("/scripts/") || item.location.path.startsWith("scripts/")
    ? "operator-script-or-synthetic-fixture; not-a-runtime-endpoint"
    : "runtime-IP-audit-logging; explicitly-accepted-purpose-requires-retention-controls",
})), limitations: "Script rows are not universally harmless: some operator tools process real data. Only the critical synthetic seed and runtime IP logging were manually traced in depth; remaining script rows are retained leads." });
const components = paths.filter(p => /^components\/[^/]+\/component\.json$/.test(p)).map(path => ({
  path, manifest: JSON.parse(source(path)),
}));
save("source-inventory.json", { sourceRevision: revision, trackedFiles: paths.length,
  rootCounts: counts(paths.map(p => p.split("/")[0])),
  productionSourceFiles: paths.filter(p => /^(server|shared|client\/src|components)\//.test(p) && /\.[cm]?[jt]sx?$/.test(p) && !/\/(tests|scripts|docs)\//.test(p)).length,
  components,
  roles: ["api-user", "api-ws (service-client API)", "static"],
  interpretation: "Installed/discoverable source is not evidence of deployed enablement. Manifests are code declarations, not runtime configuration.",
});
console.log("Saved normalized source/dependency/privacy inventories.", counts(triaged.map(i => i.classification)));
