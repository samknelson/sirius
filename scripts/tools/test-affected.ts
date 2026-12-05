#!/usr/bin/env npx tsx
/**
 * Explain and run Vitest's affected selection, supplemented by bounded contracts
 * for filesystem readers and conservative fallbacks. No test modules are
 * executed while planning. See docs/development/testing-affected.md for the limits.
 */
import { createVitest } from "vitest/node";
import { relative, resolve } from "node:path";
import { getRawProcessEnv } from "../../server/config/env-registry";
import { readChanges, supplementSelection, validateBase } from "./test-affected-selection";
import { resourceReport } from "./test-affected-resources";

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const json = args.includes("--json");
  const positional = args.filter(arg => !["--dry-run", "--json"].includes(arg));
  if (positional.length > 1 || positional.some(arg => arg.startsWith("-"))) {
    throw new Error("Usage: npm run test:affected -- [base] [--dry-run] [--json]");
  }
  if (json && !dryRun) throw new Error("--json requires --dry-run");
  const base = positional[0] ?? "origin/main";
  // Validate history before starting Vite or generating optional-component files.
  const mergeBase = validateBase(base);
  const ctx = await createVitest({ watch: false, changed: base });
  try {
    // Loading the real config regenerates optional-component discovery first.
    const changes = readChanges(base, mergeBase);
    const all = await ctx.globTestSpecifications();
    const pathFor = (file: string) => relative(process.cwd(), file).replaceAll("\\", "/");
    const supplements = supplementSelection(changes, all.map(spec => pathFor(spec.moduleId)));
    const related = changes.paths.length && !supplements.fullReasons.length
      ? await ctx.getRelevantTestSpecifications() : [];
    const relatedPaths = new Set(related.map(spec => pathFor(spec.moduleId)));
    const env = getRawProcessEnv();
    const files = all.map(spec => {
      const file = pathFor(spec.moduleId);
      const reasons = [...supplements.fullReasons, ...(supplements.reasons.get(file) ?? [])];
      if (relatedPaths.has(file)) reasons.push("Vitest 5 changed/import selection (also includes unresolved modules)");
      const selected = reasons.length > 0;
      return {
        file, selected,
        reasons: selected ? reasons : ["No Vitest import edge or known filesystem/discovery contract matched"],
        priorFailure: ctx.cache.getTestSpecificationResult(spec)?.failed ?? false,
        resources: resourceReport(file, env),
      };
    }).sort((a, b) => a.file.localeCompare(b.file));
    const selected = files.filter(file => file.selected);
    const plan = {
      base, changed: changes.paths, mode: supplements.fullReasons.length ? "full" : "affected",
      fullReasons: supplements.fullReasons, componentChanges: changes.componentChanges,
      removed: changes.removed, files,
      limits: [
        "Resource annotations are evidence, not a safety certification; no opt-ins are enabled by this tool.",
        "Filesystem coverage is bounded to known reader families, not arbitrary runtime file reads.",
        "Only literal dependency-list edits in the provider-EDI consumer family are narrowed using base/current reverse dependencies; other declaration edits remain full.",
        "Skipped cached failures are outside this change's graph, not a green full-suite baseline.",
        "Full-suite escape hatch: npm test (review disposable resources before running).",
      ],
    };
    if (json) console.log(JSON.stringify(plan, null, 2));
    else {
      console.log(`[test:affected] ${plan.mode}: ${selected.length} selected, ${files.length - selected.length} skipped since ${base}`);
      for (const reason of plan.fullReasons) console.log(`  Full fallback: ${reason}`);
      for (const change of plan.componentChanges) console.log(`  Component: ${change}`);
      for (const file of files) {
        console.log(`${file.selected ? "SELECT" : "SKIP"} ${file.file}: ${file.reasons.join("; ")}${file.priorFailure ? " [CACHED FAILURE]" : ""}`);
        for (const resource of file.resources) console.log(`  ${resource}`);
      }
      for (const limit of plan.limits) console.log(`[test:affected] ${limit}`);
    }
    if (dryRun) return;
    if (!selected.length) {
      console.log("[test:affected] No affected tests; this is not full-suite verification.");
      return;
    }
    // Run the exact specifications that were explained, not substring CLI filters.
    // Clearing changed/related prevents a second filter from discarding readers.
    ctx.config.changed = false;
    ctx.config.related = undefined;
    const selectedPaths = new Set(selected.map(file => resolve(file.file)));
    const specs = all.filter(spec => selectedPaths.has(spec.moduleId));
    await ctx.standalone();
    await ctx.runTestSpecifications(specs, selected.length === all.length);
    const incomplete = selected.some(file => file.resources.some(resource =>
      resource.startsWith("UNAVAILABLE") || resource.startsWith("DISABLED")));
    if (ctx.state.getUnhandledErrors().length || ctx.state.getCountOfFailedTests()) process.exitCode = 1;
    // A runner success with disabled resource cases must not look like complete verification.
    if (!process.exitCode && incomplete) {
      console.error("[test:affected] Incomplete verification: selected files have unavailable resources or disabled opt-ins.");
      process.exitCode = 2;
    }
  } finally {
    await ctx.close();
  }
}

main().catch(error => {
  console.error(`[test:affected] ${error instanceof Error ? error.message : String(error)}`);
  console.error("[test:affected] Refusing to guess. Check the base ref, discovery, and installed runner.");
  process.exitCode = 2;
});
