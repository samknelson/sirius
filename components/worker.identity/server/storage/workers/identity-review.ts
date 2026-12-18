import { and, asc, desc, eq, inArray, notInArray, sql, type SQL } from "drizzle-orm";
import { workerIdentityReview, workerNotDuplicate, type WorkerIdentityReview } from "@shared/schema";
import type { IdentityReviewStatus } from "@shared/worker-identity";
import type {
  IdentityReviewFilterCounts,
  IdentityReviewNeighbors,
  IdentityReviewQueueFilter,
  IdentityReviewSort,
} from "../../../shared/worker-identity-review";
import { getClient } from "../../../../../server/storage/transaction-context";
import type { StorageLoggingConfig } from "../../../../../server/storage/middleware/logging";
import { orderedWorkerPair } from "../../../../worker.duplicates/server/services/worker-match/score";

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

export interface CreateDirectIdentityReviewInput {
  scenario: string;
  employerId: string | null;
  workerId: string;
  /** Staff-only identity payload (may include full SSN; never logged). */
  payload: Record<string, unknown>;
  provisional: IdentityReviewProvisional;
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

/** An item with what the staff list shows next to it. */
export interface WorkerIdentityReviewView extends WorkerIdentityReview {
  employerName: string | null;
  uploadYear: number | null;
  uploadMonth: number | null;
  wizardType: string | null;
  wizardStatus: string | null;
  resolvedByEmail: string | null;
}

export interface ListIdentityReviewViewOptions {
  id?: string;
  status?: "open" | "closed" | "withdrawn" | "all";
  filter?: IdentityReviewQueueFilter;
  sort?: IdentityReviewSort;
  search?: string;
  workerId?: string;
  limit?: number;
  offset?: number;
}

export interface WorkerIdentityReviewStorage {
  /**
   * Items filtered by status (default open), optional queue filter/sort/search/workerId, and
   * pagination (or one item by id, any status).
   */
  listView(options?: ListIdentityReviewViewOptions): Promise<WorkerIdentityReviewView[]>;
  /** Total, employer-waiting, and per-filter counts for the same query (ignoring limit/offset). */
  countView(
    options?: Omit<ListIdentityReviewViewOptions, "limit" | "offset">,
  ): Promise<{ total: number; waiting: number; filterCounts?: IdentityReviewFilterCounts }>;
  /** Resolve previous/next item IDs and 1-based queue position for an item under the given queue criteria. */
  getNeighbors(
    id: string,
    options?: Omit<ListIdentityReviewViewOptions, "id" | "limit" | "offset">,
  ): Promise<IdentityReviewNeighbors>;
  /** Whether a merge note exists on this worker written since the item was opened. */
  hasMergeSinceItem(workerId: string, itemId: string): Promise<boolean>;
  /** Create, or refresh, the one OPEN item for this wizard row. Returns its id. */
  upsertOpenForRow(input: UpsertIdentityReviewInput): Promise<string>;
  /** Create an OPEN item not tied to an upload wizard row (e.g. direct employer SSN change report). */
  createDirectItem(input: CreateDirectIdentityReviewInput): Promise<string>;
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
    note?: string | null; decision?: string; extra?: Record<string, unknown> }): Promise<boolean>;
  /** Number of OPEN items (the staff menu badge). */
  countOpen(): Promise<number>;
  /**
   * Lock one item for an action (SELECT ... FOR UPDATE). Must run inside a
   * transaction; returns undefined when it does not exist.
   */
  lockForAction(id: string): Promise<WorkerIdentityReview | undefined>;
  /**
   * Lock an upload's wizard row (SELECT ... FOR UPDATE) so resolutions of
   * different rows of one upload serialize their decision writes. Must run
   * inside a transaction.
   */
  lockWizard(wizardId: string): Promise<void>;
  setEmployerWaiting(id: string, waiting: boolean): Promise<boolean>;
  /** Merge fields into an OPEN item's provisional JSON and optionally update employer_waiting. */
  updateOpenProvisional(id: string, patch: Record<string, unknown>, employerWaiting?: boolean): Promise<boolean>;
  getById(id: string): Promise<WorkerIdentityReview | undefined>;
  /** Completed monthly uploads by this employer for months where this worker has hours reported. */
  earlierUploadsForWorker(employerId: string, workerId: string, excludeWizardId?: string | null, limit?: number): Promise<Array<{
    wizardId: string;
    year: number;
    month: number;
    type: string;
    href: string;
  }>>;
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

