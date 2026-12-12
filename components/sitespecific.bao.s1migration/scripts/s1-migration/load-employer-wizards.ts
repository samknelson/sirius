import { isImportOnlyCheck } from "./lib/script-bootstrap";
/**
 * CLI-only S1 employer uploads → runnable S2 monthly-hours wizards (logic
 * version 2: originals as `bao_monthly_hours`, corrections as
 * `bao_monthly_hours_correction`). Run AFTER stage (feeds/logs/shops) and
 * employers; the file loader later sets each record's upload file. No upload
 * handlers/events. Converts first-shape records in place, ids unchanged.
 * Handoff: once S2 work starts on a record the loader refreshes only its
 * `s1Import` provenance and reports `s2_owned_source_changed` when S1's
 * employer, period, type or status moved underneath it.
 * --dry-run writes neither targets, mappings, nor run reports.
 * --force-reconcile is accepted for fleet parity; every run already proves targets.
 * --allow-rejects missing_upload_parent,missing_employer_node allows those reasons.
 * --allow-findings s2_owned_source_changed acknowledges that finding for one run.
 */
import { s1EmployerWizards } from "../../server/plugins/system/oneoff/plugins/s1-migration/employer-wizards";
import { pool } from "../../../../server/storage/db";
import { recordRun } from "./lib/staging";
import { assertMigrationTimeZone, MigrationTimeZoneError } from "./lib/timezone-contract";
import { RejectLog } from "./lib/loader-utils";
import {
  buildLoaderResult, emitLoaderResult, emptySummary, formatLoaderAbortMessage, loaderExitCode,
  parseAllowedFindings, parseForceReconcile, type SyncFinding,
} from "./lib/sync";
import {
  EMPLOYER_WIZARD_LOADER as LOADER,
  indexUploadParents, resolveUpload,
} from "./lib/employer-wizards";

// Fleet preflight reads this literal without importing executable loaders.
const LOGIC_VERSION = 2;
const SOURCE_CHANGED = "s2_owned_source_changed";
let phase = "CLI arguments";

async function main() {
  const startedAt = new Date();
  const dryRun = process.argv.includes("--dry-run");
  const forceReconcile = parseForceReconcile();
  const limitIndex = process.argv.indexOf("--limit");
  const limit = limitIndex < 0 ? Infinity : Number(process.argv[limitIndex + 1]);
  if (limitIndex >= 0 && (!dryRun || !Number.isSafeInteger(limit) || limit < 1)) {
    throw new Error("--limit requires --dry-run and a positive integer");
  }
  const allowedFindings = parseAllowedFindings();
  const allowIndex = process.argv.indexOf("--allow-rejects");
  const allowedRejects = allowIndex < 0 ? [] : (process.argv[allowIndex + 1] ?? "").split(",").filter(Boolean);
  if (allowedRejects.some(r => !["missing_upload_parent", "missing_employer_node"].includes(r))) {
    throw new Error("Only missing_upload_parent and missing_employer_node may be allowed.");
  }
  phase = "migration time zone gate";
  await assertMigrationTimeZone();
  phase = "staging and destination prerequisites";
  await s1EmployerWizards.prerequisites();
  phase = "source relationships";
  const { parents, employers, mappedFeeds } = await s1EmployerWizards.context();
  const parentIndex = indexUploadParents(parents);
  const summary = emptySummary(), rejects = new RejectLog();
  const reasons: Record<string, number> = {}, correspondence: Record<string, number> = {};
  const findings: SyncFinding[] = [];
  const ownership = { loader: 0, s2: 0 };
  const corrections = { linked: 0, no_original: 0, several_originals: 0 };
  let scanned = 0, outOfScope = 0, candidates = 0, verifyFailures = 0, after = -1;
  scan: for (;;) {
    phase = "staged feed scan";
    const page = await s1EmployerWizards.page(after);
    if (!page.length) break;
    for (const feed of page) {
      if (scanned >= limit) break scan;
      scanned++;
      const resolution = resolveUpload(feed, parentIndex, employers);
      if (resolution.kind === "out_of_scope") {
        if (mappedFeeds.has(feed.nid)) {
          rejects.add("mapped_source_type_changed", { sourceNid: feed.nid }, feed.nid);
          verifyFailures++;
        }
        outOfScope++; continue;
      }
      candidates++;
      if (resolution.kind === "reject") {
        reasons[resolution.reason] = (reasons[resolution.reason] ?? 0) + 1;
        const reason = mappedFeeds.has(feed.nid) ? "mapped_source_unresolved" : resolution.reason;
        rejects.add(reason, { sourceNid: feed.nid, reason: resolution.reason }, feed.nid);
        continue;
      }
      const u = resolution.upload;
      try {
        const result = await s1EmployerWizards.reconcile(u, LOGIC_VERSION, dryRun);
        summary[result.outcome]++;
        ownership[result.ownership]++;
        if (result.correctionLink) corrections[result.correctionLink]++;
        // Feed nid only: never names, employers or periods.
        if (result.sourceChanged.length) findings.push({ kind: SOURCE_CHANGED, entity: "s1_employer_wizard", s1Id: u.s1Import.feedNid });
        const key = `${u.s1Import.sourceType}|${u.s1Import.sourceStatus}|${u.year}-${String(u.month).padStart(2, "0")}`;
        correspondence[key] = (correspondence[key] ?? 0) + 1;
      } catch (error) {
        // Never log DB errors containing bound source payloads or connection details.
        const known = new Set(["destination_employer_missing", "source_identity_conflict",
          "destination_identity_conflict", "destination_verification_failed"]);
        const reason = error instanceof Error && known.has(error.message) ? error.message : "write_or_read_failed";
        rejects.add(reason, { sourceNid: feed.nid }, feed.nid);
        verifyFailures++;
      }
    }
    after = page[page.length - 1].nid;
    console.error(`Employer upload history: ${scanned} staged feeds inspected`);
  }
  const missingSource = limitIndex >= 0 ? 0 : await s1EmployerWizards.missingSourceCount();
  verifyFailures += missingSource; // Preserve historical rows, but fail on unapproved vanished sources.
  const result = buildLoaderResult({
    loader: LOADER, logicVersion: LOGIC_VERSION, dryRun, forceReconcile,
    summary, rejects, allowedRejects, verifyFailures, findings, allowedFindings,
    detail: { scanned, candidates, outOfScope, reasons, correspondence, missingSource, ownership,
      correctionLinks: corrections,
      scope: limitIndex >= 0 ? "bounded-dry-run-no-deletion-check" : "all-staged-feeds",
      verification: dryRun ? "source-and-target-plan-only" : "transactional-target-correspondence",
      uploadFiles: "attached-and-set-by-s1-files", notificationsSent: 0, processedUploads: 0 },
  });
  emitLoaderResult(result);
  phase = "retaining run report";
  if (!dryRun) await recordRun(startedAt, { loader: LOADER, forceReconcile }, result as unknown as Record<string, unknown>);
  process.exitCode = loaderExitCode(result);
}
if (isImportOnlyCheck()) process.exit(0);
main().catch((error: unknown) => {
  if (error instanceof MigrationTimeZoneError) console.error(error.message);
  else console.error(formatLoaderAbortMessage("Employer upload history", phase, error));
  process.exitCode = 1;
}).finally(async () => {
  const { drainStorageSideEffects } = await import("../../../../server/storage/drain-storage-side-effects");
  try { await drainStorageSideEffects(); } finally { await pool.end(); }
});
