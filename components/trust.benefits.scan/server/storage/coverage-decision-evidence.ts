import { and, desc, gte, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { trustWmbScanQueue } from "../../shared/schema/trust/scan-schema";
import { getClient } from "../../../../server/storage/transaction-context";
import type { CoverageDecisionEvidenceContext } from "../../../trust.benefits/server/services/coverage-spans/decision-evidence";

export async function readCoverageDecisionEvidence(context: CoverageDecisionEvidenceContext) {
  const { workerIds, maxRows, firstPeriod, lastPeriod } = context;
  if (!workerIds.length) return [];
  const period = sql`${trustWmbScanQueue.year} * 12 + ${trustWmbScanQueue.month} - 1`;
  const read = async (db: ReturnType<typeof getClient>) => db.select({
    id: trustWmbScanQueue.id, workerId: trustWmbScanQueue.workerId,
    year: trustWmbScanQueue.year, month: trustWmbScanQueue.month,
    resultSummary: sql<unknown>`jsonb_build_object('actions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'workerId', a->'workerId', 'benefitId', a->'benefitId',
        'scanType', a->'scanType', 'eligible', a->'eligible',
        'action', a->'action', 'executionError', a->'executionError' IS NOT NULL
          AND a->'executionError' NOT IN ('null'::jsonb, 'false'::jsonb)))
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${trustWmbScanQueue.resultSummary}->'actions') = 'array'
        THEN ${trustWmbScanQueue.resultSummary}->'actions' ELSE '[]'::jsonb END) a
      WHERE a->>'workerId' IN (${sql.join(workerIds.map(id => sql`${id}`), sql`, `)})
        OR (a->>'workerId' IS NULL AND ${inArray(trustWmbScanQueue.workerId, [...workerIds])})
    ), '[]'::jsonb))`,
  }).from(trustWmbScanQueue).where(and(
    inArray(trustWmbScanQueue.status, ["success", "failed"]),
    isNotNull(trustWmbScanQueue.resultSummary),
    firstPeriod === undefined ? undefined : gte(period, firstPeriod),
    lastPeriod === undefined ? undefined : lte(period, lastPeriod),
    or(inArray(trustWmbScanQueue.workerId, [...workerIds]),
      ...workerIds.map(id => sql`(${trustWmbScanQueue.resultSummary}->'people') @> jsonb_build_array(jsonb_build_object('workerId', ${id}::text))`)),
  )).orderBy(desc(trustWmbScanQueue.completedAt), desc(trustWmbScanQueue.id)).limit(maxRows);
  return context.readOnly ? context.readOnly.query(read, context.options) : read(getClient());
}