function buildQueueFilterConditionSql(filter?: IdentityReviewQueueFilter): SQL {
  if (filter === "waiting") return sql`r.employer_waiting`;
  if (filter === "employer_says_wrong") {
    return sql`(jsonb_typeof(r.provisional->'employerAcknowledgment') = 'object' AND jsonb_typeof(r.provisional->'employerAcknowledgment'->'acknowledgedAt') = 'string')`;
  }
  if (filter === "ssn") return sql`r.scenario IN ('A', 'B', 'C')`;
  if (filter === "duplicate") return sql`r.scenario = 'new_worker'`;
  if (filter === "name") return sql`r.scenario = 'D'`;
  return sql`TRUE`;
}

function buildViewQueryParts(options: ListIdentityReviewViewOptions = {}): {
  baseWhereSql: SQL;
  filterCondSql: SQL;
  whereSql: SQL;
  orderSql: SQL;
} {
  const status = options.status ?? "open";
  const sort = options.sort ?? "urgent";
  const search = options.search?.trim() || "";
  const like = search ? `%${search}%` : null;
  const whereParts: SQL[] = [];
  if (options.id) {
    whereParts.push(sql`r.id = ${options.id}`);
  } else {
    if (status === "open") whereParts.push(sql`r.status = 'open'`);
    else if (status === "closed") whereParts.push(sql`r.status IN ('confirmed', 'changed')`);
    else if (status === "withdrawn") whereParts.push(sql`r.status = 'withdrawn'`);
  }
  if (options.workerId) {
    whereParts.push(sql`(r.worker_id = ${options.workerId} OR r.provisional->>'workerId' = ${options.workerId})`);
  }
  if (like) {
    whereParts.push(sql`(
      COALESCE(e.name, '') ILIKE ${like}
      OR COALESCE(c.display_name, '') ILIKE ${like}
      OR COALESCE(r.payload->>'firstName', '') || ' ' || COALESCE(r.payload->>'lastName', '') ILIKE ${like}
      OR (m.year IS NOT NULL AND m.month IS NOT NULL AND (m.year::text || '-' || lpad(m.month::text, 2, '0')) ILIKE ${like})
    )`);
  }
  const baseWhereSql = whereParts.length > 0 ? sql.join(whereParts, sql` AND `) : sql`TRUE`;
  const filterCondSql = options.id ? sql`TRUE` : buildQueueFilterConditionSql(options.filter);
  const whereSql = !options.id && options.filter && options.filter !== "all"
    ? sql`(${baseWhereSql}) AND (${filterCondSql})`
    : baseWhereSql;
  const orderSql = status === "open"
    ? sort === "oldest"
      ? sql`r.created_at ASC, r.id ASC`
      : sql`r.employer_waiting DESC, r.created_at ASC, r.id ASC`
    : sql`COALESCE(r.resolved_at, r.created_at) DESC, r.created_at DESC, r.id ASC`;
  return { baseWhereSql, filterCondSql, whereSql, orderSql };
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

    async createDirectItem(input) {
      const [row] = await getClient().insert(workerIdentityReview)
        .values({
          scenario: input.scenario,
          wizardId: null,
          rowIndex: null,
          employerId: input.employerId,
          workerId: input.workerId,
          payload: input.payload,
          provisional: input.provisional,
          status: "open",
          employerWaiting: false,
        })
        .returning({ id: workerIdentityReview.id });
      return row.id;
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
      const patch = { ...(input.extra ?? {}), ...(input.decision ? { decision: input.decision } : {}) };
      const provisional = Object.keys(patch).length
        ? sql`coalesce(nullif(provisional, 'null'::jsonb), '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`
        : sql`provisional`;
      const rows = await getClient().update(workerIdentityReview)
        .set({ status: input.status, resolvedBy: input.resolvedBy, resolvedAt: new Date(),
          note: input.note ?? null, employerWaiting: false, provisional })
        .where(and(eq(workerIdentityReview.id, id), inArray(workerIdentityReview.status, ["open"])))
        .returning({ id: workerIdentityReview.id });
      return rows.length > 0;
    },

    async listView(options = {}) {
      const { whereSql, orderSql } = buildViewQueryParts(options);
      const limitSql = typeof options.limit === "number" ? sql`LIMIT ${options.limit}` : sql``;
      const offsetSql = typeof options.offset === "number" ? sql`OFFSET ${options.offset}` : sql``;

      const result = await getClient().execute(sql`
        SELECT r.*, e.name AS employer_name, m.year AS upload_year, m.month AS upload_month,
               z.type AS wizard_type, z.status AS wizard_status, u.email AS resolved_by_email
        FROM worker_identity_review r
        LEFT JOIN employers e ON e.id = r.employer_id
        LEFT JOIN wizard_employer_monthly m ON m.wizard_id = r.wizard_id
        LEFT JOIN wizards z ON z.id = r.wizard_id
        LEFT JOIN users u ON u.id = r.resolved_by
        LEFT JOIN workers w ON w.id = COALESCE(r.worker_id, NULLIF(r.provisional->>'workerId', ''))
        LEFT JOIN contacts c ON c.id = w.contact_id
        WHERE ${whereSql}
        ORDER BY ${orderSql}
        ${limitSql}
        ${offsetSql}`);
      return (result.rows as any[]).map((r) => ({
        id: r.id, scenario: r.scenario, wizardId: r.wizard_id, rowIndex: r.row_index, employerId: r.employer_id,
        workerId: r.worker_id, payload: r.payload, provisional: r.provisional, status: r.status,
        employerWaiting: !!r.employer_waiting, resolvedBy: r.resolved_by, resolvedAt: r.resolved_at,
        note: r.note, createdAt: r.created_at,
        employerName: r.employer_name ?? null, uploadYear: r.upload_year ?? null, uploadMonth: r.upload_month ?? null,
        wizardType: r.wizard_type ?? null, wizardStatus: r.wizard_status ?? null, resolvedByEmail: r.resolved_by_email ?? null,
      })) as WorkerIdentityReviewView[];
    },

    async countView(options = {}) {
      const { baseWhereSql, filterCondSql } = buildViewQueryParts(options);
      const result = await getClient().execute(sql`
        SELECT count(*) FILTER (WHERE ${filterCondSql})::int AS total,
               count(*) FILTER (WHERE ${filterCondSql} AND r.employer_waiting)::int AS waiting,
               count(*)::int AS fc_all,
               count(*) FILTER (WHERE r.employer_waiting)::int AS fc_waiting,
               count(*) FILTER (WHERE jsonb_typeof(r.provisional->'employerAcknowledgment') = 'object' AND jsonb_typeof(r.provisional->'employerAcknowledgment'->'acknowledgedAt') = 'string')::int AS fc_employer_says_wrong,
               count(*) FILTER (WHERE r.scenario IN ('A', 'B', 'C'))::int AS fc_ssn,
               count(*) FILTER (WHERE r.scenario = 'new_worker')::int AS fc_duplicate,
               count(*) FILTER (WHERE r.scenario = 'D')::int AS fc_name
        FROM worker_identity_review r
        LEFT JOIN employers e ON e.id = r.employer_id
        LEFT JOIN wizard_employer_monthly m ON m.wizard_id = r.wizard_id
        LEFT JOIN workers w ON w.id = COALESCE(r.worker_id, NULLIF(r.provisional->>'workerId', ''))
        LEFT JOIN contacts c ON c.id = w.contact_id
        WHERE ${baseWhereSql}`);
      const row = result.rows[0] as {
        total?: number;
        waiting?: number;
        fc_all?: number;
        fc_waiting?: number;
        fc_employer_says_wrong?: number;
        fc_ssn?: number;
        fc_duplicate?: number;
        fc_name?: number;
      } | undefined;
      return {
        total: Number(row?.total ?? 0),
        waiting: Number(row?.waiting ?? 0),
        filterCounts: {
          all: Number(row?.fc_all ?? 0),
          waiting: Number(row?.fc_waiting ?? 0),
          employer_says_wrong: Number(row?.fc_employer_says_wrong ?? 0),
          ssn: Number(row?.fc_ssn ?? 0),
          duplicate: Number(row?.fc_duplicate ?? 0),
          name: Number(row?.fc_name ?? 0),
        },
      };
    },

    async getNeighbors(id, options = {}) {
      const { whereSql, orderSql } = buildViewQueryParts(options);
      const result = await getClient().execute(sql`
        WITH ordered AS (
          SELECT
            r.id,
            LAG(r.id) OVER (ORDER BY ${orderSql}) AS prev_id,
            LEAD(r.id) OVER (ORDER BY ${orderSql}) AS next_id,
            ROW_NUMBER() OVER (ORDER BY ${orderSql})::int AS position
          FROM worker_identity_review r
          LEFT JOIN employers e ON e.id = r.employer_id
          LEFT JOIN wizard_employer_monthly m ON m.wizard_id = r.wizard_id
          LEFT JOIN workers w ON w.id = COALESCE(r.worker_id, NULLIF(r.provisional->>'workerId', ''))
          LEFT JOIN contacts c ON c.id = w.contact_id
          WHERE ${whereSql}
        )
        SELECT
          (SELECT count(*)::int FROM ordered) AS total,
          o.prev_id,
          o.next_id,
          o.position
        FROM (SELECT 1) AS _anchor
        LEFT JOIN ordered o ON o.id = ${id}`);
      const row = result.rows[0] as {
        total?: number;
        prev_id?: string | null;
        next_id?: string | null;
        position?: number | null;
      } | undefined;
      return {
        prevId: row?.prev_id ?? null,
        nextId: row?.next_id ?? null,
        position: typeof row?.position === "number" ? row.position : (row?.position != null ? Number(row.position) : null),
        total: Number(row?.total ?? 0),
      };
    },

    async hasMergeSinceItem(workerId, itemId) {
      const result = await getClient().execute(sql`
        SELECT 1 FROM entity_notes
        WHERE context_id = 'worker' AND entity_id = ${workerId}
          AND data ? 'workerMerge'
          AND "timestamp" >= (SELECT created_at FROM worker_identity_review WHERE id = ${itemId})
        LIMIT 1`);
      return result.rows.length > 0;
    },

    async countOpen() {
      const result = await getClient().execute(sql`
        SELECT count(*)::int AS n FROM worker_identity_review WHERE status = 'open'`);
      return Number((result.rows[0] as { n: number } | undefined)?.n ?? 0);
    },

    async lockForAction(id) {
      const [row] = await getClient().select().from(workerIdentityReview)
        .where(eq(workerIdentityReview.id, id)).for("update");
      return row;
    },

    async lockWizard(wizardId) {
      await getClient().execute(sql`SELECT id FROM wizards WHERE id = ${wizardId} FOR UPDATE`);
    },

    async setEmployerWaiting(id, waiting) {
      const rows = await getClient().update(workerIdentityReview)
        .set({ employerWaiting: waiting })
        .where(and(eq(workerIdentityReview.id, id), eq(workerIdentityReview.status, "open")))
        .returning({ id: workerIdentityReview.id });
      return rows.length > 0;
    },

    async updateOpenProvisional(id, patch, employerWaiting) {
      const provisional = Object.keys(patch).length
        ? sql`coalesce(nullif(provisional, 'null'::jsonb), '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`
        : sql`provisional`;
      const rows = await getClient().update(workerIdentityReview)
        .set({
          provisional,
          ...(employerWaiting !== undefined ? { employerWaiting } : {}),
        })
        .where(and(eq(workerIdentityReview.id, id), eq(workerIdentityReview.status, "open")))
        .returning({ id: workerIdentityReview.id });
      return rows.length > 0;
    },

    async getById(id) {
      const [row] = await getClient().select().from(workerIdentityReview).where(eq(workerIdentityReview.id, id));
      return row;
    },

    async earlierUploadsForWorker(employerId, workerId, excludeWizardId = null, limit = 6) {
      const result = await getClient().execute(sql`
        SELECT DISTINCT w.id AS wizard_id, m.year, m.month, w.type
        FROM worker_hours h
        JOIN wizard_employer_monthly m
          ON m.employer_id = h.employer_id AND m.year = h.year AND m.month = h.month
        JOIN wizards w ON w.id = m.wizard_id
        WHERE h.employer_id = ${employerId}
          AND h.worker_id = ${workerId}
          AND w.status = 'completed'
          AND (${excludeWizardId ? sql`w.id <> ${excludeWizardId}` : sql`true`})
        ORDER BY m.year DESC, m.month DESC
        LIMIT ${limit}
      `);
      return (result.rows as Array<{ wizard_id: string; year: number; month: number; type: string }>).map((r) => ({
        wizardId: r.wizard_id,
        year: Number(r.year),
        month: Number(r.month),
        type: r.type,
        href: `/wizards/${r.wizard_id}`,
      }));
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
 * "Worker has no valid SSN" items (scenario C) close on their own once the
 * worker has a valid actual SSN: from a later upload or staff entering one.
 * Called by the one place every actual-SSN change passes through (the SSN
 * history write), inside that change's transaction. Returns the number closed.
 */
export async function closeNoValidSsnItemsForWorker(workerId: string): Promise<number> {
  const result: any = await getClient().execute(sql`
    UPDATE worker_identity_review
    SET status = 'confirmed', resolved_at = now(), resolved_by = NULL, employer_waiting = false,
        note = 'Closed automatically: the worker now has a valid SSN.',
        provisional = coalesce(nullif(provisional, 'null'::jsonb), '{}'::jsonb) || '{"decision":"auto_valid_ssn"}'::jsonb
    WHERE worker_id = ${workerId} AND status = 'open'
      AND (
        provisional->>'reviewReason' = 'Worker has no valid SSN'
        OR provisional->>'reason' = 'Worker has no valid SSN'
        OR (
          scenario = 'C'
          AND coalesce(provisional->>'reviewReason', provisional->>'reason', '') = ''
        )
      )`);
  return Number(result.rowCount ?? 0);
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
    createDirectItem: {
      enabled: true,
      getEntityId: (_args, result) => result as string | undefined,
      getHostEntityId: (args) => args[0]?.workerId as string | undefined,
      logArgs: (args) => [{ scenario: args[0]?.scenario, employerId: args[0]?.employerId ?? null, workerId: args[0]?.workerId ?? null }],
      getDescription: (args) => `Opened identity review item for worker ${args[0]?.workerId} (${args[0]?.scenario})`,
    },
    resolve: {
      enabled: true,
      getEntityId: (args) => args[0] as string,
      logArgs: (args) => [args[0], { status: args[1]?.status, decision: args[1]?.decision ?? null,
        ...(args[1]?.extra ? { extra: args[1].extra } : {}) }],
      getDescription: (args) => `Resolved identity review item (${args[1]?.status})`,
    },
    setEmployerWaiting: {
      enabled: true,
      getEntityId: (args) => args[0] as string,
      getDescription: (args) => (args[1] ? "Employer now waiting on this review item" : "Employer no longer waiting on this review item"),
    },
    updateOpenProvisional: {
      enabled: true,
      getEntityId: (args) => args[0] as string,
      logArgs: (args) => [args[0], { keys: Object.keys(args[1] ?? {}), employerWaiting: args[2] }],
      getDescription: () => "Updated open identity review item details",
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
