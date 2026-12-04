import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { workerMatchReview, workerNotDuplicate, type WorkerMatchReview } from "@shared/schema";
import { getClient } from "../transaction-context";
import type { StorageLoggingConfig } from "../middleware/logging";
import { orderedWorkerPair } from "../../services/worker-match/score";

export type { WorkerMatchReview };

/** A matched existing worker as stored on a held row: ids and levels only. */
export interface WorkerMatchReviewCandidate {
  workerId: string;
  level: string;
  name: string;
  ssn: string;
  dob: string;
}

export interface HoldUploadRowInput {
  wizardId: string;
  rowIndex: number;
  employerId: string | null;
  /** The uploaded row as mapped (the staff queue posts it on resolution). */
  payload: Record<string, unknown>;
  candidates: WorkerMatchReviewCandidate[];
}

export interface WorkerMatchIdentity {
  workerId: string;
  siriusId: string | null;
  displayName: string | null;
  given: string | null;
  middle: string | null;
  family: string | null;
  birthDate: string | null;
  ssn: string | null;
}

export type WorkerMatchReviewDecision = "use_existing" | "ssn_changed" | "create_new" | "remove";

/**
 * Storage for the fund review queue of held upload rows (Parts D3/E) and the
 * "not a duplicate" pairs recorded when someone decides two matched records
 * are different people.
 */
export interface WorkerMatchReviewStorage {
  /** Create, or refresh, the one OPEN item for this wizard row. Returns its id. */
  holdUploadRow(input: HoldUploadRowInput): Promise<string>;
  /**
   * Withdraw OPEN items of a wizard whose row is no longer held (a rescan,
   * a new file or mapping). `keepRowIndexes` lists rows that stay held.
   * Returns the number withdrawn.
   */
  withdrawStaleForWizard(wizardId: string, keepRowIndexes: number[]): Promise<number>;
  listOpenByWizard(wizardId: string): Promise<WorkerMatchReview[]>;
  /** Resolve an OPEN item. False when it was not open (already resolved/withdrawn). */
  resolve(id: string, decision: WorkerMatchReviewDecision, resolvedBy: string | null): Promise<boolean>;
  getById(id: string): Promise<WorkerMatchReview | undefined>;
  /** Of `workerIds`, those with any hours ever reported by this employer. */
  workersReportedByEmployer(employerId: string, workerIds: string[]): Promise<Set<string>>;
  /** Identity fields of the given workers, for match comparison and staff display. */
  loadWorkerIdentities(workerIds: string[]): Promise<Map<string, WorkerMatchIdentity>>;
  /** Record that two workers are different people. Idempotent. */
  recordNotDuplicate(workerX: string, workerY: string, decidedBy: string | null, note: string | null): Promise<void>;
}

