import { getClient, runInTransaction } from '../transaction-context';
import { trustWmb, trustWmbScanQueue, trustWmbEvents, type TrustWmbEvent } from "@shared/schema";
import { eq, and, inArray, isNotNull, sql, or, desc } from "drizzle-orm";
import { enqueueCoverageSpanInvalidations } from "./coverage-span-invalidation";

export const WMB_INFERRED_PROVENANCE = "coverage_inferred";
export function isInferredTermination(data: unknown): boolean {
  return !!data && typeof data === "object" &&
    (data as Record<string, unknown>).provenance === WMB_INFERRED_PROVENANCE;
}

/**
 * One desired event row for `replaceForWorkerAndType`. The worker id and
 * event type come from the method arguments; the tuple below identifies the
 * row within that slice.
 */
export interface TrustWmbEventInput {
  benefitId: string;
  year: number;
  month: number;
  data?: unknown;
}

/** Distinct WMB coverage tuple for a worker (any employer counts). */
export interface WorkerBenefitCoverage {
  benefitId: string;
  year: number;
  month: number;
}

/** A persisted scan result affecting this worker (including partial failures). */
export interface WorkerScanResultRow {
  year: number;
  month: number;
  resultSummary: any;
}

/**
 * Storage for `trust_wmb_events` — worker-month-benefit lifecycle events
 * (start / restart / terminate), owned by the trust.benefits component.
 *
 * Denorm plugins maintain scan and coverage-derived events; the historical
 * operator backfill reconciles coverage-derived starts/restarts and only
 * provenance-marked inferred terminations.
 *
 * The read helpers (`getWorkerBenefitCoverage`, `getWorkerScanResults`) are
 * the compute-side queries those plugins rebuild from; they live here so the
 * plugins touch a single storage namespace.
 */
export interface TrustWmbEventsStorage {
  listByWorkerAndType(workerId: string, eventType: string): Promise<TrustWmbEvent[]>;
  /** All rows of an event type across all workers (reconciliation reads). */
  listAllByType(eventType: string): Promise<TrustWmbEvent[]>;
  /**
   * Converge the worker's rows of `eventType` to exactly `events`: delete
    * rows not in the desired set, upsert the rest (data refreshed on
    * conflict). Inferred terminations are exempt from scan-driven deletion;
    * confirmed scans replace them at the same key. Safe to re-run.
   */
  replaceForWorkerAndType(workerId: string, eventType: string, events: TrustWmbEventInput[]): Promise<void>;
  /**
   * Distinct workers with an event of `eventType` per benefit in one month,
   * restricted to the given benefits. Benefits with no events produce no row
   * (callers should default missing entries to 0).
   */
  countWorkersByBenefitForMonth(
    benefitIds: string[],
    eventType: string,
    month: number,
    year: number,
  ): Promise<Array<{ benefitId: string; workerCount: number }>>;
  /** Distinct (benefit, year, month) coverage tuples from `trust_wmb`. */
  getWorkerBenefitCoverage(workerId: string): Promise<WorkerBenefitCoverage[]>;
  /**
   * Successful scan-queue rows for the worker that still carry a
   * `result_summary` (the terminate plugin replays these).
   */
  getWorkerScanResults(workerId: string): Promise<WorkerScanResultRow[]>;
}

