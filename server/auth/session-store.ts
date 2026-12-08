import session from "express-session";
import { logger } from "../logger";
import { storage } from "../storage";
import { createHash } from "node:crypto";
import {
  getSessionIdleTimeoutSettings,
  type SessionIdleTimeoutSettings,
} from "./session-idle-timeout";
import { currentSessionAccounts } from "./account-authority";
import { getRequestContext } from "../middleware/request-context";
import { normalizeSessionIp } from "./session-ip";
import { suppliedSessionUserAgent } from "@shared/session-device";

const getStorage = () => storage;
type ObservedSessionData = session.SessionData & { _presentationObserved?: string };
const observedKey = (sid: string) => createHash("sha256").update(sid).digest("hex");

/**
 * Default window during which unchanged rolling `touch()` calls on an
 * authenticated session skip rewriting Postgres. Well below the 5-minute
 * minimum idle timeout so idle enforcement and warnings remain accurate
 * while parallel page-load GETs avoid contending on `users`/`sessions`
 * `FOR UPDATE` row locks.
 */
export const DEFAULT_SESSION_TOUCH_THROTTLE_MS = 30_000;
const MAX_RECENT_TOUCH_ENTRIES = 1_000;

/**
 * express-session Store backed by the storage layer (storage.sessions.*),
 * replacing connect-pg-simple so all `sessions` table access goes through
 * the usual storage path (Drizzle on the shared db.ts pool).
 *
 * Semantics mirror connect-pg-simple:
 * - The row's `expire` comes from `sess.cookie.expires` when present
 *   (express-session sets it from cookie.maxAge), falling back to now + ttl.
 * - `get` only returns unexpired rows.
 * - `touch` rolls the expiry forward (rolling sessions stay alive), throttled
 *   for unchanged authenticated sessions within `touchThrottleMs`.
 * - Expired-row pruning is handled by the `session-prune` cron plugin, not
 *   an in-store interval.
 */
export class StorageSessionStore extends session.Store {
  private readonly ttlMs: number;
  private readonly touchThrottleMs: number;
  private readonly recentTouches = new Map<string, number>();

  constructor(options: { ttlMs: number; touchThrottleMs?: number }) {
    super();
    this.ttlMs = options.ttlMs;
    this.touchThrottleMs = options.touchThrottleMs ?? DEFAULT_SESSION_TOUCH_THROTTLE_MS;
  }

  private getExpireTime(sess: session.SessionData): Date {
    const expires = sess?.cookie?.expires;
    if (expires) {
      const d = new Date(expires);
      if (!isNaN(d.getTime())) return d;
    }
    return new Date(Date.now() + this.ttlMs);
  }

  private getAcceptedActivityExpireTime(
    settings: SessionIdleTimeoutSettings,
  ): Date {
    const durationMs = settings.enabled
      ? Math.min(this.ttlMs, settings.timeoutMinutes * 60_000)
      : this.ttlMs;
    return new Date(Date.now() + durationMs);
  }

  private isAuthenticated(sess: session.SessionData): boolean {
    return Boolean((sess as any)?.passport?.user);
  }

  private hasClientDetailsChanged(sess: session.SessionData): boolean {
    const reqCtx = getRequestContext();
    const previousIp = normalizeSessionIp((sess as any)._sessionClientIp);
    const currentIp = normalizeSessionIp(reqCtx?.ipAddress) ?? previousIp;
    if (currentIp !== previousIp) return true;
    const previousUserAgent = suppliedSessionUserAgent((sess as any)._sessionClientUserAgent);
    const currentUserAgent = suppliedSessionUserAgent(reqCtx?.userAgent) ?? previousUserAgent;
    return currentUserAgent !== previousUserAgent;
  }

  private getRecentTouch(sid: string, now: number): number | undefined {
    const recorded = this.recentTouches.get(sid);
    if (recorded === undefined) return undefined;
    if (now < recorded || now - recorded >= this.touchThrottleMs) {
      this.recentTouches.delete(sid);
      return undefined;
    }
    return recorded;
  }

  private recordRecentTouch(sid: string, now: number): void {
    if (this.touchThrottleMs <= 0) return;
    this.recentTouches.delete(sid);
    this.recentTouches.set(sid, now);
    if (this.recentTouches.size > MAX_RECENT_TOUCH_ENTRIES) {
      const cutoff = now - this.touchThrottleMs;
      for (const [key, ts] of this.recentTouches) {
        if (ts < cutoff || this.recentTouches.size > MAX_RECENT_TOUCH_ENTRIES) {
          this.recentTouches.delete(key);
        } else {
          break;
        }
      }
    }
  }

