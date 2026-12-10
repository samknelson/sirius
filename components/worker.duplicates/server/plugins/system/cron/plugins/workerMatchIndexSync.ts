import {
  countWorkersNeedingMatchIndex,
  findWorkerIdsNeedingMatchIndex,
  refreshWorkerMatchIndex,
} from "../../../../storage/workers/match-index";
import { WORKER_MATCH_CONFIG } from "../../../../services/worker-match";
import { registerCronPlugin } from "../../../../../../../server/plugins/system/cron/registry";
import type { CronJobContext, CronJobResult } from "../../../../../../../server/plugins/system/cron/types";

/**
 * `worker_match_index_sync` cron — keeps the duplicate-worker candidate side
 * tables (SSN keys, name tokens) complete.
 *
 * Worker and contact storage writes refresh a worker's rows as they happen.
 * This job covers the one-time backfill of workers that existed before the
 * tables did, workers inserted outside storage (they have no state row), and
 * a re-index of every worker after WORKER_MATCH_CONFIG.indexVersion is
 * bumped. It cannot see a raw-SQL edit to an already-indexed worker. It works in batches and
 * stops after `indexMaxBatchesPerRun`, so a large backfill spreads over a
 * few runs and resumes where it left off (progress is the per-worker
 * `worker_match_index_state` row). In `test` mode it only counts.
 */
registerCronPlugin({
  metadata: {
    id: "worker_match_index_sync",
    name: "Worker Match Index Sync",
    description:
      "Indexes workers for duplicate-worker matching (SSN keys and name tokens) that are not yet indexed or were indexed by an older version.",
    singleton: true,
  },
  defaultSchedule: "*/15 * * * *",
  defaultEnabled: true,

  async execute(context: CronJobContext): Promise<CronJobResult> {
    if (context.mode !== "live") {
      const pending = await countWorkersNeedingMatchIndex();
      return {
        message: `Would index ${pending} worker${pending === 1 ? "" : "s"} for duplicate matching`,
        metadata: { pending },
      };
    }

    let indexed = 0;
    let batches = 0;
    while (batches < WORKER_MATCH_CONFIG.indexMaxBatchesPerRun) {
      const ids = await findWorkerIdsNeedingMatchIndex(WORKER_MATCH_CONFIG.indexBatchSize);
      if (ids.length === 0) break;
      await refreshWorkerMatchIndex(ids);
      indexed += ids.length;
      batches++;
    }
    const remaining = indexed > 0 ? await countWorkersNeedingMatchIndex() : 0;
    return {
      message:
        `Indexed ${indexed} worker${indexed === 1 ? "" : "s"} for duplicate matching` +
        (remaining > 0 ? `; ${remaining} left for the next run` : ""),
      metadata: { indexed, batches, remaining, indexVersion: WORKER_MATCH_CONFIG.indexVersion },
    };
  },
});
