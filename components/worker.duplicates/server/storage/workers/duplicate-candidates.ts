import { sql, type SQL } from "drizzle-orm";
import {
  DUPLICATE_CANDIDATE_LEVELS,
  WORKER_DUPLICATE_SCAN_JOB_ID,
  type DuplicateCandidateLevel,
  type DuplicatePairRow,
  type DuplicatePairWorker,
  type DuplicateScanSummary,
} from "../../../shared/worker-duplicates";
import { getClient, runInTransaction } from "../../../../../server/storage/transaction-context";

/**
 * Storage for the Possible Duplicate Workers report
 * (`worker_duplicate_candidates`).
 *
 * The nightly `worker_duplicate_scan` cron writes pairs here; the report page
 * reads open pairs and closes them (Not a duplicate); the worker merge closes
 * every open pair naming the removed worker inside its own transaction.
 *
 * Pairs are always stored in canonical order, decided by the DATABASE
 * (LEAST/GREATEST) so the order matches the table's CHECK constraint and
 * worker_not_duplicate regardless of how JavaScript would compare the ids.
 *
 * Rows are report data, not an entity: they carry no record history and are
 * not storage-logged. The "not a duplicate" decision itself is kept with its
 * decider and time in worker_not_duplicate.
 */

const LEVEL_RANK = sql`CASE c.level WHEN 'same_worker' THEN 0 WHEN 'strong' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END`;

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getClient().execute(query);
  return result.rows as T[];
}

