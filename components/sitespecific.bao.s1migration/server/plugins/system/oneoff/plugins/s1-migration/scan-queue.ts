import { and, eq, gte, inArray, or, sql } from "drizzle-orm";
import { trustWmbScanQueue, trustWmbScanStatus } from "@shared/schema";
import { getClient, runInTransaction } from "../../../../../../../../server/storage/transaction-context";
import {
  enqueueCoverageSpanInvalidations,
} from "../../../../../../../trust.benefits/server/storage/trust/coverage-span-invalidation";
import { captureCoverageScanReceivers } from "../../../../../../../trust.benefits.scan/server/storage/coverage-scan-receivers";

/**
 * Migration-only bulk scan reset, deliberately outside the logged storage API.
 * The hours loader calls this once per flush to restore the downstream effects
 * skipped by its direct bulk hours writes. No interactive oneoff action exposes it.
 *
 * Reset pending/success rows for current and future months in chunks of 500.
 * Preserve former coverage recipients before clearing evidence, and mark the
 * affected completed months stale, all in the same transaction.
 */
export async function invalidateWorkerScansBulk(workerIds: string[]): Promise<number> {
  if (workerIds.length === 0) return 0;
  return runInTransaction(async () => {
    const client = getClient();
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    let reset = 0;
    const statusIds = new Set<string>();
    const retainedReceivers = new Set<string>();
    for (let i = 0; i < workerIds.length; i += 500) {
      const slice = workerIds.slice(i, i + 500);
      for (const id of await captureCoverageScanReceivers(and(
        inArray(trustWmbScanQueue.workerId, slice),
        or(sql`${trustWmbScanQueue.year} > ${currentYear}`,
          and(eq(trustWmbScanQueue.year, currentYear), gte(trustWmbScanQueue.month, currentMonth))),
        inArray(trustWmbScanQueue.status, ["success", "pending"]),
      )!)) retainedReceivers.add(id);
      const result = await client
        .update(trustWmbScanQueue)
        .set({
          status: "pending",
          triggerSource: "worker_update",
          attempts: 0,
          lastError: null,
          pickedAt: null,
          completedAt: null,
          resultSummary: null,
        })
        .where(
          and(
            inArray(trustWmbScanQueue.workerId, slice),
            or(
              sql`${trustWmbScanQueue.year} > ${currentYear}`,
              and(
                sql`${trustWmbScanQueue.year} = ${currentYear}`,
                sql`${trustWmbScanQueue.month} >= ${currentMonth}`
              )
            ),
            or(
              eq(trustWmbScanQueue.status, "success"),
              eq(trustWmbScanQueue.status, "pending")
            )
          )
        )
        .returning({ statusId: trustWmbScanQueue.statusId });
      reset += result.length;
      for (const r of result) statusIds.add(r.statusId);
    }

    if (statusIds.size > 0) {
      await enqueueCoverageSpanInvalidations([...retainedReceivers], "scan_worker_bulk_reset");
      await client
        .update(trustWmbScanStatus)
        .set({ status: "stale" })
        .where(
          and(
            inArray(trustWmbScanStatus.id, Array.from(statusIds)),
            eq(trustWmbScanStatus.status, "completed")
          )
        );
    }

    return reset;
  });
}
