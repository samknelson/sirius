import { AsyncLocalStorage } from 'async_hooks';
import type { Request, Response, NextFunction } from 'express';
import { logger } from '../logger';
import { SUPPRESS_NOTIFICATIONS_HEADER } from '../../shared/notification-headers';
import { suppliedSessionUserAgent } from '../../shared/session-device';

export interface RequestContext {
  /**
   * The *effective* acting user for this request. When the session is
   * masquerading, this is the masqueraded user — the identity every other
   * layer (access policies, UI) already treats as the actor — so consumers
   * like the event-notifier's self-suppression key off the same identity.
   */
  userId?: string;
  userEmail?: string;
  /**
   * The real authenticated user behind an active masquerade. Only set while
   * masquerading; undefined otherwise. Consumers that need the true session
   * identity (rather than the effective actor) should read these.
   */
  originalUserId?: string;
  originalUserEmail?: string;
  ipAddress?: string;
  /** Supplied User-Agent, not a parsed or verified device identity. */
  userAgent?: string | null;
  /** Verified browser-profile UUID; not a credential or physical-device identity. */
  deviceId?: string;
  /**
   * When true, the event-notifier dispatcher skips sending notifications for
   * events fired within this async scope. Set either by the
   * `x-suppress-notifications` request header (see captureRequestContext) or
   * programmatically via {@link withNotificationsSuppressed}. Absent/false
   * means notify normally.
   */
  suppressNotifications?: boolean;
  /**
   * A bounded per-worker scan transaction's role-history invalidations. WMB
   * storage adds affected receiver/grantor ids here and the scan flushes them
   * once before that source transaction commits.
   */
  wmbBenefitRoleHistoryWorkerIds?: Set<string>;
  /** Per-transaction relationship lookup cache paired with the collector. */
  wmbBenefitRoleHistoryGrantors?: Map<string, string | null>;
  /**
   * When true, the charge-plugin executor refuses to run any charge plugin
   * within this async scope (it logs and returns an empty result instead).
   * This is the S1→S2 migration mode: bulk loaders (e.g. the T20 hours
   * loader) write core rows through storage, and those writes must NOT
   * generate new ledger charges — historical ledger state arrives via its own
   * loader, so re-running hour-driven plugins would double-bill. Set only via
   * {@link withChargePluginsSuppressed}; there is deliberately no HTTP header
   * for this (it is a loader/operator concern, never a client opt-in).
   */
  suppressChargePlugins?: boolean;
  /**
   * Per-run cache for charge plugin configs, keyed by `${pluginId}|${employerId??''}`.
   * Populated lazily by the charge executor to avoid repeated identical DB
   * searches across rows in a single bulk upload or batch job — configs are
   * invariant within a request / processing run. Absent outside
   * {@link withChargeConfigCache} scopes; when absent the executor fetches
   * normally. Never write to this outside the executor.
   */
  chargeConfigCache?: Map<string, any[]>;
  /**
   * Per-run cache for ledger entity-account (EA) records, keyed by
   * `${entityType}:${entityId}:${accountId}`. Populated by
   * `getOrCreateEaCached` in the charge EA-cache helper. Eliminates the
   * redundant `getOrCreate` DB calls that both the charge plugin (to compute
   * the `chargePluginKey`) and the executor (to resolve the `eaId` for the
   * INSERT) issue for every row — within one upload the EA is always the same.
   * Absent outside {@link withChargeBatchCollector} scopes.
   */
  ledgerEaCache?: Map<string, { id: string }>;
  /**
   * When set, the charge executor pushes `LedgerTransaction` objects here
   * instead of writing them immediately to the DB. The sink's `flush()`
   * method runs inside the same `requestContext.run` scope (so the EA cache
   * is still live), bulk-inserting accumulated entries in one statement.
   *
   * The extended interface also supports collector-aware storage reads so that
   * the plugin's own delete/adjustment logic (which calls `getByChargePluginKey`
   * and `getByReferenceAndConfig`) can see pending entries as if they were in
   * the DB — allowing the plugin to correctly cancel pending creates when an
   * hours row is deleted or a later duplicate row changes the billing outcome.
   * `cancelBySyntheticId` is called by the patched `delete(id)` when it
   * detects a synthetic-id prefix.
   *
   * Absent outside {@link withChargeBatchCollector} scopes; executor falls back
   * to the normal per-row write path when absent.
   */
  chargeTransactionSink?: {
    push(transaction: unknown): void;
    /** Returns a synthetic Ledger-like record for a pending transaction, or `undefined`. */
    getPendingAsEntry(chargePlugin: string, chargePluginKey: string): { id: string; amount: string; chargePlugin: string; chargePluginKey: string; chargePluginConfigId: string | null; eaId: null; referenceType: string | null; referenceId: string | null; date: null; memo: string | null; data: unknown; statementYmd: string } | undefined;
    /** Returns all pending synthetic entries matching a referenceId + configId. */
    getPendingByReference(referenceId: string, chargePluginConfigId: string): Array<{ id: string; amount: string; chargePlugin: string; chargePluginKey: string; chargePluginConfigId: string | null; eaId: null; referenceType: string | null; referenceId: string | null; date: null; memo: string | null; data: unknown; statementYmd: string }>;
    /** Cancel a pending entry by its synthetic id. Returns `true` if found. */
    cancelBySyntheticId(id: string): boolean;
  };
  /**
   * When true, storage mutations inside this async scope are writes the
   * framework performs on its own behalf — a boot-time backfill, a self-heal,
   * seeding a row nobody asked for — rather than something a person did. Set
   * programmatically via {@link withFrameworkWrite}; never set from a request
   * header. Read by the storage logging middleware, which keeps the
   * provenance stamp and drops the audit entry.
   */
  frameworkWrite?: boolean;
  /**
   * The open storage read-cache scope, if any. Declared storage reads are
   * memoized here for the lifetime of the scope — one HTTP request, or one
   * WebSocket delivery — and nowhere else. See
   * `server/storage/middleware/read-cache.ts` for the mechanism; this module
   * only owns the container and its lifetime, so the two never need to import
   * each other in both directions.
   */
  storageReadCache?: StorageReadCacheScope;
}

