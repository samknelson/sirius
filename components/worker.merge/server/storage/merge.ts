import { resolve, digest, stagedTable, type Proposal } from './decisions';
import { cents, money } from './reconciliation';
import type { MergePlan } from '../../shared/draft';
/**
 * Worker merge engine (preview + run).
 *
 * One inventory routine feeds both the preview the wizard shows and the run
 * that applies it, so what staff approve is exactly what executes. The run:
 *   - holds transaction-scoped advisory locks on both worker ids and row locks
 *     on both contacts and workers (contact before worker, matching deletes);
 *   - recomputes the inventory and refuses when the per-table counts
 *     (fingerprint) changed or anything blocks;
 *   - clears the duplicate's unique identifiers, applies the collision rules,
 *     repoints every reference, updates the S1 id crosswalk, then deletes the
 *     duplicate worker and (only if nothing else uses it) its contact;
 *   - suppresses automatic charges. Only the approved staff plan can post
 *     a correction; the ledger guard checks writes, balances and row counts
 *     before and after, rolling everything back on any difference;
 *   - writes one audit entry (worker / merge) and one note on the kept worker.
 *
 * Raw SQL is deliberate: repointing must not fire per-row storage events
 * (charges, notifications) for data that is only changing owner.
 */
import { createHash } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { getClient, onAfterCommit, runInTransaction } from "../../../../server/storage/transaction-context";
import { withChargePluginsSuppressed, getRequestContext } from "../../../../server/middleware/request-context";
import { eventBus, EventType } from "../../../../server/services/event-bus";
import {
  isSystemWorkerIdType,
  systemWorkerIdTypeById,
  type AltSsnKind,
} from "../../../../shared/worker-identity";
import {
  FK_RULES,
  POLYMORPHIC_REFERENCES,
  fkKey,
  type CollisionPolicy,
  type PolymorphicReference,
  type ReferenceRule,
  type ReferenceTarget,
} from "./catalog";
import {
  buildBlockedFkDetail,
  buildBlockedPolyDetail,
  buildCollisionBlockerDetail,
  buildElectionConflictDetail,
  buildReadOnlyCollisionDetail,
  buildSelfCobraDetail,
  buildSelfRelationDetail,
  lookupElectionEmployerNames,
  type BlockerWorkerInfo,
} from "./blocker-details";
import type {
  WorkerMergeBalance,
  WorkerMergeCompare,
  WorkerMergeDroppedRow,
  WorkerMergeLedgerCheck,
  WorkerMergeMessage,
  WorkerMergeMove,
  WorkerMergePreview,
  WorkerMergeResult,
  WorkerMergeSource,
  WorkerMergeWorkerSummary,
} from "../../shared/worker-merge";

export class WorkerMergeError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

export interface RunWorkerMergeOptions {
  actorUserId: string | null;
  note: string;
  source: WorkerMergeSource;
  proposal?: Proposal;
  s1LogNid?: number | string | null;
  /** Fingerprint the person approved; the run refuses when it changed. */
  expectedFingerprint?: string;
  /** Test seam: runs inside the merge transaction after repointing. */
  hooks?: { afterRepoint?: () => Promise<void> };
}

// ---------------------------------------------------------------------------
// SQL helpers
// ---------------------------------------------------------------------------

export function ident(name: string): SQL {
  return sql.raw(`"${name.replace(/"/g, '""')}"`);
}

export async function rows<T = any>(query: SQL): Promise<T[]> {
  const result: any = await getClient().execute(query);
  return (result.rows ?? result) as T[];
}

export function list(values: string[]): SQL {
  return sql.join(values.map((v) => sql`${v}`), sql`, `);
}

/** Order-independent digest of every matched row's full content. */
const ROW_DIGEST = sql.raw(`md5(coalesce(string_agg(to_jsonb(t.*)::text, '|' ORDER BY to_jsonb(t.*)::text), ''))`);

/** Replace every string equal to a key of `map`, at any depth. */
export function replaceIdsDeep(value: unknown, map: Map<string, string>): unknown {
  if (typeof value === "string") return map.get(value) ?? value;
  if (Array.isArray(value)) return value.map((v) => replaceIdsDeep(v, map));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, replaceIdsDeep(v, map)]));
  }
  return value;
}

export class SchemaInfo {
  private columns = new Map<string, Set<string> | null>();
  async columnsOf(table: string): Promise<Set<string> | null> {
    if (!this.columns.has(table)) {
      const found = await rows<{ column_name: string }>(sql`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = ${table}`);
      this.columns.set(table, found.length ? new Set(found.map((r) => r.column_name)) : null);
    }
    return this.columns.get(table)!;
  }
  async has(table: string, column?: string): Promise<boolean> {
    const cols = await this.columnsOf(table);
    return !!cols && (!column || cols.has(column));
  }
}

async function schemaExists(schema: string, table: string): Promise<boolean> {
  const [row] = await rows<{ ok: boolean }>(sql`SELECT to_regclass(${`${schema}.${table}`}) IS NOT NULL AS ok`);
  return !!row?.ok;
}

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

export interface WorkerRow {
  id: string;
  contact_id: string;
  sirius_id: string | null;
  ssn: string | null;
  display_name: string | null;
  given: string | null;
  family: string | null;
  email: string | null;
  birth_date: string | null;
}

interface FkRef {
  table: string;
  column: string;
  target: ReferenceTarget;
  rule: ReferenceRule;
  keepCount: number;
  removeCount: number;
}

export interface Collision {
  identical?:boolean;
  ref: FkRef;
  ctid: string;
  removedRow: Record<string, any>;
  keptRow: Record<string, any>;
  index: string;
}

interface PolyCount {
  ref: PolymorphicReference;
  target: ReferenceTarget;
  keepCount: number;
  removeCount: number;
}

interface LoginRef {
  userId: string;
  email: string | null;
  isActive: boolean;
  via: "identity" | "migration" | "email";
}

interface PlannedDrop {
  table: string;
  ctid: string;
  reason: string;
  row: Record<string, any>;
}

interface PlannedIdentityReview {
  scenario: string;
  workerId: string;
  reason: string;
  typeId: string;
  typeName: string;
  typeKind: AltSsnKind;
  keptRowId: string | null;
  droppedRowId: string | null;
  droppedValue: string;
}

export interface Inventory {
  collisions:Collision[];
  /** Row-content digests: any edit between preview and run changes the fingerprint. */
  digests: Record<string, string>;
  /** Wizards whose saved data names the duplicate (rewritten to the kept ids). */
  wizardIds: string[];
  /** Scan results (any worker) whose people list names the duplicate. */
  scanEvidenceRows: number;
  keep: WorkerRow;
  remove: WorkerRow;
  sharedContact: boolean;
  fks: FkRef[];
  polys: PolyCount[];
  keepLogins: LoginRef[];
  removeLogins: LoginRef[];
  drops: PlannedDrop[];
  identityReviews: PlannedIdentityReview[];
  blocks: WorkerMergeMessage[];
  warnings: WorkerMergeMessage[];
  notices: WorkerMergeMessage[];
  manual: WorkerMergeMessage[];
  counts: Record<string, number>;
  employerIds: string[];
  noteTypeId: string | null;
  hoursRows: { keep: number; remove: number };
}

function ssnLast4(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length >= 4) return digits.slice(-4);
  const raw = String(value ?? "").trim();
  return raw.length >= 4 ? raw.slice(-4) : raw || "????";
}

function identityReviewScenarioFor(kind: AltSsnKind): string {
  if (kind === "alt_tax_id") return "C";
  if (kind === "previous") return "B";
  return "A";
}

function clientDroppedRow(d: PlannedDrop): WorkerMergeDroppedRow {
  if (d.table === 'worker_aat') return { table:d.table, reason:d.reason,row:{id:d.row.id} };
  if (d.table === "worker_ids" && isSystemWorkerIdType(d.row.type_id)) {
    return {
      table: d.table,
      reason: d.reason,
      row: { ...d.row, value: `ending ${ssnLast4(d.row.value)}` },
    };
  }
  return { table: d.table, reason: d.reason, row: d.row };
}

export function displayName(w: WorkerRow): string {
  const name = w.display_name || [w.given, w.family].filter(Boolean).join(" ");
  return name || `Worker ${w.id.slice(0, 8)}`;
}

export async function loadWorker(id: string, lock: boolean): Promise<WorkerRow | null> {
  const [row] = await rows<WorkerRow>(sql`
    SELECT w.id, w.contact_id, w.sirius_id, w.ssn, c.display_name, c.given, c.family, c.email,
           c.birth_date::text AS birth_date
    FROM workers w JOIN contacts c ON c.id = w.contact_id
    WHERE w.id = ${id}
    ${lock ? sql`FOR UPDATE OF w, c` : sql``}`);
  return row ?? null;
}

/** Runtime FK inventory for workers(id) and contacts(id). */
async function loadForeignKeys(): Promise<Array<{ table: string; column: string; target: ReferenceTarget; columns: number }>> {
  const found = await rows<{ tbl: string; col: string; target: string; n: number }>(sql`
    SELECT c.conrelid::regclass::text AS tbl, a.attname AS col,
           c.confrelid::regclass::text AS target, array_length(c.conkey, 1) AS n
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.confrelid IN (to_regclass('public.workers'), to_regclass('public.contacts'))
    ORDER BY 1, 2`);
  return found.map((r) => ({
    table: r.tbl,
    column: r.col,
    target: r.target === "workers" ? "worker" : "contact",
    columns: Number(r.n),
  }));
}

interface UniqueIndex {
  name: string;
  columns: string[];
  hasExpression: boolean;
  predicate: string | null;
}

async function uniqueIndexes(table: string): Promise<UniqueIndex[]> {
  const found = await rows<{ name: string; cols: string[] | string; hasexpr: boolean; pred: string | null }>(sql`
    SELECT i.indexrelid::regclass::text AS name,
           ARRAY(SELECT a.attname::text FROM unnest(i.indkey) k
                 JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k) AS cols,
           i.indexprs IS NOT NULL AS hasexpr,
           pg_get_expr(i.indpred, i.indrelid) AS pred
    FROM pg_index i
    WHERE i.indrelid = to_regclass(${`public.${table}`}) AND i.indisunique AND NOT i.indisprimary`);
  return found.map((r) => ({
    name: r.name,
    columns: Array.isArray(r.cols) ? r.cols : String(r.cols).replace(/[{}]/g, "").split(",").filter(Boolean),
    hasExpression: !!r.hasexpr,
    predicate: r.pred,
  }));
}

