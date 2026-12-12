import { contentHashOf } from "./sync";

/** Employer Contributions hourly plugin-instance UUIDs, in precedence order (index 0 wins ties). */
export const ER_HOURLY_RATE_UUIDS: readonly string[] = [
  "54a9b912-1658-4d97-934a-d31b277f33b5",
  "8a1da7c9-359a-4e3e-bb24-8e4809dcef43",
  "0f5c5277-1f9c-4d40-8e92-d36c558143a1",
  "dbf243fa-5e7b-4844-b1c7-7a2de1d16e1a",
  "e367c62c-0933-4c8f-8b4f-0bb34ef3e1ea",
];

/** Hospitality Workforce Partnership hourly plugin-instance UUIDs, in precedence order. */
export const HWP_HOURLY_RATE_UUIDS: readonly string[] = [
  "029b60bf-4725-49f5-98f4-8468caab43f3", // UNITE HERE HWP
  "c8451889-f309-47e9-a678-e7767f2bef8d", // EVENT CENTER HWP
  "d1a35aeb-027a-4678-838b-b012538af557", // RESTAURANT + Kaiser Appeal HWP
];

/**
 * Strict decimal parse — accepts integers ("6"), standard decimals ("6.50"),
 * and leading-dot decimals (".14", used by S1 HWP rates), normalizing valid
 * numbers to four decimal places. Rejects colon typos ("6:75"), empty strings,
 * bare ".", trailing dots ("6."), negatives, and non-numeric inputs.
 */
export function parseRate(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return n.toFixed(4);
}

export interface AllowedBadRateEntry {
  shopNid: number;
  uuid: string;
  date: string;
  reason?: string;
}

/**
 * Explicit `(shopNid, uuid, date)` allow-list for confirmed unparseable S1
 * rate entries (for example, typos cleanly re-entered under another UUID).
 * Shipped empty so any unparseable rate fails the reject gate unless
 * explicitly verified and listed here.
 */
export const ALLOWED_BAD_RATE_ENTRIES: readonly AllowedBadRateEntry[] = [];

export interface ExtractedRateEntry {
  date: string;
  rate: string;
  uuid: string;
  ts: unknown;
}

export interface ShopRateExtractionReject {
  reason: "bad_json" | "bad_date" | "bad_rate" | "rate_conflict";
  detail: Record<string, unknown>;
}

export interface ShopRateExtractionResult {
  entries: ExtractedRateEntry[];
  sawAny: boolean;
  shopRejected: boolean;
  entriesSeen: number;
  entriesOtherUuid: number;
  entriesDeduped: number;
  tiesResolvedByPrecedence: number;
  badRates: number;
  badRatesAllowListed: number;
  rejects: ShopRateExtractionReject[];
}

function badRateKey(shopNid: number, uuid: string, date: string): string {
  return `${shopNid}|${uuid}|${date}`;
}

/**
 * Pure per-family rate extraction from a shop's `charge_plugins.settings`
 * object. Considers ONLY UUIDs in `allowedUuids` so ER and HWP rates are
 * strictly isolated and never reused across accounts.
 */
