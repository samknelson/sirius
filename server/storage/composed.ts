/**
 * The composed storage object, published once and reachable lazily.
 *
 * `server/storage/database.ts` builds exactly one `DatabaseStorage` and
 * publishes it here as the last step of its constructor. Everything else —
 * including storage modules that need a sibling storage, and plugins or
 * services that cannot import the storage barrel without creating an import
 * cycle — reaches a storage through this module instead of constructing one.
 *
 * Why this matters: whether a storage's writes are audited and whether its
 * reads are cached are decisions the storage LAYER makes, by declaring a
 * logging and/or read-cache config that the assembly applies. A caller that
 * calls the raw `create…StorageImpl()` factory itself gets an instance with
 * neither wrapper, so its writes silently skip the admin log and its reads
 * silently skip the request-scoped cache. Those are not caller-level choices,
 * so the raw factories are reachable only from an assembly file (enforced by
 * the `storage-composition` architecture-lint rule).
 *
 * This module imports nothing at runtime — the `IStorage` import is a type and
 * is erased — so a storage module may import it without creating a cycle back
 * through `database.ts`.
 */
import type { IStorage } from "./database";

let composed: IStorage | undefined;

/**
 * Publish the composed storage. Called once, by the `DatabaseStorage`
 * constructor; calling it again replaces the instance the accessors resolve
 * to, which is only ever useful in a test that builds its own composition.
 */
export function publishComposedStorage(instance: IStorage): void {
  composed = instance;
}

/** True once `database.ts` has finished composing. */
export function isStorageComposed(): boolean {
  return composed !== undefined;
}

/**
 * The whole composed storage. Safe to call from a module that cannot import
 * the storage barrel at module scope, as long as the call happens at request
 * or job time rather than during module evaluation.
 */
export function getComposedStorage(): IStorage {
  if (!composed) {
    throw new Error(
      "The storage layer has not been composed yet. Import `storage` from " +
        "server/storage, or call this at request time rather than during " +
        "module evaluation.",
    );
  }
  return composed;
}

const parts = new Map<string, unknown>();

/**
 * One named storage from the composed object, as a lazy handle.
 *
 * Resolution is deferred to the first property access, so the common
 * module-scope `const jobs = createDispatchJobStorage();` is safe no matter
 * how early the module is imported: nothing is resolved until a method on it
 * actually runs.
 *
 * A part that lives under a namespace rather than at the top level is named
 * by its dotted path, with the type given explicitly:
 * `composedStoragePart<TrustWmbStorage>("trust.wmb")`.
 */
export function composedStoragePart<K extends keyof IStorage>(key: K): IStorage[K];
// Dotted only, so a typoed top-level key still fails against `keyof IStorage`
// instead of quietly matching this overload.
export function composedStoragePart<T>(path: `${string}.${string}`): T;
export function composedStoragePart(key: string): unknown {
  const cached = parts.get(key);
  if (cached) return cached;

  const resolve = (): Record<PropertyKey, unknown> => {
    let value: unknown = getComposedStorage();
    const walked: string[] = [];
    for (const segment of key.split(".")) {
      walked.push(segment);
      value = (value as Record<string, unknown> | undefined)?.[segment];
      if (value == null) {
        throw new Error(
          `storage.${walked.join(".")} is not part of the composed storage. A storage ` +
            `module is reachable only once an assembly composes it: core modules in ` +
            `server/storage/database.ts, component modules in ` +
            `components/<id>/server/storage.ts.`,
        );
      }
    }
    return value as Record<PropertyKey, unknown>;
  };

  const handle = new Proxy(Object.create(null) as Record<PropertyKey, unknown>, {
    get(_target, prop) {
      const part = resolve();
      const value = part[prop];
      return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(part) : value;
    },
    set(_target, prop, value) {
      resolve()[prop] = value;
      return true;
    },
    has(_target, prop) {
      return prop in resolve();
    },
    ownKeys() {
      return Reflect.ownKeys(resolve());
    },
    getOwnPropertyDescriptor(_target, prop) {
      const descriptor = Reflect.getOwnPropertyDescriptor(resolve(), prop);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
  });

  parts.set(key, handle);
  return handle;
}
