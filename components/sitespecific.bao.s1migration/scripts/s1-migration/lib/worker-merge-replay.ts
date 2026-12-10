/**
 * S2 follows S1 worker merges (duplicate-worker spec, Part C).
 *
 * When staff merge two workers with the S1 merge wizard, S1 writes a
 * `sirius_log` node (category `sirius_worker`, type `merge`, handler = the
 * surviving worker, `field_sirius_json` = the merged-away worker node, so
 * `json.nid` is the removed worker) and deletes the duplicate. This module
 * replays each such merge through the S2 merge engine exactly once, oldest
 * first, together with a one-time operator CSV of merges done in S1 outside
 * the wizard (`data/manual-worker-merges.csv`, keyed `manual:<removed_nid>`).
 *
 * Outcomes per merge (kept/from resolved through id_map `worker`):
 *   both mapped and present → S2 merge, source `s1-follow`        → done
 *   from unmapped / its S2 worker already gone / same S2 worker   → done
 *   kept unmapped or its S2 worker missing → reject merge_kept_unmapped (retried)
 *   engine blocks the merge → reject merge_blocked (both workers left; retried)
 *
 * The engine repoints every id_map row of the removed worker onto the kept
 * one, so chains (A→B then B→C) resolve to the final survivor in one run.
 *
 * Report-only (the default until the sync setting `workerMerges.live` is on,
 * and always under --dry-run): every pending merge is previewed with the
 * engine and listed as "would do"; nothing is written.
 *
 * Ownership of merged-away workers: a worker named as the removed side of a
 * staged merge log or manual row is owned by this step, not by the
 * contacts-workers deletion sweep (see mergedAwaySweepExclusions) — so it
 * never surfaces as a `deleted_in_s1` finding; a merge that cannot replay is
 * visible here as a reject instead.
 */
import { sql } from "drizzle-orm";
import { db } from "../../../../../server/storage/db";
import { previewWorkerMerge, runWorkerMerge, WorkerMergeError } from "../../../../../server/services/worker-merge/merge";
import { RejectLog } from "./loader-utils";
import { getMappings, markSourceDeleted } from "./idmap";
import { emptySummary, type SyncSummary } from "./sync";
import { pagedMergeLogs, readManualMerges, type MergeItem } from "./worker-merge-source";
export { mergedAwaySweepExclusions, parseManualMerges, type MergeItem } from "./worker-merge-source";

export const WORKER_MERGES_LOADER = "s1-worker-merges";
export const WORKER_MERGE_REJECTS = ["merge_kept_unmapped", "merge_blocked", "merge_log_invalid"] as const;

export type ReplayAction = "merged" | "already-done" | "kept-unmapped" | "blocked";
export interface WouldDo {
  key: string;
  keptNid: number;
  removedNid: number;
  action: ReplayAction | "would-merge";
  message?: string;
  moves?: Array<{ table: string; count: number }>;
}

// ---------------------------------------------------------------------------
// Replay status table (staging runtime DDL pattern — s1_staging is outside the
// drift gate; created on first live use).
// ---------------------------------------------------------------------------

