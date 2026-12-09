import { createNoopValidator } from '../utils/validation';
import { defineStorage, getStorage } from "../registry";
import { storageLogger } from "../../logger";
import { getClient, runInTransaction, onAfterCommit, runOutsideTransaction } from '../transaction-context';
import { allowInMaintenanceMode } from '../maintenance';
import { sessions } from "@shared/schema";
import { readMaskState, preserveMaskState, type MaskPolicy } from "@shared/privacy/mask-mode";
import { lockMaskComponent, readMaskComponent } from "./mask-component";
import { eq, sql } from "drizzle-orm";
import type { StorageLoggingConfig } from "../middleware/logging";
import { getRequestContext } from "../../middleware/request-context";
import { suppliedSessionUserAgent } from "@shared/session-device";
import { normalizeSessionIp } from "../../auth/session-ip";
import { getSessionAuthenticationContext } from "../../auth/session-authentication-context";
import { eventBus, EventType, type EventPayloadMap } from "../../services/event-bus";
import { logger } from "../../logger";
import { randomUUID } from "node:crypto";
import { endSessionSocketAuthority, sessionSocketIdentity } from "../../auth/socket-authority";
import { lockSessionAccounts } from "../session-account-authority";

/**
 * Stub validator - add validation logic here when needed
 */
export const validate = createNoopValidator();

export interface SessionWithUser {
  sid: string;
  expire: Date;
  userId: string | null;
  userEmail: string | null;
  userFirstName: string | null;
  userLastName: string | null;
}

export interface SessionStorage {
  /** Row-locked CAS; never accepts arbitrary session fields. */
  transitionMaskMode(sid: string, expectedRevision: number, mode: "on" | "off"): Promise<MaskPolicy | null>;
  getSessions(): Promise<SessionWithUser[]>;
  /**
   * Delete one session row. Logged ("Deleted session ..."); the optional
   * `reason` (e.g. 'expired', 'logout') is included in the log description
   * so a session's lifecycle end is attributable. Omitted reason = manual
   * (admin) deletion.
   */
  deleteSession(sid: string, reason?: string): Promise<{ deleted: boolean; userId?: string }>;

  countActiveSessions(): Promise<number>;
  /**
   * express-session store primitives (used by StorageSessionStore in
   * server/auth/session-store.ts). getSessionData/touchSession run on nearly
   * every HTTP request and are intentionally NOT logged. upsertSession is
   * logged ONLY when it actually inserts (session creation) via the
   * shouldLog predicate in sessionLoggingConfig.
   */
  /** The session payload for an unexpired session, or undefined. */
  getSessionData(sid: string): Promise<unknown | undefined>;
  /**
   * Insert or replace a session row. Reports whether a new row was inserted
   * plus the session's owner transition (prior owner captured atomically in
   * the same statement), so ownership changes — login (NONE→user), logout
   * strip (user→NONE), and anomalous user→user swaps — are loggable 1:1.
   */
  upsertSession(sid: string, sess: unknown, expire: Date, existingOnly?: boolean): Promise<{
    created: boolean;
    oldUserId?: string;
    newUserId?: string;
  }>;
  /** Roll a session's expiry forward. No-op when the row is gone. */
  touchSession(sid: string, expire: Date, options?: { ipOnly?: boolean }): Promise<void>;
  /** Sids of expired session rows (for per-session logged pruning). */
  getExpiredSessionSids(): Promise<string[]>;
  /**
   * Delete one session ONLY if it is still expired (atomic `sid AND
   * expire < now()` qualification, so a session renewed between the prune's
   * candidate scan and this delete survives). Logged only when it actually
   * deleted. Returns whether a row was removed and the owner (for log
   * attribution), derived atomically from the deleted row itself.
   */
  deleteExpiredSession(sid: string): Promise<{ deleted: boolean; userId?: string }>;
}

