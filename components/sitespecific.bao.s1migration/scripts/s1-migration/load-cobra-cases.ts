import { isImportOnlyCheck } from "./lib/script-bootstrap";
/**
 * CLI: S1 COBRA elections → migrated BAO COBRA cases (Dec 2026 ruling).
 * Runs AFTER elections. S1 has no case records; COBRA payment status,
 * eligibility and imported S1 COBRA history attribution need one, so every
 * S1 COBRA election gets one `migrated` case linked through the election's
 * `data.cobraCaseId`. Rules and conventions: lib/cobra-cases.ts.
 *
 * A native case that is open or overlaps an election's window blocks that
 * election (`cobra_case_conflict` finding — staff triage, never a guess).
 * Migrated cases whose election left the S1 COBRA set are deleted.
 *
 * Usage: npx tsx scripts/s1-migration/load-cobra-cases.ts
 *          [--dry-run] [--allow-findings cobra_case_conflict]
 *          [--allow-mass-delete] [--force-reconcile]
 * Output: aggregate counts plus S1 election nids for findings — no names.
 */
import { pool } from "../../../../server/storage/db";
import { recordRun } from "./lib/staging";
import { assertMigrationTimeZone, MigrationTimeZoneError } from "./lib/timezone-contract";
import { withNotificationsSuppressed, withChargePluginsSuppressed } from "../../../../server/middleware/request-context";
import {
  buildLoaderResult, emitLoaderResult, formatLoaderAbortMessage, loaderExitCode,
  parseAllowedFindings, parseForceReconcile,
} from "./lib/sync";
import { syncCobraCases, COBRA_CASES_LOADER as LOADER } from "./lib/cobra-cases";

// Fleet preflight reads this literal without importing executable loaders.
const LOGIC_VERSION = 1;
let phase = "CLI arguments";

async function main() {
  const startedAt = new Date();
  const dryRun = process.argv.includes("--dry-run");
  const allowMassDelete = process.argv.includes("--allow-mass-delete");
  const forceReconcile = parseForceReconcile();
  const allowedFindings = parseAllowedFindings();
  phase = "migration time zone gate";
  await assertMigrationTimeZone();
  phase = "COBRA case reconciliation";
  const run = await withNotificationsSuppressed(() => withChargePluginsSuppressed(() =>
    syncCobraCases({ dryRun, allowMassDelete, onPhase: (p) => { phase = p; } })));
  const result = buildLoaderResult({
    loader: LOADER, logicVersion: LOGIC_VERSION, dryRun, forceReconcile,
    summary: run.summary, verifyFailures: run.verifyFailures,
    findings: run.findings, allowedFindings, detail: run.detail,
  });
  emitLoaderResult(result);
  phase = "retaining run report";
  if (!dryRun) await recordRun(startedAt, { loader: LOADER, forceReconcile }, result as unknown as Record<string, unknown>);
  process.exitCode = loaderExitCode(result);
}
if (isImportOnlyCheck()) process.exit(0);
main().catch((error: unknown) => {
  if (error instanceof MigrationTimeZoneError) console.error(error.message);
  else console.error(formatLoaderAbortMessage("COBRA cases", phase, error));
  process.exitCode = 1;
}).finally(async () => {
  const { drainStorageSideEffects } = await import("../../../../server/storage/drain-storage-side-effects");
  try { await drainStorageSideEffects(); } finally { await pool.end(); }
});