async function findCollisions(ref: FkRef, keepValue: string, removeValue: string): Promise<Collision[]> {
  const indexes = (await uniqueIndexes(ref.table)).filter((idx) => idx.columns.includes(ref.column));
  const out: Collision[] = [];
  for (const idx of indexes) {
    const pred = idx.predicate ? sql.raw(`(${idx.predicate})`) : sql`true`;
    const others = idx.columns.filter((c) => c !== ref.column);
    // An expression index cannot be compared column-by-column; treat any
    // pair as colliding so a person decides (conservative block).
    const join = idx.hasExpression || others.length === 0
      ? sql`true`
      : sql.join(others.map((c) => sql`r.${ident(c)} = k.${ident(c)}`), sql` AND `);
    const found = await rows<{ rctid: string; rrow: any; krow: any }>(sql`
      WITH r AS (SELECT t.ctid AS __ctid, to_jsonb(t.*) AS __row, t.* FROM ${ident(ref.table)} t
                 WHERE t.${ident(ref.column)} = ${removeValue} AND ${pred}),
           k AS (SELECT t.ctid AS __ctid, to_jsonb(t.*) AS __row, t.* FROM ${ident(ref.table)} t
                 WHERE t.${ident(ref.column)} = ${keepValue} AND ${pred})
      SELECT r.__ctid::text AS rctid, r.__row AS rrow, k.__row AS krow
      FROM r JOIN k ON ${join}
      ORDER BY r.__ctid, k.__ctid`);
    for (const f of found) {
      out.push({ ref, ctid: f.rctid, removedRow: f.rrow, keptRow: f.krow, index: idx.name });
    }
  }
  return out;
}

function sameExcept(a: Record<string, any>, b: Record<string, any>, ignore: string[]): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (ignore.includes(key)) continue;
    if (JSON.stringify(a[key] ?? null) !== JSON.stringify(b[key] ?? null)) return false;
  }
  return true;
}

export async function employerName(id: string | null | undefined): Promise<string> {
  if (!id) return "an unknown employer";
  const [row] = await rows<{ name: string }>(sql`SELECT name FROM employers WHERE id = ${id}`);
  return row?.name ?? id;
}

async function ledgerReferences(rowIds: string[], schema: SchemaInfo): Promise<Set<string>> {
  if (!rowIds.length || !(await schema.has("ledger", "reference_id"))) return new Set();
  const found = await rows<{ reference_id: string }>(sql`
    SELECT DISTINCT reference_id FROM ledger WHERE reference_id IN (${list(rowIds)})`);
  return new Set(found.map((r) => r.reference_id));
}

async function describeCollisionBlock(c: Collision): Promise<string> {
  const r = c.removedRow;
  if (c.ref.table === "worker_hours") {
    const k = c.keptRow;
    return `Hours for ${r.month}/${r.year} (day ${r.day}) at ${await employerName(r.employer_id)} differ: the kept worker has ${k.hours ?? "no"} hours, the duplicate has ${r.hours ?? "no"} hours. Correct one of them first.`;
  }
  if (c.ref.table === "trust_wmb") {
    return `Monthly benefit eligibility for ${r.month}/${r.year} at ${await employerName(r.employer_id)} differs between the two workers. Correct one of them first.`;
  }
  if (c.ref.table === "trust_wmb_events" || c.ref.table === "worker_msh") {
    return `${c.ref.rule.label}: both workers have a different record for the same ${r.year && r.month ? `month (${r.month}/${r.year})` : `date (${r.date ?? "unknown"})`}. Correct one of them first.`;
  }
  return `${c.ref.rule.label} (${c.ref.table}): both workers have a record with the same key (${c.index}). Resolve the duplicate record by hand first.`;
}

async function findLogins(worker: WorkerRow, schema: SchemaInfo): Promise<LoginRef[]> {
  if (!(await schema.has("users")) || !(await schema.has("auth_identities"))) return [];
  const found = await rows<{ id: string; email: string | null; is_active: boolean; data: any; by_identity: boolean }>(sql`
    SELECT u.id, u.email, u.is_active, u.data,
           EXISTS (SELECT 1 FROM auth_identities ai WHERE ai.user_id = u.id AND ai.metadata->>'workerId' = ${worker.id}) AS by_identity,
           EXISTS (SELECT 1 FROM auth_identities ai WHERE ai.user_id = u.id AND coalesce(ai.metadata->>'workerId', '') <> '') AS any_identity
    FROM users u
    WHERE EXISTS (SELECT 1 FROM auth_identities ai WHERE ai.user_id = u.id AND ai.metadata->>'workerId' = ${worker.id})
       OR u.data->>'migratedWorkerId' = ${worker.id}
       OR (${worker.email}::text IS NOT NULL AND lower(u.email) = lower(${worker.email}::text)
           AND NOT EXISTS (SELECT 1 FROM auth_identities ai WHERE ai.user_id = u.id AND coalesce(ai.metadata->>'workerId', '') <> '')
           AND (u.data->'s1'->>'uid') IS NULL)
    ORDER BY u.id`);
  return found.map((u) => ({
    userId: u.id,
    email: u.email,
    isActive: u.is_active,
    via: u.by_identity ? "identity" : u.data?.migratedWorkerId === worker.id ? "migration" : "email",
  }));
}

export async function workerNoteTypeId(schema: SchemaInfo): Promise<string | null> {
  if (!(await schema.has("options_note_type"))) return null;
  const types = await rows<{ id: string; name: string; data: any }>(sql`SELECT id, name, data FROM options_note_type ORDER BY name`);
  const applicable = types.filter((t) => {
    const ids = t.data?.contextIds;
    return !Array.isArray(ids) || ids.includes("worker");
  });
  const preferred = applicable.find((t) => /^comment$/i.test(t.name)) ?? applicable.find((t) => !/archived/i.test(t.name)) ?? applicable[0];
  return preferred?.id ?? null;
}