export function createSessionStorageImpl(): SessionStorage {
  const storage: SessionStorage = {

    async transitionMaskMode(sid, expectedRevision, mode) {
      return allowInMaintenanceMode(() => runInTransaction(async () => {
        await lockMaskComponent();
        const component = await readMaskComponent();
        if (!component.enabled) return null;
        const client = getClient();
        const rows = await client.execute(sql`
          SELECT sess FROM sessions
          WHERE sid = ${sid} AND expire > now() FOR UPDATE
        `);
        const row = rows.rows[0] as { sess: { maskMode?: unknown; maskModeEpoch?: string; maskModeRevoked?: boolean } } | undefined;
        if (!row) return null;
        const before = readMaskState(row.sess.maskMode);
        if (before.revision !== expectedRevision || before.revision >= Number.MAX_SAFE_INTEGER) return null;
        const after: MaskPolicy = { version: 1, revision: before.revision + 1, mode };
        await client.update(sessions).set({
          sess: sql`jsonb_set(${sessions.sess}::jsonb - 'maskModeRevoked' - 'maskModeEpoch', '{maskMode}', ${JSON.stringify(after)}::jsonb)`,
        }).where(eq(sessions.sid, sid));
        const ownerId = sessionUserId(rows.rows[0].sess);
        const effectiveId = (rows.rows[0].sess as any)?.masqueradeUserId ?? ownerId;
        onAfterCommit(() => storageLogger.info("Screen masking preference changed", {
          module: "privacy", operation: "mask_mode_transition",
          user_id: effectiveId, host_entity_id: ownerId,
          meta: {
            mode, revision: after.revision,
            ...(effectiveId !== ownerId ? { masqueradedBy: ownerId } : {}),
          },
        }));
        return after;
      }));
    },

    async getSessions(): Promise<SessionWithUser[]> {
      const client = getClient();
      const now = new Date();
      const result = await client.execute(sql`
        SELECT 
          s.sid,
          s.expire,
          u.id as user_id,
          u.email as user_email,
          u.first_name as user_first_name,
          u.last_name as user_last_name
        FROM sessions s
        LEFT JOIN users u ON u.id::text = (s.sess->'passport'->'user'->'dbUser'->>'id')
        WHERE s.expire > ${now}
        ORDER BY s.expire DESC
      `);
      
      return (result.rows as any[]).map(row => ({
        sid: row.sid,
        expire: new Date(row.expire),
        userId: row.user_id,
        userEmail: row.user_email,
        userFirstName: row.user_first_name,
        userLastName: row.user_last_name,
      }));
    },

    // Session writes are wrapped in allowInMaintenanceMode: login, rolling
    // expiry, and logout must keep working while the site is in maintenance
    // mode so admins can reach the system-mode escape route. This also
    // (deliberately) covers the session-prune cron (deleteExpiredSession) —
    // pruning during maintenance is harmless and keeps the table tidy.
    async deleteSession(sid: string, _reason?: string): Promise<{ deleted: boolean; userId?: string }> {
      return allowInMaintenanceMode(async () => {
        const client = getClient();
        // RETURNING the deleted row's payload makes owner attribution atomic
        // with the delete: the log can never name a user whose row survived
        // or was concurrently replaced.
        const [row] = await client
          .delete(sessions)
          .where(eq(sessions.sid, sid))
          .returning({ sess: sessions.sess });
        onAfterCommit(() => endSessionSocketAuthority(sid));
        if (row) announceSessionMutation(EventType.SESSION_DELETE_AFTER, {
          sid, userId: sessionUserId(row.sess) ?? null,
          ip: storedSessionIp(row.sess), occurredAt: new Date().toISOString(),
        });
        return row ? { deleted: true, userId: sessionUserId(row.sess) } : { deleted: false };
      });
    },

    async countActiveSessions(): Promise<number> {
      const client = getClient();
      const now = new Date();
      const [result] = await client
        .select({ count: sql<number>`count(*)` })
        .from(sessions)
        .where(sql`${sessions.expire} > ${now}`);
      return Number(result?.count ?? 0);
    },

    async getSessionData(sid: string): Promise<unknown | undefined> {
      const client = getClient();
      const now = new Date();
      const [row] = await client
        .select({ sess: sessions.sess })
        .from(sessions)
        .where(sql`${sessions.sid} = ${sid} AND ${sessions.expire} >= ${now}`)
        .limit(1);
      return row?.sess;
    },

    async upsertSession(sid: string, sess: unknown, expire: Date, existingOnly = false): Promise<{
      created: boolean;
      oldUserId?: string;
      newUserId?: string;
    }> {
      const newUserId = sessionUserId(sess);
      return allowInMaintenanceMode(() => runInTransaction(async () => {
        const client = getClient();
        await lockSessionAccounts(sess);
        // The prior owner must be read from the exact row version this upsert
        // overwrites. A snapshot read (plain SELECT or CTE) can diverge from
        // what ON CONFLICT UPDATE actually replaces under concurrency, so:
        // lock the row with FOR UPDATE (which follows the update chain to the
        // latest committed version), then update it while holding the lock.
        // If no row exists, INSERT ... ON CONFLICT DO NOTHING; losing that
        // insert race means a row now exists — retry the locked-update path.
        for (let attempt = 0; attempt < 3; attempt++) {
          const locked = await client.execute(sql`
            SELECT sess #>> '{passport,user,dbUser,id}' AS old_user_id,
                   sess AS old_sess,
                   sess ->> '_sessionClientIp' AS old_ip,
                   sess -> '_sessionClientUserAgent' AS old_user_agent
            FROM sessions WHERE sid = ${sid} FOR UPDATE
          `);
          if (locked.rows.length > 0) {
            const previous = locked.rows[0] as { old_user_id: string | null; old_sess: any; old_ip: string | null; old_user_agent: unknown };
            const changed = JSON.stringify(sessionSocketIdentity(previous.old_sess)) !==
              JSON.stringify(sessionSocketIdentity(sess));
            // Legacy sessions have no generation. Keep that baseline until an
            // actual authority change, rather than dropping sockets on renewal.
            const generation = changed ? randomUUID() : previous.old_sess?._socketAuthorityVersion ?? null;
            const previousIp = normalizeSessionIp(previous.old_ip);
            const ip = normalizeSessionIp(getRequestContext()?.ipAddress) ?? previousIp;
            const previousUserAgent = suppliedSessionUserAgent(previous.old_user_agent);
            const userAgent = suppliedSessionUserAgent(getRequestContext()?.userAgent) ?? previousUserAgent;
            await client
              .update(sessions)
              .set({ sess: { ...(withSessionClientDetails(preserveMaskState(sess, previous.old_sess), ip, userAgent) as object), _socketAuthorityVersion: generation }, expire })
              .where(eq(sessions.sid, sid));
            if (changed) onAfterCommit(() => endSessionSocketAuthority(sid));
            announceSessionMutation(EventType.SESSION_SAVE_AFTER, {
              sid, created: false, previousUserId: previous.old_user_id,
              userId: newUserId ?? null, previousIp, ip,
              previousUserAgent, userAgent,
              signInHistoryManaged: getSessionAuthenticationContext()?.historyManaged === true &&
                getSessionAuthenticationContext()?.userId === newUserId,
              occurredAt: new Date().toISOString(),
            });
            return {
              created: false,
              oldUserId: previous.old_user_id ?? undefined,
              newUserId,
            };
          }
          if (existingOnly) throw new Error("Session ended before it could be saved");
          const ip = normalizeSessionIp(getRequestContext()?.ipAddress);
          const userAgent = suppliedSessionUserAgent(getRequestContext()?.userAgent);
          const inserted = await client
            .insert(sessions)
            .values({
              sid,
              // A new login starts mask mode OFF; other logins/users remain independent.
              sess: {
                ...(withSessionClientDetails(newUserId
                  ? { ...preserveMaskState(sess, {}), maskMode: { version: 1, mode: "off", revision: 1 } }
                  : preserveMaskState(sess, {}), ip, userAgent) as object),
                _socketAuthorityVersion: randomUUID(),
              },
              expire,
            })
            .onConflictDoNothing()
            .returning({ sid: sessions.sid });
          if (inserted.length > 0) {
            announceSessionMutation(EventType.SESSION_SAVE_AFTER, {
              sid, created: true, previousUserId: null, userId: newUserId ?? null,
              previousIp: null, ip, occurredAt: new Date().toISOString(),
              previousUserAgent: null, userAgent,
              signInHistoryManaged: getSessionAuthenticationContext()?.historyManaged === true &&
                getSessionAuthenticationContext()?.userId === newUserId,
            });
            return { created: true, newUserId };
          }
        }
        throw new Error(`upsertSession: lost insert/update race repeatedly for session`);
      }));
    },

    async touchSession(sid: string, expire: Date, options?: { ipOnly?: boolean }): Promise<void> {
      return allowInMaintenanceMode(async () => {
        const client = getClient();
        const locked = await client.execute(sql`
          SELECT sess #>> '{passport,user,dbUser,id}' AS user_id,
                 sess ->> '_sessionClientIp' AS old_ip,
                 sess -> '_sessionClientUserAgent' AS old_user_agent
          FROM sessions WHERE sid = ${sid} FOR UPDATE
        `);
        if (locked.rows.length === 0) return;
        const previous = locked.rows[0] as { user_id: string | null; old_ip: string | null; old_user_agent: unknown };
        const previousIp = normalizeSessionIp(previous.old_ip);
        const ip = normalizeSessionIp(getRequestContext()?.ipAddress) ?? previousIp;
        const previousUserAgent = suppliedSessionUserAgent(previous.old_user_agent);
        const userAgent = suppliedSessionUserAgent(getRequestContext()?.userAgent) ?? previousUserAgent;
        // ipOnly is the existing no-idle-renewal API; observe device changes
        // here too, but do not extend the expiry just to capture them.
        if (options?.ipOnly && ip === previousIp && userAgent === previousUserAgent) return;
        await client
          .update(sessions)
          .set({
            ...(options?.ipOnly ? {} : { expire }),
            sess: sql`jsonb_set(
              jsonb_set(${sessions.sess}, '{_sessionClientIp}', ${JSON.stringify(ip)}::jsonb),
              '{_sessionClientUserAgent}', ${JSON.stringify(userAgent)}::jsonb)`,
          })
          .where(eq(sessions.sid, sid));
        announceSessionMutation(EventType.SESSION_TOUCH_AFTER, {
          sid, previousUserId: previous.user_id, userId: previous.user_id,
          previousIp, ip, occurredAt: new Date().toISOString(),
          previousUserAgent, userAgent,
        });
      });
    },

    async getExpiredSessionSids(): Promise<string[]> {
      const client = getClient();
      const now = new Date();
      const rows = await client
        .select({ sid: sessions.sid })
        .from(sessions)
        .where(sql`${sessions.expire} < ${now}`);
      return rows.map((r) => r.sid);
    },

    async deleteExpiredSession(sid: string): Promise<{ deleted: boolean; userId?: string }> {
      return allowInMaintenanceMode(async () => {
        const client = getClient();
        const now = new Date();
        const [row] = await client
          .delete(sessions)
          .where(sql`${sessions.sid} = ${sid} AND ${sessions.expire} < ${now}`)
          .returning({ sess: sessions.sess });
        if (row) onAfterCommit(() => endSessionSocketAuthority(sid));
        if (row) announceSessionMutation(EventType.SESSION_DELETE_AFTER, {
          sid, userId: sessionUserId(row.sess) ?? null,
          ip: storedSessionIp(row.sess), occurredAt: new Date().toISOString(),
        });
        return row ? { deleted: true, userId: sessionUserId(row.sess) } : { deleted: false };
      });
    },

  };

  return storage;
}