export function extractShopHourlyRatesForFamily(params: {
  shopNid: number;
  settings: Record<string, unknown>;
  allowedUuids: readonly string[];
  toYmd: (raw: string) => string | null;
  parseRate: (raw: unknown) => string | null;
  allowedBadRates?: readonly AllowedBadRateEntry[];
}): ShopRateExtractionResult {
  const rankMap = new Map(params.allowedUuids.map((u, i) => [u, i]));
  const allowedBadRateKeys = new Set(
    (params.allowedBadRates ?? ALLOWED_BAD_RATE_ENTRIES).map((entry) =>
      badRateKey(entry.shopNid, entry.uuid, entry.date),
    ),
  );
  const byDate = new Map<string, { rank: number; date: string; rate: string; uuid: string; ts: unknown }>();
  const rejects: ShopRateExtractionReject[] = [];
  let sawAny = false;
  let shopRejected = false;
  let entriesSeen = 0;
  let entriesOtherUuid = 0;
  let entriesDeduped = 0;
  let tiesResolvedByPrecedence = 0;
  let badRates = 0;
  let badRatesAllowListed = 0;

  for (const [uuid, cfgRaw] of Object.entries(params.settings)) {
    let cfg: unknown = cfgRaw;
    if (typeof cfg === "string") {
      try {
        cfg = JSON.parse(cfg);
      } catch {
        rejects.push({ reason: "bad_json", detail: { nid: params.shopNid, uuid } });
        shopRejected = true;
        continue;
      }
    }
    const history = (cfg as { rates?: { history?: unknown } } | null)?.rates?.history;
    if (!Array.isArray(history) || history.length === 0) continue;
    const rank = rankMap.get(uuid);
    if (rank === undefined) {
      entriesOtherUuid += history.length;
      continue;
    }
    for (const h of history) {
      entriesSeen++;
      sawAny = true;
      const rawDate = (h as { date?: unknown } | null)?.date;
      const ymd = typeof rawDate === "string" ? params.toYmd(rawDate) : null;
      if (!ymd) {
        rejects.push({ reason: "bad_date", detail: { nid: params.shopNid, uuid, date: String(rawDate) } });
        continue;
      }
      const rate = params.parseRate((h as { rate?: unknown } | null)?.rate);
      if (rate == null) {
        if (allowedBadRateKeys.has(badRateKey(params.shopNid, uuid, ymd))) {
          badRatesAllowListed++;
        } else {
          badRates++;
          rejects.push({ reason: "bad_rate", detail: { nid: params.shopNid, uuid, date: ymd } });
        }
        continue;
      }
      const ts = (h as { ts?: unknown } | null)?.ts ?? null;
      const cur = byDate.get(ymd);
      if (!cur) {
        byDate.set(ymd, { rank, date: ymd, rate, uuid, ts });
      } else if (cur.rate === rate) {
        entriesDeduped++;
      } else if (cur.rank === rank) {
        rejects.push({ reason: "rate_conflict", detail: { nid: params.shopNid, uuid, date: ymd } });
        shopRejected = true;
      } else if (rank < cur.rank) {
        byDate.set(ymd, { rank, date: ymd, rate, uuid, ts });
        tiesResolvedByPrecedence++;
      } else {
        tiesResolvedByPrecedence++;
      }
    }
  }

  const entries = [...byDate.values()]
    .map(({ date, rate, uuid, ts }) => ({ date, rate, uuid, ts }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  return {
    entries,
    sawAny,
    shopRejected,
    entriesSeen,
    entriesOtherUuid,
    entriesDeduped,
    tiesResolvedByPrecedence,
    badRates,
    badRatesAllowListed,
    rejects,
  };
}

export interface FamilyZeroLoadedCheckInput {
  family: "er" | "hwp";
  entriesSeen: number;
  employersLoaded: number;
  fastPathSkips: number;
}

export interface FamilyZeroLoadedCheckResult {
  ok: boolean;
  message?: string;
}

/**
 * Fail closed when an enabled rate family saw entries in S1 but produced zero
 * loaded and zero fast-path-verified employers. Steady-state incremental
 * re-runs that fast-path-skip all unchanged employers still pass.
 */
export function checkFamilyZeroLoadedGuard(
  input: FamilyZeroLoadedCheckInput,
): FamilyZeroLoadedCheckResult {
  if (input.entriesSeen > 0 && input.employersLoaded + input.fastPathSkips === 0) {
    return {
      ok: false,
      message:
        `VERIFY (${input.family}): saw ${input.entriesSeen} rate entries in S1 ` +
        `but loaded 0 employers and fast-path-verified 0 employers`,
    };
  }
  return { ok: true };
}

export interface ExistingEmployerRate {
  effectiveYmd: string;
  rate: string;
  data: unknown;
}

export interface DesiredEmployerRate {
  date: string;
  rate: string;
}

export interface EmployerRateSnapshotRow {
  employerId: string;
  effectiveYmd: string;
  rate: string;
  data: unknown;
}

export interface EmployerRateSnapshot {
  rowCount: number;
  migrationOwnedRows: number;
  digest: string;
}

export function buildEmployerRateSnapshot(
  rows: EmployerRateSnapshotRow[],
): EmployerRateSnapshot {
  const normalized = rows
    .map((row) => ({
      employerId: row.employerId,
      effectiveYmd: row.effectiveYmd,
      rate: Number(row.rate).toFixed(4),
    }))
    .sort((a, b) =>
      a.employerId.localeCompare(b.employerId) ||
      a.effectiveYmd.localeCompare(b.effectiveYmd) ||
      a.rate.localeCompare(b.rate),
    );
  return {
    rowCount: normalized.length,
    migrationOwnedRows: rows.filter(
      (row) => (row.data as { source?: unknown } | null)?.source === "s1-migration",
    ).length,
    digest: contentHashOf(normalized),
  };
}

export function evaluateEmployerRateDurability(
  expected: EmployerRateSnapshot,
  actual: EmployerRateSnapshot,
): { status: "pass" | "fail"; failures: string[] } {
  const failures: string[] = [];
  if (actual.rowCount !== expected.rowCount) {
    failures.push(
      `hourly account row count changed after loader verification (${expected.rowCount} -> ${actual.rowCount})`,
    );
  }
  if (actual.digest !== expected.digest) {
    failures.push("hourly account employer/date/rate digest changed after loader verification");
  }
  if (actual.migrationOwnedRows !== expected.migrationOwnedRows) {
    failures.push(
      `migration-owned row count changed after loader verification (${expected.migrationOwnedRows} -> ${actual.migrationOwnedRows})`,
    );
  }
  return { status: failures.length === 0 ? "pass" : "fail", failures };
}

/**
 * A consumed fingerprint is only a safe fast path while the target still
 * contains every desired rate and no stale migration-owned dates.
 */
export function employerRatesMatchDesired(
  existing: ExistingEmployerRate[],
  desired: DesiredEmployerRate[],
): boolean {
  const desiredDates = new Set(desired.map((entry) => entry.date));
  const existingByDate = new Map(existing.map((row) => [row.effectiveYmd, row]));

  for (const entry of desired) {
    const row = existingByDate.get(entry.date);
    if (!row || Number(row.rate) !== Number(entry.rate)) return false;
  }

  return !existing.some(
    (row) =>
      (row.data as { source?: unknown } | null)?.source === "s1-migration" &&
      !desiredDates.has(row.effectiveYmd),
  );
}