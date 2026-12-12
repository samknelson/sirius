import { isImportOnlyCheck } from "./lib/script-bootstrap";
/**
 * One-off repair for skipped WMB scan invalidations.
 *
 * When S1 migration loaders ran without closing alter-hook registration,
 * `workerEvidenceChangedHook` threw inside `worker-hours`, `worker-wsh`, and
 * `worker-msh` storage writes and those scan invalidations were silently
 * skipped. Because already-reconciled rows advanced their `id_map`
 * fingerprints, a normal daily sync will fast-path skip them.
 *
 * This script finds every worker touched at or after `--since <ISO-8601>`
 * (across `entity_metadata`, `s1_staging.id_map`, and worker evidence
 * subrecords) and bulk-invalidates their current/future WMB scan queue rows
 * via `invalidateWorkerScansBulk`.
 *
 * Usage:
 *   npx tsx components/sitespecific.bao.s1migration/scripts/s1-migration/reinvalidate-scans.ts \
 *     --since 2026-12-10T00:00:00Z [--dry-run]
 *
 * Output is AGGREGATES ONLY (HIPAA-safe — never prints worker IDs or PII).
 */
import { sql } from "drizzle-orm";
import { db, pool as pgPool } from "../../../../server/storage/db";
import { ensureStagingSchema } from "./lib/staging";
import { ensureIdMap } from "./lib/idmap";
import { MIGRATION_SYSTEM_TIME_ZONE } from "./lib/timezone-contract";
import { invalidateWorkerScansBulk } from "../../server/plugins/system/oneoff/plugins/s1-migration/scan-queue";

const USAGE =
  "Usage: reinvalidate-scans.ts --since <ISO-8601 timestamp> [--dry-run]";

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? String(process.argv[i + 1] ?? "").trim() || null : null;
}

async function main() {
  const sinceRaw = argValue("--since");
  const dryRun = process.argv.includes("--dry-run");
  if (!sinceRaw) {
    console.error(`FAIL: --since is required.\n${USAGE}`);
    process.exitCode = 1;
    return;
  }
  const parsed = new Date(sinceRaw);
  if (Number.isNaN(parsed.getTime())) {
    console.error(`FAIL: invalid --since timestamp "${sinceRaw}".\n${USAGE}`);
    process.exitCode = 1;
    return;
  }
  const sinceIso = parsed.toISOString();

  await ensureStagingSchema();
  await ensureIdMap();

  // `entity_metadata` stores naive wall-clock timestamps in the pinned system
  // zone (`America/Los_Angeles`), whereas `s1_staging.id_map` stores
  // `timestamptz`. Convert `--since` to the pinned zone for naive comparisons.
  const res = await db.execute(sql`
    WITH touched AS (
      SELECT em.entity_id AS worker_id
        FROM entity_metadata em
       WHERE em.context_id = 'workers'
         AND GREATEST(em.created_date, em.modified_date, em.subrecord_modified_date)
             >= (${sinceIso}::timestamptz AT TIME ZONE ${MIGRATION_SYSTEM_TIME_ZONE})
      UNION
      SELECT m.s2_id AS worker_id
        FROM s1_staging.id_map m
       WHERE m.entity IN ('worker', 'shell-worker')
         AND COALESCE(m.last_synced_at, m.created_at) >= ${sinceIso}::timestamptz
      UNION
      SELECT wh.worker_id
        FROM worker_hours wh
        JOIN entity_metadata em
          ON em.context_id = 'worker_hours' AND em.entity_id = wh.id
       WHERE GREATEST(em.created_date, em.modified_date)
             >= (${sinceIso}::timestamptz AT TIME ZONE ${MIGRATION_SYSTEM_TIME_ZONE})
      UNION
      SELECT wm.worker_id
        FROM worker_msh wm
        JOIN entity_metadata em
          ON em.context_id = 'worker_msh' AND em.entity_id = wm.id
       WHERE GREATEST(em.created_date, em.modified_date)
             >= (${sinceIso}::timestamptz AT TIME ZONE ${MIGRATION_SYSTEM_TIME_ZONE})
      UNION
      SELECT ww.worker_id
        FROM worker_wsh ww
        JOIN entity_metadata em
          ON em.context_id = 'worker_wsh' AND em.entity_id = ww.id
       WHERE GREATEST(em.created_date, em.modified_date)
             >= (${sinceIso}::timestamptz AT TIME ZONE ${MIGRATION_SYSTEM_TIME_ZONE})
    )
    SELECT w.id
      FROM workers w
      JOIN touched t ON t.worker_id = w.id
     ORDER BY w.id
  `);

  const workerIds = (res as unknown as { rows: Array<{ id: string }> }).rows.map(
    (r) => r.id,
  );

  const scanQueueRowsReset = dryRun
    ? 0
    : await invalidateWorkerScansBulk(workerIds);

  console.log(
    JSON.stringify(
      {
        command: "reinvalidate-scans",
        dryRun,
        since: sinceIso,
        workersFound: workerIds.length,
        scanQueueRowsReset,
      },
      null,
      2,
    ),
  );
}

if (isImportOnlyCheck()) {
  console.log(USAGE);
  process.exit(0);
}

main()
  .catch((error: unknown) => {
    console.error(
      `FATAL ${error instanceof Error ? error.constructor.name : "Error"}: ${
        error instanceof Error ? error.message.split("\n")[0] : String(error)
      }`,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      const { drainStorageSideEffects } = await import(
        "../../../../server/storage/drain-storage-side-effects"
      );
      await drainStorageSideEffects();
    } catch {
      /* ignore drain failure during shutdown */
    }
    await pgPool.end().catch(() => undefined);
  });