export function createTrustWmbEventsStorage(): TrustWmbEventsStorage {
  return {
    async listByWorkerAndType(workerId: string, eventType: string): Promise<TrustWmbEvent[]> {
      const client = getClient();
      return client
        .select()
        .from(trustWmbEvents)
        .where(and(eq(trustWmbEvents.workerId, workerId), eq(trustWmbEvents.eventType, eventType)));
    },

    async listAllByType(eventType: string): Promise<TrustWmbEvent[]> {
      const client = getClient();
      return client
        .select()
        .from(trustWmbEvents)
        .where(eq(trustWmbEvents.eventType, eventType));
    },

    async replaceForWorkerAndType(workerId: string, eventType: string, events: TrustWmbEventInput[]): Promise<void> {
      await runInTransaction(async () => {
        const client = getClient();

        const sliceWhere = and(
          eq(trustWmbEvents.workerId, workerId),
          eq(trustWmbEvents.eventType, eventType),
        );

        // Delete rows whose (benefit, year, month) key is not desired.
        const existing = await client
          .select({
            id: trustWmbEvents.id,
            benefitId: trustWmbEvents.benefitId,
            year: trustWmbEvents.year,
            month: trustWmbEvents.month,
            data: trustWmbEvents.data,
          })
          .from(trustWmbEvents)
          .where(sliceWhere)
          .for("update");

        const desiredKeys = new Set(events.map(e => `${e.benefitId}:${e.year}:${e.month}`));
        const staleIds = existing
          .filter(r => !desiredKeys.has(`${r.benefitId}:${r.year}:${r.month}`) &&
            !(eventType === "terminate" && isInferredTermination(r.data)))
          .map(r => r.id);
        if (staleIds.length > 0) {
          await client.delete(trustWmbEvents).where(inArray(trustWmbEvents.id, staleIds));
        }

        let changed = staleIds.length > 0;
        // JSONB equality ignores object-key order. A recomputation of identical
        // evidence must not requeue ready spans (including empty -> empty).
        for (const event of events) {
          const written = await client
            .insert(trustWmbEvents)
            .values({
              workerId,
              benefitId: event.benefitId,
              year: event.year,
              month: event.month,
              eventType,
              data: event.data ?? null,
            })
            .onConflictDoUpdate({
              target: [
                trustWmbEvents.workerId,
                trustWmbEvents.year,
                trustWmbEvents.month,
                trustWmbEvents.benefitId,
                trustWmbEvents.eventType,
              ],
              set: { data: event.data ?? null },
              setWhere: sql`${trustWmbEvents.data} IS DISTINCT FROM excluded.data`,
            })
            .returning({ id: trustWmbEvents.id });
          changed ||= written.length > 0;
        }
        // Keep source changes and family invalidation atomic. Inferred rows
        // retained above do not count as a change; confirmed collisions do.
        if (eventType === "terminate" && changed)
          await enqueueCoverageSpanInvalidations([workerId], "termination_evidence_change");
      });
    },

    async countWorkersByBenefitForMonth(
      benefitIds: string[],
      eventType: string,
      month: number,
      year: number,
    ): Promise<Array<{ benefitId: string; workerCount: number }>> {
      if (benefitIds.length === 0) return [];
      const client = getClient();
      const rows = await client
        .select({
          benefitId: trustWmbEvents.benefitId,
          workerCount: sql<number>`count(distinct ${trustWmbEvents.workerId})::int`,
        })
        .from(trustWmbEvents)
        .where(
          and(
            inArray(trustWmbEvents.benefitId, benefitIds),
            eq(trustWmbEvents.eventType, eventType),
            eq(trustWmbEvents.month, month),
            eq(trustWmbEvents.year, year),
          ),
        )
        .groupBy(trustWmbEvents.benefitId);
      return rows.map((r) => ({
        benefitId: r.benefitId,
        workerCount: Number(r.workerCount) || 0,
      }));
    },

    async getWorkerBenefitCoverage(workerId: string): Promise<WorkerBenefitCoverage[]> {
      const client = getClient();
      const rows = await client
        .selectDistinct({
          benefitId: trustWmb.benefitId,
          year: trustWmb.year,
          month: trustWmb.month,
        })
        .from(trustWmb)
        .where(eq(trustWmb.workerId, workerId));
      return rows;
    },

    async getWorkerScanResults(workerId: string): Promise<WorkerScanResultRow[]> {
      const client = getClient();
      const rows = await client
        .select({
          queueWorkerId: trustWmbScanQueue.workerId,
          year: trustWmbScanQueue.year,
          month: trustWmbScanQueue.month,
          resultSummary: trustWmbScanQueue.resultSummary,
          pickedAt: trustWmbScanQueue.pickedAt,
          completedAt: trustWmbScanQueue.completedAt,
        })
        .from(trustWmbScanQueue)
        .where(
          and(
            or(
              eq(trustWmbScanQueue.workerId, workerId),
              sql`(${trustWmbScanQueue.resultSummary}->'people') @> jsonb_build_array(jsonb_build_object('workerId', ${workerId}::text))`,
            ),
            inArray(trustWmbScanQueue.status, ["success", "failed"]),
            isNotNull(trustWmbScanQueue.resultSummary),
          ),
        )
        .orderBy(desc(trustWmbScanQueue.completedAt), desc(trustWmbScanQueue.id));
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
              // Use the scan's own evidence, never coverage populated later.
              // A dependent can appear under several source relationships.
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
    },
  };
}
