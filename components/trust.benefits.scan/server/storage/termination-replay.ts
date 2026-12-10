import { and, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { trustWmbScanQueue } from "../../shared/schema/trust/scan-schema";
import { getClient } from "../../../../server/storage/transaction-context";

export async function readTerminationReplay(workerId: string) {
  const rows = await getClient().select({
    queueWorkerId: trustWmbScanQueue.workerId,
    year: trustWmbScanQueue.year, month: trustWmbScanQueue.month,
    resultSummary: trustWmbScanQueue.resultSummary,
    pickedAt: trustWmbScanQueue.pickedAt,
    completedAt: trustWmbScanQueue.completedAt,
  }).from(trustWmbScanQueue).where(and(
    or(eq(trustWmbScanQueue.workerId, workerId),
      sql`(${trustWmbScanQueue.resultSummary}->'people') @> jsonb_build_array(jsonb_build_object('workerId', ${workerId}::text))`),
    inArray(trustWmbScanQueue.status, ["success", "failed"]),
    isNotNull(trustWmbScanQueue.resultSummary),
  )).orderBy(desc(trustWmbScanQueue.completedAt), desc(trustWmbScanQueue.id));
  const seen = new Set<string>();
  const latest = rows.filter(row => {
    const key = `${row.queueWorkerId}:${row.year}:${row.month}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const ownAction = (row: typeof latest[number], action: any) => !action?.executionError &&
    (action?.workerId ? action.workerId === workerId : row.queueWorkerId === workerId);
  const monthIndex = (year: number, month: number) => year * 12 + month - 1;
  // A scan's snapshot shows the previous month as it stood when the scan
  // read it. A scan of that previous month which finished AFTER this scan
  // was picked (out-of-order batches, concurrent workers) may have since
  // created or removed it, so its own eligibility decision for the same
  // person/source is the newer evidence. Scan evidence only: current
  // coverage still never rewrites scan history.
  const laterPreviousMonthOutcome = (
    row: typeof latest[number], benefitId: string, relation: string | null,
  ): boolean | undefined => {
    const since = (row.pickedAt ?? row.completedAt)?.getTime();
    if (since === undefined) return undefined;
    let outcome: boolean | undefined;
    let outcomeAt = -Infinity;
    for (const prior of latest) {
      const at = prior.completedAt?.getTime();
      if (at === undefined || at <= since || at <= outcomeAt ||
          monthIndex(prior.year, prior.month) !== monthIndex(row.year, row.month) - 1) continue;
      const actions = (prior.resultSummary as any)?.actions;
      if (!Array.isArray(actions)) continue;
      for (const action of actions) {
        if (!ownAction(prior, action) || action.benefitId !== benefitId ||
            (action.sourceRelationId ?? null) !== relation || typeof action.eligible !== "boolean") continue;
        outcome = action.eligible;
        outcomeAt = at;
      }
    }
    return outcome;
  };
  return latest.map(scan => ({
    queueWorkerId: scan.queueWorkerId,
    year: scan.year,
    month: scan.month,
    resultSummary: {
      actions: (scan.resultSummary as any)?.actions?.filter((action: any) =>
        !action.executionError && (!action.workerId || action.workerId === workerId))
        .map((action: any) => {
          const summary = scan.resultSummary as any;
          const people = Array.isArray(summary?.people) ? summary.people.filter((person: any) =>
            person?.workerId === workerId &&
            (action.sourceRelationId === undefined ||
              (person.sourceRelationId ?? null) === action.sourceRelationId)) : [];
          const ids = people.length === 1 ? people[0].previousMonthBenefitIds : undefined;
          const known = Array.isArray(ids) && ids.every((id: unknown) => typeof id === "string");
          const later = typeof action.benefitId === "string"
            ? laterPreviousMonthOutcome(scan, action.benefitId, action.sourceRelationId ?? null) : undefined;
          return {
            ...action,
            previousMonthCovered: later ?? (known ? ids.includes(action.benefitId) : undefined),
          };
        }) ?? [],
    },
  }));
}
