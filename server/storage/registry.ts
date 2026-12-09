/**
 * Self-declaring storage registry.
 *
 * Every storage layer owns its own implementation, audit-logging config, and
 * request-scoped read-cache config in one `defineStorage(...)` declaration.
 * `getStorage(def)` lazily builds that storage once on first access, applies
 * read caching inside logging in the one canonical order, caches the wrapped
 * singleton, and returns it to every caller.
 *
 * Test suites that need an unlogged or uncached instance may pass
 * `{ logging: false }` and/or `{ cache: false }` to `getStorage(def, options)`.
 * That returns an isolated instance without touching the shared singleton.
 * Passing a second argument to `getStorage` outside test files is forbidden by
 * the `storage-composition` architecture-lint rule.
 */
import {
  registerLoggedTables,
  withStorageLogging,
  type StorageLoggingConfig,
} from "./middleware/logging";
import {
  withStorageReadCache,
  type StorageReadCacheConfig,
} from "./middleware/read-cache";

export interface StorageDefinition<T extends Record<string, any>> {
  /** Stable identifier for diagnostics. */
  readonly name: string;
  /** Builds one raw, unwrapped storage instance. Invoked lazily on first use. */
  readonly build: () => T;
  /** Optional audit-logging configuration owned by this storage layer. */
  readonly logging?: StorageLoggingConfig<T>;
  /** Optional request-scoped read-cache configuration owned by this storage layer. */
  readonly readCache?: StorageReadCacheConfig<T>;
  /**
   * Optional outer decorator applied after readCache and logging wrappers
   * (for example, bulk orchestrators that delegate to the wrapped per-record
   * methods).
   */
  readonly postWrap?: (storage: T) => T;
}

export interface StorageOptions {
  /**
   * Apply the storage's declared logging wrapper.
   * Test-only outside the registry (enforced by architecture lint).
   * @default true
   */
  logging?: boolean;
  /**
   * Apply the storage's declared read-cache wrapper.
   * Test-only outside the registry (enforced by architecture lint).
   * @default true
   */
  cache?: boolean;
}

const singletons = new WeakMap<StorageDefinition<any>, Record<string, any>>();

/**
 * Declare a self-contained storage layer. Does not invoke `build()` —
 * construction is deferred until the first `getStorage(def)` call.
 */
export function defineStorage<T extends Record<string, any>>(
  def: StorageDefinition<T>,
): StorageDefinition<T> {
  if (def.logging) {
    // Register statically-named logged tables at declaration time so boot-time
    // provenance checks see every participating table even before first access.
    registerLoggedTables(def.logging);
  }
  return Object.freeze({ ...def });
}

/**
 * Return the wrapped singleton for `def`, building it lazily on first access.
 *
 * When `options` disables logging or caching (test-only), returns a fresh
 * isolated instance without reading or writing the singleton cache.
 */
export function getStorage<T extends Record<string, any>>(
  def: StorageDefinition<T>,
  options?: StorageOptions,
): T {
  const useLogging = options?.logging ?? true;
  const useCache = options?.cache ?? true;
  const isDefault = useLogging && useCache;

  if (isDefault) {
    const existing = singletons.get(def);
    if (existing) return existing as T;
  }

  let instance = def.build();
  if (useCache && def.readCache) {
    instance = withStorageReadCache(instance, def.readCache);
  }
  if (useLogging && def.logging) {
    instance = withStorageLogging(instance, def.logging);
  }
  if (def.postWrap) {
    instance = def.postWrap(instance);
  }

  if (isDefault) {
    singletons.set(def, instance);
  }
  return instance;
}
