/**
 * S1 worker-merge sources (duplicate-worker spec, Part C): staged merge logs
 * (`sirius_log`, category `sirius_worker`, type `merge`; handler = surviving
 * worker, `field_sirius_json` = the merged-away worker node, so `json.nid` is
 * the removed worker) and the one-time operator CSV
 * `data/manual-worker-merges.csv`. Kept free of the merge engine so the
 * contacts-workers deletion sweep can ask which workers this step owns.
 */
import { readFileSync, existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db } from "../../../server/storage/db";
import { RejectLog, LOADER_PAGE_SIZE } from "./loader-utils";
import { categoryOf, references, sourceJson, text, typeOf, type SourceNode } from "./file-candidates";

export const MANUAL_WORKER_MERGES_CSV = new URL("../data/manual-worker-merges.csv", import.meta.url);
const MANUAL_HEADER = ["kept_s1_nid", "removed_s1_nid", "merged_on", "note"];

export interface MergeItem {
  /** Log nid as text, or `manual:<removed_nid>`. */
  key: string;
  source: "log" | "manual";
  logNid: number | null;
  keptNid: number;
  removedNid: number;
  /** Epoch seconds (log created / manual merged_on at 00:00 UTC). */
  at: number;
  s1Uid: number | null;
  note: string;
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

const fieldText = (key: string) => sql`COALESCE(
  r.fields->${key}->0->>'value', r.fields->${key}->>0, r.fields->${key}->>'value', r.fields->>${key})`;
const normalized = (value: ReturnType<typeof sql>) => sql`lower(regexp_replace(btrim(${value}), '\\s+', ' ', 'g'))`;
const MERGE_LOG_SQL = sql`r.bundle = 'sirius_log'
  AND ${normalized(sql`COALESCE(${fieldText("field_sirius_log_category")}, ${fieldText("field_sirius_category")})`)} = 'sirius_worker'
  AND ${normalized(sql`COALESCE(${fieldText("field_sirius_log_type")}, ${fieldText("field_sirius_type")})`)} = 'merge'`;

interface RawLog { nid: string | number; created: string | number | null; uid: string | number | null; title: string | null; fields: unknown }

/** Parse one staged merge log. Throws `merge_log_invalid` when unusable. */
export function parseMergeLog(row: { nid: number; created: number | null; uid: number | null; title: string | null; fields: Record<string, unknown> }): MergeItem {
  const node: SourceNode = { nid: row.nid, bundle: "sirius_log", title: row.title, fields: row.fields };
  if (categoryOf(node) !== "sirius_worker" || typeOf(node) !== "merge") throw new Error("merge_log_invalid");
  const json = sourceJson(node); // throws on unparseable JSON
  const removedNid = Number(json.nid);
  const handlers = references(row.fields.field_sirius_log_handler);
  if (!Number.isSafeInteger(removedNid) || removedNid <= 0 || handlers.length !== 1 || handlers[0] === removedNid) {
    throw new Error("merge_log_invalid");
  }
  const note = ["field_sirius_summary", "field_sirius_message", "field_sirius_notes"]
    .map((k) => text(row.fields[k])).find(Boolean) || (row.title ?? "").trim() || `Merged in S1 (log ${row.nid}).`;
  return {
    key: String(row.nid), source: "log", logNid: row.nid, keptNid: handlers[0], removedNid,
    at: row.created ?? 0, s1Uid: row.uid, note,
  };
}

/** Staged merge logs, oldest first, keyset-paged on (created, nid). */
export async function* pagedMergeLogs(rejects: RejectLog, pageSize = LOADER_PAGE_SIZE): AsyncGenerator<MergeItem[]> {
  let after: [number, number] = [-1, -1];
  for (;;) {
    const res = (await db.execute(sql`
      SELECT r.nid, r.created, r.uid, r.title, r.fields FROM s1_staging.records r
       WHERE ${MERGE_LOG_SQL}
         AND (COALESCE(r.created, 0), r.nid) > (${after[0]}, ${after[1]})
       ORDER BY COALESCE(r.created, 0), r.nid LIMIT ${pageSize}`)) as unknown as { rows: RawLog[] };
    if (res.rows.length === 0) return;
    const items: MergeItem[] = [];
    for (const raw of res.rows) {
      const row = {
        nid: Number(raw.nid), created: raw.created == null ? null : Number(raw.created),
        uid: raw.uid == null ? null : Number(raw.uid), title: raw.title,
        fields: (typeof raw.fields === "string" ? JSON.parse(raw.fields) : raw.fields ?? {}) as Record<string, unknown>,
      };
      after = [row.created ?? 0, row.nid];
      try { items.push(parseMergeLog(row)); } catch {
        rejects.add("merge_log_invalid", { nid: row.nid }, row.nid);
      }
    }
    yield items;
    if (res.rows.length < pageSize) return;
  }
}

/** Parse the operator CSV. Empty (or header-only) is a no-op; any malformed
 * row refuses the whole file (fail closed — it is hand-authored). */
export function parseManualMerges(content: string): MergeItem[] {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];
  const header = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  if (header.join(",") !== MANUAL_HEADER.join(",")) {
    throw new Error(`manual-worker-merges.csv: header must be ${MANUAL_HEADER.join(",")}`);
  }
  const seen = new Set<number>();
  return lines.slice(1).map((line, i) => {
    const [kept, removed, mergedOn, note] = splitCsvLine(line).map((c) => c.trim());
    const keptNid = Number(kept), removedNid = Number(removed);
    const at = /^\d{4}-\d{2}-\d{2}$/.test(mergedOn ?? "") ? Date.parse(`${mergedOn}T00:00:00Z`) / 1000 : NaN;
    if (!Number.isSafeInteger(keptNid) || keptNid <= 0 || !Number.isSafeInteger(removedNid) || removedNid <= 0
      || keptNid === removedNid || !Number.isFinite(at)) {
      throw new Error(`manual-worker-merges.csv: row ${i + 2} is malformed`);
    }
    if (seen.has(removedNid)) throw new Error(`manual-worker-merges.csv: removed nid on row ${i + 2} is listed twice`);
    seen.add(removedNid);
    return {
      key: `manual:${removedNid}`, source: "manual" as const, logNid: null, keptNid, removedNid, at, s1Uid: null,
      note: note || `Merged in S1 outside the merge wizard (${mergedOn}).`,
    };
  }).sort((a, b) => a.at - b.at || a.removedNid - b.removedNid);
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') quoted = false; else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function readManualMerges(path: URL | string = MANUAL_WORKER_MERGES_CSV): MergeItem[] {
  if (!existsSync(path)) return [];
  return parseManualMerges(readFileSync(path, "utf8"));
}

