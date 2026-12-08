import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  settingValue: undefined as unknown,
  sessionData: undefined as unknown,
  getByName: vi.fn(),
  getSessionData: vi.fn(),
  upsertSession: vi.fn(),
  deleteSession: vi.fn(),
  touchSession: vi.fn(),
}));

vi.mock("../../server/storage", () => ({
  storage: {
    users: { getUser: async (id: string) => ({ id, isActive: true, sessionVersion: 0 }) },
    variables: { getByName: fakes.getByName },
    sessions: {
      getSessionData: fakes.getSessionData,
      upsertSession: fakes.upsertSession,
      deleteSession: fakes.deleteSession,
      touchSession: fakes.touchSession,
    },
  },
}));

import {
  DEFAULT_SESSION_TOUCH_THROTTLE_MS,
  StorageSessionStore,
} from "../../server/auth/session-store";
import {
  DEFAULT_SESSION_IDLE_TIMEOUT,
  getSessionIdleTimeoutSettings,
  invalidateSessionIdleTimeoutCache,
  SESSION_IDLE_TIMEOUT_CACHE_TTL_MS,
  sessionIdleTimeoutSchema,
} from "../../server/auth/session-idle-timeout";
import { requestContext } from "../../server/middleware/request-context";

const NOW = new Date("2026-09-21T12:00:00.000Z");

function authenticatedSession(lastActivity?: string, extras?: Record<string, unknown>): any {
  return {
    cookie: { expires: new Date(NOW.getTime() + 7 * 24 * 60 * 60_000) },
    passport: { user: { dbUser: { id: "user-1" } } },
    ...(lastActivity ? { sessionIdleLastActivityAt: lastActivity } : {}),
    ...extras,
  };
}

function getSession(store: StorageSessionStore): Promise<any> {
  return new Promise((resolve, reject) => {
    store.get("sid-1", (error, session) => (error ? reject(error) : resolve(session)));
  });
}

function setSession(store: StorageSessionStore, session: any): Promise<void> {
  return new Promise((resolve, reject) => {
    store.set("sid-1", session, (error) => (error ? reject(error) : resolve()));
  });
}

function touchSession(store: StorageSessionStore, session: any): Promise<void> {
  return new Promise((resolve, reject) => {
    store.touch("sid-1", session, (error) => (error ? reject(error) : resolve()));
  });
}

