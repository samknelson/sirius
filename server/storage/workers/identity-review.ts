import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { workerIdentityReview, workerNotDuplicate, type WorkerIdentityReview } from "@shared/schema";
import type { IdentityReviewStatus } from "@shared/worker-identity";
import { getClient } from "../transaction-context";
import type { StorageLoggingConfig } from "../middleware/logging";
import { orderedWorkerPair } from "../../services/worker-match/score";

export type { WorkerIdentityReview };

/**
 * Storage for Worker Identity Review (duplicate-workers v2, section 6):
 * one item per flagged upload row, for staff to confirm or change the
 * provisional decision. Replaces the v1 `worker_match_review` held-row
 * queue (migration 1232 moved its rows here).
 *
 * At most one OPEN item per (wizard, row): `upsertOpenForRow` refreshes it.
 * `employer_waiting` marks stop_and_resolve items: the employer's upload
 * cannot be submitted until staff resolve them.
 *
 * Also holds the two small queries the Verify step shares with it (which
 * matched workers the employer has reported, and their identity fields) and
 * the "not a duplicate" pair writer.
 */

/** A matched existing worker as stored on an item: ids and levels only. */
export interface IdentityReviewCandidate {
  workerId: string;
  level: string;
  name: string;
  ssn: string;
  dob: string;
}

/**
 * What the upload did (or, when the employer waits, would do) with the row.
 * The Verify step v2 fills `action`/`workerId`; v1 held rows carry
 * `legacyHeldRow` and their `candidates` (and, once resolved, `decision`).
 */
export interface IdentityReviewProvisional {
  action?: string;
  workerId?: string | null;
  candidates?: IdentityReviewCandidate[];
  legacyHeldRow?: boolean;
  decision?: string;
  [key: string]: unknown;
}

