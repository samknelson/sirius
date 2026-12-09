/**
 * Storage Read Cache Middleware
 * =============================
 *
 * A sibling of `withStorageLogging`, applied at the same factory call sites in
 * `server/storage/database.ts`. Where the logging wrapper records what a
 * mutation did, this one collapses repeated reads: within one explicitly
 * opened scope — one HTTP request, or one WebSocket delivery — a declared read
 * called twice with the same arguments issues one query, and concurrent
 * callers share the one in-flight read.
 *
 * WHY A DECLARATION RATHER THAN A NAME RULE. A module states which of its
 * methods are cacheable; nothing is cached because it is spelled `get…` or
 * `list…`. A reader whose answer depends on ambient context, or whose rows
 * callers are allowed to mutate, would be silently wrong to memoize, and a
 * name prefix cannot tell the two apart. Everything a declaration does not
 * name as a read is treated as a write, which is the safe way to be wrong:
 * the module's cached reads are dropped and the next read re-queries.
 *
 * THE FOUR DECISIONS, ONCE. Cache key, in-flight coalescing, transaction
 * bypass and invalidation are settled here, for every module that opts in,
 * instead of being re-implemented per hot path.
 *
 *  - **Key** — `<module>.<method>#<arguments>`, JSON by default, overridable
 *    per read.
 *  - **Coalescing** — the entry holds the in-flight promise, so the second
 *    caller awaits the first caller's query. A rejected read evicts itself;
 *    a failure is never cached.
 *  - **Transactions** — while a transaction is open the cache is neither read
 *    nor populated. Uncommitted writes stay visible to their own transaction,
 *    and rolled-back state can never leak into the scope.
 *  - **Invalidation** — derived from the declaration. A write clears its
 *    module's cached reads by default; a declaration may name finer targets.
 *    Raw SQL bypasses these wrappers entirely, so the module that executes it
 *    declares scope-wide invalidation and clears everything.
 *
 * RESULT SAFETY IS THE MECHANISM'S JOB. Every delivery from a cached read is
 * a structured copy, so one caller mutating the rows it was handed cannot
 * corrupt what the next caller reads. Modules therefore no longer copy
 * defensively themselves, and the policy cannot differ between them.
 *
 * LIFETIME. Entries live in the scope and nowhere else. With no scope open —
 * cron work, startup, a script — reads pass straight through, so background
 * work never accumulates a cache it would hold for hours.
 *
 * IN PLACE, UNLIKE THE LOGGING WRAPPER. This replaces the declared methods on
 * the object it is given and returns that same object, so a module's own
 * calls to its declared reads (through the object it returned) are cached
 * too. That is what lets `userHasPermission` and `getUserPermissions` share
 * one permission-key read without either of them knowing a cache exists.
 */
import { isInTransaction, onAfterCommit } from "../transaction-context";
import {
  getStorageReadCacheScope,
  type StorageReadCacheScope,
} from "../../middleware/request-context";
import { getEnvironmentVariable } from "../../config/env-registry";

/** The one switch that turns the mechanism off process-wide, without a deploy. */
export const STORAGE_READ_CACHE_DISABLED_VAR = "STORAGE_READ_CACHE_DISABLED";

/** A cacheable read: its result is memoized for the lifetime of the scope. */
export interface CachedReadDeclaration {
  kind: "read";
  /**
   * Cache key from the call arguments. Defaults to the arguments' JSON, which
   * is right for scalar identifiers; declare one when an argument is an object
   * whose irrelevant fields would split the key.
   */
  key?: (args: any[]) => string;
}

/** A read that is not cached and must not invalidate anything. */
export interface UncachedReadDeclaration {
  kind: "uncachedRead";
}

/** One read a write drops entries from. */
export interface InvalidationTarget {
  /** The declared read to drop entries of. */
  read: string;
  /**
   * The ARGUMENT the affected read was called with — a user id for
   * `getUserRoles(userId)` — derived from the write's own arguments. Return
   * several to drop several entries. The entry key is then derived exactly as
   * the read derives it, so the two can never drift apart.
   *
   * Omit to drop every key of the read. Returning undefined does the same:
   * a write that cannot name the affected key must over-invalidate rather
   * than silently invalidate nothing.
   */
  key?: (args: any[]) => unknown;
}

/** A write: it invalidates, and is never cached. */
export interface InvalidatingWriteDeclaration {
  kind: "write";
  /** Omit for the conservative default: every cached read of this module. */
  invalidates?: InvalidationTarget[];
}

