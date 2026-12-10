import { storage } from "../../../../../../../server/storage";
import { countWorkersNeedingMatchIndex } from "../../../../storage/workers/match-index";
import {
  closeStaleDuplicateCandidates,
  countOpenDuplicateCandidates,
  getDuplicateScanTimestamp,
  listWorkerIdentitiesForScan,
  upsertDuplicateCandidates,
  type DuplicatePairUpsert,
} from "../../../../storage/workers/duplicate-candidates";
import { WORKER_MATCH_CONFIG } from "../../../../services/worker-match";
import { WORKER_DUPLICATE_SCAN_JOB_ID, type DuplicateCandidateLevel } from "../../../../../shared/worker-duplicates";
import { registerCronPlugin } from "../../../../../../../server/plugins/system/cron/registry";
import type { CronJobContext, CronJobResult } from "../../../../../../../server/plugins/system/cron/types";

/**
 * Staff-facing reason lines for a stored pair. The library phrases reasons
 * for "incoming row vs existing worker"; in a pair scan the existing worker is
 * always the second record (its id sorts after the scanned worker), and the
 * "this is the existing worker" upload hint does not apply.
 */
export function pairReasons(staff: readonly string[]): string[] {
  return staff
    .filter((line) => !line.startsWith("Same SSN and name: this is the existing worker"))
    .map((line) => line.replace("existing worker's SSN ends", "second record's SSN ends").replace("Existing worker's SSN ends", "Second record's SSN ends"));
}

/**
 * `worker_duplicate_scan` cron — the nightly Possible Duplicate Workers scan.
 *
 * Walks every worker in id order (keyset pages of WORKER_MATCH_CONFIG
 * .scanBatchSize) and asks the match library for its candidates in scope
 * "all" with `pairScan`, which only returns workers whose id sorts after the
 * scanned one — so each pair is scored exactly once per run — and skips
 * pairs recorded in worker_not_duplicate. Flagged pairs are upserted into
 * worker_duplicate_candidates (new → open; existing → level, reasons and
 * last_seen refreshed; status never reopened). A pair that stops scoring is
 * left in place with an old last_seen; the report marks it.
 *
 * No long transaction: each page's upsert commits on its own, and only one
 * page of identities is held in memory. In `test` mode it only counts.
 */
registerCronPlugin({
  metadata: {
    id: WORKER_DUPLICATE_SCAN_JOB_ID,
    name: "Possible Duplicate Workers Scan",
    description:
      "Scores every worker against the duplicate-matching blocks once a night and records Strong and Medium pairs for the Possible Duplicate Workers report. Report-only: nothing is merged or blocked.",
    singleton: true,
  },
  defaultSchedule: "30 2 * * *",
  defaultEnabled: true,

  async execute(context: CronJobContext): Promise<CronJobResult> {
    const unindexed = await countWorkersNeedingMatchIndex();
    if (context.mode !== "live") {
      const open = await countOpenDuplicateCandidates();
      return {
        message: `Would scan every worker for possible duplicates (open pairs now: ${open.same_worker} same person, ${open.strong} strong, ${open.medium} medium)` +
          (unindexed > 0 ? `; ${unindexed} workers are not yet indexed for matching` : ""),
        metadata: { open, unindexed },
      };
    }

    const seenAt = await getDuplicateScanTimestamp();
    const found: Record<DuplicateCandidateLevel, number> = { same_worker: 0, strong: 0, medium: 0 };
    let scanned = 0;
    let inserted = 0;
    let updated = 0;
    let afterId: string | null = null;
    for (;;) {
      const page = await listWorkerIdentitiesForScan(afterId, WORKER_MATCH_CONFIG.scanBatchSize);
      if (page.length === 0) break;
      const pairs: DuplicatePairUpsert[] = [];
      for (const worker of page) {
        const candidates = await storage.workers.findWorkerMatchCandidates(
          { workerId: worker.id, given: worker.given, middle: worker.middle, family: worker.family, ssn: worker.ssn, birthDate: worker.birthDate },
          { scope: "all", pairScan: true },
        );
        for (const c of candidates) {
          const level = c.score.level as DuplicateCandidateLevel;
          if (!(level in found)) continue;
          found[level]++;
          pairs.push({ workerId: worker.id, otherWorkerId: c.workerId, level, reasons: pairReasons(c.score.reasons.staff) });
        }
      }
      const written = await upsertDuplicateCandidates(pairs, seenAt);
      inserted += written.inserted;
      updated += written.updated;
      scanned += page.length;
      afterId = page[page.length - 1].id;
      // Yield between pages so other work on this process is not starved.
      await new Promise((resolve) => setImmediate(resolve));
    }
    const closed = await closeStaleDuplicateCandidates();
    const total = found.same_worker + found.strong + found.medium;
    return {
      message:
        `Scanned ${scanned} workers: ${total} possible duplicate pairs (${found.same_worker} same person, ${found.strong} strong, ${found.medium} medium); ` +
        `${inserted} new, ${updated} seen again` +
        (closed.workerDeleted ? `; closed ${closed.workerDeleted} pairs whose worker no longer exists` : "") +
        (unindexed > 0 ? `; ${unindexed} workers were not yet indexed for matching, so some pairs may be missing` : ""),
      metadata: { scanned, found, inserted, updated, closed, unindexed, seenAt },
    };
  },
});
