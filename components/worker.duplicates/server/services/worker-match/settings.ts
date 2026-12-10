import { z } from "zod";
import {
  WORKER_MATCH_SETTING_VARIABLES,
  WORKER_MATCH_STOP_LEVELS,
  WORKER_MATCH_UPLOAD_MODES,
  type WorkerMatchStopLevel,
  type WorkerMatchUploadMode,
} from "@shared/worker-identity";
import { logger } from "../../../../../server/logger";

/**
 * Admin-only upload settings for duplicate-worker handling (v2 spec,
 * section 3). One source of truth: these variables replace the old
 * WORKER_MATCH_UPLOAD_BLOCKING_ENABLED environment variable.
 *
 * - `workerMatch.uploadMode`: unset = today's behaviour (matches are
 *   warnings, nothing waits); `post_and_flag` = hours post under the
 *   provisional decision and the row goes to Worker Identity Review;
 *   `stop_and_resolve` = the employer's upload waits on flagged rows at the
 *   stop levels.
 * - `workerMatch.stopLevels`: which match levels stop in stop mode
 *   (default Strong only).
 * - `workerMatch.allowInvalidTaxId`: applies in every upload mode (default
 *   off) — when off, a row with an invalid tax ID and no match fails
 *   validation; when on, it may still post (new worker, no SSN).
 * - `workerMatch.fundContactPhone` / `workerMatch.fundContactEmail`: shown
 *   to employers in "contact the fund" messages.
 *
 * Variable values are validated by the variable registry on write. Reads are
 * cached briefly in memory: the sync reader serves feed-processing hooks
 * that cannot await, refreshing in the background (a change reaches other
 * processes within CACHE_MS); a write in this process invalidates at once.
 */

export const workerMatchUploadModeSchema = z.enum(WORKER_MATCH_UPLOAD_MODES).nullable();
export const workerMatchStopLevelsSchema = z
  .array(z.enum(WORKER_MATCH_STOP_LEVELS))
  .min(1, "Choose at least one level")
  .transform((levels) => Array.from(new Set(levels)));
export const workerMatchAllowInvalidTaxIdSchema = z.boolean();
export const workerMatchFundContactPhoneSchema = z.string().trim().max(50);
export const workerMatchFundContactEmailSchema = z.union([z.literal(""), z.string().trim().email().max(254)]);

export interface WorkerMatchSettings {
  /** Null = not set: today's behaviour. */
  uploadMode: WorkerMatchUploadMode | null;
  stopLevels: WorkerMatchStopLevel[];
  allowInvalidTaxId: boolean;
  fundContactPhone: string | null;
  fundContactEmail: string | null;
}

export const DEFAULT_WORKER_MATCH_SETTINGS: Readonly<WorkerMatchSettings> = Object.freeze({
  uploadMode: null,
  stopLevels: ["strong"] as WorkerMatchStopLevel[],
  allowInvalidTaxId: false,
  fundContactPhone: null,
  fundContactEmail: null,
});

const CACHE_MS = 30_000;
let cache: { value: WorkerMatchSettings; loadedAt: number } | null = null;
let inflight: Promise<WorkerMatchSettings> | null = null;

function parseOr<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, value: unknown, fallback: T): T {
  if (value === undefined || value === null) return fallback;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

/** Build settings from raw variable values (missing/invalid → defaults). Pure. */
export function parseWorkerMatchSettings(raw: Partial<Record<keyof typeof WORKER_MATCH_SETTING_VARIABLES, unknown>>): WorkerMatchSettings {
  const d = DEFAULT_WORKER_MATCH_SETTINGS;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    uploadMode: parseOr(workerMatchUploadModeSchema, raw.uploadMode, d.uploadMode),
    stopLevels: parseOr(workerMatchStopLevelsSchema, raw.stopLevels, [...d.stopLevels]),
    allowInvalidTaxId: parseOr(workerMatchAllowInvalidTaxIdSchema, raw.allowInvalidTaxId, d.allowInvalidTaxId),
    fundContactPhone: text(raw.fundContactPhone),
    fundContactEmail: text(raw.fundContactEmail),
  };
}

async function load(): Promise<WorkerMatchSettings> {
  const { storage } = await import("../../../../../server/storage");
  const raw: Partial<Record<keyof typeof WORKER_MATCH_SETTING_VARIABLES, unknown>> = {};
  for (const [key, name] of Object.entries(WORKER_MATCH_SETTING_VARIABLES)) {
    const variable = await storage.variables.getByName(name);
    raw[key as keyof typeof WORKER_MATCH_SETTING_VARIABLES] = variable?.value;
  }
  const value = parseWorkerMatchSettings(raw);
  cache = { value, loadedAt: Date.now() };
  return value;
}

function refresh(): Promise<WorkerMatchSettings> {
  if (!inflight) {
    inflight = load().finally(() => { inflight = null; });
  }
  return inflight;
}

/** Current settings (fresh within CACHE_MS). */
export async function getWorkerMatchSettings(): Promise<WorkerMatchSettings> {
  if (cache && Date.now() - cache.loadedAt < CACHE_MS) return cache.value;
  return refresh();
}

/**
 * Last loaded settings, for code that cannot await. Starts a background
 * refresh when stale. Before the first load it answers the defaults (today's
 * behaviour), so callers on a path that can await should prefer
 * getWorkerMatchSettings — or call it first to prime the cache.
 */
export function getWorkerMatchSettingsSync(): WorkerMatchSettings {
  if (!cache || Date.now() - cache.loadedAt >= CACHE_MS) {
    refresh().catch((error) => logger.warn("Failed to load worker match settings", { error: String(error) }));
  }
  return cache?.value ?? { ...DEFAULT_WORKER_MATCH_SETTINGS, stopLevels: [...DEFAULT_WORKER_MATCH_SETTINGS.stopLevels] };
}

/** Drop the cache (a settings write in this process). */
export function invalidateWorkerMatchSettings(): void {
  cache = null;
}
