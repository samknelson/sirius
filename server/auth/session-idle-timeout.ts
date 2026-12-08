import { z } from "zod";
import type { IStorage } from "../storage";

export const SESSION_IDLE_TIMEOUT_VARIABLE = "session_idle_timeout";
export const SESSION_IDLE_TIMEOUT_MINUTES_MIN = 5;
export const SESSION_IDLE_TIMEOUT_MINUTES_MAX = 30 * 24 * 60;

export const sessionIdleTimeoutSchema = z.object({
  enabled: z.boolean(),
  timeoutMinutes: z
    .number()
    .int()
    .min(SESSION_IDLE_TIMEOUT_MINUTES_MIN)
    .max(SESSION_IDLE_TIMEOUT_MINUTES_MAX),
});

export type SessionIdleTimeoutSettings = z.infer<typeof sessionIdleTimeoutSchema>;

export const DEFAULT_SESSION_IDLE_TIMEOUT: SessionIdleTimeoutSettings = {
  enabled: false,
  timeoutMinutes: 60,
};

export const SESSION_IDLE_TIMEOUT_CACHE_TTL_MS = 30_000;

let cacheGeneration = 0;
let cachedSettings: {
  value: SessionIdleTimeoutSettings;
  cachedAt: number;
  expiresAt: number;
} | null = null;
let inFlightSettings: {
  generation: number;
  promise: Promise<SessionIdleTimeoutSettings>;
} | null = null;

export function invalidateSessionIdleTimeoutCache(): void {
  cacheGeneration++;
  cachedSettings = null;
  inFlightSettings = null;
}

export async function getSessionIdleTimeoutSettings(
  storage: Pick<IStorage, "variables">,
): Promise<SessionIdleTimeoutSettings> {
  const now = Date.now();
  if (
    cachedSettings &&
    now >= cachedSettings.cachedAt &&
    now < cachedSettings.expiresAt
  ) {
    return { ...cachedSettings.value };
  }

  if (inFlightSettings && inFlightSettings.generation === cacheGeneration) {
    return inFlightSettings.promise.then((value) => ({ ...value }));
  }

  const generation = cacheGeneration;
  const promise = (async (): Promise<SessionIdleTimeoutSettings> => {
    const variable = await storage.variables.getByName(SESSION_IDLE_TIMEOUT_VARIABLE);
    const parsed = variable ? sessionIdleTimeoutSchema.safeParse(variable.value) : null;
    const value = parsed?.success ? parsed.data : DEFAULT_SESSION_IDLE_TIMEOUT;
    if (cacheGeneration === generation) {
      const settledAt = Date.now();
      cachedSettings = {
        value: { ...value },
        cachedAt: settledAt,
        expiresAt: settledAt + SESSION_IDLE_TIMEOUT_CACHE_TTL_MS,
      };
    }
    return value;
  })();

  inFlightSettings = { generation, promise };
  try {
    const value = await promise;
    return { ...value };
  } finally {
    if (inFlightSettings?.generation === generation) {
      inFlightSettings = null;
    }
  }
}