export type StorageReadCacheMethod =
  | CachedReadDeclaration
  | UncachedReadDeclaration
  | InvalidatingWriteDeclaration;

export interface StorageReadCacheConfig<T> {
  /** Namespace for this module's entries; must be unique across storage. */
  module: string;
  /**
   * What an undeclared or unspecific write clears. `"module"` (the default)
   * clears this module's reads. `"all"` clears the whole scope and belongs to
   * a module whose statements can touch any table — raw SQL.
   */
  invalidateScope?: "module" | "all";
  methods: { [K in keyof T]?: StorageReadCacheMethod };
}

/** Declare a cacheable read. */
export function cachedRead(key?: (args: any[]) => string): CachedReadDeclaration {
  return { kind: "read", key };
}

/** Declare a read that is left untouched: not cached, and not invalidating. */
export function uncachedRead(): UncachedReadDeclaration {
  return { kind: "uncachedRead" };
}

/** Declare a write. Omit `targets` to clear the module's cached reads. */
export function invalidatingWrite(targets?: InvalidationTarget[]): InvalidatingWriteDeclaration {
  return { kind: "write", invalidates: targets };
}

/**
 * Whether a cached read issued right now would be served by a scope.
 *
 * For the rare caller that has a cheaper narrow query available and only
 * wants the broad cacheable read when the broad read will actually be reused
 * (e.g. "does this user hold one permission" versus "all of this user's
 * permission keys"). Not a licence to re-implement caching.
 */
export function isStorageReadCacheActive(): boolean {
  return activeScope() !== undefined;
}

/** Hit and miss counts for the open scope, for diagnosing one request. */
export function getStorageReadCacheStats():
  | { hits: number; misses: number; byMethod: Record<string, { hits: number; misses: number }> }
  | undefined {
  const scope = getStorageReadCacheScope();
  if (!scope) return undefined;
  return {
    hits: scope.hits,
    misses: scope.misses,
    byMethod: Object.fromEntries(
      Array.from(scope.byMethod.entries()).map(([method, counts]) => [method, { ...counts }]),
    ),
  };
}

/**
 * The scope a read may use, or undefined when it must go to the database:
 * no scope open, caching switched off, or a transaction in progress.
 */
function activeScope(): StorageReadCacheScope | undefined {
  const scope = getStorageReadCacheScope();
  if (!scope) return undefined;
  if (isInTransaction()) return undefined;
  scope.enabled ??= !killSwitchOn();
  return scope.enabled ? scope : undefined;
}

/**
 * Read the kill switch. Consulted once per scope (the result is remembered on
 * the scope), so flipping it takes effect from the next request on — no
 * deploy, and no mid-request change of behavior.
 */
function killSwitchOn(): boolean {
  const value = getEnvironmentVariable(STORAGE_READ_CACHE_DISABLED_VAR)?.trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}

function defaultKey(args: any[]): string {
  try {
    return JSON.stringify(args) ?? "undefined";
  } catch {
    // An argument that will not serialize cannot be keyed; a distinct key per
    // call means this call is simply not shared with any other.
    return `unkeyable:${Math.random()}`;
  }
}

function recordHit(scope: StorageReadCacheScope, opKey: string): void {
  scope.hits++;
  const counts = scope.byMethod.get(opKey) ?? { hits: 0, misses: 0 };
  counts.hits++;
  scope.byMethod.set(opKey, counts);
}

function recordMiss(scope: StorageReadCacheScope, opKey: string): void {
  scope.misses++;
  const counts = scope.byMethod.get(opKey) ?? { hits: 0, misses: 0 };
  counts.misses++;
  scope.byMethod.set(opKey, counts);
}

/**
 * Hand each caller its own copy. Rows read from the database are ordinary
 * data; a declared read that returns something a structured copy cannot carry
 * (a class instance, a function) is a declaration mistake and says so here
 * rather than handing several callers one shared object.
 */
function copyForCaller<T>(value: T, opKey: string): T {
  if (value === null || typeof value !== "object") return value;
  try {
    return structuredClone(value);
  } catch (error) {
    throw new Error(
      `Cacheable read ${opKey} returned a value that cannot be copied for a second caller. ` +
        `Declare it with uncachedRead(), or return plain data. (${(error as Error).message})`,
    );
  }
}

function entryPrefix(module: string, read?: string): string {
  return read === undefined ? `${module}.` : `${module}.${read}#`;
}

function dropByPrefix(scope: StorageReadCacheScope, prefix: string): void {
  for (const key of scope.entries.keys()) {
    if (key.startsWith(prefix)) scope.entries.delete(key);
  }
}

