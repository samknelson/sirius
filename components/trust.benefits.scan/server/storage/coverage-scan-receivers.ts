import type { SQL } from "drizzle-orm";
import { trustWmbScanQueue } from "../../shared/schema/trust/scan-schema";
import { getClient } from "../../../../server/storage/transaction-context";

/** Capture before reset/deletion, with row locks held through invalidation. */
export async function captureCoverageScanReceivers(where: SQL): Promise<string[]> {
  const rows = await getClient().select({
    workerId: trustWmbScanQueue.workerId, resultSummary: trustWmbScanQueue.resultSummary,
  }).from(trustWmbScanQueue).where(where).for("update");
  const receivers = new Set<string>();
  for (const row of rows) {
    receivers.add(row.workerId);
    const summary = row.resultSummary as { people?: unknown; actions?: unknown } | null;
    for (const entries of [summary?.people, summary?.actions]) if (Array.isArray(entries)) {
      for (const person of entries)
        if (person && typeof person.workerId === "string" && person.workerId) receivers.add(person.workerId);
    }
  }
  return [...receivers].sort();
}