export async function ensureWorkerMergeReplays(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS s1_staging.worker_merge_replays (
      replay_key text PRIMARY KEY,
      source text NOT NULL,
      log_nid bigint,
      kept_s1_nid bigint NOT NULL,
      removed_s1_nid bigint NOT NULL,
      kept_worker_id varchar,
      removed_worker_id varchar,
      status text NOT NULL,
      reason text,
      message text,
      attempts integer NOT NULL DEFAULT 1,
      processed_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function replayStatuses(): Promise<Map<string, string>> {
  const exists = (await db.execute(sql`SELECT to_regclass('s1_staging.worker_merge_replays') IS NOT NULL AS ok`)) as unknown as
    { rows: Array<{ ok: boolean }> };
  if (!exists.rows[0]?.ok) return new Map();
  const res = (await db.execute(sql`SELECT replay_key, status FROM s1_staging.worker_merge_replays`)) as unknown as
    { rows: Array<{ replay_key: string; status: string }> };
  return new Map(res.rows.map((r) => [r.replay_key, r.status]));
}

async function recordReplay(item: MergeItem, r: {
  status: "done" | "rejected"; reason: string | null; message: string | null;
  keptWorkerId: string | null; removedWorkerId: string | null;
}): Promise<void> {
  await db.execute(sql`
    INSERT INTO s1_staging.worker_merge_replays
      (replay_key, source, log_nid, kept_s1_nid, removed_s1_nid, kept_worker_id, removed_worker_id, status, reason, message)
    VALUES (${item.key}, ${item.source}, ${item.logNid}, ${item.keptNid}, ${item.removedNid},
            ${r.keptWorkerId}, ${r.removedWorkerId}, ${r.status}, ${r.reason}, ${r.message})
    ON CONFLICT (replay_key) DO UPDATE SET
      kept_worker_id = EXCLUDED.kept_worker_id, removed_worker_id = EXCLUDED.removed_worker_id,
      status = EXCLUDED.status, reason = EXCLUDED.reason, message = EXCLUDED.message,
      attempts = worker_merge_replays.attempts + 1, processed_at = now()
  `);
}

// ---------------------------------------------------------------------------
// Replay
// ---------------------------------------------------------------------------

async function workerExists(id: string): Promise<{ contactId: string } | null> {
  const res = (await db.execute(sql`SELECT contact_id FROM workers WHERE id = ${id}`)) as unknown as
    { rows: Array<{ contact_id: string }> };
  return res.rows[0] ? { contactId: res.rows[0].contact_id } : null;
}

async function userFor(s1Uid: number | null): Promise<string | null> {
  if (s1Uid == null) return null;
  const m = (await getMappings("user", [s1Uid])).get(s1Uid);
  if (!m || m.stub) return null;
  const res = (await db.execute(sql`SELECT id FROM users WHERE id = ${m.s2Id}`)) as unknown as { rows: unknown[] };
  return res.rows.length ? m.s2Id : null;
}

async function stagedNids(bundle: string, nids: number[]): Promise<Set<number>> {
  if (nids.length === 0) return new Set();
  const res = (await db.execute(sql`SELECT nid FROM s1_staging.records
    WHERE bundle = ${bundle} AND nid IN (${sql.join(nids.map((n) => sql`${n}`), sql`, `)})`)) as unknown as
    { rows: Array<{ nid: string | number }> };
  return new Set(res.rows.map((r) => Number(r.nid)));
}

export interface ReplayRun {
  summary: SyncSummary;
  rejects: RejectLog;
  detail: Record<string, unknown>;
}

export async function replayWorkerMerges(opts: {
  live: boolean; dryRun: boolean; manual?: MergeItem[];
}): Promise<ReplayRun> {
  const write = opts.live && !opts.dryRun;
  if (write) await ensureWorkerMergeReplays();
  const statuses = await replayStatuses();
  const summary = emptySummary();
  const rejects = new RejectLog();
  const counts = { logs: 0, manual: 0, skippedDone: 0, merged: 0, alreadyDone: 0, keptUnmapped: 0, blocked: 0, wouldMerge: 0 };
  const wouldDo: WouldDo[] = [];
  const manual = [...(opts.manual ?? readManualMerges())];
  counts.manual = manual.length;

  const handle = async (item: MergeItem) => {
    if (statuses.get(item.key) === "done") { counts.skippedDone++; summary.unchanged++; return; }
    const map = await getMappings("worker", [item.keptNid, item.removedNid]);
    const keptId = map.get(item.keptNid)?.s2Id ?? null;
    const removedId = map.get(item.removedNid)?.s2Id ?? null;
    const removedRow = removedId ? await workerExists(removedId) : null;
    const keptRow = keptId ? await workerExists(keptId) : null;
    const sample = { key: item.key, keptNid: item.keptNid, removedNid: item.removedNid };

    if (!removedId || !removedRow || removedId === keptId) {
      counts.alreadyDone++;
      if (!write) { wouldDo.push({ ...sample, action: "already-done" }); return; }
      await recordReplay(item, { status: "done", reason: null, keptWorkerId: keptId, removedWorkerId: removedId,
        message: !removedId ? "Removed worker was never migrated; nothing to do." : "Removed worker is already gone in S2; nothing to do." });
      summary.unchanged++;
      return;
    }
    if (!keptId || !keptRow) {
      counts.keptUnmapped++;
      const message = !keptId ? "Kept worker is not migrated yet." : "Kept worker is missing in S2.";
      rejects.add("merge_kept_unmapped", { ...sample, message }, item.logNid ?? item.removedNid);
      if (!write) { wouldDo.push({ ...sample, action: "kept-unmapped", message }); return; }
      await recordReplay(item, { status: "rejected", reason: "merge_kept_unmapped", message, keptWorkerId: keptId, removedWorkerId: removedId });
      return;
    }

    const blocked = async (message: string) => {
      counts.blocked++;
      rejects.add("merge_blocked", { ...sample, message }, item.logNid ?? item.removedNid);
      if (!write) { wouldDo.push({ ...sample, action: "blocked", message }); return; }
      await recordReplay(item, { status: "rejected", reason: "merge_blocked", message, keptWorkerId: keptId, removedWorkerId: removedId });
    };

    if (!write) {
      try {
        const preview = await previewWorkerMerge(keptId, removedId);
        if (!preview.canMerge) return blocked(preview.blocks.map((b) => b.message).join(" "));
        counts.wouldMerge++;
        wouldDo.push({ ...sample, action: "would-merge", moves: preview.moves.map((m) => ({ table: m.table, count: m.count })) });
      } catch (error) {
        if (error instanceof WorkerMergeError) return blocked(error.message);
        throw error;
      }
      return;
    }

    // Contact mappings of the removed worker, captured before the engine
    // repoints them (stamped source-deleted below when S1 no longer has them).
    const contactMaps = (await db.execute(sql`SELECT s1_id FROM s1_staging.id_map
      WHERE entity = 'contact' AND s2_id = ${removedRow.contactId}`)) as unknown as { rows: Array<{ s1_id: string | number }> };
    try {
      await runWorkerMerge(keptId, removedId, {
        actorUserId: await userFor(item.s1Uid), note: item.note, source: "s1-follow", s1LogNid: item.logNid,
      });
    } catch (error) {
      if (error instanceof WorkerMergeError) return blocked(error.message.replace(/^Merge refused:\s*/, ""));
      throw error;
    }
    counts.merged++;
    summary.updated++;
    if (!(await stagedNids("sirius_worker", [item.removedNid])).has(item.removedNid)) {
      await markSourceDeleted("worker", item.removedNid);
    }
    const contactNids = contactMaps.rows.map((r) => Number(r.s1_id));
    const stillStaged = await stagedNids("sirius_contact", contactNids);
    for (const nid of contactNids) if (!stillStaged.has(nid)) await markSourceDeleted("contact", nid);
    await recordReplay(item, { status: "done", reason: null, message: "Merged.", keptWorkerId: keptId, removedWorkerId: removedId });
  };

  // Logs and manual rows replay interleaved, oldest first.
  for await (const page of pagedMergeLogs(rejects)) {
    for (const item of page) {
      counts.logs++;
      while (manual.length && manual[0].at <= item.at) await handle(manual.shift()!);
      await handle(item);
    }
  }
  while (manual.length) await handle(manual.shift()!);

  return {
    summary, rejects,
    detail: { mode: write ? "live" : "report-only", counts, ...(write ? {} : { wouldDo }) },
  };
}