/**
 * The entries and counters of one open storage read-cache scope.
 *
 * Deliberately plain data: the policy that decides what goes in it, what
 * evicts it and how results are handed out lives with the storage middleware.
 * Nothing here outlives the async scope it was created for, so no entry is
 * ever shared between two requests.
 */
export interface StorageReadCacheScope {
  /** Cached reads keyed `<module>.<method>#<arguments>`, holding the in-flight read. */
  entries: Map<string, Promise<unknown>>;
  /** Whether caching is on for this scope; resolved once, on first use. */
  enabled?: boolean;
  hits: number;
  misses: number;
  /** Per `<module>.<method>` counts, for diagnosing one request. */
  byMethod: Map<string, { hits: number; misses: number }>;
}

export function createStorageReadCacheScope(): StorageReadCacheScope {
  return { entries: new Map(), hits: 0, misses: 0, byMethod: new Map() };
}

/** The scope cached reads may use right now, or undefined when none is open. */
export function getStorageReadCacheScope(): StorageReadCacheScope | undefined {
  return requestContext.getStore()?.storageReadCache;
}

/**
 * Run `fn` with a FRESH storage read-cache scope, discarded when `fn`'s async
 * work settles. Use this where reuse would be wrong — a WebSocket delivery
 * must observe live database state rather than an HTTP request's reads.
 */
export function openStorageReadCacheScope<T>(fn: () => T): T {
  const current = requestContext.getStore();
  const next: RequestContext = { ...(current ?? {}), storageReadCache: createStorageReadCacheScope() };
  return requestContext.run(next, fn);
}

/**
 * Run `fn` with a storage read-cache scope open, reusing the ambient one when
 * there already is one. For entry points that may be reached with or without
 * an outer scope (session restoration runs inside the request context, but
 * must not depend on middleware ordering to get a scope).
 */
export function ensureStorageReadCacheScope<T>(fn: () => T): T {
  const current = requestContext.getStore();
  if (current?.storageReadCache) return fn();
  return openStorageReadCacheScope(fn);
}

/**
 * Log what the scope saved, once, when the response is done. Debug level: it
 * is diagnostic material for one request, not an operational event.
 */