// ---------------------------------------------------------------------------
// Deletion-sweep ownership
// ---------------------------------------------------------------------------

/**
 * S1 nids the contacts-workers deletion sweep must not report as
 * `deleted_in_s1`: every worker named as the removed side of a staged merge
 * log or manual row, plus the S1 contacts mapped to such a worker's (still
 * present) contact. This step owns them; once a merge replays, their
 * mappings are also stamped source-deleted.
 */
export async function mergedAwaySweepExclusions(manual: MergeItem[] = readManualMerges()):
  Promise<{ worker: Set<number>; contact: Set<number> }> {
  const worker = new Set<number>(manual.map((m) => m.removedNid));
  const throwaway = new RejectLog();
  for await (const page of pagedMergeLogs(throwaway)) for (const item of page) worker.add(item.removedNid);
  const contact = new Set<number>();
  if (worker.size > 0) {
    const ids = [...worker];
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const res = (await db.execute(sql`
        SELECT c.s1_id FROM s1_staging.id_map wm
          JOIN workers w ON w.id = wm.s2_id
          JOIN s1_staging.id_map c ON c.entity = 'contact' AND c.s2_id = w.contact_id
         WHERE wm.entity = 'worker' AND wm.s1_id IN (${sql.join(chunk.map((n) => sql`${n}`), sql`, `)})
           AND NOT EXISTS (SELECT 1 FROM s1_staging.id_map k
                            WHERE k.entity = 'worker' AND k.s2_id = wm.s2_id AND k.s1_id <> wm.s1_id)`)) as unknown as
        { rows: Array<{ s1_id: string | number }> };
      for (const r of res.rows) contact.add(Number(r.s1_id));
    }
  }
  return { worker, contact };
}

