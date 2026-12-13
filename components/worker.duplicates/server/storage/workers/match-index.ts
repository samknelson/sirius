import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import {
  contactNames,
  contacts,
  workerIds,
  workerMatchIndexState,
  workerNameTokens,
  workerSsnKeys,
  workers,
} from "@shared/schema";
import {
  WORKER_MATCH_CONFIG,
  identityIndexTokens,
  indexableNameTokens,
  normalizeIdentity,
  ssnBlockingKeys,
  type NameInput,
} from "../../services/worker-match";
import {
  SYSTEM_WORKER_ID_TYPES,
  systemWorkerIdTypeById,
  type AltSsnKind,
  type SystemWorkerIdData,
} from "@shared/worker-identity";
import { getClient, runInTransaction } from "../../../../../server/storage/transaction-context";

/**
 * Maintenance of the duplicate-worker candidate side tables
 * (`worker_ssn_keys`, `worker_name_tokens`, `worker_match_index_state`).
 *
 * The rule: every storage write that changes a worker's SSN, its contact's
 * given/middle/family name, its contact's alias names (contact_names), or
 * which contact a worker points at, calls one
 * of the two refresh functions below INSIDE the same transaction as the
 * source write, so the change and its index rows commit or roll back
 * together. (Date of birth is not indexed here: the DOB candidate block
 * reads contacts.birth_date through its own index.) No database triggers.
 *
 * Concurrency: a refresh first takes the identity locks
 * (lockWorkerMatchIdentity: contacts FOR SHARE, then workers FOR UPDATE)
 * and only then reads the identity. An edit's refresh therefore
 * waits for any in-flight refresh of the same worker (e.g. the backfill) to
 * commit, and then reads the edit's own uncommitted change — so an older
 * snapshot can never be written over a newer one.
 *
 * The `worker_match_index_sync` cron indexes every worker whose state row is
 * missing or stamped with an older WORKER_MATCH_CONFIG.indexVersion: the
 * one-time backfill of existing workers (batched, resumable) and a full
 * re-index after a version bump. It does NOT detect identity edits made
 * outside storage (raw SQL) to an already-indexed worker; such a script must
 * call refreshWorkerMatchIndex itself, or bump the index version.
 *
 * Rows are derived data: they are deliberately not storage-logged and carry
 * no record history.
 */

/**
 * The one lock protocol for identity writes, always contact → worker:
 * the workers' contacts FOR SHARE (plus any contact a caller is about to
 * attach), then the workers FOR UPDATE, each in id order.
 *
 * A contact name edit's UPDATE holds a lock FOR SHARE conflicts with, so a
 * refresh for a worker being attached to (or indexed from) that contact
 * waits for the edit to commit and then reads the new name — and the edit,
 * if it comes second, waits for the attachment to commit and then sees the
 * new worker in its contact → workers lookup. Paths that UPDATE a worker's
 * SSN or contact must call this BEFORE their update so they take the
 * contact lock first too (otherwise worker → contact order could deadlock
 * with a name edit). Must run inside a transaction.
 */
export async function lockWorkerMatchIdentity(
  workerIds: readonly string[],
  extraContactIds: readonly (string | null | undefined)[] = [],
): Promise<void> {
  const ids = Array.from(new Set(workerIds.filter(Boolean))).sort();
  if (ids.length === 0) return;
  const client = getClient();
  const idList = sql.join(ids.map((id) => sql`${id}`), sql`, `);
  const linked = await client.execute(sql`SELECT DISTINCT contact_id FROM workers WHERE id IN (${idList})`);
  const contactIds = Array.from(new Set([
    ...(linked.rows as Array<{ contact_id: string }>).map((r) => r.contact_id),
    ...extraContactIds.filter((c): c is string => !!c),
  ])).sort();
  if (contactIds.length) {
    await client.execute(sql`
      SELECT id FROM contacts
      WHERE id IN (${sql.join(contactIds.map((id) => sql`${id}`), sql`, `)})
      ORDER BY id FOR SHARE
    `);
  }
  await client.execute(sql`SELECT id FROM workers WHERE id IN (${idList}) ORDER BY id FOR UPDATE`);
}

/** What the match library needs beyond the legal identity of a worker. */
export interface WorkerMatchExtras {
  aliases: NameInput[];
  altSsns: Array<{ kind: AltSsnKind; value: string; source?: string | null }>;
}

const SYSTEM_ID_TYPE_IDS = SYSTEM_WORKER_ID_TYPES.map((t) => t.id);

/**
 * Alias names (every contact_names row: aliases and preferred names — the
 * legal name is on the contact) and system id values of the given workers.
 * Workers with neither are absent from the map.
 */
export async function loadWorkerMatchExtras(workerIdList: readonly string[]): Promise<Map<string, WorkerMatchExtras>> {
  const ids = Array.from(new Set(workerIdList.filter(Boolean)));
  const out = new Map<string, WorkerMatchExtras>();
  if (ids.length === 0) return out;
  const client = getClient();
  const entry = (id: string) => {
    let e = out.get(id);
    if (!e) { e = { aliases: [], altSsns: [] }; out.set(id, e); }
    return e;
  };
  const names = await client
    .select({ workerId: workers.id, given: contactNames.given, middle: contactNames.middle, family: contactNames.family })
    .from(workers)
    .innerJoin(contactNames, eq(contactNames.contactId, workers.contactId))
    .where(inArray(workers.id, ids));
  for (const n of names) entry(n.workerId).aliases.push({ given: n.given, middle: n.middle, family: n.family });
  const alts = await client
    .select({ workerId: workerIds.workerId, typeId: workerIds.typeId, value: workerIds.value, data: workerIds.data })
    .from(workerIds)
    .where(and(inArray(workerIds.workerId, ids), inArray(workerIds.typeId, SYSTEM_ID_TYPE_IDS)));
  for (const a of alts) {
    const type = systemWorkerIdTypeById(a.typeId);
    const data = (a.data && typeof a.data === "object" ? a.data : null) as SystemWorkerIdData | null;
    if (type) entry(a.workerId).altSsns.push({ kind: type.kind, value: a.value, source: data?.source ?? null });
  }
  return out;
}