/**
 * Apply a write's invalidation. Runs whether the write succeeded or threw: a
 * failed write may still have changed rows, and dropping entries that were
 * fine costs one re-read.
 *
 * A write inside a transaction invalidates twice: now, and again when the
 * transaction commits. The second pass is what keeps the scope honest, because
 * a read that deliberately steps outside the transaction — an authority check
 * asking about committed state — can repopulate the scope from pre-commit rows
 * while the transaction is still open, and that answer would otherwise survive
 * the commit for the rest of the request.
 */
function invalidate<T>(
  config: StorageReadCacheConfig<T>,
  declaration: InvalidatingWriteDeclaration | undefined,
  args: any[],
): void {
  applyInvalidation(config, declaration, args);
  if (getStorageReadCacheScope() && isInTransaction()) {
    onAfterCommit(() => applyInvalidation(config, declaration, args));
  }
}

function applyInvalidation<T>(
  config: StorageReadCacheConfig<T>,
  declaration: InvalidatingWriteDeclaration | undefined,
  args: any[],
): void {
  const scope = getStorageReadCacheScope();
  if (!scope || scope.entries.size === 0) return;

  if (config.invalidateScope === "all") {
    scope.entries.clear();
    return;
  }

  const targets = declaration?.invalidates;
  if (!targets || targets.length === 0) {
    dropByPrefix(scope, entryPrefix(config.module));
    return;
  }

  for (const target of targets) {
    const prefix = entryPrefix(config.module, target.read);
    const affected = target.key?.(args);
    if (affected === undefined) {
      dropByPrefix(scope, prefix);
      continue;
    }
    const read = (config.methods as Record<string, StorageReadCacheMethod | undefined>)[target.read];
    const keyOf = (read?.kind === "read" ? read.key : undefined) ?? defaultKey;
    for (const value of Array.isArray(affected) ? affected : [affected]) {
      scope.entries.delete(`${prefix}${keyOf([value])}`);
    }
  }
}

function isThenable(value: unknown): value is Promise<unknown> {
  return typeof (value as any)?.then === "function";
}

/** Marker placed on logged storage objects by `withStorageLogging`. */
const STORAGE_LOGGING_WRAPPED = Symbol.for("sirius.storage.loggingWrapped");

/**
 * Wrap a storage module's declared reads and writes. Methods declared as
 * uncached reads, and anything that is not a function, are left exactly as
 * they were.
 */
export function withStorageReadCache<T extends Record<string, any>>(
  storage: T,
  config: StorageReadCacheConfig<T>,
): T {
  if ((storage as Record<symbol, unknown>)[STORAGE_LOGGING_WRAPPED]) {
    throw new Error(
      `withStorageReadCache(${config.module}) must be applied inside withStorageLogging, not outside it.`,
    );
  }
  const replacements: Record<string, any> = {};

  for (const key in storage) {
    const method = storage[key];
    if (typeof method !== "function") continue;

    const declaration = config.methods[key] as StorageReadCacheMethod | undefined;
    if (declaration?.kind === "uncachedRead") continue;

    const opKey = `${config.module}.${String(key)}`;

    if (declaration?.kind === "read") {
      const keyOf = declaration.key ?? defaultKey;
      replacements[key] = async function (...args: any[]) {
        const scope = activeScope();
        if (!scope) return method.apply(storage, args);

        const entryKey = `${opKey}#${keyOf(args)}`;
        const existing = scope.entries.get(entryKey);
        if (existing) {
          recordHit(scope, opKey);
          return copyForCaller(await existing, opKey);
        }

        recordMiss(scope, opKey);
        const pending = (async () => method.apply(storage, args))();
        scope.entries.set(entryKey, pending);
        pending.catch(() => {
          if (scope.entries.get(entryKey) === pending) scope.entries.delete(entryKey);
        });
        return copyForCaller(await pending, opKey);
      };
      continue;
    }

    // Undeclared methods land here too: treated as writes, the safe default.
    const write = declaration;
    replacements[key] = function (...args: any[]) {
      let result: unknown;
      try {
        result = method.apply(storage, args);
      } catch (error) {
        invalidate(config, write, args);
        throw error;
      }
      if (isThenable(result)) {
        return result.then(
          value => {
            invalidate(config, write, args);
            return value;
          },
          error => {
            invalidate(config, write, args);
            throw error;
          },
        );
      }
      invalidate(config, write, args);
      return result;
    };
  }

  Object.assign(storage, replacements);
  return storage;
}