export interface UpsertIdentityReviewInput {
  scenario: string;
  wizardId: string;
  rowIndex: number;
  employerId: string | null;
  workerId?: string | null;
  /** The uploaded row as mapped. Full SSN: staff-only, never logged. */
  payload: Record<string, unknown>;
  provisional: IdentityReviewProvisional;
  employerWaiting?: boolean;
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

/** Decisions on a v1 held row (the legacy stop-mode Verify step). */
export type HeldRowDecision = "use_existing" | "ssn_changed" | "create_new" | "remove";

export interface HoldUploadRowInput {
  wizardId: string;
  rowIndex: number;
  employerId: string | null;
  payload: Record<string, unknown>;
  candidates: IdentityReviewCandidate[];
}

export interface WorkerIdentityReviewStorage {
  /** Create, or refresh, the one OPEN item for this wizard row. Returns its id. */
  upsertOpenForRow(input: UpsertIdentityReviewInput): Promise<string>;
  /**
   * v1 held row (stop_and_resolve until the v2 Verify step lands): an OPEN
   * `new_worker` item with the candidates, employer waiting.
   */
  holdUploadRow(input: HoldUploadRowInput): Promise<string>;
  /**
   * Withdraw OPEN items of a wizard whose row is no longer flagged (a rescan,
   * a new file or mapping). `keepRowIndexes` lists rows that stay flagged.
   * Returns the number withdrawn.
   */
  withdrawStaleForWizard(wizardId: string, keepRowIndexes: number[]): Promise<number>;
  listOpenByWizard(wizardId: string): Promise<WorkerIdentityReview[]>;
  /** OPEN items, oldest first (the review list). */
  listOpen(options?: { limit?: number }): Promise<WorkerIdentityReview[]>;
  /** Items about one worker, newest first. */
  listByWorker(workerId: string): Promise<WorkerIdentityReview[]>;
  /**
   * Resolve an OPEN item as confirmed (provisional stands) or changed.
   * `decision` is stored into provisional.decision when given. False when it
   * was not open (already resolved/withdrawn).
   */
  resolve(id: string, input: { status: Exclude<IdentityReviewStatus, "open" | "withdrawn">; resolvedBy: string | null;
    note?: string | null; decision?: string }): Promise<boolean>;
  /** Resolve a v1 held row with its decision (use_existing = confirmed). */
  resolveHeldRow(id: string, decision: HeldRowDecision, resolvedBy: string | null): Promise<boolean>;
  setEmployerWaiting(id: string, waiting: boolean): Promise<boolean>;
  getById(id: string): Promise<WorkerIdentityReview | undefined>;
  /** Of `workerIds`, those with any hours ever reported by this employer. */
  workersReportedByEmployer(employerId: string, workerIds: string[]): Promise<Set<string>>;
  /** Identity fields of the given workers, for match comparison and staff display. */
  loadWorkerIdentities(workerIds: string[]): Promise<Map<string, WorkerMatchIdentity>>;
  /** Record that two workers are different people. Idempotent. */
  recordNotDuplicate(workerX: string, workerY: string, decidedBy: string | null, note: string | null): Promise<void>;
}

/** Candidates stored on an item's provisional decision (v1 held rows). */
export function reviewItemCandidates(item: WorkerIdentityReview | undefined | null): IdentityReviewCandidate[] {
  const p = (item?.provisional ?? {}) as IdentityReviewProvisional;
  return Array.isArray(p.candidates) ? p.candidates : [];
}

export function createWorkerIdentityReviewStorage(): WorkerIdentityReviewStorage {
  const storage: WorkerIdentityReviewStorage = {
    async upsertOpenForRow(input) {
      const result = await getClient().execute(sql`
        INSERT INTO worker_identity_review
          (scenario, wizard_id, row_index, employer_id, worker_id, payload, provisional, status, employer_waiting)
        VALUES (${input.scenario}, ${input.wizardId}, ${input.rowIndex}, ${input.employerId}, ${input.workerId ?? null},
                ${JSON.stringify(input.payload)}::jsonb, ${JSON.stringify(input.provisional)}::jsonb, 'open',
                ${input.employerWaiting ?? false})
        ON CONFLICT (wizard_id, row_index) WHERE (status)::text = 'open'::text
        DO UPDATE SET scenario = EXCLUDED.scenario, employer_id = EXCLUDED.employer_id,
                      worker_id = EXCLUDED.worker_id, payload = EXCLUDED.payload,
                      provisional = EXCLUDED.provisional, employer_waiting = EXCLUDED.employer_waiting
        RETURNING id
      `);
      return (result.rows[0] as { id: string }).id;
    },

    async holdUploadRow(input) {
      return storage.upsertOpenForRow({
        scenario: "new_worker",
        wizardId: input.wizardId,
        rowIndex: input.rowIndex,
        employerId: input.employerId,
        payload: input.payload,
        provisional: { legacyHeldRow: true, candidates: input.candidates },
        employerWaiting: true,
      });
    },

    async withdrawStaleForWizard(wizardId, keepRowIndexes) {
      const where = keepRowIndexes.length
        ? and(eq(workerIdentityReview.wizardId, wizardId), eq(workerIdentityReview.status, "open"),
            notInArray(workerIdentityReview.rowIndex, keepRowIndexes))
        : and(eq(workerIdentityReview.wizardId, wizardId), eq(workerIdentityReview.status, "open"));
      const rows = await getClient().update(workerIdentityReview)
        .set({ status: "withdrawn", resolvedAt: new Date(), employerWaiting: false })
        .where(where)
        .returning({ id: workerIdentityReview.id });
      return rows.length;
    },

    async listOpenByWizard(wizardId) {
      return getClient().select().from(workerIdentityReview)
        .where(and(eq(workerIdentityReview.wizardId, wizardId), eq(workerIdentityReview.status, "open")))
        .orderBy(asc(workerIdentityReview.rowIndex));
    },

    async listOpen(options = {}) {
      const q = getClient().select().from(workerIdentityReview)
        .where(eq(workerIdentityReview.status, "open"))
        .orderBy(asc(workerIdentityReview.createdAt), asc(workerIdentityReview.id));
      return options.limit ? q.limit(options.limit) : q;
    },

    async listByWorker(workerId) {
      return getClient().select().from(workerIdentityReview)
        .where(eq(workerIdentityReview.workerId, workerId))
        .orderBy(desc(workerIdentityReview.createdAt), asc(workerIdentityReview.id));
    },

    async resolve(id, input) {
      const provisional = input.decision
        ? sql`provisional || jsonb_build_object('decision', ${input.decision}::text)`
        : sql`provisional`;
      const rows = await getClient().update(workerIdentityReview)
        .set({ status: input.status, resolvedBy: input.resolvedBy, resolvedAt: new Date(),
          note: input.note ?? null, employerWaiting: false, provisional })
        .where(and(eq(workerIdentityReview.id, id), inArray(workerIdentityReview.status, ["open"])))
        .returning({ id: workerIdentityReview.id });
      return rows.length > 0;
    },

    async resolveHeldRow(id, decision, resolvedBy) {
      return storage.resolve(id, { status: decision === "use_existing" ? "confirmed" : "changed", resolvedBy, decision });
    },

    async setEmployerWaiting(id, waiting) {
      const rows = await getClient().update(workerIdentityReview)
        .set({ employerWaiting: waiting })
        .where(and(eq(workerIdentityReview.id, id), eq(workerIdentityReview.status, "open")))
        .returning({ id: workerIdentityReview.id });
      return rows.length > 0;
    },

    async getById(id) {
      const [row] = await getClient().select().from(workerIdentityReview).where(eq(workerIdentityReview.id, id));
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
  return storage;
}

/**
 * Audit entries name the wizard row, scenario and decision only: the
 * payload is an uploaded row (full SSN, name, DOB) and never goes into a log.
 */
export const workerIdentityReviewLoggingConfig: StorageLoggingConfig<WorkerIdentityReviewStorage> = {
  module: "workers.identity-review",
  table: "worker_identity_review",
  methods: {
    upsertOpenForRow: {
      enabled: true,
      getEntityId: (_args, result) => result as string | undefined,
      logArgs: (args) => [{ scenario: args[0]?.scenario, wizardId: args[0]?.wizardId, rowIndex: args[0]?.rowIndex,
        employerId: args[0]?.employerId, workerId: args[0]?.workerId ?? null, employerWaiting: !!args[0]?.employerWaiting }],
      getDescription: (args) => `Flagged upload row ${Number(args[0]?.rowIndex) + 1} of wizard ${args[0]?.wizardId} for identity review (${args[0]?.scenario})`,
    },
    resolve: {
      enabled: true,
      getEntityId: (args) => args[0] as string,
      logArgs: (args) => [args[0], { status: args[1]?.status, decision: args[1]?.decision ?? null }],
      getDescription: (args) => `Resolved identity review item (${args[1]?.status})`,
    },
    setEmployerWaiting: {
      enabled: true,
      getEntityId: (args) => args[0] as string,
      getDescription: (args) => (args[1] ? "Employer now waiting on this review item" : "Employer no longer waiting on this review item"),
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
