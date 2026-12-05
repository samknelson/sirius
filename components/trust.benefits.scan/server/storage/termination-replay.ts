import { and, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { trustWmbScanQueue } from "../../shared/schema/trust/scan-schema";
import { getClient } from "../../../../server/storage/transaction-context";

export async function readTerminationReplay(workerId: string) {
  const rows = await getClient().select({
    queueWorkerId: trustWmbScanQueue.workerId,
    year: trustWmbScanQueue.year, month: trustWmbScanQueue.month,
    resultSummary: trustWmbScanQueue.resultSummary,
  }).from(trustWmbScanQueue).where(and(
    or(eq(trustWmbScanQueue.workerId, workerId),
      sql`(${trustWmbScanQueue.resultSummary}->'people') @> jsonb_build_array(jsonb_build_object('workerId', ${workerId}::text))`),
    inArray(trustWmbScanQueue.status, ["success", "failed"]),
    isNotNull(trustWmbScanQueue.resultSummary),
  )).orderBy(desc(trustWmbScanQueue.completedAt), desc(trustWmbScanQueue.id));
  const seen = new Set<string>();
  return rows.filter(row => {
    const key = `${row.queueWorkerId}:${row.year}:${row.month}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(row => ({
    ...row,
    resultSummary: {
      actions: (row.resultSummary as any)?.actions?.filter((action: any) =>
        !action.executionError && (!action.workerId || action.workerId === workerId))
        .map((action: any) => {
          const summary = row.resultSummary as any;
          const people = Array.isArray(summary?.people) ? summary.people.filter((person: any) =>
            person?.workerId === workerId &&
            (action.sourceRelationId === undefined ||
              (person.sourceRelationId ?? null) === action.sourceRelationId)) : [];
          const ids = people.length === 1 ? people[0].previousMonthBenefitIds : undefined;
          const known = Array.isArray(ids) && ids.every((id: unknown) => typeof id === "string");
          return { ...action, previousMonthCovered: known ? ids.includes(action.benefitId) : undefined };
        }) ?? [],
    },
  }));
}