async function buildInventory(keepId: string, removeId: string, lock: boolean, staged=false): Promise<Inventory> {
  const stagedCollisions: Collision[]=[];
  if (!keepId || !removeId) throw new WorkerMergeError("Choose both workers.", 400);
  if (keepId === removeId) throw new WorkerMergeError("A worker cannot be merged with itself.", 400);
  const schema = new SchemaInfo();

  if (lock) {
    // Contact before worker, the same order worker/contact deletes use.
    await getClient().execute(sql`
      SELECT c.id FROM contacts c JOIN workers w ON w.contact_id = c.id
      WHERE w.id IN (${keepId}, ${removeId}) ORDER BY c.id FOR UPDATE OF c`);
  }
  const keep = await loadWorker(keepId, lock);
  const remove = await loadWorker(removeId, lock);
  if (!keep) throw new WorkerMergeError("The worker to keep was not found.", 404);
  if (!remove) throw new WorkerMergeError("The duplicate worker was not found.", 404);

  const blocks: WorkerMergeMessage[] = [];
  const warnings: WorkerMergeMessage[] = [];
  const notices: WorkerMergeMessage[] = [];
  const manual: WorkerMergeMessage[] = [];
  const counts: Record<string, number> = {};
  const digests: Record<string, string> = {};
  const drops: PlannedDrop[] = [];
  const identityReviews: PlannedIdentityReview[] = [];
  const keepName = displayName(keep);
  const keepInfo: BlockerWorkerInfo = { id: keep.id, contact_id: keep.contact_id, name: keepName };
  const removeInfo: BlockerWorkerInfo = { id: remove.id, contact_id: remove.contact_id, name: displayName(remove) };

  // --- Foreign keys -------------------------------------------------------
  const liveFks = await loadForeignKeys();
  const unhandled = liveFks.filter((fk) => fk.columns !== 1 || !FK_RULES[fkKey(fk.table, fk.column)]);
  if (unhandled.length) {
    throw new WorkerMergeError(
      `Merge preview stopped: ${unhandled.map((fk) => fkKey(fk.table, fk.column)).join(", ")} ` +
      `point${unhandled.length === 1 ? "s" : ""} at workers or contacts but ${unhandled.length === 1 ? "has" : "have"} no handling rule in the worker merge catalog. ` +
      `Nothing was changed; the catalog must be updated before workers can be merged.`,
      422,
    );
  }

  if (staged && lock) {
    // Protect non-FK inserts and permission revocations; parent locks fence new FK rows.
    await freezeFkLessWorkerReferences(schema);
    for (const table of [
      "ledger",
      "ledger_accounts",
      "ledger_payments",
      "options_note_type",
      "trust_benefits",
      "options_trust_benefit_type",
      "user_roles",
      "roles",
      "role_permissions",
      "worker_trust_elections",
      "trust_wmb",
      "trust_wmb_scan_queue",
      "dispatch_jobs",
    ]) {
      if (await schema.has(table)) await rows(sql`LOCK TABLE ${ident(table)} IN SHARE ROW EXCLUSIVE MODE`);
    }
    if (await schemaExists("s1_staging", "id_map"))
      await rows(sql`LOCK TABLE s1_staging.id_map IN SHARE ROW EXCLUSIVE MODE`);
  }
  const otherContactUsers = await rows<{ n: number }>(sql`
    SELECT count(*)::int AS n FROM workers WHERE contact_id = ${remove.contact_id} AND id <> ${remove.id}`);
  const sharedContact = keep.contact_id === remove.contact_id || Number(otherContactUsers[0]?.n ?? 0) > 0;
  if (sharedContact) {
    notices.push({ code: "shared-contact", message: "The duplicate's contact record is also used by another worker, so its phone numbers, addresses, email and messages stay where they are and the contact is not deleted." });
  }

  const fks: FkRef[] = [];
  for (const fk of liveFks) {
    const rule = FK_RULES[fkKey(fk.table, fk.column)];
    const keepValue = fk.target === "worker" ? keep.id : keep.contact_id;
    const removeValue = fk.target === "worker" ? remove.id : remove.contact_id;
    if (lock && staged) await rows(sql`SELECT 1 FROM ${ident(fk.table)} WHERE ${ident(fk.column)} IN (${keepValue},${removeValue}) FOR UPDATE`);
    const [c] = await rows<{ k: number; r: number; d: string }>(sql`
      SELECT count(*) FILTER (WHERE t.${ident(fk.column)} = ${keepValue})::int AS k,
             count(*) FILTER (WHERE t.${ident(fk.column)} = ${removeValue})::int AS r,
             ${ROW_DIGEST} AS d
      FROM ${ident(fk.table)} t WHERE t.${ident(fk.column)} IN (${keepValue}, ${removeValue})`);
    digests[fkKey(fk.table, fk.column)] = c?.d ?? "";
    const ref: FkRef = { ...fk, rule, keepCount: Number(c?.k ?? 0), removeCount: Number(c?.r ?? 0) };
    counts[`${fkKey(fk.table, fk.column)}:keep`] = ref.keepCount;
    counts[`${fkKey(fk.table, fk.column)}:remove`] = ref.removeCount;
    fks.push(ref);
  }

  for (const ref of fks) {
    if (ref.removeCount === 0) continue;
    if (ref.target === "contact" && sharedContact) continue;
    if (ref.rule.action === "block") {
      blocks.push({
        code: "blocked-reference",
        table: ref.table,
        message: `${ref.rule.blockMessage ?? `${ref.rule.label}: resolve by hand first.`} (${ref.removeCount} record${ref.removeCount === 1 ? "" : "s"})`,
        blocker: await buildBlockedFkDetail(ref.table, ref.column, ref.target, ref.rule, removeInfo, schema),
      });
      continue;
    }
    if (ref.rule.action !== "repoint" || ref.keepCount === 0) continue;
    const keepValue = ref.target === "worker" ? keep.id : keep.contact_id;
    const removeValue = ref.target === "worker" ? remove.id : remove.contact_id;
    const collisions = await findCollisions(ref, keepValue, removeValue);
    const seen = new Set<string>();
    const policy: CollisionPolicy = ref.rule.collision ?? "block";
    const identicalCandidates: Collision[] = [];
    const workerIdTypeNames = new Map<string, string>();
    const hasIdentityReview = policy === "worker-id-type" && collisions.length > 0
      ? await schema.has("worker_identity_review")
      : false;
    if (policy === "worker-id-type" && collisions.length > 0 && await schema.has("options_worker_id_type")) {
      const typeIds = [...new Set(collisions.map((c) => String(c.removedRow.type_id ?? "")).filter(Boolean))];
      if (typeIds.length) {
        for (const t of await rows<{ id: string; name: string }>(sql`
          SELECT id, name FROM options_worker_id_type WHERE id IN (${list(typeIds)})`)) {
          workerIdTypeNames.set(t.id, t.name);
        }
      }
    }
    for (const c of collisions) {
      if (seen.has(c.ctid)) continue;
      seen.add(c.ctid);
      if (staged && stagedTable(ref.table)) {
        stagedCollisions.push({...c,identical:sameExcept(c.removedRow,c.keptRow,['id',ref.column,'created_at','updated_at'])});
        continue;
      }
      if (policy === "worker-id-type") {
        const typeId = String(c.removedRow.type_id ?? "");
        const sysType = systemWorkerIdTypeById(typeId);
        const typeName = sysType?.name ?? workerIdTypeNames.get(typeId) ?? typeId;
        const keptValue = String(c.keptRow.value ?? "");
        const removedValue = String(c.removedRow.value ?? "");
        if (removedValue === keptValue) {
          if (sysType) {
            const last4 = ssnLast4(removedValue);
            drops.push({
              table: ref.table, ctid: c.ctid, row: c.removedRow,
              reason: `${typeName}: both workers have the same value (ending ${last4}); the duplicate's copy is removed.`,
            });
          } else {
            drops.push({
              table: ref.table, ctid: c.ctid, row: c.removedRow,
              reason: `${typeName}: both workers have the same value ("${removedValue}"); the duplicate's copy is removed.`,
            });
          }
        } else if (sysType) {
          const keptLast4 = ssnLast4(keptValue);
          const dupLast4 = ssnLast4(removedValue);
          const reviewReason = `Merged duplicate had a different ${sysType.name}: ending ${dupLast4}`;
          if (hasIdentityReview) {
            identityReviews.push({
              scenario: identityReviewScenarioFor(sysType.kind),
              workerId: keep.id,
              reason: reviewReason,
              typeId: sysType.id,
              typeName: sysType.name,
              typeKind: sysType.kind,
              keptRowId: c.keptRow.id ? String(c.keptRow.id) : null,
              droppedRowId: c.removedRow.id ? String(c.removedRow.id) : null,
              droppedValue: removedValue,
            });
          }
          drops.push({
            table: ref.table, ctid: c.ctid, row: c.removedRow,
            reason: `${sysType.name}: kept value ending ${keptLast4} on ${keepName}; removed duplicate's value ending ${dupLast4} (saved in the merge log)${hasIdentityReview ? " and opened a Worker Identity Review item" : ""}.`,
          });
          notices.push({
            code: "worker-id-ssn-collision",
            table: ref.table,
            message: `${sysType.name}: ${keepName} keeps value ending ${keptLast4}; the duplicate's value ending ${dupLast4} is removed, saved in the merge log${hasIdentityReview ? ", and flagged for Worker Identity Review" : ""}.`,
          });
        } else {
          drops.push({
            table: ref.table, ctid: c.ctid, row: c.removedRow,
            reason: `${typeName}: kept "${keptValue}" on ${keepName}; removed duplicate's "${removedValue}" (saved in the merge log).`,
          });
          notices.push({
            code: "worker-id-collision",
            table: ref.table,
            message: `${typeName}: ${keepName} keeps "${keptValue}"; the duplicate's "${removedValue}" is removed and saved in the merge log.`,
          });
        }
      } else if (policy === "scan-evidence") {
        const r = c.removedRow;
        if (r.status === "pending" || r.status === "failed") {
          drops.push({ table: ref.table, ctid: c.ctid, row: r,
            reason: `${ref.rule.label}: both workers have a scan for ${r.month}/${r.year}; the duplicate's ${r.status} scan has no result and is removed.` });
        } else {
          blocks.push({
            code: "scan-evidence",
            table: ref.table,
            message: `Benefit scan results: both workers have a ${r.status} benefit scan for ${r.month}/${r.year}. Completed scan results are coverage evidence and cannot be combined automatically; review that month's scans before merging.`,
            blocker: await buildReadOnlyCollisionDetail(
              { table: ref.table, rule: ref.rule, index: c.index, keptRow: c.keptRow, removedRow: c.removedRow },
              keepInfo,
              removeInfo,
              schema,
            ),
          });
        }
      } else if (policy === "same-day-drop") {
        drops.push({ table: ref.table, ctid: c.ctid, row: c.removedRow,
          reason: `${ref.rule.label}: both workers have a record for the same day (${c.removedRow.ymd ?? c.removedRow.date ?? "same key"}); the duplicate's record is removed.` });
      } else if (policy === "drop") {
        drops.push({ table: ref.table, ctid: c.ctid, row: c.removedRow,
          reason: `${ref.rule.label}: both workers already have a matching record; the duplicate's record is removed.` });
      } else if (policy === "identical-drop" && sameExcept(c.removedRow, c.keptRow, ["id", ref.column, "created_at", "updated_at"])) {
        identicalCandidates.push(c);
      } else {
        blocks.push({
          code: "collision",
          table: ref.table,
          message: await describeCollisionBlock(c),
          blocker: await buildCollisionBlockerDetail(
            { table: ref.table, rule: ref.rule, index: c.index, keptRow: c.keptRow, removedRow: c.removedRow },
            keepInfo,
            removeInfo,
            schema,
          ),
        });
      }
    }
    if (identicalCandidates.length) {
      const charged = await ledgerReferences(identicalCandidates.map((c) => String(c.removedRow.id)), schema);
      for (const c of identicalCandidates) {
        if (charged.has(String(c.removedRow.id))) {
          blocks.push({
            code: "collision-charged",
            table: ref.table,
            message: `${ref.rule.label}: the duplicate's record for ${c.removedRow.month ?? "?"}/${c.removedRow.year ?? "?"} at ${await employerName(c.removedRow.employer_id)} matches the kept worker's record but already has ledger entries. A merge never changes the ledger; resolve the duplicate charge by hand first.`,
            blocker: await buildReadOnlyCollisionDetail(
              { table: ref.table, rule: ref.rule, index: c.index, keptRow: c.keptRow, removedRow: c.removedRow },
              keepInfo,
              removeInfo,
              schema,
              "Has ledger entries",
            ),
          });
        } else {
          drops.push({ table: ref.table, ctid: c.ctid, row: c.removedRow,
            reason: `${ref.rule.label}: identical record already on the kept worker; the duplicate's copy is removed.` });
        }
      }
    }
  }

  // --- Rows that link the two workers to each other ----------------------
  if (await schema.has("worker_relations")) {
    const between = await rows<{ id: string }>(sql`
      SELECT id FROM ${sql.identifier('worker_relations')}
      WHERE (worker_1 = ${keep.id} AND worker_2 = ${remove.id}) OR (worker_1 = ${remove.id} AND worker_2 = ${keep.id})`);
    if (between.length) {
      blocks.push({
        code: "self-relation",
        table: "worker_relations",
        message: `The two workers are recorded as related to each other (${between.length} relationship${between.length === 1 ? "" : "s"}). After a merge that would relate the worker to themselves; remove the relationship first.`,
        blocker: await buildSelfRelationDetail(keepInfo, removeInfo, schema),
      });
    }
    const sameCounterpart = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM ${sql.identifier('worker_relations')} r JOIN ${sql.identifier('worker_relations')} k
        ON k.relation_type IS NOT DISTINCT FROM r.relation_type
       AND ((r.worker_1 = ${remove.id} AND k.worker_1 = ${keep.id} AND r.worker_2 = k.worker_2)
         OR (r.worker_2 = ${remove.id} AND k.worker_2 = ${keep.id} AND r.worker_1 = k.worker_1))`);
    if (Number(sameCounterpart[0]?.n ?? 0) > 0) {
      warnings.push({ code: "duplicate-relations", table: "worker_relations", message: `Both workers have the same relationship to ${sameCounterpart[0].n} other person/people. The kept worker will show both copies; remove the extra copy afterwards.` });
      manual.push({ code: "duplicate-relations", message: "Remove duplicated relationships on the kept worker." });
    }
  }
  if (await schema.has("sitespecific_bao_cobra_cases")) {
    const between = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM ${sql.identifier('sitespecific_bao_cobra_cases')}
      WHERE (covered_person_worker_id = ${keep.id} AND subscriber_worker_id = ${remove.id})
         OR (covered_person_worker_id = ${remove.id} AND subscriber_worker_id = ${keep.id})`);
    if (Number(between[0]?.n ?? 0) > 0) {
      blocks.push({
        code: "self-cobra",
        table: "sitespecific_bao_cobra_cases",
        message: "A COBRA case names one worker as the subscriber and the other as the covered person. Correct the case first.",
        blocker: await buildSelfCobraDetail(keepInfo, removeInfo, schema),
      });
    }
  }

  // --- Benefit elections --------------------------------------------------
  if (await schema.has("worker_trust_elections")) {
    const hasEmployerId = await schema.has("worker_trust_elections", "employer_id");
    const hasEnrollmentType = await schema.has("worker_trust_elections", "enrollment_type");
    const elections = await rows<{
      id: string;
      worker_id: string;
      employer_id: string | null;
      enrollment_type: string | null;
      benefit_ids: string[] | null;
      start_ymd: string;
      end_ymd: string | null;
      active: boolean;
      today_ymd: string;
    }>(sql`
      SELECT id, worker_id,
             ${hasEmployerId ? sql`employer_id::text` : sql`NULL::text`} AS employer_id,
             ${hasEnrollmentType ? sql`enrollment_type::text` : sql`NULL::text`} AS enrollment_type,
             benefit_ids, start_ymd::text, end_ymd::text,
             (end_ymd IS NULL OR end_ymd >= current_date) AS active,
             current_date::text AS today_ymd
      FROM ${sql.identifier('worker_trust_elections')} WHERE worker_id IN (${keep.id}, ${remove.id})
      ORDER BY start_ymd DESC, id`);
    const kept = elections.filter((e) => e.worker_id === keep.id);
    const removed = elections.filter((e) => e.worker_id === remove.id);
    const benefitIds = [...new Set(elections.flatMap((e) => e.benefit_ids ?? []))];
    const benefitNames = new Map<string, string>();
    if (benefitIds.length && await schema.has("trust_benefits")) {
      for (const b of await rows<{ id: string; name: string }>(sql`SELECT id, name FROM ${sql.identifier('trust_benefits')} WHERE id IN (${list(benefitIds)})`)) {
        benefitNames.set(b.id, b.name);
      }
    }
    const electionEmployerNames = await lookupElectionEmployerNames(
      schema,
      elections.map((e) => e.employer_id),
    );
    const todayYmd = elections[0]?.today_ymd ?? new Date().toISOString().slice(0, 10);
    const reported = new Set<string>();
    for (const r of removed) for (const k of kept) {
      const shared = (r.benefit_ids ?? []).filter((b) => (k.benefit_ids ?? []).includes(b));
      if (!shared.length) continue;
      const names = shared.map((b) => benefitNames.get(b) ?? b).join(", ");
      if (r.active && k.active) {
        const key = `block:${k.id}:${r.id}`;
        if (!reported.has(key)) {
          reported.add(key);
          blocks.push({
            code: "two-active-elections",
            table: "worker_trust_elections",
            message: `Both workers have an active election for ${names}. End or remove one election first.`,
            blocker: await buildElectionConflictDetail(k, r, shared, benefitNames, electionEmployerNames, todayYmd),
          });
        }
        continue;
      }
      const overlaps = r.start_ymd <= (k.end_ymd ?? "9999-12-31") && k.start_ymd <= (r.end_ymd ?? "9999-12-31");
      if (overlaps) {
        const key = `warn:${r.id}:${k.id}`;
        if (!reported.has(key)) {
          reported.add(key);
          warnings.push({ code: "overlapping-coverage", table: "worker_trust_elections", message: `Elections for ${names} overlap (${r.start_ymd} to ${r.end_ymd ?? "open"} on the duplicate, ${k.start_ymd} to ${k.end_ymd ?? "open"} on the kept worker). Review coverage after the merge.` });
        }
      }
    }
    counts["worker_trust_elections.active:keep"] = kept.filter((e) => e.active).length;
    counts["worker_trust_elections.active:remove"] = removed.filter((e) => e.active).length;
  }

  // --- Polymorphic references ---------------------------------------------
  const polys: PolyCount[] = [];
  for (const ref of POLYMORPHIC_REFERENCES) {
    if (!(await schema.has(ref.table, ref.column))) continue;
    for (const target of ref.targets) {
      const keepValue = target === "worker" ? keep.id : keep.contact_id;
      const removeValue = target === "worker" ? remove.id : remove.contact_id;
      const keepHistory = ref.action === "keep-history";
      const [c] = await rows<{ k: number; r: number; d: string | null }>(sql`
        SELECT count(*) FILTER (WHERE t.${ident(ref.column)} = ${keepValue})::int AS k,
               count(*) FILTER (WHERE t.${ident(ref.column)} = ${removeValue})::int AS r,
               ${keepHistory ? sql`NULL::text` : ROW_DIGEST} AS d
        FROM ${ident(ref.table)} t WHERE t.${ident(ref.column)} IN (${keepValue}, ${removeValue})`);
      if (!keepHistory) digests[`${ref.table}.${ref.column}[${target}]`] = c?.d ?? "";
      const entry: PolyCount = { ref, target, keepCount: Number(c?.k ?? 0), removeCount: Number(c?.r ?? 0) };
      polys.push(entry);
      if (ref.action !== "keep-history") {
        counts[`${ref.table}.${ref.column}[${target}]:keep`] = entry.keepCount;
        counts[`${ref.table}.${ref.column}[${target}]:remove`] = entry.removeCount;
      }
      if (target === "contact" && sharedContact) continue;
      if (ref.action === "block" && entry.removeCount > 0) {
        blocks.push({
          code: "blocked-reference",
          table: ref.table,
          message: `${ref.blockMessage ?? `${ref.label}: resolve by hand first.`} (${entry.removeCount} record${entry.removeCount === 1 ? "" : "s"})`,
          blocker: await buildBlockedPolyDetail(ref, target, removeInfo, schema),
        });
      }
    }
  }
  if (polys.some((p) => p.ref.action === "keep-history" && p.removeCount > 0)) {
    notices.push({ code: "history-stays", message: "Earlier activity-log entries keep naming the duplicate record; the merge entry on the kept worker links to them." });
  }

  // --- Unique identifiers -------------------------------------------------
  if (keep.ssn && remove.ssn && keep.ssn !== remove.ssn) {
    warnings.push({ code: "different-ssn", message: "The two workers have DIFFERENT Social Security Numbers. Make sure they are the same person. The kept worker's SSN is kept." });
  }
  if (!keep.ssn && remove.ssn) {
    manual.push({ code: "ssn-missing", message: "Only the duplicate had an SSN. It is cleared from the duplicate and saved in the merge log; enter it on the kept worker if it is correct." });
  }
  if (remove.ssn || remove.sirius_id) {
    notices.push({ code: "clear-identifiers", message: `The duplicate's ${[remove.sirius_id ? `Sirius ID ${remove.sirius_id}` : null, remove.ssn ? "SSN" : null].filter(Boolean).join(" and ")} ${remove.ssn && remove.sirius_id ? "are" : "is"} cleared and kept in the merge log.` });
  }
  if (!sharedContact && remove.email) {
    notices.push({ code: "email", message: keep.email
      ? `The duplicate's email (${remove.email}) is cleared; the kept worker keeps ${keep.email}.`
      : `The duplicate's email (${remove.email}) is copied to ${keepName}, who has none.` });
  }
  if (displayName(keep).toLowerCase() !== displayName(remove).toLowerCase()) {
    warnings.push({ code: "different-name", message: `Names differ: "${displayName(keep)}" (kept) and "${displayName(remove)}" (duplicate). The kept name stays.` });
  }
  if (keep.birth_date && remove.birth_date && keep.birth_date !== remove.birth_date) {
    warnings.push({ code: "different-birth-date", message: `Birth dates differ: ${keep.birth_date} (kept) and ${remove.birth_date} (duplicate). The kept birth date stays.` });
  }

  // --- Logins -------------------------------------------------------------
  const keepLogins = await findLogins(keep, schema);
  const removeLogins = (await findLogins(remove, schema)).filter((l) => !keepLogins.some((k) => k.userId === l.userId));
  counts["logins:keep"] = keepLogins.length;
  counts["logins:remove"] = removeLogins.length;
  for (const login of removeLogins) {
    notices.push(keepLogins.length === 0
      ? { code: "login-move", message: `The duplicate's login (${login.email ?? login.userId}) moves to ${keepName}.` }
      : { code: "login-disable", message: `The duplicate's login (${login.email ?? login.userId}) is disabled because ${keepName} already has a login.` });
  }

  // --- Phone / address ----------------------------------------------------
  if (!sharedContact) {
    const phones = fks.find((f) => f.table === "contact_phone");
    const postal = fks.find((f) => f.table === "contact_postal");
    if ((phones?.removeCount ?? 0) > 0 || (postal?.removeCount ?? 0) > 0) {
      manual.push({ code: "contact-review", message: "Review the kept worker's phone numbers and addresses: the duplicate's entries are added (not marked primary when the kept worker already has a primary) and may repeat existing ones." });
    }
  }

  // --- Derived data, crosswalk -------------------------------------------
  if (fks.some((f) => f.rule.action === "derived" && f.removeCount > 0) || polys.some((p) => p.ref.action === "denorm" && p.removeCount > 0)) {
    notices.push({ code: "recompute", message: `Computed summaries (coverage, status, eligibility) for the duplicate are removed and recalculated for ${keepName}.` });
  }
  if (await schemaExists("s1_staging", "id_map")) {
    const [m] = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM s1_staging.id_map WHERE s2_id IN (${remove.id}, ${remove.contact_id})`);
    counts["s1_staging.id_map:remove"] = Number(m?.n ?? 0);
    if (Number(m?.n ?? 0) > 0) {
      notices.push({ code: "id-map", message: `${m.n} S1 identity mapping${Number(m.n) === 1 ? "" : "s"} for the duplicate will point at ${keepName}, so future S1 syncs update the kept worker.` });
    }
  }

  const noteTypeId = await workerNoteTypeId(schema);
  if (!noteTypeId) {
    blocks.push({
      code: "note-type",
      message: "No note type applies to worker records, so the merge note cannot be written. Add a worker note type first.",
      blocker: {
        kind: "config",
        actionLink: { href: "/config/options/note-type/list", label: "Configure note types" },
      },
    });
  }

  const employerIds = (await schema.has("worker_hours"))
    ? (await rows<{ employer_id: string }>(sql`
        SELECT DISTINCT employer_id FROM worker_hours WHERE worker_id IN (${keep.id}, ${remove.id})`)).map((r) => r.employer_id)
    : [];
  const hours = fks.find((f) => f.table === "worker_hours");

  if (drops.length) {
    notices.push({ code: "drops", message: `${drops.length} duplicate record${drops.length === 1 ? " is" : "s are"} removed instead of moved (listed under "Duplicate rows removed").` });
  }

  digests["workers"] = createHash("sha256").update(JSON.stringify([keep, remove])).digest("hex");
  if (staged) {
    for (const [table, ids] of [
      ["workers", [keep.id, remove.id]],
      ["contacts", [keep.contact_id, remove.contact_id]],
      ["users", [...keepLogins, ...removeLogins].map((l) => l.userId)],
      ["auth_identities", [...keepLogins, ...removeLogins].map((l) => l.userId)],
    ] as const) {
      if (ids.length)
        digests[table] = (
          await rows(
            sql`SELECT ${ROW_DIGEST} AS d FROM ${ident(table)} t WHERE ${ident(table === "auth_identities" ? "user_id" : "id")} IN (${list([...ids])})`,
          )
        )[0].d;
    }
    if (await schemaExists("s1_staging", "id_map"))
      digests.map = (
        await rows(
          sql`SELECT ${ROW_DIGEST} AS d FROM s1_staging.id_map t WHERE s2_id IN (${remove.id},${remove.contact_id})`,
        )
      )[0].d;
  }
  digests["logins"] = createHash("sha256").update(JSON.stringify([keepLogins, removeLogins])).digest("hex");

  // --- Wizards whose saved data names the duplicate -----------------------
  // Enrollment identity validation compares the saved worker ids with the
  // wizard owner, so moving only entity_id would lock staff out of them.
  let wizardIds: string[] = [];
  if (await schema.has("wizards", "data")) {
    const ids = [remove.id, ...(sharedContact ? [] : [remove.contact_id])];
    const found = await rows<{ id: string; row: any }>(sql`
      SELECT t.id, to_jsonb(t.*) AS row FROM wizards t
      WHERE to_jsonb(t)->>'type' IS DISTINCT FROM 'worker_merge' AND (t.entity_id IN (${list(ids)}) OR ${sql.join(ids.map((id) => sql`t.data::text LIKE ${`%"${id}"%`}`), sql` OR `)})
      ORDER BY t.id`);
    wizardIds = found.map((w) => w.id);
    counts["wizards.data:remove"] = wizardIds.length;
    digests["wizards.data"] = createHash("sha256").update(JSON.stringify(found.map((w) => w.row))).digest("hex");
    if (wizardIds.length) {
      notices.push({ code: "wizards", message: `${wizardIds.length} wizard${wizardIds.length === 1 ? "" : "s"} (including enrollments) that name the duplicate will name ${keepName} instead.` });
    }
  }

  // --- Benefit scan evidence ----------------------------------------------
  // Completed scan results are historical evidence (terminations and
  // coverage spans read them), so they move with the worker and references
  // inside other workers' results are rewritten, never discarded.
  let scanEvidenceRows = 0;
  if (await schema.has("trust_wmb_scan_queue", "result_summary")) {
    const [r] = await rows<{ n: number; d: string }>(sql`
      SELECT count(*)::int AS n, ${ROW_DIGEST} AS d FROM ${sql.identifier('trust_wmb_scan_queue')} t
      WHERE (t.result_summary->'people') @> jsonb_build_array(jsonb_build_object('workerId', ${remove.id}::text))`);
    scanEvidenceRows = Number(r?.n ?? 0);
    counts["trust_wmb_scan_queue.people:remove"] = scanEvidenceRows;
    digests["trust_wmb_scan_queue.people"] = r?.d ?? "";
  }

  return {
    collisions:stagedCollisions, digests, wizardIds, scanEvidenceRows,
    keep, remove, sharedContact, fks, polys, keepLogins, removeLogins, drops, identityReviews,
    blocks, warnings, notices, manual, counts, employerIds, noteTypeId,
    hoursRows: { keep: hours?.keepCount ?? 0, remove: hours?.removeCount ?? 0 },
  };
}

// ---------------------------------------------------------------------------
// Ledger guard
// ---------------------------------------------------------------------------

export interface LedgerSnapshot {
  balances: WorkerMergeBalance[];
  rows: number;
}

async function captureLedger(inv: Inventory, schema: SchemaInfo): Promise<LedgerSnapshot> {
  const ids = [inv.keep.id, inv.remove.id, inv.keep.contact_id, inv.remove.contact_id, ...inv.employerIds];
  return captureLedgerFor(ids, schema, (r) =>
    r.entity_id === inv.keep.id ? `${displayName(inv.keep)} (kept)`
      : r.entity_id === inv.remove.id ? `${displayName(inv.remove)} (duplicate)`
      : r.entity_id === inv.keep.contact_id || r.entity_id === inv.remove.contact_id ? "Worker contact"
      : r.employer_name ?? r.entity_id);
}

/**
 * Balances and entry counts of every ledger account owned by `ids`
 * (workers, contacts, employers). `owner` labels each account.
 */
export async function captureLedgerFor(
  ids: string[],
  schema: SchemaInfo,
  owner: (r: { entity_id: string; employer_name: string | null }) => string,
): Promise<LedgerSnapshot> {
  if (!ids.length || !(await schema.has("ledger_ea")) || !(await schema.has("ledger"))) return { balances: [], rows: 0 };
  const hasAccounts = await schema.has("ledger_accounts");
  const found = await rows<{ id: string; entity_type: string; entity_id: string; account_name: string | null; n: number; bal: string; employer_name: string | null }>(sql`
    SELECT ea.id, ea.entity_type, ea.entity_id,
           ${hasAccounts ? sql`(SELECT a.name FROM ledger_accounts a WHERE a.id = ea.account_id)` : sql`NULL::text`} AS account_name,
           (SELECT count(*)::int FROM ledger l WHERE l.ea_id = ea.id) AS n,
           (SELECT coalesce(sum(l.amount), 0)::numeric(14,2)::text FROM ledger l WHERE l.ea_id = ea.id) AS bal,
           ${await schema.has("employers") ? sql`(SELECT e.name FROM employers e WHERE e.id = ea.entity_id)` : sql`NULL::text`} AS employer_name
    FROM ledger_ea ea WHERE ea.entity_id IN (${list(ids)}) ORDER BY ea.id`);
  return {
    balances: found.map((r) => ({ eaId: r.id, accountName: r.account_name ?? "Account", owner: owner(r), balance: r.bal, entryCount: Number(r.n) })),
    rows: found.reduce((n, r) => n + Number(r.n), 0),
  };
}

export async function ledgerRowsWrittenHere(schema: SchemaInfo, allowedEaIds: string[] = []): Promise<number> {
  let total = 0;
  for (const table of ["ledger", "ledger_ea", "ledger_payments"]) {
    if (!(await schema.has(table))) continue;
    // A ledger_ea row created on purpose by the caller (an empty account,
    // no entries) is not a ledger change; every other write here is.
    const allowed = table === "ledger_ea" && allowedEaIds.length ? sql`AND id NOT IN (${list(allowedEaIds)})` : sql``;
    const [r] = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM ${ident(table)}
      WHERE xmin::text = (pg_current_xact_id()::text::bigint % 4294967296)::text ${allowed}`);
    total += Number(r?.n ?? 0);
  }
  return total;
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------