/**
 * Internal user id out of an express-session payload (passport shape).
 * ONLY the resolved internal account id (dbUser.id) — never claims.sub, which
 * is an external-provider subject and must not become a host_entity_id
 * (invalid reference at best, cross-account misattribution at worst).
 */
function sessionUserId(sess: any): string | undefined {
  return sess?.passport?.user?.dbUser?.id ?? undefined;
}

function storedSessionIp(sess: unknown): string | null {
  return normalizeSessionIp((sess as Record<string, unknown> | null)?._sessionClientIp);
}

function withSessionClientDetails(sess: unknown, ip: string | null, userAgent: string | null): unknown {
  // These reserved properties are storage-owned: never trust a stale caller.
  return {
    ...(sess as Record<string, unknown>),
    _sessionClientIp: ip,
    _sessionClientUserAgent: userAgent,
  };
}

function announceSessionMutation<T extends EventType>(event: T, payload: EventPayloadMap[T]): void {
  Object.freeze(payload);
  onAfterCommit(() => {
    void runOutsideTransaction(() => eventBus.emit(event, payload)).catch(() => {
      logger.error("Session mutation event delivery failed", { service: "sessions", eventType: event });
    });
  });
}

export const sessionLoggingConfig: StorageLoggingConfig<SessionStorage> = {
  module: 'sessions',
  table: 'sessions',
  hostTable: 'users',
  // A session is keyed by its cookie id, not a record id, so it has no place
  // in entity_metadata — and a store written on every request would rewrite
  // its user's row constantly for no one's benefit. The log entries, which do
  // carry the owning user, are the record of session activity.
  metadataMode: 'none',
  methods: {
    deleteSession: {
      enabled: true,
      getEntityId: (args) => args[0],
      shouldLog: (_args, result) => result?.deleted === true,
      // Owner comes atomically from the DELETE ... RETURNING result, so the
      // log can never be attributed to a concurrently-replaced session.
      getHostEntityId: (_args, result) => result?.userId,
      getDescription: async (args) =>
        `Deleted session ${args[0]?.substring(0, 8)}...${args[1] ? ` (${args[1]})` : ''}`,
      after: async (args, result) => {
        return {
          deleted: result?.deleted === true,
          metadata: {
            sid: args[0],
            ...(args[1] ? { reason: args[1] } : {}),
          }
        };
      }
    },
    upsertSession: {
      enabled: true,
      // Runs on every session save; log-worthy events are creation and any
      // owner transition (login NONE→user, logout strip user→NONE, anomalous
      // user→user swap). Same-owner data re-saves stay silent. This gives a
      // 1:1 mapping from session state change to log entry — no guessing
      // from ambient request context.
      shouldLog: (_args, result) =>
        result?.created === true || (result?.oldUserId ?? null) !== (result?.newUserId ?? null),
      // Never persist the raw session payload (cookies, passport identity,
      // potentially provider tokens) into the audit log — keep sid + expiry.
      logArgs: (args) => [args[0], "<session payload redacted>", args[2]],
      getEntityId: (args) => args[0],
      // Attribute to the new owner; when the owner departs (→NONE), to the
      // departing user. Anonymous transitions stay unattributed.
      getHostEntityId: (_args, result) => result?.newUserId ?? result?.oldUserId,
      getDescription: async (args, result) => {
        const sid8 = `${args[0]?.substring(0, 8)}...`;
        if (result?.created === true) {
          return result?.newUserId
            ? `Created session ${sid8} for user ${result.newUserId}`
            : `Created session ${sid8}`;
        }
        return `Changed session ${sid8} from ${result?.oldUserId ?? 'NONE'} to ${result?.newUserId ?? 'NONE'}`;
      },
      after: async (args, result) => {
        return {
          created: result?.created === true,
          metadata: {
            sid: args[0],
            oldUserId: result?.oldUserId ?? null,
            newUserId: result?.newUserId ?? null,
          }
        };
      }
    },
    deleteExpiredSession: {
      enabled: true,
      // Atomic expired-only delete used by the prune cron. Only log when a
      // row was actually removed (a renewed session survives silently).
      shouldLog: (_args, result) => result?.deleted === true,
      getEntityId: (args) => args[0],
      // Same atomic owner attribution for cron-driven expiry deletes (no
      // request context exists there at all).
      getHostEntityId: (_args, result) => result?.userId,
      getDescription: async (args) => `Deleted session ${args[0]?.substring(0, 8)}... (expired)`,
      after: async (args, result) => {
        return {
          deleted: result?.deleted === true,
          metadata: {
            sid: args[0],
            reason: 'expired',
          }
        };
      }
    },
  },
};

/**
 * The composed `storage.sessions`.
 *
 * Lazy: nothing resolves until a method runs, so a module-scope
 * `const x = createSessionStorage();` is safe however early the module loads.
 */
export function createSessionStorage(): SessionStorage {
  return getStorage(sessionStorage);
}

export const sessionStorage = defineStorage({
  name: "sessions",
  logging: sessionLoggingConfig,
  build: () => createSessionStorageImpl(),
});
