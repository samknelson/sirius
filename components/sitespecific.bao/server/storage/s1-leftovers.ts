/**
 * "Empty leftover from S1" — S2 workers whose S1 node was deleted and that
 * hold nothing of their own (Possible Duplicate Workers report, Part H).
 *
 * A worker qualifies when an S1 identity mapping (`s1_staging.id_map`, entity
 * `worker`, not a stub) points at it and the S1 node is gone: either the sync
 * stamped `s1_deleted_at`, or the node is absent from the staged S1 worker
 * records (the contacts/workers loader sweeps deletions report-only, so it
 * never stamps). The staged-records test only runs when at least one S1
 * worker record is staged, so an empty staging area never makes every
 * mapping look deleted. The listing then excludes workers with any hours,
 * benefit elections or ledger accounts.
 *
 * Deleting re-checks everything attached to the worker with the merge
 * engine's reference catalog inside the delete transaction, and refuses when
 * anything is found. Databases without the S1 staging schema have no
 * leftovers (the section reports itself unavailable).
 */
import { sql, type SQL } from "drizzle-orm";
import type { S1LeftoverWorker } from "../../../worker.duplicates/shared/worker-duplicates";
import { storage } from "../../../../server/storage";
import { getClient, runInTransaction } from "../../../../server/storage/transaction-context";
import { closeDuplicateCandidatesForDeletedWorker } from "../../../worker.duplicates/server/storage/workers/duplicate-candidates";
import { findWorkerAttachedReferences, WORKER_REFERENCE_LOCK_TIMEOUT_CODE, type WorkerAttachedReference } from "../../../worker.merge/server/storage/merge";

const S1_WORKER_BUNDLE = "sirius_worker";
const LIST_LIMIT = 500;

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getClient().execute(query);
  return result.rows as T[];
}

async function relationExists(name: string): Promise<boolean> {
  const [r] = await rows<{ ok: boolean }>(sql`SELECT to_regclass(${name}) IS NOT NULL AS ok`);
  return !!r?.ok;
}

export async function s1LeftoversAvailable(): Promise<boolean> {
  return relationExists("s1_staging.id_map");
}