export function createWorkerMatchReviewStorage(): WorkerMatchReviewStorage {
  return {
    async holdUploadRow(input) {
      const result = await getClient().execute(sql`
        INSERT INTO worker_match_review (wizard_id, row_index, employer_id, payload, candidates, status)
        VALUES (${input.wizardId}, ${input.rowIndex}, ${input.employerId},
                ${JSON.stringify(input.payload)}::jsonb, ${JSON.stringify(input.candidates)}::jsonb, 'open')
        ON CONFLICT (wizard_id, row_index) WHERE status = 'open'
        DO UPDATE SET payload = EXCLUDED.payload, candidates = EXCLUDED.candidates,
                      employer_id = EXCLUDED.employer_id
        RETURNING id
      `);
      return (result.rows[0] as { id: string }).id;
    },

    async withdrawStaleForWizard(wizardId, keepRowIndexes) {
      const where = keepRowIndexes.length
        ? and(eq(workerMatchReview.wizardId, wizardId), eq(workerMatchReview.status, "open"),
            notInArray(workerMatchReview.rowIndex, keepRowIndexes))
        : and(eq(workerMatchReview.wizardId, wizardId), eq(workerMatchReview.status, "open"));
      const rows = await getClient().update(workerMatchReview)
        .set({ status: "withdrawn", resolvedAt: new Date() })
        .where(where)
        .returning({ id: workerMatchReview.id });
      return rows.length;
    },

    async listOpenByWizard(wizardId) {
      return getClient().select().from(workerMatchReview)
        .where(and(eq(workerMatchReview.wizardId, wizardId), eq(workerMatchReview.status, "open")))
        .orderBy(asc(workerMatchReview.rowIndex));
    },

    async resolve(id, decision, resolvedBy) {
      const rows = await getClient().update(workerMatchReview)
        .set({ status: "resolved", decision, resolvedBy, resolvedAt: new Date() })
        .where(and(eq(workerMatchReview.id, id), inArray(workerMatchReview.status, ["open"])))
        .returning({ id: workerMatchReview.id });
      return rows.length > 0;
    },

    async getById(id) {
      const [row] = await getClient().select().from(workerMatchReview).where(eq(workerMatchReview.id, id));
      return row;
    },

    async workersReportedByEmployer(employerId, workerIds) {
      const ids = [...new Set(workerIds)];
      if (ids.length === 0) return new Set();
      const result = await getClient().execute(sql`
        SELECT DISTINCT worker_id FROM worker_hours
        WHERE employer_id = ${employerId}
          AND worker_id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
      `);
      return new Set((result.rows as Array<{ worker_id: string }>).map((r) => r.worker_id));
    },

    async loadWorkerIdentities(workerIds) {
      const ids = [...new Set(workerIds)];
      const out = new Map<string, WorkerMatchIdentity>();
      if (ids.length === 0) return out;
      const result = await getClient().execute(sql`
        SELECT w.id, w.sirius_id, w.ssn, c.display_name, c.given, c.middle, c.family, c.birth_date::text AS birth_date
        FROM workers w JOIN contacts c ON c.id = w.contact_id
        WHERE w.id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
      `);
      for (const r of result.rows as any[]) {
        out.set(r.id, { workerId: r.id, siriusId: r.sirius_id ?? null, displayName: r.display_name ?? null,
          given: r.given ?? null, middle: r.middle ?? null, family: r.family ?? null,
          birthDate: r.birth_date ?? null, ssn: r.ssn ?? null });
      }
      return out;
    },

    async recordNotDuplicate(workerX, workerY, decidedBy, note) {
      const [a, b] = orderedWorkerPair(workerX, workerY);
      await getClient().insert(workerNotDuplicate)
        .values({ workerAId: a, workerBId: b, decidedBy, note })
        .onConflictDoNothing({ target: [workerNotDuplicate.workerAId, workerNotDuplicate.workerBId] });
    },
  };
}

/**
 * Audit entries name the wizard row and decision only: the held payload is
 * an uploaded row (full SSN, name, DOB) and never goes into a log.
 */
export const workerMatchReviewLoggingConfig: StorageLoggingConfig<WorkerMatchReviewStorage> = {
  module: "workers.match-review",
  table: "worker_match_review",
  methods: {
    holdUploadRow: {
      enabled: true,
      getEntityId: (_args, result) => result as string | undefined,
      logArgs: (args) => [{ wizardId: args[0]?.wizardId, rowIndex: args[0]?.rowIndex, employerId: args[0]?.employerId,
        candidateCount: Array.isArray(args[0]?.candidates) ? args[0].candidates.length : 0 }],
      getDescription: (args) => `Held upload row ${Number(args[0]?.rowIndex) + 1} of wizard ${args[0]?.wizardId} for fund review`,
    },
    resolve: {
      enabled: true,
      getEntityId: (args) => args[0] as string,
      getDescription: (args) => `Resolved held upload row (${args[1]})`,
    },
    recordNotDuplicate: {
      enabled: true,
      table: "worker_not_duplicate",
      // Keyed by the worker pair, not a row id: audit entry only.
      metadataMode: "none",
      getEntityId: (args) => orderedWorkerPair(args[0], args[1]).join(":"),
      getHostEntityId: (args) => args[0] as string,
      getDescription: (args) => `Recorded workers ${args[0]} and ${args[1]} as different people`,
    },
  },
};