describe("session idle timeout settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    invalidateSessionIdleTimeoutCache();
    fakes.settingValue = undefined;
    fakes.sessionData = undefined;
    fakes.getByName.mockImplementation(async () =>
      fakes.settingValue === undefined
        ? undefined
        : { id: "variable-1", name: "session_idle_timeout", value: fakes.settingValue },
    );
    fakes.getSessionData.mockImplementation(async () => fakes.sessionData);
    fakes.upsertSession.mockResolvedValue({ created: false });
    fakes.deleteSession.mockResolvedValue({ deleted: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    invalidateSessionIdleTimeoutCache();
  });

  it("defaults safely when the row is missing or malformed", async () => {
    await expect(getSessionIdleTimeoutSettings({ variables: { getByName: fakes.getByName } } as any))
      .resolves.toEqual(DEFAULT_SESSION_IDLE_TIMEOUT);
    invalidateSessionIdleTimeoutCache();
    fakes.settingValue = { enabled: true, timeoutMinutes: "60" };
    await expect(getSessionIdleTimeoutSettings({ variables: { getByName: fakes.getByName } } as any))
      .resolves.toEqual(DEFAULT_SESSION_IDLE_TIMEOUT);
  });

  it("caches settings within the TTL, coalesces concurrent reads, and invalidates immediately", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 20 };
    const vars = { variables: { getByName: fakes.getByName } } as any;

    const concurrent = await Promise.all([
      getSessionIdleTimeoutSettings(vars),
      getSessionIdleTimeoutSettings(vars),
      getSessionIdleTimeoutSettings(vars),
    ]);
    expect(concurrent).toEqual([
      { enabled: true, timeoutMinutes: 20 },
      { enabled: true, timeoutMinutes: 20 },
      { enabled: true, timeoutMinutes: 20 },
    ]);
    expect(fakes.getByName).toHaveBeenCalledTimes(1);

    // Within TTL: served from cache without hitting variables again.
    vi.advanceTimersByTime(SESSION_IDLE_TIMEOUT_CACHE_TTL_MS - 1_000);
    await expect(getSessionIdleTimeoutSettings(vars))
      .resolves.toEqual({ enabled: true, timeoutMinutes: 20 });
    expect(fakes.getByName).toHaveBeenCalledTimes(1);

    // After TTL expires: refetches.
    fakes.settingValue = { enabled: true, timeoutMinutes: 45 };
    vi.advanceTimersByTime(1_000);
    await expect(getSessionIdleTimeoutSettings(vars))
      .resolves.toEqual({ enabled: true, timeoutMinutes: 45 });
    expect(fakes.getByName).toHaveBeenCalledTimes(2);

    // Explicit write invalidation clears the cache immediately before TTL expiry.
    fakes.settingValue = { enabled: false, timeoutMinutes: 60 };
    invalidateSessionIdleTimeoutCache();
    await expect(getSessionIdleTimeoutSettings(vars))
      .resolves.toEqual({ enabled: false, timeoutMinutes: 60 });
    expect(fakes.getByName).toHaveBeenCalledTimes(3);
  });

  it("does not cache a stale in-flight read after invalidation", async () => {
    let resolveFirst!: (val: unknown) => void;
    fakes.getByName.mockImplementationOnce(
      () => new Promise((resolve) => { resolveFirst = resolve; }),
    );
    const vars = { variables: { getByName: fakes.getByName } } as any;

    const staleRead = getSessionIdleTimeoutSettings(vars);
    invalidateSessionIdleTimeoutCache();
    fakes.settingValue = { enabled: true, timeoutMinutes: 15 };
    resolveFirst({ id: "variable-1", name: "session_idle_timeout", value: { enabled: false, timeoutMinutes: 60 } });
    await staleRead;

    await expect(getSessionIdleTimeoutSettings(vars))
      .resolves.toEqual({ enabled: true, timeoutMinutes: 15 });
    expect(fakes.getByName).toHaveBeenCalledTimes(2);
  });

  it("validates explicit duration bounds", () => {
    expect(sessionIdleTimeoutSchema.safeParse({ enabled: true, timeoutMinutes: 5 }).success).toBe(true);
    expect(sessionIdleTimeoutSchema.safeParse({ enabled: true, timeoutMinutes: 43200 }).success).toBe(true);
    expect(sessionIdleTimeoutSchema.safeParse({ enabled: true, timeoutMinutes: 4 }).success).toBe(false);
    expect(sessionIdleTimeoutSchema.safeParse({ enabled: true, timeoutMinutes: 5.5 }).success).toBe(false);
  });

  it("accepts a pre-existing authenticated session without treating the read as activity", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    fakes.sessionData = authenticatedSession();

    const result = await getSession(new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 }));

    expect(result.sessionIdleLastActivityAt).toBeUndefined();
    expect(fakes.upsertSession).not.toHaveBeenCalled();
    expect(fakes.deleteSession).not.toHaveBeenCalled();
  });

  it("checks accepted activity without rolling it during session loading", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    fakes.sessionData = authenticatedSession(new Date(NOW.getTime() - 10 * 60_000).toISOString());

    await getSession(new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 }));

    expect(fakes.upsertSession).not.toHaveBeenCalled();
  });

  it("observes an anonymous session IP without rolling expiry or recreating a session", async () => {
    const expire = new Date(NOW.getTime() + 60_000);
    await touchSession(new StorageSessionStore({ ttlMs: 60_000 }), { cookie: { expires: expire } });
    expect(fakes.touchSession).toHaveBeenCalledWith("sid-1", expire, { ipOnly: true });
    expect(fakes.upsertSession).not.toHaveBeenCalled();
  });

  it("does not observe IP on an anonymous read-only idle-status poll", async () => {
    await touchSession(new StorageSessionStore({ ttlMs: 60_000 }), {
      cookie: {}, sessionIdleReadOnlyCheck: true,
    });
    expect(fakes.touchSession).not.toHaveBeenCalled();
    expect(fakes.upsertSession).not.toHaveBeenCalled();
  });

  it("rejects an idle session without renewing it", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    fakes.sessionData = authenticatedSession(new Date(NOW.getTime() - 31 * 60_000).toISOString());

    await expect(getSession(new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 })))
      .resolves.toBeNull();
    expect(fakes.deleteSession).toHaveBeenCalledWith("sid-1", "idle timeout");
    expect(fakes.upsertSession).not.toHaveBeenCalled();
  });

  it("uses the current setting so enabling or shortening applies immediately", async () => {
    fakes.sessionData = authenticatedSession(new Date(NOW.getTime() - 45 * 60_000).toISOString());
    fakes.settingValue = { enabled: false, timeoutMinutes: 60 };
    const store = new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 });
    await expect(getSession(store)).resolves.not.toBeNull();

    fakes.sessionData = authenticatedSession(new Date(NOW.getTime() - 45 * 60_000).toISOString());
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    invalidateSessionIdleTimeoutCache();
    await expect(getSession(store)).resolves.toBeNull();
  });

  it("keeps the configured session lifetime as the expiry upper bound", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 43200 };
    fakes.sessionData = authenticatedSession(new Date(NOW.getTime() - 60_000).toISOString());
    const ttlMs = 7 * 24 * 60 * 60_000;

    await touchSession(new StorageSessionStore({ ttlMs }), fakes.sessionData);

    expect(fakes.upsertSession.mock.calls[0][2]).toEqual(new Date(NOW.getTime() + ttlMs));
  });

  it("does not renew a read-only idle status check", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    const session = {
      ...authenticatedSession(new Date(NOW.getTime() - 10 * 60_000).toISOString()),
      sessionIdleReadOnlyCheck: true,
    };

    await touchSession(new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 }), session);

    expect(session.sessionIdleReadOnlyCheck).toBeUndefined();
    expect(fakes.upsertSession).not.toHaveBeenCalled();
  });

  it("does not create or refresh anonymous sessions", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    fakes.sessionData = { cookie: {} };

    await expect(getSession(new StorageSessionStore({ ttlMs: 60_000 })))
      .resolves.toEqual({ cookie: {}, _presentationObserved: expect.any(String) });
    expect(fakes.upsertSession).not.toHaveBeenCalled();
    expect(fakes.deleteSession).not.toHaveBeenCalled();
  });

  it("throttles unchanged rolling touch writes within the throttle window and writes after it elapses", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    const store = new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 });
    const session = authenticatedSession(new Date(NOW.getTime() - 5_000).toISOString(), {
      _sessionClientIp: "198.51.100.10",
      _sessionClientUserAgent: "Browser/1.0",
    });

    await requestContext.run({ ipAddress: "198.51.100.10", userAgent: "Browser/1.0" }, () =>
      touchSession(store, session),
    );
    expect(fakes.upsertSession).not.toHaveBeenCalled();

    // Advance past the throttle window: touch persists once.
    vi.advanceTimersByTime(DEFAULT_SESSION_TOUCH_THROTTLE_MS);
    await requestContext.run({ ipAddress: "198.51.100.10", userAgent: "Browser/1.0" }, () =>
      touchSession(store, session),
    );
    expect(fakes.upsertSession).toHaveBeenCalledTimes(1);
  });

  it("coalesces parallel touch calls after a quiet gap into a single upsert", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    const store = new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 });
    const staleLastActivity = new Date(NOW.getTime() - 2 * DEFAULT_SESSION_TOUCH_THROTTLE_MS).toISOString();

    await requestContext.run({ ipAddress: "198.51.100.10", userAgent: "Browser/1.0" }, () =>
      Promise.all(
        Array.from({ length: 8 }, () =>
          touchSession(
            store,
            authenticatedSession(staleLastActivity, {
              _sessionClientIp: "198.51.100.10",
              _sessionClientUserAgent: "Browser/1.0",
            }),
          ),
        ),
      ),
    );

    expect(fakes.upsertSession).toHaveBeenCalledTimes(1);
  });

  it("persists immediately on touch when client IP or User-Agent changes within the throttle window", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    const store = new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 });
    const recentActivity = new Date(NOW.getTime() - 1_000).toISOString();

    await requestContext.run({ ipAddress: "203.0.113.55", userAgent: "Browser/1.0" }, () =>
      touchSession(
        store,
        authenticatedSession(recentActivity, {
          _sessionClientIp: "198.51.100.10",
          _sessionClientUserAgent: "Browser/1.0",
        }),
      ),
    );
    expect(fakes.upsertSession).toHaveBeenCalledTimes(1);

    await requestContext.run({ ipAddress: "198.51.100.10", userAgent: "Browser/2.0" }, () =>
      touchSession(
        store,
        authenticatedSession(recentActivity, {
          _sessionClientIp: "198.51.100.10",
          _sessionClientUserAgent: "Browser/1.0",
        }),
      ),
    );
    expect(fakes.upsertSession).toHaveBeenCalledTimes(2);
  });

  it("never throttles explicit session saves (set) even within the throttle window", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    const store = new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 });
    const session = authenticatedSession(new Date(NOW.getTime() - 1_000).toISOString(), {
      _sessionClientIp: "198.51.100.10",
      _sessionClientUserAgent: "Browser/1.0",
    });

    await requestContext.run({ ipAddress: "198.51.100.10", userAgent: "Browser/1.0" }, () =>
      setSession(store, session),
    );
    expect(fakes.upsertSession).toHaveBeenCalledTimes(1);
  });

  it("releases the throttle slot when a touch write fails so a later request retries", async () => {
    fakes.settingValue = { enabled: true, timeoutMinutes: 30 };
    const store = new StorageSessionStore({ ttlMs: 7 * 24 * 60 * 60_000 });
    const staleLastActivity = new Date(NOW.getTime() - 2 * DEFAULT_SESSION_TOUCH_THROTTLE_MS).toISOString();

    fakes.upsertSession.mockRejectedValueOnce(new Error("transient db error"));
    await expect(touchSession(store, authenticatedSession(staleLastActivity))).rejects.toThrow("transient db error");

    fakes.upsertSession.mockResolvedValueOnce({ created: false });
    await touchSession(store, authenticatedSession(staleLastActivity));
    expect(fakes.upsertSession).toHaveBeenCalledTimes(2);
  });
});