function ts(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/** The database's current timestamp as text (naive-timestamp safe). */
export async function getDuplicateScanTimestamp(): Promise<string> {
  const [r] = await rows<{ t: string }>(sql`SELECT to_char(now(), 'YYYY-MM-DD HH24:MI:SS.US') AS t`);
  return r.t;
}

export interface WorkerScanIdentity {
  id: string;
  ssn: string | null;
  given: string | null;
  middle: string | null;
  family: string | null;
  birthDate: string | null;
}

/** One keyset page of worker identities for the scan (id order). */
export async function listWorkerIdentitiesForScan(afterId: string | null, limit: number): Promise<WorkerScanIdentity[]> {
  return rows<WorkerScanIdentity>(sql`
    SELECT w.id, w.ssn, c.given, c.middle, c.family, c.birth_date::text AS "birthDate"
    FROM workers w JOIN contacts c ON c.id = w.contact_id
    ${afterId ? sql`WHERE w.id > ${afterId}` : sql``}
    ORDER BY w.id
    LIMIT ${limit}`);
}

export interface DuplicatePairUpsert {
  workerId: string;
  otherWorkerId: string;
  level: DuplicateCandidateLevel;
  reasons: string[];
}

/**
 * Insert new pairs (status open, first_seen = last_seen = seenAt) or refresh
 * an existing pair's level, reasons and last_seen. Status is never changed
 * here: a closed pair stays closed.
 */
export async function upsertDuplicateCandidates(
  pairs: readonly DuplicatePairUpsert[],
  seenAt: string,
): Promise<{ inserted: number; updated: number }> {
  let inserted = 0;
  let updated = 0;
  // One statement per chunk: each pair binds 8 parameters and Postgres caps a
  // statement at 65,535, so a dense batch (e.g. ~130 mutually matching
  // workers) must not become one statement however large the identity page.
  for (let i = 0; i < pairs.length; i += UPSERT_CHUNK_PAIRS) {
    const r = await upsertChunk(pairs.slice(i, i + UPSERT_CHUNK_PAIRS), seenAt);
    inserted += r.inserted;
    updated += r.updated;
  }
  return { inserted, updated };
}

/** Pairs per INSERT statement (8 bound parameters each). */
const UPSERT_CHUNK_PAIRS = 1000;

async function upsertChunk(
  pairs: readonly DuplicatePairUpsert[],
  seenAt: string,
): Promise<{ inserted: number; updated: number }> {
  if (pairs.length === 0) return { inserted: 0, updated: 0 };
  const values = pairs.map((p) => sql`(
    LEAST(${p.workerId}::varchar, ${p.otherWorkerId}::varchar),
    GREATEST(${p.workerId}::varchar, ${p.otherWorkerId}::varchar),
    ${p.level}, ${JSON.stringify(p.reasons)}::jsonb, ${seenAt}::timestamp, ${seenAt}::timestamp)`);
  const result = await rows<{ inserted: boolean }>(sql`
    INSERT INTO worker_duplicate_candidates (worker_a_id, worker_b_id, level, reasons, first_seen, last_seen)
    VALUES ${sql.join(values, sql`, `)}
    ON CONFLICT (worker_a_id, worker_b_id) DO UPDATE
      SET level = excluded.level, reasons = excluded.reasons, last_seen = excluded.last_seen
    RETURNING (xmax = 0) AS inserted`);
  const inserted = result.filter((r) => r.inserted).length;
  return { inserted, updated: result.length - inserted };
}

/**
 * Housekeeping after a complete scan: close open pairs whose worker no
 * longer exists (deleted outside the merge) and open pairs that were
 * recorded as not duplicates by another path. Pairs that merely stopped
 * scoring stay open.
 */
export async function closeStaleDuplicateCandidates(): Promise<{ workerDeleted: number; notDuplicate: number }> {
  const deleted = await getClient().execute(sql`
    UPDATE worker_duplicate_candidates c SET status = 'worker_deleted', closed_at = now()
    WHERE c.status = 'open'
      AND (NOT EXISTS (SELECT 1 FROM workers w WHERE w.id = c.worker_a_id)
        OR NOT EXISTS (SELECT 1 FROM workers w WHERE w.id = c.worker_b_id))`);
  const decided = await getClient().execute(sql`
    UPDATE worker_duplicate_candidates c
    SET status = 'not_duplicate', closed_at = nd.decided_at, closed_by = nd.decided_by
    FROM worker_not_duplicate nd
    WHERE c.status = 'open' AND nd.worker_a_id = c.worker_a_id AND nd.worker_b_id = c.worker_b_id`);
  return { workerDeleted: Number(deleted.rowCount ?? 0), notDuplicate: Number(decided.rowCount ?? 0) };
}

/** Open pairs per level. */
export async function countOpenDuplicateCandidates(): Promise<Record<DuplicateCandidateLevel, number>> {
  const found = await rows<{ level: string; n: number }>(sql`
    SELECT level, count(*)::int AS n FROM worker_duplicate_candidates WHERE status = 'open' GROUP BY level`);
  const out = Object.fromEntries(DUPLICATE_CANDIDATE_LEVELS.map((l) => [l, 0])) as Record<DuplicateCandidateLevel, number>;
  for (const r of found) if (r.level in out) out[r.level as DuplicateCandidateLevel] = Number(r.n);
  return out;
}

/** Latest successful live run of the nightly scan. */
export async function getLatestDuplicateScan(): Promise<DuplicateScanSummary> {
  const [r] = await rows<{ started_at: unknown; completed_at: unknown; output: string | null }>(sql`
    SELECT to_json(started_at::timestamptz) #>> '{}' AS started_at, to_json(completed_at::timestamptz) #>> '{}' AS completed_at, output FROM job_runs
    WHERE plugin_kind = 'cron' AND plugin_id = ${WORKER_DUPLICATE_SCAN_JOB_ID}
      AND status = 'success' AND mode = 'live'
    ORDER BY started_at DESC LIMIT 1`);
  return {
    lastScanStartedAt: r ? ts(r.started_at) : null,
    lastScanCompletedAt: r?.completed_at ? ts(r.completed_at) : null,
    lastScanOutput: r?.output ?? null,
  };
}

interface PairSqlRow {
  id: string;
  level: DuplicateCandidateLevel;
  reasons: unknown;
  first_seen: unknown;
  last_seen: unknown;
  stale: boolean;
  a_id: string; a_exists: boolean; a_name: string | null; a_sirius: string | null; a_ssn4: string | null; a_dob: string | null;
  b_id: string; b_exists: boolean; b_name: string | null; b_sirius: string | null; b_ssn4: string | null; b_dob: string | null;
}

function side(prefix: "a" | "b"): SQL {
  const w = sql.raw(`w${prefix}`);
  const c = sql.raw(`c${prefix}`);
  return sql`${w}.id IS NOT NULL AS ${sql.raw(`${prefix}_exists`)},
    ${c}.display_name AS ${sql.raw(`${prefix}_name`)},
    ${w}.sirius_id AS ${sql.raw(`${prefix}_sirius`)},
    CASE WHEN length(regexp_replace(coalesce(${w}.ssn, ''), '[^0-9]', '', 'g')) >= 4
         THEN right(regexp_replace(${w}.ssn, '[^0-9]', '', 'g'), 4) END AS ${sql.raw(`${prefix}_ssn4`)},
    ${c}.birth_date::text AS ${sql.raw(`${prefix}_dob`)},
    c.${sql.raw(`worker_${prefix}_id`)} AS ${sql.raw(`${prefix}_id`)}`;
}

interface WorkerRecordCounts {
  hoursRows: number;
  firstHoursMonth: string | null;
  lastHoursMonth: string | null;
  benefitRows: number;
  lastBenefitMonth: string | null;
}

const EMPTY_COUNTS: WorkerRecordCounts = {
  hoursRows: 0,
  firstHoursMonth: null,
  lastHoursMonth: null,
  benefitRows: 0,
  lastBenefitMonth: null,
};

async function tableExists(table: string): Promise<boolean> {
  const [row] = await rows<{ present: boolean }>(sql`SELECT to_regclass(${`public.${table}`}) IS NOT NULL AS present`);
  return !!row?.present;
}

async function loadWorkerRecordCounts(workerIds: readonly string[]): Promise<Map<string, WorkerRecordCounts>> {
  const counts = new Map<string, WorkerRecordCounts>();
  const uniqueIds = [...new Set(workerIds)];
  if (uniqueIds.length === 0) return counts;

  const idList = sql.join(uniqueIds.map((id) => sql`${id}`), sql`, `);
  const ensure = (id: string): WorkerRecordCounts => {
    let entry = counts.get(id);
    if (!entry) {
      entry = { ...EMPTY_COUNTS };
      counts.set(id, entry);
    }
    return entry;
  };

  if (await tableExists("worker_hours")) {
    const hours = await rows<{ worker_id: string; n: number; first_month: string | null; last_month: string | null }>(sql`
      SELECT worker_id,
             count(*)::int AS n,
             min(lpad(year::text, 4, '0') || '-' || lpad(month::text, 2, '0')) AS first_month,
             max(lpad(year::text, 4, '0') || '-' || lpad(month::text, 2, '0')) AS last_month
      FROM worker_hours
      WHERE worker_id IN (${idList})
      GROUP BY worker_id`);
    for (const r of hours) {
      const entry = ensure(r.worker_id);
      entry.hoursRows = Number(r.n ?? 0);
      entry.firstHoursMonth = r.first_month ?? null;
      entry.lastHoursMonth = r.last_month ?? null;
    }
  }

  if (await tableExists("trust_wmb")) {
    const benefits = await rows<{ worker_id: string; n: number; last_month: string | null }>(sql`
      SELECT worker_id,
             count(*)::int AS n,
             max(lpad(year::text, 4, '0') || '-' || lpad(month::text, 2, '0')) AS last_month
      FROM ${sql.identifier("trust_wmb")}
      WHERE worker_id IN (${idList})
      GROUP BY worker_id`);
    for (const r of benefits) {
      const entry = ensure(r.worker_id);
      entry.benefitRows = Number(r.n ?? 0);
      entry.lastBenefitMonth = r.last_month ?? null;
    }
  }

  return counts;
}

function toPair(r: PairSqlRow, countsByWorker: ReadonlyMap<string, WorkerRecordCounts>): DuplicatePairRow {
  const worker = (p: "a" | "b"): DuplicatePairWorker => {
    const id = r[`${p}_id`];
    const exists = r[`${p}_exists`];
    const c = exists ? (countsByWorker.get(id) ?? EMPTY_COUNTS) : EMPTY_COUNTS;
    return {
      id,
      exists,
      name: r[`${p}_name`],
      siriusId: r[`${p}_sirius`],
      ssnLast4: r[`${p}_ssn4`],
      birthDate: r[`${p}_dob`],
      hoursRows: c.hoursRows,
      firstHoursMonth: c.firstHoursMonth,
      lastHoursMonth: c.lastHoursMonth,
      benefitRows: c.benefitRows,
      lastBenefitMonth: c.lastBenefitMonth,
    };
  };
  return {
    id: r.id,
    level: r.level,
    reasons: Array.isArray(r.reasons) ? (r.reasons as string[]) : [],
    firstSeen: ts(r.first_seen),
    lastSeen: ts(r.last_seen),
    noLongerMatches: !!r.stale,
    workerA: worker("a"),
    workerB: worker("b"),
  };
}

/**
 * Timestamps leave as timestamptz (naive columns hold the process/session
 * zone's wall clock) so the browser receives an unambiguous instant. "Stale"
 * compares naive to naive inside the database: the pair was not refreshed
 * by the latest successful live scan.
 */
function pairSelect(where: SQL): SQL {
  return sql`
    SELECT c.id, c.level, c.reasons, to_json(c.first_seen::timestamptz) #>> '{}' AS first_seen, to_json(c.last_seen::timestamptz) #>> '{}' AS last_seen,
      COALESCE(c.last_seen < (
        SELECT max(j.started_at) FROM job_runs j
        WHERE j.plugin_kind = 'cron' AND j.plugin_id = ${WORKER_DUPLICATE_SCAN_JOB_ID}
          AND j.status = 'success' AND j.mode = 'live'), false) AS stale,
      ${side("a")}, ${side("b")}
    FROM worker_duplicate_candidates c
    LEFT JOIN workers wa ON wa.id = c.worker_a_id LEFT JOIN contacts ca ON ca.id = wa.contact_id
    LEFT JOIN workers wb ON wb.id = c.worker_b_id LEFT JOIN contacts cb ON cb.id = wb.contact_id
    WHERE ${where}`;
}

/** Open pairs, strongest level first, then oldest first seen. */
export async function listOpenDuplicateCandidates(opts: {
  page: number;
  pageSize: number;
  level?: DuplicateCandidateLevel | null;
}): Promise<{ rows: DuplicatePairRow[]; total: number }> {
  const where = opts.level ? sql`c.status = 'open' AND c.level = ${opts.level}` : sql`c.status = 'open'`;
  const [count] = await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM worker_duplicate_candidates c WHERE ${where}`);
  const found = await rows<PairSqlRow>(sql`
    ${pairSelect(where)}
    ORDER BY ${LEVEL_RANK}, c.first_seen, c.id
    LIMIT ${opts.pageSize} OFFSET ${(opts.page - 1) * opts.pageSize}`);
  const workerIds: string[] = [];
  for (const r of found) {
    if (r.a_exists) workerIds.push(r.a_id);
    if (r.b_exists) workerIds.push(r.b_id);
  }
  const countsByWorker = await loadWorkerRecordCounts(workerIds);
  return { rows: found.map((r) => toPair(r, countsByWorker)), total: Number(count?.n ?? 0) };
}

export interface DuplicateCandidateRecord {
  id: string;
  workerAId: string;
  workerBId: string;
  status: string;
}

export async function getDuplicateCandidate(id: string): Promise<DuplicateCandidateRecord | null> {
  const [r] = await rows<{ id: string; worker_a_id: string; worker_b_id: string; status: string }>(sql`
    SELECT id, worker_a_id, worker_b_id, status FROM worker_duplicate_candidates WHERE id = ${id}`);
  return r ? { id: r.id, workerAId: r.worker_a_id, workerBId: r.worker_b_id, status: r.status } : null;
}

/**
 * Record "not a duplicate": the pair goes into worker_not_duplicate (so the
 * match library skips it from now on) and the candidate row closes. Both in
 * one transaction. Refuses a pair that is no longer open or whose worker is
 * gone (worker_not_duplicate requires both workers).
 */
export async function markDuplicateCandidateNotDuplicate(
  id: string,
  userId: string | null,
  note: string | null,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  return runInTransaction(async () => {
    const client = getClient();
    // Workers first, then the pair row: the merge holds the worker locks and
    // then closes pairs, so taking the pair row first could deadlock with it.
    const [pair] = await rows<{ worker_a_id: string; worker_b_id: string }>(sql`
      SELECT worker_a_id, worker_b_id FROM worker_duplicate_candidates WHERE id = ${id}`);
    if (!pair) return { ok: false, status: 404, message: "That pair was not found." };
    const present = await rows<{ id: string }>(sql`
      SELECT id FROM workers WHERE id IN (${pair.worker_a_id}, ${pair.worker_b_id}) ORDER BY id FOR SHARE`);
    const [c] = await rows<{ worker_a_id: string; worker_b_id: string; status: string }>(sql`
      SELECT worker_a_id, worker_b_id, status FROM worker_duplicate_candidates WHERE id = ${id} FOR UPDATE`);
    if (!c) return { ok: false, status: 404, message: "That pair was not found." };
    if (c.status !== "open") return { ok: false, status: 409, message: "That pair is already closed." };
    if (present.length !== 2) {
      return { ok: false, status: 409, message: "One of these workers no longer exists, so the pair cannot be recorded. Refresh the list." };
    }
    await client.execute(sql`
      INSERT INTO worker_not_duplicate (worker_a_id, worker_b_id, decided_by, note)
      VALUES (${c.worker_a_id}, ${c.worker_b_id}, ${userId}, ${note})
      ON CONFLICT (worker_a_id, worker_b_id) DO NOTHING`);
    await client.execute(sql`
      UPDATE worker_duplicate_candidates
      SET status = 'not_duplicate', closed_at = now(), closed_by = ${userId}
      WHERE id = ${id}`);
    return { ok: true };
  });
}

/**
 * The worker merge removed `removedWorkerId` into `keptWorkerId`: close every
 * open pair naming the removed worker. Called inside the merge transaction.
 */
export async function closeDuplicateCandidatesForMergedWorker(
  removedWorkerId: string,
  keptWorkerId: string,
  actorUserId: string | null,
): Promise<number> {
  const result = await getClient().execute(sql`
    UPDATE worker_duplicate_candidates
    SET status = 'merged', closed_at = now(), closed_by = ${actorUserId}, merged_into_worker_id = ${keptWorkerId}
    WHERE status = 'open' AND (worker_a_id = ${removedWorkerId} OR worker_b_id = ${removedWorkerId})`);
  return Number(result.rowCount ?? 0);
}

/** A worker was deleted: close every open pair naming it. */
export async function closeDuplicateCandidatesForDeletedWorker(workerId: string, actorUserId: string | null): Promise<number> {
  const result = await getClient().execute(sql`
    UPDATE worker_duplicate_candidates
    SET status = 'worker_deleted', closed_at = now(), closed_by = ${actorUserId}
    WHERE status = 'open' AND (worker_a_id = ${workerId} OR worker_b_id = ${workerId})`);
  return Number(result.rowCount ?? 0);
}