function reportStorageReadCache(res: Response, scope: StorageReadCacheScope): void {
  res.once('finish', () => {
    if (scope.hits + scope.misses === 0) return;
    logger.debug('Storage read cache scope closed', {
      source: 'storage-read-cache',
      hits: scope.hits,
      misses: scope.misses,
      methods: Object.fromEntries(
        Array.from(scope.byMethod.entries()).map(([method, counts]) => [
          method,
          `${counts.hits} hit / ${counts.misses} miss`,
        ]),
      ),
    });
  });
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

/**
 * Get the current request context
 */
export function getRequestContext(): RequestContext | undefined {
  return requestContext.getStore();
}

/**
 * Session loading and auth-provider routes run before effective-user context
 * capture. Give those paths the same client-IP source without resolving an
 * actor early or mutating/creating an express-session payload.
 */
export function captureRequestIpContext(req: Request, res: Response, next: NextFunction): void {
  const existing = getRequestContext();
  requestContext.run({
    ...existing,
    ipAddress: getClientIp(req),
    userAgent: suppliedSessionUserAgent(req.headers['user-agent']),
    storageReadCache: existing?.storageReadCache ?? openedReadCacheScope(res),
  }, next);
}

/**
 * Create the request's read-cache scope and arrange for it to report itself
 * once the response is done. Only the middleware that CREATES the scope
 * reports it, so a request that passes through both context middlewares still
 * logs one line.
 */
function openedReadCacheScope(res: Response | undefined): StorageReadCacheScope {
  const scope = createStorageReadCacheScope();
  if (res && typeof res.once === 'function') reportStorageReadCache(res, scope);
  return scope;
}

/**
 * Whether notifications are currently suppressed for this async scope. Read by
 * the event-notifier dispatcher. Returns false when there is no ambient
 * context (e.g. cron jobs, startup tasks), preserving the notify-by-default
 * behavior.
 */
export function areNotificationsSuppressed(): boolean {
  return requestContext.getStore()?.suppressNotifications === true;
}

/**
 * Run `fn` in a nested request context with notification suppression turned on.
 * Any events fired inside `fn` will not produce email / in-app / SMS / postal
 * notifications, while every other event listener (charges, audit, cache
 * invalidation, etc.) runs normally. Suppression applies only for the duration
 * of `fn`; the surrounding context is restored automatically on return, so the
 * flag can never be accidentally left on. Existing context fields (userId,
 * userEmail, ipAddress) are preserved.
 */
export function withNotificationsSuppressed<T>(fn: () => Promise<T>): Promise<T> {
  const current = requestContext.getStore();
  const next: RequestContext = { ...(current ?? {}), suppressNotifications: true };
  return requestContext.run(next, fn);
}

/**
 * Whether charge-plugin execution is suppressed for this async scope
 * (migration mode). Read by the charge-plugin executor. Returns false when
 * there is no ambient context (normal requests, crons), preserving the
 * charge-normally default.
 */
export function areChargePluginsSuppressed(): boolean {
  return requestContext.getStore()?.suppressChargePlugins === true;
}

/**
 * Run `fn` in a nested request context with charge-plugin execution turned
 * OFF (migration mode). Any storage writes inside `fn` that would normally
 * trigger charge plugins (e.g. worker_hours upserts firing HOURS_SAVED into
 * the executor) produce no ledger transactions; every other listener (events,
 * audit, cache invalidation) runs normally. Suppression applies only for the
 * duration of `fn`; the surrounding context is restored automatically on
 * return, so the flag can never be accidentally left on.
 */
export function withChargePluginsSuppressed<T>(fn: () => Promise<T>): Promise<T> {
  const current = requestContext.getStore();
  const next: RequestContext = { ...(current ?? {}), suppressChargePlugins: true };
  return requestContext.run(next, fn);
}

/**
 * Run `fn` in a nested request context that carries a fresh charge-plugin
 * config cache. The charge executor populates the cache on the first lookup
 * for each (pluginId, employerId) pair and reuses it for subsequent rows,
 * eliminating the repeated `pluginConfigs.search` calls that a bulk upload
 * fires once per row. Configs are invariant within a single processing run,
 * so caching them for the lifetime of `fn` produces identical ledger output.
 * The cache is discarded when `fn` returns; the surrounding context is
 * restored automatically.
 */
export function withChargeConfigCache<T>(fn: () => Promise<T>): Promise<T> {
  const current = requestContext.getStore();
  const next: RequestContext = { ...(current ?? {}), chargeConfigCache: new Map() };
  return requestContext.run(next, fn);
}

/**
 * Coalesce role-history invalidations within one bounded source transaction.
 * The caller supplies the storage flush so this context module never performs
 * database work itself. A throw skips the flush and lets the surrounding
 * transaction roll back both source changes and any prior marker writes.
 */
export async function withWmbBenefitRoleHistoryInvalidationBatch<T>(
  flush: (workerIds: string[]) => Promise<void>,
  fn: () => Promise<T>,
): Promise<T> {
  const current = requestContext.getStore();
  const next: RequestContext = {
    ...(current ?? {}),
    wmbBenefitRoleHistoryWorkerIds: new Set<string>(),
    wmbBenefitRoleHistoryGrantors: new Map<string, string | null>(),
  };
  return requestContext.run(next, async () => {
    const result = await fn();
    await flush(Array.from(next.wmbBenefitRoleHistoryWorkerIds!));
    return result;
  });
}

/**
 * Run `fn` in a nested request context with the acting user cleared, so events
 * fired inside `fn` are attributed to no one — a *system* action rather than the
 * authenticated request's user. This mirrors how a cron-driven emit has no
 * acting user: notifier listeners then neither self-suppress the operator's own
 * recipient nor leak their identity, regardless of any notifier's `notifySelf`
 * setting. Use it to force-fire a deferred event from inside an admin's HTTP
 * request (e.g. manually firing an EBS event). Other context fields (ipAddress,
 * suppressNotifications) are preserved; the surrounding context is restored on
 * return.
 */
export function withSystemActor<T>(fn: () => Promise<T>): Promise<T> {
  const current = requestContext.getStore();
  const next: RequestContext = {
    ...(current ?? {}),
    userId: undefined,
    userEmail: undefined,
    originalUserId: undefined,
    originalUserEmail: undefined,
  };
  return requestContext.run(next, fn);
}

/**
 * Whether the current async scope is a framework write. Read by the storage
 * logging middleware. False when there is no ambient context, so an ordinary
 * request, cron run or script keeps its audit entry.
 */
export function isFrameworkWrite(): boolean {
  return requestContext.getStore()?.frameworkWrite === true;
}

/**
 * Run `fn` in a nested request context marked as a framework write: the acting
 * user is cleared (as in {@link withSystemActor}) AND storage mutations inside
 * it produce no audit-log entry.
 *
 * This is for the work the framework does on its own behalf at boot —
 * migrating a legacy setting onto its new home, re-materializing a row a
 * component owns, seeding a config a plugin needs to exist. Two things are
 * wrong about logging those as an ordinary edit: the row is not anyone's
 * doing, and (because the same self-heal runs on every restart) the log
 * viewer fills with entries no operator can act on. What the record still
 * gets is its provenance row — the middleware stamps it with no person — so
 * "when did this row appear" remains answerable.
 *
 * Scope it to the write, not to the boot step: a path that can also run inside
 * an administrator's request must keep attributing THAT to the administrator.
 * Failures are still logged; an error is not a restart-per-restart entry and
 * is the one thing worth seeing.
 */
export function withFrameworkWrite<T>(fn: () => Promise<T>): Promise<T> {
  const current = requestContext.getStore();
  const next: RequestContext = {
    ...(current ?? {}),
    userId: undefined,
    userEmail: undefined,
    originalUserId: undefined,
    originalUserEmail: undefined,
    frameworkWrite: true,
  };
  return requestContext.run(next, fn);
}

/**
 * Middleware to capture and store request context (user and IP)
 * Should be registered early in the middleware chain, after authentication
 */
export async function captureRequestContext(req: Request, res: Response, next: NextFunction) {
  const existing = getRequestContext();
  const context: RequestContext = {
    ipAddress: getClientIp(req),
    userAgent: suppliedSessionUserAgent(req.headers['user-agent']),
    deviceId: existing?.deviceId,
    storageReadCache: existing?.storageReadCache ?? openedReadCacheScope(res),
  };

  // Client opt-in (e.g. bulk-update flows): suppress notifications that this
  // request's events would otherwise trigger. Non-notifier listeners are
  // unaffected — enforcement lives in the event-notifier dispatcher.
  if (req.headers[SUPPRESS_NOTIFICATIONS_HEADER] === 'true') {
    context.suppressNotifications = true;
  }

  // If user is authenticated, resolve the *effective* user via the canonical
  // getEffectiveUser helper (dynamic import — masquerade.ts imports this
  // module, so a static import would be circular). While masquerading, the
  // effective actor is the masqueraded user — matching what access policies
  // and the UI already show — and the real session user is preserved in
  // originalUserId/originalUserEmail. getEffectiveUser also self-heals stale
  // masquerade sessions by falling back to the real user.
  const user = req.user as any;
  if (user?.claims?.sub || user?.dbUser) {
    try {
      const { getEffectiveUser } = await import("../modules/masquerade");
      const { dbUser, originalUser } = await getEffectiveUser((req as any).session ?? {}, user);
      if (dbUser) {
        context.userId = dbUser.id;
        context.userEmail = dbUser.email ?? undefined;
        if (originalUser && originalUser.id !== dbUser.id) {
          context.originalUserId = originalUser.id;
          context.originalUserEmail = originalUser.email ?? undefined;
        }
      }
    } catch (error) {
      // Log but don't block request if user lookup fails
      logger.error('Failed to fetch user context', { error });
    }
  }

  // Run the rest of the request in this async context
  requestContext.run(context, () => {
    next();
  });
}

/**
 * Extract client IP address from request
 * Handles proxies and load balancers
 */
function getClientIp(req: Request): string {
  // Check for X-Forwarded-For header (common with proxies/load balancers)
  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    // Take the first IP if multiple are present
    const ips = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
    return ips.split(',')[0].trim();
  }

  // Check for X-Real-IP header (nginx)
  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    return Array.isArray(realIp) ? realIp[0] : realIp;
  }

  // Fall back to socket address
  return req.socket.remoteAddress || 'unknown';
}
