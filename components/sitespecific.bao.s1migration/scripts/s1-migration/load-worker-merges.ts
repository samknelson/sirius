import { isImportOnlyCheck } from "./lib/script-bootstrap";
/**
 * CLI: S2 follows S1 worker merges (duplicate-worker spec, Part C). Runs
 * right after contacts-workers and before every loader that moves worker
 * data, so later steps resolve the removed worker's S1 references to the
 * survivor. See lib/worker-merge-replay.ts for the outcome rules.
 *
 * Report-only by default: previews every pending merge and lists what it
 * would do, writing nothing. `--live` (forwarded by the orchestrator only
 * when the profile setting `workerMerges.live` is true) replays them;
 * `--dry-run` always wins.
 *
 * Usage: npx tsx scripts/s1-migration/load-worker-merges.ts
 *          [--live] [--dry-run] [--allow-rejects r1,r2]
 * Output: aggregate counts plus S1 nids and S2 ids only — no names.
 */
import { pool } from "../../../../server/storage/db";
import { recordRun } from "./lib/staging";
import { ensureIdMap } from "./lib/idmap";
import { assertMigrationTimeZone, MigrationTimeZoneError } from "./lib/timezone-contract";
import { withNotificationsSuppressed } from "../../../../server/middleware/request-context";
import { buildLoaderResult, emitLoaderResult, formatLoaderAbortMessage, loaderExitCode } from "./lib/sync";
import { replayWorkerMerges, WORKER_MERGES_LOADER as LOADER, WORKER_MERGE_REJECTS } from "./lib/worker-merge-replay";

// Fleet preflight reads this literal without importing executable loaders.
const LOGIC_VERSION = 1;
let phase = "CLI arguments";

async function main() {
  const startedAt = new Date();
  const dryRun = process.argv.includes("--dry-run");
  const live = process.argv.includes("--live");
  const allowIndex = process.argv.indexOf("--allow-rejects");
  const allowedRejects = allowIndex < 0 ? [] : (process.argv[allowIndex + 1] ?? "").split(",").filter(Boolean);
  if (allowedRejects.some(r => !(WORKER_MERGE_REJECTS as readonly string[]).includes(r))) {
    throw new Error(`--allow-rejects accepts only: ${WORKER_MERGE_REJECTS.join(", ")}`);
  }
  phase = "migration time zone gate";
  await assertMigrationTimeZone();
  phase = "staging prerequisites";
  await ensureIdMap();
  phase = "worker merge replay";
  const run = await withNotificationsSuppressed(() => replayWorkerMerges({ live, dryRun }));
  const result = buildLoaderResult({
    loader: LOADER, logicVersion: LOGIC_VERSION, dryRun, forceReconcile: false,
    summary: run.summary, rejects: run.rejects, allowedRejects, verifyFailures: 0, detail: run.detail,
  });
  emitLoaderResult(result);
  phase = "retaining run report";
  if (!dryRun) await recordRun(startedAt, { loader: LOADER, live }, result as unknown as Record<string, unknown>);
  process.exitCode = loaderExitCode(result);
}
if (isImportOnlyCheck()) process.exit(0);
main().catch((error: unknown) => {
  if (error instanceof MigrationTimeZoneError) console.error(error.message);
  else console.error(formatLoaderAbortMessage("Worker merge replay", phase, error));
  process.exitCode = 1;
}).finally(async () => {
  const { drainStorageSideEffects } = await import("../../../../server/storage/drain-storage-side-effects");
  try { await drainStorageSideEffects(); } finally { await pool.end(); }
});
