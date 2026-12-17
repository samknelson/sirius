/**
 * Shared parser for S1 `sirius_worker` / `merge` logs (`sirius_log`).
 *
 * S1 has written two `field_sirius_json` shapes for worker merges:
 * - Legacy: the merged-away worker node at the top level (`{ nid: <removed>, ... }`).
 * - Snapshot: a structured snapshot containing a `merge` block
 *   (`{ removed_worker_nid | from_worker_nid, kept_worker_nid }`) and/or a
 *   `worker` or `from_worker_node` node (`{ nid: <removed>, ... }`), either
 *   under `json.snapshot` or at the top level alongside other snapshot keys
 *   (such as `contact` or `masquerade`).
 *
 * Only positive safe integer worker NIDs are read. All other snapshot keys
 * (worker/contact PII) are ignored so they can never reach output, rejects,
 * findings, or stored data.
 */
export interface MergeLogNode {
  nid: number;
  bundle: string;
  title: string | null;
  fields: Record<string, unknown>;
}

export type MergeLogFormat = "legacy" | "snapshot";

export type ParsedWorkerMergeLog =
  | { ok: true; keptNid: number; removedNid: number; format: MergeLogFormat }
  | { ok: false; reason: "merge_log_invalid"; removedNid?: number };

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function scalar(v: unknown): unknown {
  const first = asArray(v)[0];
  return isPlainObject(first) && "value" in first ? first.value : first;
}

const normalize = (v: unknown): string => String(scalar(v) ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function references(v: unknown): number[] {
  return asArray(v)
    .map((x) => Number(isPlainObject(x) ? x.target_id ?? x.value : x))
    .filter((n) => Number.isSafeInteger(n) && n > 0);
}

function parseSourceJson(node: MergeLogNode): Record<string, unknown> {
  const raw = scalar(node.fields.field_sirius_json);
  if (typeof raw === "string") {
    const parsed: unknown = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : {};
  }
  return isPlainObject(raw) ? raw : {};
}

function parsePositiveInt(v: unknown): { present: boolean; value: number | null } {
  if (v === undefined || v === null) return { present: false, value: null };
  if (typeof v === "number") {
    return { present: true, value: Number.isSafeInteger(v) && v > 0 ? v : null };
  }
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (trimmed === "") return { present: false, value: null };
    if (!/^\d+$/.test(trimmed)) return { present: true, value: null };
    const n = Number(trimmed);
    return { present: true, value: Number.isSafeInteger(n) && n > 0 ? n : null };
  }
  return { present: true, value: null };
}

/**
 * Parse one S1 `sirius_worker`/`merge` log into its `(keptNid, removedNid)` pair.
 *
 * Priority order for `removedNid`:
 *   1. snapshot merge block (`removed_worker_nid` / `from_worker_nid`)
 *   2. snapshot worker node (`worker.nid` / `from_worker_node.nid`)
 *   3. legacy top-level (`nid`)
 *
 * Rejects as `merge_log_invalid` on unparseable JSON, non-positive/non-integer
 * NIDs, disagreements between snapshot fields (or snapshot vs. legacy NID),
 * missing/multiple handlers, `kept_worker_nid` differing from the single
 * handler, or self-merges (`keptNid === removedNid`).
 */