  private async applyAuthenticatedActivity(
    sid: string,
    sess: session.SessionData,
    settings: SessionIdleTimeoutSettings,
    mode: "read" | "save" | "touch",
  ): Promise<session.SessionData | null> {
    if (!this.isAuthenticated(sess)) return sess;

    const now = Date.now();
    const previous = Date.parse((sess as any).sessionIdleLastActivityAt ?? "");
    if (
      settings.enabled &&
      Number.isFinite(previous) &&
      now - previous > settings.timeoutMinutes * 60_000
    ) {
      this.recentTouches.delete(sid);
      await getStorage().sessions.deleteSession(sid, "idle timeout");
      return null;
    }

    if (mode === "read") return sess;

    if (
      mode === "touch" &&
      this.touchThrottleMs > 0 &&
      !this.hasClientDetailsChanged(sess)
    ) {
      const recent = this.getRecentTouch(sid, now);
      const latestActivity = Math.max(
        Number.isFinite(previous) ? previous : -Infinity,
        recent ?? -Infinity,
      );
      if (Number.isFinite(latestActivity)) {
        const elapsed = now - latestActivity;
        if (elapsed >= 0 && elapsed < this.touchThrottleMs) {
          return sess;
        }
      }
    }

    const claimedSlot = mode === "touch" && this.touchThrottleMs > 0;
    if (claimedSlot) this.recordRecentTouch(sid, now);

    (sess as any).sessionIdleLastActivityAt = new Date(now).toISOString();
    const expire = this.getAcceptedActivityExpireTime(settings);
    sess.cookie.expires = expire;
    const { _presentationObserved, ...payload } = sess as ObservedSessionData;
    try {
      await getStorage().sessions.upsertSession(sid, payload, expire,
        _presentationObserved === observedKey(sid));
      this.recordRecentTouch(sid, now);
    } catch (err) {
      if (claimedSlot && this.recentTouches.get(sid) === now) {
        this.recentTouches.delete(sid);
      }
      throw err;
    }
    return sess;
  }

  get(sid: string, callback: (err: unknown, session?: session.SessionData | null) => void): void {
    getStorage().sessions.getSessionData(sid)
      .then(async (value: unknown) => {
        const sess = value as session.SessionData | undefined;
        if (!sess) return null;
        if (this.isAuthenticated(sess) && !await currentSessionAccounts(sess)) return null;
        const settings = await getSessionIdleTimeoutSettings(getStorage());
        return this.applyAuthenticatedActivity(sid, sess, settings, "read");
      })
      .then((sess) => callback(null, sess
        ? { ...sess, _presentationObserved: observedKey(sid) } as ObservedSessionData
        : null))
      .catch((err: unknown) => {
        logger.error("Session store get failed", { service: "session-store", error: err instanceof Error ? err.message : String(err) });
        callback(err);
      });
  }

  set(sid: string, sess: session.SessionData, callback?: (err?: unknown) => void): void {
    Promise.resolve()
      .then(async () => {
        if ((sess as any).sessionIdleReadOnlyCheck) {
          delete (sess as any).sessionIdleReadOnlyCheck;
          return;
        }
        if (!this.isAuthenticated(sess)) {
          const { _presentationObserved, ...payload } = sess as ObservedSessionData;
          await getStorage().sessions.upsertSession(sid, payload, this.getExpireTime(sess),
            _presentationObserved === observedKey(sid));
          return;
        }
        const settings = await getSessionIdleTimeoutSettings(getStorage());
        await this.applyAuthenticatedActivity(sid, sess, settings, "save");
      })
      .then(() => callback?.())
      .catch((err: unknown) => {
        logger.error("Session store set failed", { service: "session-store", error: err instanceof Error ? err.message : String(err) });
        callback?.(err);
      });
  }

  destroy(sid: string, callback?: (err?: unknown) => void): void {
    this.recentTouches.delete(sid);
    getStorage().sessions.deleteSession(sid, "logout")
      .then(() => callback?.())
      .catch((err: unknown) => {
        logger.error("Session store destroy failed", { service: "session-store", error: err instanceof Error ? err.message : String(err) });
        callback?.(err);
      });
  }

  touch(sid: string, sess: session.SessionData, callback?: (err?: unknown) => void): void {
    Promise.resolve()
      .then(async () => {
        if ((sess as any).sessionIdleReadOnlyCheck) {
          delete (sess as any).sessionIdleReadOnlyCheck;
          return;
        }
        if (!this.isAuthenticated(sess)) {
          // Observe a persisted anonymous session's IP without renewing its
          // expiry or creating a row for an uninitialized session.
          await getStorage().sessions.touchSession(sid, this.getExpireTime(sess), { ipOnly: true });
          return;
        }
        const settings = await getSessionIdleTimeoutSettings(getStorage());
        await this.applyAuthenticatedActivity(sid, sess, settings, "touch");
      })
      .then(() => callback?.())
      .catch((err: unknown) => {
        logger.error("Session store touch failed", { service: "session-store", error: err instanceof Error ? err.message : String(err) });
        callback?.(err);
      });
  }
}