/**
 * Fingerprint of everything the person approved: per-table counts, the full
 * content of every affected row, and the resulting plan (blocks, warnings,
 * notices, drops, manual steps). Any edit between preview and run changes it.
 */
function fingerprintOf(inv: Inventory): string {
  const sorted = (o: Record<string, unknown>) => Object.keys(o).sort().map((k) => [k, o[k]]);
  return createHash("sha256").update(JSON.stringify({
    keepId: inv.keep.id,
    removeId: inv.remove.id,
    counts: sorted(inv.counts),
    digests: sorted(inv.digests),
    plan: {
      blocks: inv.blocks, warnings: inv.warnings, notices: inv.notices, manual: inv.manual,
      drops: inv.drops.map((d) => ({ table: d.table, reason: d.reason, row: d.row })),
      identityReviews: inv.identityReviews.map((r) => ({
        scenario: r.scenario, workerId: r.workerId, reason: r.reason,
        typeId: r.typeId, keptRowId: r.keptRowId, droppedRowId: r.droppedRowId,
      })),
    },
  })).digest("hex");
}

function movesOf(inv: Inventory): WorkerMergeMove[] {
  const moves = new Map<string, WorkerMergeMove>();
  const dropped = new Map<string, number>();
  for (const d of inv.drops) {
    if (d.row.worker_id===inv.keep.id) continue;
    dropped.set(d.table,(dropped.get(d.table)??0)+1);
  }
  const add = (table: string, label: string, count: number, link?: string) => {
    if (count <= 0) return;
    const existing = moves.get(label);
    if (existing) existing.count += count;
    else moves.set(label, { table, label, count, link: link ? link.replace("{id}", inv.keep.id) : null });
  };
  for (const f of inv.fks) {
    if (f.rule.action !== "repoint") continue;
    if (f.target === "contact" && inv.sharedContact) continue;
    const removed = f.table==='worker_relations'||f.table==='sitespecific_bao_cobra_cases'
      ? inv.drops.filter(d=>d.table===f.table && d.row[f.column]===inv.remove.id).length : dropped.get(f.table)??0;
    add(f.table, f.rule.label, f.removeCount - removed, f.rule.link);
  }
  for (const p of inv.polys) {
    if (p.ref.action !== "repoint") continue;
    if (p.target === "contact" && inv.sharedContact) continue;
    add(p.ref.table, p.ref.label, p.removeCount, p.ref.link);
  }
  return [...moves.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

async function summaryOf(w: WorkerRow, schema: SchemaInfo, logins: number): Promise<WorkerMergeWorkerSummary> {
  let hoursRows = 0, first: string | null = null, last: string | null = null, employerCount = 0, electionCount = 0;
  let benefitRows = 0, lastBenefitMonth: string | null = null;
  if (await schema.has("worker_hours")) {
    const [h] = await rows<{ n: number; first: string | null; last: string | null; e: number }>(sql`
      SELECT count(*)::int AS n,
             min(lpad(year::text, 4, '0') || '-' || lpad(month::text, 2, '0')) AS first,
             max(lpad(year::text, 4, '0') || '-' || lpad(month::text, 2, '0')) AS last,
             count(DISTINCT employer_id)::int AS e
      FROM worker_hours WHERE worker_id = ${w.id}`);
    hoursRows = Number(h?.n ?? 0); first = h?.first ?? null; last = h?.last ?? null; employerCount = Number(h?.e ?? 0);
  }
  if (await schema.has("trust_wmb")) {
    const [b] = await rows<{ n: number; last: string | null }>(sql`
      SELECT count(*)::int AS n,
             max(lpad(year::text, 4, '0') || '-' || lpad(month::text, 2, '0')) AS last
      FROM ${sql.identifier("trust_wmb")} WHERE worker_id = ${w.id}`);
    benefitRows = Number(b?.n ?? 0); lastBenefitMonth = b?.last ?? null;
  }
  if (await schema.has("worker_trust_elections")) {
    const [e] = await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM ${sql.identifier('worker_trust_elections')} WHERE worker_id = ${w.id}`);
    electionCount = Number(e?.n ?? 0);
  }
  return {
    id: w.id, contactId: w.contact_id, siriusId: w.sirius_id, name: displayName(w), birthDate: w.birth_date,
    email: w.email, hasSsn: !!w.ssn, hoursRows, firstHoursMonth: first, lastHoursMonth: last,
    benefitRows, lastBenefitMonth, employerCount, electionCount, loginCount: logins,
  };
}

async function previewFromInventory(inv: Inventory): Promise<WorkerMergePreview> {
  const schema = new SchemaInfo();
  const ledger = await captureLedger(inv, schema);
  const fingerprint = fingerprintOf(inv);
  return {
    keep: await summaryOf(inv.keep, schema, inv.keepLogins.length),
    remove: await summaryOf(inv.remove, schema, inv.removeLogins.length),
    blocks: inv.blocks,
    warnings: inv.warnings,
    notices: inv.notices,
    moves: movesOf(inv),
    balances: ledger.balances,
    drops: inv.drops.map(clientDroppedRow),
    manual: inv.manual,
    counts: inv.counts,
    fingerprint,
    canMerge: inv.blocks.length === 0,
  };
}

/** Read-only preview: the same inventory the run applies. */
export async function previewWorkerMerge(keepId: string, removeId: string): Promise<WorkerMergePreview> {
  return runInTransaction(async () => {
    await getClient().execute(sql`SET TRANSACTION READ ONLY`);
    const inv = await buildInventory(keepId, removeId, false);
    return previewFromInventory(inv);
  });
}

/** Side-by-side summary for the "Pick workers" step. */
export async function compareWorkers(aId: string, bId: string): Promise<WorkerMergeCompare> {
  if (!aId || !bId || aId === bId) throw new WorkerMergeError("Choose two different workers.", 400);
  const schema = new SchemaInfo();
  const a = await loadWorker(aId, false);
  const b = await loadWorker(bId, false);
  if (!a || !b) throw new WorkerMergeError("Worker not found.", 404);
  const sa = await summaryOf(a, schema, (await findLogins(a, schema)).length);
  const sb = await summaryOf(b, schema, (await findLogins(b, schema)).length);
  return {
    workers: [sa, sb],
    sameSsn: a.ssn && b.ssn ? a.ssn === b.ssn : null,
    suggestedKeepId: sb.hoursRows > sa.hoursRows ? sb.id : sa.id,
  };
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

export async function actorLabel(actorUserId: string | null): Promise<string> {
  if (!actorUserId) return "the system";
  const [u] = await rows<{ first_name: string | null; last_name: string | null; email: string | null }>(sql`
    SELECT first_name, last_name, email FROM users WHERE id = ${actorUserId}`);
  const name = [u?.first_name, u?.last_name].filter((p) => p && p.trim()).join(" ");
  return name || u?.email || actorUserId;
}

export function mergeNoteText(input: {
  removedName: string; removedSiriusId: string | null; mergedBy: string; mergedOn: string; reason: string; source: WorkerMergeSource;
}): string {
  return `Merged duplicate worker ${input.removedName} (Sirius ID ${input.removedSiriusId ?? "none"}) into this record. ` +
    `Merged by ${input.mergedBy} on ${input.mergedOn}. Reason: ${input.reason}` +
    (input.source === "s1-follow" ? " (followed from S1)" : "");
}

async function project(inv: Inventory, proposal: Proposal) {
  const schema = new SchemaInfo();
  const baseline = fingerprintOf(inv);
  const actions = await resolve(inv, schema, proposal);
  const preview = await previewFromInventory(inv);
  // Keep arbitrary extension data and credentials out of receipts. The protected
  // server audit owns the complete snapshots.
  preview.drops = preview.drops.map((d) => ({
    ...d,
    row: Object.fromEntries(
      Object.entries(d.row).filter(([key]) =>
        [
          "id",
          "year",
          "month",
          "day",
          "date",
          "hours",
          "benefit_id",
          "employer_id",
          "status",
          "start_ymd",
          "end_ymd",
        ].includes(key),
      ),
    ),
  }));
  const sourceHash = digest([baseline, inv.noteTypeId, actions.evidence, preview.balances]);
  const projected = preview.balances.map((b) => {
    const changes = actions.corrections.filter((c) => c.eaId === b.eaId);
    return {
      ...b,
      entryCount: b.entryCount + changes.length,
      balance: money(changes.reduce((n, c) => n + cents(c.amount), cents(b.balance))),
    };
  });
  const stale = !!proposal.sourceHash && sourceHash !== proposal.sourceHash;
  const plan: MergePlan = {
    ...preview,
    projected,
    choices: actions.chosen,
    decisions: actions.decisions,
    corrections: actions.corrections,
    sourceHash,
    stale,
    canMerge: !stale && preview.canMerge && actions.decisions.every((d) => !!d.outcome),
    fingerprint: digest([
      proposal.actor,
      sourceHash,
      preview,
      actions.decisions,
      actions.chosen,
      actions.corrections,
      projected,
    ]),
  };
  return { plan, actions };
}

export async function projectMerge(keepId: string, removeId: string, proposal: Proposal) {
  return runInTransaction(async () => {
    const inventory = () => buildInventory(keepId, removeId, false, true);
    const inv = await inventory();
    try {
      const { plan } = await project(inv, proposal);
      if (!plan.stale) return plan;
    } catch (error) {
      // A saved date can become invalid before the source hash comparison.
      // Don't mask invalid new input if the underlying sources are unchanged.
      if (!(error instanceof WorkerMergeError) || !proposal.sourceHash) throw error;
      const fresh = await project(await inventory(), { actor: proposal.actor, choices: {} });
      if (fresh.plan.sourceHash === proposal.sourceHash) throw error;
      return { ...fresh.plan, stale: true, canMerge: false };
    }
    return {
      ...(await project(await inventory(), { actor: proposal.actor, choices: {} })).plan,
      stale: true,
      canMerge: false,
    };
  });
}
export async function runWorkerMerge(
  keepId: string,
  removeId: string,
  options: RunWorkerMergeOptions,
): Promise<WorkerMergeResult> {
  const note = (options.note ?? "").trim();
  if (!note) throw new WorkerMergeError("A reason is required.", 400);
  if (keepId === removeId) throw new WorkerMergeError("A worker cannot be merged with itself.", 400);

  return withChargePluginsSuppressed(() => runInTransaction(async () => {
    const client = getClient();
    const log: string[] = [];
    const schema = new SchemaInfo();
    await client.execute(sql`SET LOCAL lock_timeout = '10s'`);
    for (const id of [keepId, removeId].sort()) {
      await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`worker-merge:${id}`}, 0))`);
    }
    log.push(`Locked workers ${keepId} and ${removeId}`);

    const draft = options.proposal;
    const financialWrites = async () =>
      Number(
        (
          await rows(sql`SELECT coalesce(sum(n_tup_ins+n_tup_del+n_tup_upd),0) AS n
          FROM pg_stat_xact_user_tables WHERE schemaname='public' AND relname IN ('ledger','ledger_ea','ledger_accounts','ledger_payments')`)
        )[0].n,
      );
    // A pooled backend may report pending tuple stats from earlier commits.
    const otherWrites = draft ? await financialWrites() : 0;
    if (
      draft &&
      (options.source !== "s2-wizard" || !options.expectedFingerprint || draft.actor !== options.actorUserId)
    )
      throw new WorkerMergeError("Invalid approval.");
    const inv = await buildInventory(keepId, removeId, true, !!draft);
    const staged = draft ? await project(inv, draft) : undefined;
    if (staged && !staged.plan.canMerge)
      throw new WorkerMergeError("Review the changed or unresolved plan before merging.");
    const fingerprint = staged?.plan.fingerprint ?? fingerprintOf(inv);
    if (options.expectedFingerprint && options.expectedFingerprint !== fingerprint) {
      throw new WorkerMergeError("The records changed since the preview. Nothing was merged; review the new preview.");
    }
    if (inv.blocks.length) {
      throw new WorkerMergeError(`Merge refused: ${inv.blocks.map((b) => b.message).join(" ")}`);
    }
    const preview = staged?.plan ?? await previewFromInventory(inv);
    const before = await captureLedger(inv, schema);
    log.push(`Ledger baseline: ${before.balances.length} accounts, ${before.rows} entries`);

    const { keep, remove } = inv;
    const keepName = displayName(keep);
    const removedName = displayName(remove);

    // Snapshots of everything that disappears.
    const [workerSnapshot] = await rows<{ row: any }>(sql`SELECT to_jsonb(w.*) AS row FROM workers w WHERE id = ${remove.id}`);
    const [contactSnapshot] = await rows<{ row: any }>(sql`SELECT to_jsonb(c.*) AS row FROM contacts c WHERE id = ${remove.contact_id}`);
    const snapshotDrops: WorkerMergeDroppedRow[] = inv.drops.map((d) => ({ table: d.table, reason: d.reason, row: d.row }));

    // 1. Clear the duplicate's unique identifiers before anything moves.
    await client.execute(sql`UPDATE workers SET ssn = NULL, sirius_id = NULL WHERE id = ${remove.id}`);
    log.push("Cleared duplicate SSN and Sirius ID");
    if (staged) {
      const actions = staged.actions;
      if (actions.copySsn) {
        const { storage } = await import("../../../../server/storage");
        if (!(await storage.workers.updateWorkerSSN(keep.id, remove.ssn!)))
          throw new WorkerMergeError("Cannot transfer SSN.");
      }
      if (actions.copySirius)
        await client.execute(sql`UPDATE workers SET sirius_id=${remove.sirius_id} WHERE id=${keep.id}`);
      for (const effect of actions.effects) await client.execute(effect);
      for (const dispatch of actions.dispatches)
        onAfterCommit(() => {
          void eventBus.emit(EventType.DISPATCH_SAVED, dispatch).catch(() => undefined);
        });
      for (const archive of actions.archives) {
        const [saved] = await rows(sql`INSERT INTO snapshots (entity_type,entity_id,author_id,label,data)
            VALUES ('worker',${keep.id},${options.actorUserId},'Merged eligibility sources',${JSON.stringify(archive)}::jsonb)
            RETURNING id`);
        if (!saved?.id) throw new WorkerMergeError("Could not preserve the eligibility history.");
        preview.notices.push({
          code: "history-stays",
          message: `Original eligibility sources and linked ledger references preserved in worker snapshot ${saved.id}.`,
        });
      }
      for (const correction of actions.corrections) {
        const { createLedgerEntryStorage } = await import("../../../../server/storage/ledger");
        const entry = await createLedgerEntryStorage().create({
          chargePlugin: "worker-merge-adjustment",
          chargePluginKey: correction.source,
          amount: correction.amount,
          eaId: correction.eaId,
          referenceType: "worker-merge-adjustment",
          referenceId: correction.source,
          date: new Date(),
          statementYmd: correction.statement,
          memo: "Duplicate eligibility correction",
          data: { entries: correction.entries, actor: options.actorUserId, fingerprint },
        });
        if (
          entry.amount !== correction.amount ||
          entry.eaId !== correction.eaId ||
          entry.referenceId !== correction.source ||
          entry.statementYmd !== correction.statement ||
          entry.chargePlugin !== "worker-merge-adjustment"
        )
          throw new WorkerMergeError("Unexpected adjustment.");
        correction.entryId = entry.id;
      }
    }
    if (!inv.sharedContact && remove.email) {
      await client.execute(sql`UPDATE contacts SET email = NULL WHERE id = ${remove.contact_id}`);
      if (!keep.email) {
        await client.execute(sql`UPDATE contacts SET email = ${remove.email} WHERE id = ${keep.contact_id}`);
        log.push("Copied duplicate email to kept contact");
      }
      log.push("Cleared duplicate email");
    }

    // 2. Collision rules: drop the duplicate's colliding rows.
    for (const d of inv.drops) {
      const where=staged && d.row.id ? sql`id=${d.row.id}` : sql`ctid=${d.ctid}::tid`;
      const result: any = await client.execute(sql`DELETE FROM ${ident(d.table)} WHERE ${where}`);
      const n = Number(result.rowCount ?? 0);
      if (n !== 1) throw new WorkerMergeError(`A duplicate row in ${d.table} changed during the merge. Nothing was merged.`);
      log.push(`Dropped ${d.table} row ${d.row.id ?? d.ctid}`);
    }

    // 3. Logins.
    if (inv.removeLogins.length && await schema.has("users")) {
      const logins=staged?[...inv.removeLogins,...inv.keepLogins.filter(l=>l.userId!==staged.actions.login)]:inv.removeLogins;
      for (const login of logins) {
        const oldWorker=inv.keepLogins.includes(login)?keep.id:remove.id;
        if (staged ? login.userId===staged.actions.login : inv.keepLogins.length === 0) {
          await client.execute(sql`
            UPDATE auth_identities SET metadata = jsonb_set(metadata, '{workerId}', to_jsonb(${keep.id}::text))
            WHERE user_id = ${login.userId} AND metadata->>'workerId' = ${oldWorker}`);
          await client.execute(sql`
            UPDATE users SET data = jsonb_set(data, '{migratedWorkerId}', to_jsonb(${keep.id}::text))
            WHERE id = ${login.userId} AND data->>'migratedWorkerId' = ${remove.id}`);
          if (login.via === "email" && keep.email && keep.email.toLowerCase() !== (remove.email ?? "").toLowerCase()) {
            // The email link cannot follow (the kept worker has a different
            // email), so record the link explicitly on the login.
            await client.execute(sql`
              UPDATE auth_identities
              SET metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('workerId', ${keep.id}::text, 'linkedByWorkerMerge', true)
              WHERE user_id = ${login.userId}`);
          }
          if (staged && login.via==='email' && keep.email && keep.email.toLowerCase()!==login.email?.toLowerCase()) {
            const link=await rows(sql`SELECT 1 FROM auth_identities WHERE user_id=${login.userId} AND metadata->>'workerId'=${keep.id}`);
            if (!link.length) throw new WorkerMergeError('This email-only login cannot be reassigned safely.');
          }
          log.push(`Moved login ${login.userId} to kept worker`);
        } else {
          await client.execute(sql`
            UPDATE auth_identities
            SET metadata = (metadata - 'workerId') || jsonb_build_object('mergedFromWorkerId', ${remove.id}::text)
            WHERE user_id = ${login.userId} AND metadata->>'workerId' = ${oldWorker}`);
          await client.execute(sql`
            UPDATE users SET is_active = false,
              data = (coalesce(data, '{}'::jsonb) - 'migratedWorkerId')
                     || jsonb_build_object('disabledByWorkerMerge', jsonb_build_object('removedWorkerId', ${remove.id}::text, 'keptWorkerId', ${keep.id}::text))
            WHERE id = ${login.userId}`);
          log.push(`Disabled login ${login.userId}`);
        }
      }
    }

    // 4. Repoint foreign keys.
    const keptPrimary = async (table: string) => {
      const [r] = await rows<{ n: number }>(sql`
        SELECT count(*)::int AS n FROM ${ident(table)} WHERE contact_id = ${keep.contact_id} AND is_primary AND is_active`);
      return Number(r?.n ?? 0) > 0;
    };
    for (const ref of inv.fks) {
      if (ref.rule.action !== "repoint" || ref.removeCount === 0) continue;
      if (ref.target === "contact" && inv.sharedContact) continue;
      const keepValue = ref.target === "worker" ? keep.id : keep.contact_id;
      const removeValue = ref.target === "worker" ? remove.id : remove.contact_id;
      if ((ref.table === "contact_phone" || ref.table === "contact_postal") && await keptPrimary(ref.table)) {
        await client.execute(sql`UPDATE ${ident(ref.table)} SET is_primary = false WHERE contact_id = ${removeValue}`);
      }
      const result: any = await client.execute(sql`
        UPDATE ${ident(ref.table)} SET ${ident(ref.column)} = ${keepValue} WHERE ${ident(ref.column)} = ${removeValue}`);
      log.push(`Moved ${Number(result.rowCount ?? 0)} ${fkKey(ref.table, ref.column)}`);
    }

    // 5. Polymorphic references.
    const denormConfigs = new Set<string>();
    const staleSubjects = new Set<string>();
    for (const p of inv.polys) {
      if (p.removeCount === 0) continue;
      if (p.target === "contact" && inv.sharedContact) continue;
      const keepValue = p.target === "worker" ? keep.id : keep.contact_id;
      const removeValue = p.target === "worker" ? remove.id : remove.contact_id;
      const t = ident(p.ref.table);
      const c = ident(p.ref.column);
      if (p.ref.action === "repoint") {
        if (p.ref.dedupeOn?.length) {
          const same = sql.join(p.ref.dedupeOn.map((col) => sql`k.${ident(col)} IS NOT DISTINCT FROM r.${ident(col)}`), sql` AND `);
          const removed = await rows<{ row: any }>(sql`
            DELETE FROM ${t} r USING ${t} k
            WHERE r.${c} = ${removeValue} AND k.${c} = ${keepValue} AND ${same}
            RETURNING to_jsonb(r.*) AS row`);
          for (const row of removed) {
            const drop = { table: p.ref.table, reason: `${p.ref.label}: already on the kept worker; the duplicate's copy is removed.`, row: row.row };
            preview.drops.push(drop);
            snapshotDrops.push(drop);
          }
        }
        const result: any = await client.execute(sql`UPDATE ${t} SET ${c} = ${keepValue} WHERE ${c} = ${removeValue}`);
        log.push(`Moved ${Number(result.rowCount ?? 0)} ${p.ref.table}.${p.ref.column}`);
      } else if (p.ref.action === "delete") {
        await client.execute(sql`DELETE FROM ${t} WHERE ${c} = ${removeValue}`);
      } else if (p.ref.action === "denorm") {
        const removed = await rows<{ config_id: string }>(sql`DELETE FROM denorm WHERE entity_id = ${removeValue} RETURNING config_id`);
        removed.forEach((r) => denormConfigs.add(r.config_id));
        log.push(`Removed ${removed.length} computed summaries of the duplicate`);
      } else if (p.ref.action === "denorm-subject") {
        const owners = await rows<{ entity_id: string; entity_type: string; config_id: string }>(sql`
          SELECT DISTINCT d.entity_id, d.entity_type, d.config_id FROM ${t} s JOIN denorm d ON d.id = s.denorm_id
          WHERE s.${c} = ${removeValue}`);
        owners.forEach((o) => staleSubjects.add(JSON.stringify(o)));
      }
    }

    // 6. S1 identity crosswalk (stub flag unchanged).
    let idMapRows = 0;
    if (await schemaExists("s1_staging", "id_map")) {
      const w: any = await client.execute(sql`UPDATE s1_staging.id_map SET s2_id = ${keep.id} WHERE s2_id = ${remove.id}`);
      idMapRows += Number(w.rowCount ?? 0);
      if (!inv.sharedContact) {
        const c: any = await client.execute(sql`UPDATE s1_staging.id_map SET s2_id = ${keep.contact_id} WHERE s2_id = ${remove.contact_id}`);
        idMapRows += Number(c.rowCount ?? 0);
      }
      log.push(`Repointed ${idMapRows} S1 id_map rows`);
    }

    // 6b. Wizards naming the duplicate inside their saved data.
    if (inv.wizardIds.length) {
      const idMap = new Map<string, string>([[remove.id, keep.id]]);
      if (!inv.sharedContact) idMap.set(remove.contact_id, keep.contact_id);
      const wizards = await rows<{ id: string; data: unknown }>(sql`
        SELECT id, data FROM wizards WHERE id IN (${list(inv.wizardIds)})`);
      for (const w of wizards) {
        await client.execute(sql`
          UPDATE wizards SET data = ${JSON.stringify(replaceIdsDeep(w.data, idMap))}::jsonb WHERE id = ${w.id}`);
      }
      log.push(`Rewrote worker references in ${wizards.length} wizards`);
    }

    // 6c. Scan evidence naming the duplicate inside any worker's results.
    if (inv.scanEvidenceRows) {
      const result: any = await client.execute(sql`
        UPDATE ${sql.identifier('trust_wmb_scan_queue')} t
        SET result_summary = jsonb_set(t.result_summary, '{people}', (
          SELECT jsonb_agg(CASE WHEN e.p->>'workerId' = ${remove.id}
                                THEN jsonb_set(e.p, '{workerId}', to_jsonb(${keep.id}::text)) ELSE e.p END ORDER BY e.ord)
          FROM jsonb_array_elements(t.result_summary->'people') WITH ORDINALITY AS e(p, ord)))
        WHERE (t.result_summary->'people') @> jsonb_build_array(jsonb_build_object('workerId', ${remove.id}::text))`);
      log.push(`Rewrote ${Number(result.rowCount ?? 0)} benefit scan results naming the duplicate`);
    }

    // 6d. Possible Duplicate Workers report: pairs naming the duplicate close.
    if (await schema.has("worker_duplicate_candidates")) {
      const { closeDuplicateCandidatesForMergedWorkerIfRegistered } = await import("../../../../server/storage/worker-match-hooks");
      const closed = await closeDuplicateCandidatesForMergedWorkerIfRegistered(remove.id, keep.id, options.actorUserId ?? null);
      log.push(`Closed ${closed} possible-duplicate pairs naming the duplicate`);
    }

    // 6e. Open direct Worker Identity Review items planned by collision rules.
    if (inv.identityReviews.length && await schema.has("worker_identity_review")) {
      for (const item of inv.identityReviews) {
        const payload = {
          firstName: remove.given ?? null,
          lastName: remove.family ?? null,
          ssn: item.droppedValue,
          dateOfBirth: remove.birth_date ?? null,
        };
        const provisional = {
          action: "worker_merge",
          workerId: keep.id,
          reason: item.reason,
          reviewReason: item.reason,
          source: "worker_merge",
          removedWorkerId: remove.id,
          typeId: item.typeId,
          typeName: item.typeName,
          typeKind: item.typeKind,
          keptRowId: item.keptRowId,
          droppedRowId: item.droppedRowId,
        };
        const [created] = await rows<{ id: string }>(sql`
          INSERT INTO worker_identity_review
            (scenario, wizard_id, row_index, employer_id, worker_id, payload, provisional, status, employer_waiting)
          VALUES (${item.scenario}, NULL, NULL, NULL, ${keep.id},
                  ${JSON.stringify(payload)}::jsonb, ${JSON.stringify(provisional)}::jsonb, 'open', false)
          RETURNING id`);
        log.push(`Opened worker_identity_review ${created.id}: ${item.reason}`);
      }
    }

    if (staged && await schema.has('worker_dispatch_status') && await schema.has('dispatches')) {
      const inconsistent=await rows(sql`SELECT 1 FROM ${ident('worker_dispatch_status')} s JOIN ${ident('dispatches')} d USING(worker_id)
        WHERE s.worker_id=${keep.id} AND s.status='available' AND d.is_primary AND d.status='accepted' LIMIT 1`);
      if (inconsistent.length) throw new WorkerMergeError('A worker with an accepted primary dispatch cannot be available.');
    }
    if (staged && await schema.has('worker_trust_elections')) {
      const clashes=await rows(sql`SELECT 1 FROM ${ident('worker_trust_elections')} a JOIN ${ident('worker_trust_elections')} b ON a.worker_id=b.worker_id AND a.id<b.id
        WHERE a.worker_id=${keep.id} AND a.benefit_ids && b.benefit_ids AND coalesce(a.end_ymd,'infinity')>=current_date AND coalesce(b.end_ymd,'infinity')>=current_date LIMIT 1`);
      if (clashes.length) throw new WorkerMergeError('Active elections still conflict.');
    }
    if (options.hooks?.afterRepoint) await options.hooks.afterRepoint();

    // 7. Delete the duplicate (derived rows cascade) and, if unused, its contact.
    const deleted: any = await client.execute(sql`DELETE FROM workers WHERE id = ${remove.id}`);
    if (Number(deleted.rowCount ?? 0) !== 1) throw new WorkerMergeError("The duplicate worker could not be removed. Nothing was merged.");
    log.push(`Deleted duplicate worker ${remove.id}`);
    let contactDeleted = false;
    if (!inv.sharedContact) {
      const stillUsed: string[] = [];
      for (const fk of await loadForeignKeys()) {
        if (fk.target !== "contact") continue;
        const [r] = await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM ${ident(fk.table)} WHERE ${ident(fk.column)} = ${remove.contact_id}`);
        if (Number(r?.n ?? 0) > 0) stillUsed.push(fk.table);
      }
      if (stillUsed.length === 0) {
        await client.execute(sql`DELETE FROM contacts WHERE id = ${remove.contact_id}`);
        contactDeleted = true;
        log.push(`Deleted duplicate contact ${remove.contact_id}`);
      } else {
        if (staged) throw new WorkerMergeError("Unexpected contact references remain.");
        preview.manual.push({ code: "contact-kept", message: `The duplicate's contact record is still used by ${stillUsed.join(", ")} and was not deleted.` });
      }
    }

    // 8. Recompute derived data for the kept worker. The duplicate-matching
    // index first, in this transaction: moved aliases (contact_names) and
    // system ids (worker_ids) must be findable on the kept worker at once.
    {
      const { refreshWorkerMatchIndexIfRegistered } = await import("../../../../server/storage/worker-match-hooks");
      await refreshWorkerMatchIndexIfRegistered([keep.id]);
    }
    if (await schema.has("denorm")) {
      const { enqueueDenormInvalidations } = await import("../../../../server/storage/system/denorm-invalidation");
      const workerConfigs = await rows<{ config_id: string }>(sql`SELECT DISTINCT config_id FROM denorm WHERE entity_type = 'worker'`);
      workerConfigs.forEach((r) => denormConfigs.add(r.config_id));
      const seeds = [...denormConfigs].map((configId) => ({ entityId: keep.id, entityType: "worker", configId }));
      for (const s of staleSubjects) {
        const o = JSON.parse(s);
        if (o.entity_id !== remove.id) seeds.push({ entityId: o.entity_id, entityType: o.entity_type, configId: o.config_id });
      }
      await enqueueDenormInvalidations(seeds);
      log.push(`Queued ${seeds.length} computed summaries for recalculation`);
    }
    if (await schema.has("trust_wmb_scan_queue") && await schema.has("trust_wmb_scan_status")) {
      try {
        const { storage } = await import("../../../../server/storage");
        await storage.wmbScanQueue.invalidateWorkerScans(keep.id);
      } catch (error) {
        throw new WorkerMergeError(`Benefit scans for the kept worker could not be reset: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // 9. Ledger guard.
    const after = await captureLedger(inv, schema);
    const written = await ledgerRowsWrittenHere(schema);
    const unchanged = written === 0 && after.rows === before.rows &&
      JSON.stringify(after.balances.map((b) => [b.eaId, b.balance, b.entryCount])) ===
      JSON.stringify(before.balances.map((b) => [b.eaId, b.balance, b.entryCount]));
    const approved=staged?.actions.corrections.length??0;
    if (staged) {
      const writes=await financialWrites();
      if (writes-otherWrites!==approved) throw new WorkerMergeError('Unapproved ledger change.');
    }
    if (staged ? (written!==approved || after.rows!==before.rows+approved || JSON.stringify(after.balances)!==JSON.stringify(staged.plan.projected)) : !unchanged) {
      throw new WorkerMergeError("The ledger changed during the merge, so everything was rolled back. Nothing was merged.");
    }
    const ledger: WorkerMergeLedgerCheck = {
      ledgerRowsBefore: before.rows, ledgerRowsAfter: after.rows,
      balancesBefore: before.balances, balancesAfter: after.balances, unchanged,
    };
    log.push(approved?`Posted ${approved} approved adjustment(s)` : "Ledger unchanged");

    // 10. Note + audit entry on the kept worker.
    const context = getRequestContext();
    const mergedBy = await actorLabel(options.actorUserId);
    const mergedAt = new Date();
    const mergedOn = mergedAt.toISOString().slice(0, 10);
    const noteBody = mergeNoteText({ removedName, removedSiriusId: remove.sirius_id, mergedBy, mergedOn, reason: note, source: options.source });
    const [noteRow] = await rows<{ id: string }>(sql`
      INSERT INTO entity_notes (context_id, entity_id, type_id, subject, body, data, user_id)
      VALUES ('worker', ${keep.id}, ${inv.noteTypeId}, ${`Merged duplicate worker ${removedName}`}, ${noteBody},
              ${JSON.stringify({ workerMerge: { removedWorkerId: remove.id, source: options.source, s1LogNid: options.s1LogNid ?? null } })}::jsonb,
              ${options.actorUserId})
      RETURNING id`);
    onAfterCommit(() => {
      void eventBus.emit(EventType.ENTITY_NOTE_SAVE_AFTER, { noteId: noteRow.id }).catch(() => undefined);
    });

    const drops: WorkerMergeDroppedRow[] = preview.drops;
    const result: WorkerMergeResult = {
      keepId: keep.id, removedWorkerId: remove.id, removedContactId: remove.contact_id, contactDeleted,
      keptName: keepName, removedName, removedSiriusId: remove.sirius_id,
      mergedAt: mergedAt.toISOString(), mergedBy, note, source: options.source,
      moves: preview.moves, drops, notices: preview.notices, manual: preview.manual, warnings: preview.warnings,
      ledger, idMapRows, noteId: noteRow.id, log,
      ...(staged?{decisions:staged.actions.decisions.map(d=>`${d.title}: ${d.outcome}`),corrections:staged.actions.corrections,choices:staged.actions.chosen}:{}),
    };
    if (await schema.has("winston_logs")) {
      await client.execute(sql`
        INSERT INTO winston_logs (level, source, module, operation, entity_id, host_entity_id, message, description, user_id, user_email, ip_address, meta)
        VALUES ('info', 'storage', 'worker', 'merge', ${keep.id}, ${keep.id},
                ${`Merged duplicate worker ${removedName} into ${keepName}`},
                ${`Merged duplicate worker ${removedName} (Sirius ID ${remove.sirius_id ?? "none"}) into ${keepName}`},
                ${options.actorUserId ?? context?.userId ?? null}, ${context?.userEmail ?? null}, ${context?.ipAddress ?? null},
                ${JSON.stringify({
                  report: { ...result, log: undefined },
                  preview: { fingerprint, counts: inv.counts, blocks: inv.blocks, warnings: inv.warnings, notices: inv.notices },
                  source: options.source,
                  s1LogNid: options.s1LogNid ?? null,
                  snapshots: { worker: workerSnapshot?.row ?? null, contact: contactSnapshot?.row ?? null, droppedRows: snapshotDrops },
                  log,
                })}::jsonb)`);
    }
    if (staged && (await financialWrites()) - otherWrites !== approved)
      throw new WorkerMergeError("Unexpected financial change during audit.");
    return result;
  }));
}

/** "Pick workers" search: Sirius ID, name, or (with SSN access) a full SSN. */
export async function searchWorkersForMerge(
  q: string,
  ssn: string | null,
): Promise<Array<{ id: string; siriusId: string | null; name: string | null; birthDate: string | null }>> {
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return rows(sql`
    SELECT w.id, w.sirius_id AS "siriusId", c.display_name AS name, c.birth_date::text AS "birthDate"
    FROM workers w JOIN contacts c ON c.id = w.contact_id
    WHERE w.sirius_id = ${q}
       OR c.display_name ILIKE ${like}
       OR (coalesce(c.given, '') || ' ' || coalesce(c.family, '')) ILIKE ${like}
       OR (coalesce(c.family, '') || ', ' || coalesce(c.given, '')) ILIKE ${like}
       ${ssn ? sql`OR w.ssn = ${ssn}` : sql``}
    ORDER BY (w.sirius_id IS NOT DISTINCT FROM ${q}) DESC, c.family NULLS LAST, c.given NULLS LAST
    LIMIT 20`);
}

/** One kind of record still attached to a worker or its contact. */
export interface WorkerAttachedReference {
  table: string;
  column: string;
  label: string;
  count: number;
}

/**
 * Everything still attached to a worker (and its contact), judged by the
 * merge reference catalog: the records a delete would lose or cascade away.
 * Used to guard deleting an "empty" worker (Possible Duplicate Workers report,
 * S1 leftovers). Read-only; pass `lock` inside a transaction to lock the
 * worker and contact rows first.
 *
 * Counted (any row means "not empty"): every FK with a `repoint` or `block`
 * rule, every FK with NO rule (unknown data is never assumed disposable),
 * every polymorphic `repoint`/`block` reference, other workers sharing the
 * contact, and logins linked to the worker. Not counted: computed rows
 * (`derived`, `denorm`, `denorm-subject`), record-history metadata
 * (`delete`), the activity log (`keep-history`), the worker's own contact
 * link, and the contact's phone numbers and addresses (they belong to the
 * contact and go with it).
 */
/** Postgres lock_timeout SQLSTATE, raised when a reference table stays busy. */
export const WORKER_REFERENCE_LOCK_TIMEOUT_CODE = "55P03";

/**
 * Freeze every table that can name a worker WITHOUT a foreign key until the
 * caller's transaction ends. Row locks on the worker/contact protect FK
 * references (an FK insert must key-share lock the referenced row), but
 * polymorphic columns (ledger accounts, notes, files, …) and login links
 * have no such hook, so a count of zero proves nothing unless no one can
 * insert one before the delete commits. SHARE mode blocks writers to these
 * tables only for the caller's short transaction; readers are unaffected.
 *
 * Must run inside a transaction and BEFORE any row lock, so the lock order
 * is always tables → rows. A busy table fails with lock_timeout (55P03)
 * instead of waiting indefinitely; callers turn that into "try again".
 */
async function freezeFkLessWorkerReferences(schema: SchemaInfo): Promise<void> {
  const candidates = new Set<string>(["users", "auth_identities"]);
  for (const ref of POLYMORPHIC_REFERENCES) {
    if (ref.action === "repoint" || ref.action === "block") candidates.add(ref.table);
  }
  const tables: string[] = [];
  for (const t of [...candidates].sort()) if (await schema.has(t)) tables.push(t);
  if (!tables.length) return;
  const client = getClient();
  await client.execute(sql`SET LOCAL lock_timeout = '5s'`);
  await client.execute(sql`LOCK TABLE ${sql.join(tables.map((t) => ident(t)), sql`, `)} IN SHARE MODE`);
}

export async function findWorkerAttachedReferences(
  workerId: string,
  options: { lock?: boolean } = {},
): Promise<{ found: boolean; contactId: string | null; references: WorkerAttachedReference[] }> {
  const schema = new SchemaInfo();
  if (options.lock) await freezeFkLessWorkerReferences(schema);
  const worker = await loadWorker(workerId, !!options.lock);
  if (!worker) return { found: false, contactId: null, references: [] };
  const references: WorkerAttachedReference[] = [];
  const contactOwned = new Set(["contact_phone.contact_id", "contact_postal.contact_id"]);

  for (const fk of await loadForeignKeys()) {
    const key = fkKey(fk.table, fk.column);
    const rule = FK_RULES[key];
    if (rule && (rule.action === "derived" || rule.action === "self")) continue;
    if (fk.target === "contact" && contactOwned.has(key)) continue;
    const value = fk.target === "worker" ? worker.id : worker.contact_id;
    const [c] = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM ${ident(fk.table)} WHERE ${ident(fk.column)} = ${value}`);
    const n = Number(c?.n ?? 0);
    if (n > 0) references.push({ table: fk.table, column: fk.column, label: rule?.label ?? `${key} (no handling rule)`, count: n });
  }

  for (const ref of POLYMORPHIC_REFERENCES) {
    if (ref.action !== "repoint" && ref.action !== "block") continue;
    if (!(await schema.has(ref.table, ref.column))) continue;
    const values = ref.targets.map((t) => (t === "worker" ? worker.id : worker.contact_id));
    const [c] = await rows<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM ${ident(ref.table)} WHERE ${ident(ref.column)} IN (${list(values)})`);
    const n = Number(c?.n ?? 0);
    if (n > 0) references.push({ table: ref.table, column: ref.column, label: ref.label, count: n });
  }

  const [shared] = await rows<{ n: number }>(sql`
    SELECT count(*)::int AS n FROM workers WHERE contact_id = ${worker.contact_id} AND id <> ${worker.id}`);
  if (Number(shared?.n ?? 0) > 0) {
    references.push({ table: "workers", column: "contact_id", label: "Other workers sharing this contact", count: Number(shared.n) });
  }

  const logins = await findLogins(worker, schema);
  if (logins.length) references.push({ table: "users", column: "id", label: "Logins", count: logins.length });

  return { found: true, contactId: worker.contact_id, references };
}