/** SQL condition on id_map row `m`: its S1 node is deleted. */
async function deletedInS1Condition(): Promise<SQL> {
  if (!(await relationExists("s1_staging.records"))) return sql`m.s1_deleted_at IS NOT NULL`;
  const [staged] = await rows<{ ok: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM s1_staging.records WHERE bundle = ${S1_WORKER_BUNDLE}) AS ok`);
  if (!staged?.ok) return sql`m.s1_deleted_at IS NOT NULL`;
  return sql`(m.s1_deleted_at IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM s1_staging.records r WHERE r.bundle = ${S1_WORKER_BUNDLE} AND r.nid = m.s1_id))`;
}

/** SQL condition on worker `w`/contact `c`: no hours, elections or ledger accounts. */
async function emptyCondition(): Promise<SQL> {
  const parts: SQL[] = [];
  if (await relationExists("public.worker_hours")) {
    parts.push(sql`NOT EXISTS (SELECT 1 FROM worker_hours h WHERE h.worker_id = w.id)`);
  }
  if (await relationExists("public.worker_trust_elections")) {
    parts.push(sql`NOT EXISTS (SELECT 1 FROM worker_trust_elections e WHERE e.worker_id = w.id)`);
  }
  if (await relationExists("public.ledger_ea")) {
    parts.push(sql`NOT EXISTS (SELECT 1 FROM ledger_ea ea WHERE ea.entity_id IN (w.id, w.contact_id))`);
  }
  return parts.length ? sql.join(parts, sql` AND `) : sql`TRUE`;
}

/** The S1 mappings of a worker whose S1 node is deleted (empty = not a leftover). */
async function deletedMappings(workerId: string | null): Promise<Array<{ worker_id: string; s1_id: string; s1_deleted_at: unknown }>> {
  return rows(sql`
    SELECT m.s2_id AS worker_id, m.s1_id::text AS s1_id, m.s1_deleted_at
    FROM s1_staging.id_map m
    WHERE m.entity = 'worker' AND m.stub = false AND ${await deletedInS1Condition()}
      ${workerId ? sql`AND m.s2_id = ${workerId}` : sql``}`);
}

export async function listS1Leftovers(): Promise<{ available: boolean; rows: S1LeftoverWorker[] }> {
  if (!(await s1LeftoversAvailable())) return { available: false, rows: [] };
  const found = await rows<{
    id: string; name: string | null; sirius_id: string | null; birth_date: string | null;
    s1_ids: string[]; s1_deleted_at: unknown;
  }>(sql`
    WITH gone AS (
      SELECT m.s2_id, array_agg(m.s1_id::text ORDER BY m.s1_id) AS s1_ids, to_json(min(m.s1_deleted_at)) #>> '{}' AS s1_deleted_at
      FROM s1_staging.id_map m
      WHERE m.entity = 'worker' AND m.stub = false AND ${await deletedInS1Condition()}
      GROUP BY m.s2_id
    )
    SELECT w.id, c.display_name AS name, w.sirius_id, c.birth_date::text AS birth_date,
           g.s1_ids, g.s1_deleted_at
    FROM gone g
    JOIN workers w ON w.id = g.s2_id
    JOIN contacts c ON c.id = w.contact_id
    WHERE ${await emptyCondition()}
      -- A worker also mapped to a live S1 node is not a leftover.
      AND NOT EXISTS (
        SELECT 1 FROM s1_staging.id_map live
        WHERE live.entity = 'worker' AND live.stub = false AND live.s2_id = w.id
          AND live.s1_id <> ALL (g.s1_ids::bigint[]))
    ORDER BY c.family NULLS LAST, c.given NULLS LAST, w.id
    LIMIT ${LIST_LIMIT}`);
  return {
    available: true,
    rows: found.map((r) => ({
      workerId: r.id,
      name: r.name,
      siriusId: r.sirius_id,
      birthDate: r.birth_date,
      s1Ids: r.s1_ids,
      s1DeletedAt: r.s1_deleted_at ? (r.s1_deleted_at instanceof Date ? r.s1_deleted_at.toISOString() : String(r.s1_deleted_at)) : null,
    })),
  };
}

export class S1LeftoverDeleteError extends Error {
  constructor(message: string, readonly status: number, readonly references: WorkerAttachedReference[] = []) {
    super(message);
  }
}

/**
 * Delete one S1 leftover. Inside one transaction: lock the worker and its
 * contact, confirm it is still a leftover, confirm the reference catalog
 * finds nothing attached, delete the worker (and its contact) through
 * storage, remove the S1 mappings that pointed at them, and close any open
 * possible-duplicate pairs naming it.
 */
export async function deleteS1Leftover(workerId: string, actorUserId: string | null): Promise<void> {
  if (!(await s1LeftoversAvailable())) {
    throw new S1LeftoverDeleteError("This database has no S1 identity map, so there are no S1 leftovers.", 404);
  }
  try {
    await deleteInTransaction(workerId, actorUserId);
  } catch (error) {
    const code = (error as any)?.code ?? (error as any)?.cause?.code;
    if (code === WORKER_REFERENCE_LOCK_TIMEOUT_CODE) {
      throw new S1LeftoverDeleteError("Other changes to worker records are in progress. Nothing was deleted; try again in a moment.", 409);
    }
    throw error;
  }
}

async function deleteInTransaction(workerId: string, actorUserId: string | null): Promise<void> {
  await runInTransaction(async () => {
    // lock: freezes FK-less reference tables, then row-locks worker+contact,
    // so nothing can attach between this check and the delete's commit.
    const attached = await findWorkerAttachedReferences(workerId, { lock: true });
    if (!attached.found) throw new S1LeftoverDeleteError("That worker no longer exists. Refresh the list.", 404);
    const mappings = await deletedMappings(workerId);
    if (mappings.length === 0) {
      throw new S1LeftoverDeleteError("That worker is not mapped to a deleted S1 record, so it is not an S1 leftover.", 409);
    }
    const [live] = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM s1_staging.id_map m
      WHERE m.entity = 'worker' AND m.stub = false AND m.s2_id = ${workerId}
        AND m.s1_id::text <> ALL (${`{${mappings.map((m) => m.s1_id).join(",")}}`}::text[])`);
    if (Number(live?.n ?? 0) > 0) {
      throw new S1LeftoverDeleteError("That worker is also mapped to an S1 record that still exists, so it is not an S1 leftover.", 409);
    }
    if (attached.references.length) {
      const what = attached.references.map((r) => `${r.label} (${r.count})`).join(", ");
      throw new S1LeftoverDeleteError(`Not deleted: records are still attached to this worker: ${what}.`, 409, attached.references);
    }
    const deleted = await storage.workers.deleteWorker(workerId);
    if (!deleted) throw new S1LeftoverDeleteError("That worker no longer exists. Refresh the list.", 404);
    // Mappings to rows that no longer exist would only confuse later loads.
    await getClient().execute(sql`DELETE FROM s1_staging.id_map WHERE entity = 'worker' AND s2_id = ${workerId}`);
    if (attached.contactId) {
      await getClient().execute(sql`
        DELETE FROM s1_staging.id_map
        WHERE entity = 'contact' AND s2_id = ${attached.contactId}
          AND NOT EXISTS (SELECT 1 FROM contacts WHERE id = ${attached.contactId})`);
    }
    await closeDuplicateCandidatesForDeletedWorker(workerId, actorUserId);
  });
}
