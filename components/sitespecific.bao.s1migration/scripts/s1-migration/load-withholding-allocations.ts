import { isImportOnlyCheck } from "./lib/script-bootstrap";
/**
 * CLI: S1 withheld amounts → BAO withholding allocations (operator ruling
 * 2026-12-03). Runs AFTER employer-wizards, payments and ledger.
 *
 * Source: staged `smf:ehrs` parent logs whose JSON carries
 * `allocate = { total, workers: { <worker nid>: <amount> } }`. Zero or
 * missing totals are skipped (a posted correction zeroes S1's total; those
 * months are counted as `allocationPossiblyWiped`).
 * Target: one `sitespecific_bao_withholding_allocations` row per worker on
 * the parent's migrated main-upload wizard — employer/year/month from the
 * wizard, worker via id_map `worker` after the S1 merge map, worker EA on the
 * account the wizard's own withholding resolution picks, amount as S1,
 * `data.s1 = { parentNid, workerNid }`.
 * Consumption is inferred: exactly one migrated payment of the employer with
 * `s1LedgerAllocated = 'Yes'` whose migrated worker credits match every
 * worker and amount sets `consumed_by_payment_id` (no ledger entries are
 * created: the ledger loader already migrated the credits); none leaves the
 * month selectable; several or a partial match rejects
 * `allocation_consumption_ambiguous` and writes nothing for the month.
 * Period date floor: for non-`kind: "payment"` months, candidate payments
 * dated strictly before the first day of the month's period (`paidOn <
 * YYYY-MM-01`, derived from `COALESCE(date_received, date_cleared)`) are
 * excluded before exact/partial matching (payments with `paidOn = null` are
 * never skipped). Explicit `kind: "payment"` rulings still apply even if the
 * named payment predates the period (`rulingPaymentBeforePeriod`); floor
 * activity is reported in `paymentsSkippedBeforePeriod` and
 * `monthsResolvedByDateFloor`.
 * Sync: idempotent on (wizard, worker). Once S2 work starts on the wizard
 * (the employer-wizards handoff rule) its allocations are left alone; before
 * that S1 changes update or remove unconsumed rows; a consumed upload is
 * never changed.
 *
 * Usage: npx tsx scripts/s1-migration/load-withholding-allocations.ts
 *          [--dry-run] [--allow-rejects r1,r2] [--force-reconcile]
 * Output: aggregate counts and S1 nids only — no names, no per-worker amounts.
 */
import { pool } from "../../../../server/storage/db";
import { recordRun } from "./lib/staging";
import { assertMigrationTimeZone, MigrationTimeZoneError } from "./lib/timezone-contract";
import { withNotificationsSuppressed, withChargePluginsSuppressed } from "../../../../server/middleware/request-context";
import { buildLoaderResult, emitLoaderResult, formatLoaderAbortMessage, loaderExitCode, parseForceReconcile } from "./lib/sync";
import { syncWithholdingAllocations, WITHHOLDING_LOADER as LOADER, WITHHOLDING_REJECTS } from "./lib/withholding-allocations";

// Fleet preflight reads this literal without importing executable loaders.
const LOGIC_VERSION = 4;
let phase = "CLI arguments";

async function main() {
  const startedAt = new Date();
  const dryRun = process.argv.includes("--dry-run");
  const forceReconcile = parseForceReconcile();
  const allowIndex = process.argv.indexOf("--allow-rejects");
  const allowedRejects = allowIndex < 0 ? [] : (process.argv[allowIndex + 1] ?? "").split(",").filter(Boolean);
  if (allowedRejects.some(r => !(WITHHOLDING_REJECTS as readonly string[]).includes(r))) {
    throw new Error(`--allow-rejects accepts only: ${WITHHOLDING_REJECTS.join(", ")}`);
  }
  phase = "migration time zone gate";
  await assertMigrationTimeZone();
  phase = "withheld amounts reconciliation";
  const run = await withNotificationsSuppressed(() => withChargePluginsSuppressed(() =>
    syncWithholdingAllocations({ dryRun })));
  const result = buildLoaderResult({
    loader: LOADER, logicVersion: LOGIC_VERSION, dryRun, forceReconcile,
    summary: run.summary, rejects: run.rejects, allowedRejects, verifyFailures: run.verifyFailures,
    detail: run.detail,
  });
  emitLoaderResult(result);
  phase = "retaining run report";
  if (!dryRun) await recordRun(startedAt, { loader: LOADER, forceReconcile }, result as unknown as Record<string, unknown>);
  process.exitCode = loaderExitCode(result);
}
if (isImportOnlyCheck()) process.exit(0);
main().catch((error: unknown) => {
  if (error instanceof MigrationTimeZoneError) console.error(error.message);
  else console.error(formatLoaderAbortMessage("Withheld amounts", phase, error));
  process.exitCode = 1;
}).finally(async () => {
  const { drainStorageSideEffects } = await import("../../../../server/storage/drain-storage-side-effects");
  try { await drainStorageSideEffects(); } finally { await pool.end(); }
});