/** Rewrite the side-table rows of the given workers from their current data. */
export async function refreshWorkerMatchIndex(workerIds: readonly string[]): Promise<void> {
  const ids = Array.from(new Set(workerIds.filter(Boolean)));
  if (ids.length === 0) return;
  await runInTransaction(async () => {
    const client = getClient();
    // Serialize per worker BEFORE reading the identity (see header).
    await lockWorkerMatchIdentity(ids);
    const rows = await client
      .select({
        id: workers.id,
        ssn: workers.ssn,
        given: contacts.given,
        middle: contacts.middle,
        family: contacts.family,
      })
      .from(workers)
      .innerJoin(contacts, eq(workers.contactId, contacts.id))
      .where(inArray(workers.id, ids));

    await client.delete(workerSsnKeys).where(inArray(workerSsnKeys.workerId, ids));
    await client.delete(workerNameTokens).where(inArray(workerNameTokens.workerId, ids));
    if (rows.length === 0) return;
    const extras = await loadWorkerMatchExtras(rows.map((r) => r.id));

    const keyRows: Array<{ workerId: string; key: string }> = [];
    const tokenRows: Array<{ workerId: string; token: string }> = [];
    for (const row of rows) {
      const identity = normalizeIdentity({ ...row, aliases: extras.get(row.id)?.aliases });
      for (const key of ssnBlockingKeys(identity.ssn)) keyRows.push({ workerId: row.id, key });
      for (const token of indexableNameTokens(identityIndexTokens(identity))) tokenRows.push({ workerId: row.id, token });
    }
    // Rows were just deleted under the worker lock, so conflicts cannot
    // occur; DO NOTHING only guards against an aborted caller transaction.
    if (keyRows.length) await client.insert(workerSsnKeys).values(keyRows).onConflictDoNothing();
    if (tokenRows.length) await client.insert(workerNameTokens).values(tokenRows).onConflictDoNothing();
    await client
      .insert(workerMatchIndexState)
      .values(rows.map((r) => ({ workerId: r.id, version: WORKER_MATCH_CONFIG.indexVersion })))
      .onConflictDoUpdate({
        target: workerMatchIndexState.workerId,
        set: { version: sql`excluded.version` },
      });
  });
}

/**
 * Refresh every worker that points at one of these contacts (a contact name
 * edit). Call after the contact UPDATE in the same transaction: that UPDATE's
 * row lock is what makes a concurrent worker attachment wait (see
 * lockWorkerMatchIdentity).
 */
export async function refreshWorkerMatchIndexForContacts(contactIds: readonly string[]): Promise<void> {
  const ids = Array.from(new Set(contactIds.filter(Boolean)));
  if (ids.length === 0) return;
  const rows = await getClient()
    .select({ id: workers.id })
    .from(workers)
    .where(inArray(workers.contactId, ids));
  await refreshWorkerMatchIndex(rows.map((r) => r.id));
}

/** Workers never indexed, or indexed by an older normalization version. */
export async function findWorkerIdsNeedingMatchIndex(limit: number): Promise<string[]> {
  const rows = await getClient()
    .select({ id: workers.id })
    .from(workers)
    .leftJoin(workerMatchIndexState, eq(workerMatchIndexState.workerId, workers.id))
    .where(
      or(
        isNull(workerMatchIndexState.workerId),
        lt(workerMatchIndexState.version, WORKER_MATCH_CONFIG.indexVersion),
      ),
    )
    .orderBy(asc(workers.id))
    .limit(limit);
  return rows.map((r) => r.id);
}

export async function countWorkersNeedingMatchIndex(): Promise<number> {
  const [row] = await getClient()
    .select({ n: sql<number>`count(*)::int` })
    .from(workers)
    .leftJoin(workerMatchIndexState, eq(workerMatchIndexState.workerId, workers.id))
    .where(
      or(
        isNull(workerMatchIndexState.workerId),
        lt(workerMatchIndexState.version, WORKER_MATCH_CONFIG.indexVersion),
      ),
    );
  return row?.n ?? 0;
}

let commonTokenCache: { tokens: Set<string>; expiresAt: number } | null = null;

/**
 * The most frequent stored name tokens ("maria", "garcia", …). They match
 * too many workers to be a useful block on their own, so the candidate query
 * skips them (a same-DOB candidate is still found through the DOB block).
 * Cached in memory; staleness only shifts which very common tokens are skipped.
 */
export async function getCommonNameTokens(): Promise<Set<string>> {
  const now = Date.now();
  if (commonTokenCache && commonTokenCache.expiresAt > now) return commonTokenCache.tokens;
  const rows = await getClient()
    .select({ token: workerNameTokens.token })
    .from(workerNameTokens)
    .groupBy(workerNameTokens.token)
    .having(sql`count(*) >= ${WORKER_MATCH_CONFIG.commonTokenMinWorkers}`)
    .orderBy(sql`count(*) DESC`, asc(workerNameTokens.token))
    .limit(WORKER_MATCH_CONFIG.commonTokenCount);
  const tokens = new Set(rows.map((r) => r.token));
  commonTokenCache = { tokens, expiresAt: now + WORKER_MATCH_CONFIG.commonTokenCacheMs };
  return tokens;
}

/** Test seam: forget the cached common-token list. */
export function resetCommonNameTokenCache(): void {
  commonTokenCache = null;
}