export function parseWorkerMergeLog(node: MergeLogNode): ParsedWorkerMergeLog {
  const category = normalize(node.fields.field_sirius_log_category ?? node.fields.field_sirius_category);
  const type = normalize(node.fields.field_sirius_log_type ?? node.fields.field_sirius_type);
  if (category !== "sirius_worker" || type !== "merge") {
    return { ok: false, reason: "merge_log_invalid" };
  }
  let json: Record<string, unknown>;
  try {
    json = parseSourceJson(node);
  } catch {
    return { ok: false, reason: "merge_log_invalid" };
  }

  let snapshotObj: Record<string, unknown> | null = null;
  if ("snapshot" in json && json.snapshot != null) {
    if (!isPlainObject(json.snapshot)) return { ok: false, reason: "merge_log_invalid" };
    snapshotObj = json.snapshot;
  } else if (
    ("merge" in json && json.merge != null) ||
    ("worker" in json && json.worker != null) ||
    ("from_worker_node" in json && json.from_worker_node != null)
  ) {
    snapshotObj = json;
  }

  let mergeBlock: Record<string, unknown> | null = null;
  let workerNode: Record<string, unknown> | null = null;
  let fromWorkerNode: Record<string, unknown> | null = null;
  if (snapshotObj) {
    if ("merge" in snapshotObj && snapshotObj.merge != null) {
      if (!isPlainObject(snapshotObj.merge)) return { ok: false, reason: "merge_log_invalid" };
      mergeBlock = snapshotObj.merge;
    }
    if ("worker" in snapshotObj && snapshotObj.worker != null) {
      if (!isPlainObject(snapshotObj.worker)) return { ok: false, reason: "merge_log_invalid" };
      workerNode = snapshotObj.worker;
    }
    if ("from_worker_node" in snapshotObj && snapshotObj.from_worker_node != null) {
      if (!isPlainObject(snapshotObj.from_worker_node)) return { ok: false, reason: "merge_log_invalid" };
      fromWorkerNode = snapshotObj.from_worker_node;
    }
  }

  const mergeRemoved = parsePositiveInt(mergeBlock?.removed_worker_nid);
  const mergeFrom = parsePositiveInt(mergeBlock?.from_worker_nid);
  const workerRemoved = parsePositiveInt(workerNode?.nid);
  const fromWorkerRemoved = parsePositiveInt(fromWorkerNode?.nid);
  const mergeKept = parsePositiveInt(mergeBlock?.kept_worker_nid);
  const legacyRemoved = parsePositiveInt(json.nid);

  if (
    (mergeRemoved.present && mergeRemoved.value === null) ||
    (mergeFrom.present && mergeFrom.value === null) ||
    (workerRemoved.present && workerRemoved.value === null) ||
    (fromWorkerRemoved.present && fromWorkerRemoved.value === null) ||
    (mergeKept.present && mergeKept.value === null) ||
    (legacyRemoved.present && legacyRemoved.value === null)
  ) {
    return { ok: false, reason: "merge_log_invalid" };
  }

  // Reject disagreements among snapshot removed-worker fields or between snapshot and legacy.
  const snapshotRemovedValues = [
    mergeRemoved.value,
    mergeFrom.value,
    workerRemoved.value,
    fromWorkerRemoved.value,
  ].filter((v): v is number => v !== null);
  const snapshotRemoved = snapshotRemovedValues[0] ?? null;
  if (snapshotRemoved !== null && snapshotRemovedValues.some((v) => v !== snapshotRemoved)) {
    return { ok: false, reason: "merge_log_invalid" };
  }
  if (
    snapshotRemoved !== null &&
    legacyRemoved.value !== null &&
    snapshotRemoved !== legacyRemoved.value
  ) {
    return { ok: false, reason: "merge_log_invalid" };
  }

  const removedNid = snapshotRemoved ?? legacyRemoved.value;
  if (removedNid === null) {
    return { ok: false, reason: "merge_log_invalid" };
  }

  const format: MergeLogFormat = snapshotRemoved !== null ? "snapshot" : "legacy";
  const handlers = references(node.fields.field_sirius_log_handler);
  if (handlers.length !== 1) {
    return { ok: false, reason: "merge_log_invalid", removedNid };
  }
  const keptNid = handlers[0];
  if (mergeKept.value !== null && mergeKept.value !== keptNid) {
    return { ok: false, reason: "merge_log_invalid", removedNid };
  }
  if (keptNid === removedNid) {
    return { ok: false, reason: "merge_log_invalid", removedNid };
  }

  return { ok: true, keptNid, removedNid, format };
}
