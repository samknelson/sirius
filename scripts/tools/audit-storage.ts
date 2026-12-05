#!/usr/bin/env tsx
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { analyze } from "./storage-audit/engine";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }).trim();
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function scanFiles(): string[] {
  return [...new Set(git("ls-files", "--cached", "--others", "--exclude-standard", "-z").split("\0"))]
    .filter(f => /^(server|shared|client|components|scripts|tests)\//.test(f) &&
      /\.[cm]?[jt]sx?$/.test(f) && !f.endsWith(".d.ts") && existsSync(f) &&
      !f.includes("/node_modules/") && !f.includes("/.agents/") && !f.includes("/.cache/"))
    .sort();
}
function table(rows: string[][], headers: string[]) {
  const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ");
  return [headers, headers.map(() => "---"), ...rows].map(row => `| ${row.map(cell).join(" | ")} |`).join("\n");
}
export function main() {
  const args = process.argv.slice(2);
  if (args.some(a => !["--check", "--help"].includes(a))) throw new Error("Usage: npm run audit:storage [-- --check]");
  if (args.includes("--help")) { console.log("npm run audit:storage: retain a new snapshot; --check: bounded read-only summary"); return; }
  const start = performance.now();
  const files = scanFiles();
  const contents = new Map(files.map(f => [f, readFileSync(f, "utf8")]));
  const sourceManifest = files.map(file => ({ file, sha256: hash(contents.get(file)!) }));
  const result = analyze(process.cwd(), files, contents);
  const counts: Record<string, number> = {};
  for (const m of result.methods) counts[m.classification] = (counts[m.classification] ?? 0) + 1;
  const measurement = { elapsedSeconds: +( (performance.now() - start) / 1000).toFixed(3),
    peakRssMiB: +(process.resourceUsage().maxRSS / 1024).toFixed(1) };
  const sourceDigest = hash(JSON.stringify(sourceManifest));
  const analysisDigest = hash(JSON.stringify(result));
  const complete = !result.errors.length && result.converged && result.methods.length > 0;
  console.log(`[storage-audit] ${complete ? "ADVISORY" : "INCOMPLETE"}: ${files.length} files; ${result.methods.length} implementations; ${JSON.stringify(counts)}`);
  console.log(`[storage-audit] ${measurement.elapsedSeconds}s; peak RSS ${measurement.peakRssMiB} MiB; ${result.coverage.dynamicSites.length} uncertain access sites; ${result.coverage.missingLocalImports.length} opaque local imports; ${result.coverage.unmapped} unmapped definitions`);
  console.log("[storage-audit] Candidates are not safe removals. Full evidence: npm run audit:storage");
  console.log(`[storage-audit] source ${sourceDigest}; analysis ${analysisDigest}`);
  if (args.includes("--check")) {
    if (!complete) { console.error(JSON.stringify(result.errors.slice(0, 5))); process.exitCode = 1; }
    return;
  }
  if (!complete) throw new Error(`Analysis incomplete: ${JSON.stringify(result.errors.slice(0, 5))}; converged=${result.converged}`);
  const revision = git("rev-parse", "HEAD");
  const status = git("status", "--porcelain=v1", "--untracked-files=all");
  const now = new Date().toISOString();
  const directory = `docs/audits/storage/${now.replace(/[:.]/g, "-")}-${revision.slice(0, 10)}`;
  if (existsSync(directory)) throw new Error("Refusing to overwrite an existing snapshot");
  mkdirSync(directory, { recursive: true });
  const inventory = {
    schemaVersion: 1, generatedAt: now, sourceRevision: revision, sourceDigest, analysisDigest,
    workingTree: status, measurement, counts, ...result,
  };
  writeFileSync(`${directory}/inventory.json`, JSON.stringify(inventory, null, 2) + "\n");
  writeFileSync(`${directory}/source-manifest.json`, JSON.stringify(sourceManifest, null, 2) + "\n");
  const sections = Object.keys(counts).sort().map(classification => {
    const rows = result.methods.filter(m => m.classification === classification).map(m => [
      m.canonicalIdentity ?? m.id,
      m.owner, `${m.implementation.file}:${m.implementation.line}`,
      `${m.callers.length} consumers; ${m.uncertainties.length} uncertain`,
      m.callers.slice(0, 2).map(c => `${c.file}:${c.line} (${c.kind}, ${c.context})`).join("; ") || m.confidence,
    ]);
    return `## ${classification} (${rows.length})\n\n${table(rows, ["Identity", "Owner", "Implementation", "Evidence count", "Representative evidence / confidence"])}\n`;
  });
  const report = `# Storage consumer audit

**Audience:** maintainers reviewing source consumers, not deciding automatic removals.
**Snapshot:** ${now}. **Source revision:** ${revision}.
**Source SHA-256:** ${sourceDigest}. **Deterministic analysis SHA-256:** ${analysisDigest}.

## Reproduce

\`\`\`sh
npm run audit:storage
npm run audit:storage -- --check
npx tsx scripts/dev/lint.ts storage-consumers
npx tsx scripts/dev/storage-audit-fixtures.ts
\`\`\`

Generation adds a new timestamped folder; it never overwrites history. Check mode
is read-only and bounded, uses the identical engine, and exits nonzero on parse
errors, nonconvergence or an empty inventory. Findings never fail the advisory.
Inventory ordering and analysis digest are stable on unchanged source; timestamp,
revision, working-tree state and cost are intentionally outside the analysis digest.

## Source and scope

${files.length} maintained source files across core, all physically present components,
client, shared, tests, scripts, component scripts, migrations, oneoffs and legacy tools.
Git tracked and nonignored untracked source is included, even disabled components.
Absent components, ignored scratch, build outputs, dependencies, declarations-only
files and consumers outside this checkout are excluded. The source manifest hashes
every scanned file, including this tool; the JSON records the complete file list.
No application module is imported, no code is executed from scanned files, and no
database, credentials, startup or network access is required.

Working-tree state at generation (not a clean-revision claim):

\`\`\`text
${status || "(clean)"}
\`\`\`

## Count reconciliation and cost

${result.coverage.factories} recognized storage factories; ${result.methods.length}
unique concrete method implementations. Aliases and contracts do not create extra
implementation rows. ${result.coverage.unmapped} fallback definitions have unmapped
construction/exposure. All ${result.methods.length} rows occur in exactly one primary
classification below. Categories have precedence: production direct call,
callback/reference, internal direct call, tool direct call, test direct call,
unresolved access/construction, no caller found. Mixed contexts remain in JSON.
Every row retains all observed callers and uncertainties, not just the sample here.

${table(Object.entries(counts).sort().map(([k, v]) => [k, String(v)]), ["Classification", "Count"])}

Measured engine plus source collection: ${measurement.elapsedSeconds} seconds;
peak process RSS ${measurement.peakRssMiB} MiB (Node resourceUsage).
This is source binding, not the full application typecheck. See the companion
verification notes for the routine-lint cost decision and repeatability checks.

## Method and confidence

TypeScript parses files and binds lexical/import symbols with checkout-local
modules and standard ES types. The abstract interpreter follows returned factory objects, local variables,
named imports/reexports, aliases, destructuring, nested properties, spreads,
constant computed access, optional chaining, known logging wrappers, standalone
Storage-suffixed objects, constructor assignments and component assembly.
Factory return types and contextual object types link implementation members to
contract symbols. Actual storage arguments propagate to injected parameter symbols
and matching contract properties to a bounded fixed point (${result.passes} passes).
This supports structural slices such as PolicyResolutionStorage without blessing
unrelated objects just because their methods share a name.

Direct calls inside other storage methods count as callers, separately from
application consumers. References and bound callbacks count as source consumers,
not proof of invocation. Interfaces, type-only references, imports, exports,
construction and passive logging/denorm keys do not count as invocations.
Explicit executable hook bodies are scanned normally. Synthesized logging getters
are conditional uncertainty, not an invented direct caller. Unknown-key/reflective
access and opaque escapes retain scoped uncertainty for the affected object, not
every method in the repository.

## Coverage gaps and interpretation

- This is NOT a whole-program interpreter or entry-point reachability proof.
  No caller found means review candidate, never safe to delete.
- External package types are opaque; semantic diagnostics
  from intentionally missing dependencies are not a typecheck result.
- ${result.coverage.missingLocalImports.length} unresolved local imports are listed
  verbatim in inventory.coverage.missingLocalImports. They include assets and
  unavailable/unsupported import shapes; these are coverage limits, not clean reads.
- ${result.coverage.dynamicSites.length} dynamic/escaped/synthesized sites are listed
  with location, context and source excerpt in inventory.coverage.dynamicSites.
- ${result.coverage.unsupported.length} unsupported construction observations are
  retained in inventory.coverage.unsupported. Factory-private method fallback rows
  are explicitly unmapped, not silently asserted public.
- Storage definitions are recognized in server/storage and component server/storage
  files/directories. Factories use create*Storage (including Impl/Internal helpers),
  create*Queries or the audited bulk-operation wrapper; standalone objects
  use Storage suffixes. Class-based/nonconventional factories, assignment-built
  objects, custom wrapper return transformations and generated runtime methods
  require manual review. Source-file reconciliation is in the verification notes.
- Propagation unions actual arguments across call sites and contracts, not call
  paths. Assignment mutation, rest destructuring, arbitrary computed factories,
  reflective keys, higher-order return values and untyped framework dispatch can
  remain uncertain. A reference can be inert; no global liveness claim is made.
- Runtime component enablement and logging enablement are not evaluated. Exposure
  means source assembly, not runtime availability.
- Contract locations can include contextual declarations and implementation
  signatures; exact per-method confidence, exposure and evidence are in JSON.

## Complete classifications

${sections.join("\n")}
`;
  writeFileSync(`${directory}/REPORT.md`, report);
  appendFileSync("docs/audits/storage/README.md",
    `\n- [${now} — ${revision.slice(0, 10)}](${directory.split("/").pop()}/REPORT.md) — ${result.methods.length} implementations; ${sourceDigest.slice(0, 12)} source digest.\n`);
  console.log(`[storage-audit] retained ${directory}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (e) { console.error("[storage-audit] FAILED", e); process.exitCode = 1; }
}
