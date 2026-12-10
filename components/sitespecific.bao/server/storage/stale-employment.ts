import { and, desc, eq, sql } from "drizzle-orm";
import { optionsEmploymentStatus, workerHours } from "@shared/schema";
import { getClient, runInTransaction } from "../../../../server/storage/transaction-context";
import { siteWorkMonth, staleEmploymentMonth } from "../services/bao-stale-employment-calendar";

export interface StaleEmploymentCandidate {
  id: string;
  workerId: string;
  employerId: string;
  year: number;
  month: number;
  day: number;
}

export interface TerminationHoursInput {
  workerId: string;
  employerId: string;
  year: number;
  month: number;
  day: number;
  hours: number;
  employmentStatusId: string;
  home: boolean;
  jobTitle: string | null;
}

export const TERMINATION_STATUS_REFUSAL =
  "Configured termination employment status must exist and have Employed=false";

export interface BaoStaleEmploymentStorage {
  assertTerminationStatus(statusId: unknown): Promise<string>;
  getStaleEmploymentCandidates(asOf: Date, after?: { workerId: string; employerId: string }, limit?: number): Promise<StaleEmploymentCandidate[]>;
  withStaleEmploymentRecheck(
    candidate: StaleEmploymentCandidate,
    statusId: string,
    asOf: Date,
    insert: (data: TerminationHoursInput) => Promise<unknown>,
  ): Promise<"created" | "skipped" | "conflicted">;
}

export function createBaoStaleEmploymentStorage(): BaoStaleEmploymentStorage {
  return {
    async assertTerminationStatus(statusId) {
      if (typeof statusId !== "string" || !statusId.trim()) throw new Error(TERMINATION_STATUS_REFUSAL);
      const [status] = await getClient().select({ employed: optionsEmploymentStatus.employed })
        .from(optionsEmploymentStatus).where(eq(optionsEmploymentStatus.id, statusId));
      if (status?.employed !== false) throw new Error(TERMINATION_STATUS_REFUSAL);
      return statusId;
    },

    async getStaleEmploymentCandidates(asOf, after, limit = 200) {
      const result = await getClient().execute(sql`
        WITH latest AS (
          SELECT DISTINCT ON (worker_id, employer_id)
            id, worker_id, employer_id, year, month, day, employment_status_id
          FROM worker_hours
          ${after ? sql`WHERE (worker_id, employer_id) > (${after.workerId}, ${after.employerId})` : sql``}
          ORDER BY worker_id, employer_id, year DESC, month DESC, day DESC
        )
        SELECT l.id, l.worker_id AS "workerId", l.employer_id AS "employerId", l.year, l.month, l.day
        FROM latest l JOIN options_employment_status s ON s.id = l.employment_status_id
        WHERE s.employed IS TRUE AND l.year * 12 + l.month - 1 + 13 <= ${siteWorkMonth(asOf)}
        ORDER BY l.worker_id, l.employer_id LIMIT ${Math.max(1, Math.min(500, limit))}
      `);
      return result.rows as unknown as StaleEmploymentCandidate[];
    },

    async withStaleEmploymentRecheck(candidate, statusId, asOf, insert) {
      return runInTransaction(async () => {
        const client = getClient();
        await client.execute(sql`SET LOCAL lock_timeout = '5s'`);
        await client.execute(sql`LOCK TABLE worker_hours IN SHARE ROW EXCLUSIVE MODE`);
        const status = await client.execute(sql`
          SELECT id FROM options_employment_status
          WHERE id = ${statusId} AND employed IS FALSE FOR SHARE
        `);
        if (!status.rows.length) throw new Error(TERMINATION_STATUS_REFUSAL);
        const [latest] = await client.select().from(workerHours)
          .where(and(eq(workerHours.workerId, candidate.workerId), eq(workerHours.employerId, candidate.employerId)))
          .orderBy(desc(workerHours.year), desc(workerHours.month), desc(workerHours.day)).limit(1);
        const effective = staleEmploymentMonth(candidate.year, candidate.month);
        const [collision] = await client.select({ id: workerHours.id }).from(workerHours).where(and(
          eq(workerHours.workerId, candidate.workerId), eq(workerHours.employerId, candidate.employerId),
          eq(workerHours.year, effective.year), eq(workerHours.month, effective.month), eq(workerHours.day, 1),
        ));
        if (collision) return "conflicted";
        if (!latest || latest.id !== candidate.id || latest.year !== candidate.year ||
          latest.month !== candidate.month || latest.day !== candidate.day ||
          effective.year * 12 + effective.month - 1 > siteWorkMonth(asOf)) return "skipped";
        const [sourceStatus] = await client.select({ employed: optionsEmploymentStatus.employed })
          .from(optionsEmploymentStatus).where(eq(optionsEmploymentStatus.id, latest.employmentStatusId)).for("share");
        if (sourceStatus?.employed !== true) return "skipped";
        await insert({
          workerId: candidate.workerId, employerId: candidate.employerId, ...effective,
          hours: 0, employmentStatusId: statusId,
          home: latest.home, jobTitle: latest.jobTitle,
        });
        return "created";
      });
    },
  };
}
