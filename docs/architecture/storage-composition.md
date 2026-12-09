# Storage composition

**Audience:** anyone adding a storage module, or wondering why their writes
are missing from the admin log viewer.
**Update when:** the registry contract, assembly files, or exception list below changes.

## The rule

Whether a storage's writes are audited, and whether its reads are cached, is
decided by the **storage layer**, never by the caller.

Every storage module declares itself with `defineStorage(...)` from
`server/storage/registry.ts`, passing its own `logging` and/or `readCache`
configs alongside its `build` callback:

```ts
export const workerBanLoggingConfig = defineLoggingConfig<WorkerBanStorage>({ … });

export const workerBanStorage = defineStorage({
  name: "workerBans",
  logging: workerBanLoggingConfig,
  build: () => createWorkerBanStorageImpl(),
});
```

When `getStorage(workerBanStorage)` is first called, the registry:

1. Builds the raw implementation via `build()`.
2. Applies `withStorageReadCache(...)` inside `withStorageLogging(...)` (the canonical order so logged writes invalidate the inner read cache).
3. Applies any optional `postWrap` decorator.
4. Caches and returns that single wrapped instance for all subsequent calls.

`defineStorage(...)` also registers logged table names eagerly at declaration
time (without calling `build()`), so startup metadata checks know every logged
table without constructing any storage eagerly.

## Lazy getters on `storage`

Assemblies expose each storage as a lazy getter descriptor backed by
`getStorage(...)`:

| Owner | Assembly |
| --- | --- |
| core | `server/storage/database.ts` |
| a component | `components/<component-id>/server/storage.ts` |

Core storages are getters on `DatabaseStorage.prototype`. Optional component
entry files return an object of getter descriptors (`get foo() { return getStorage(fooStorage); }`),
which `scripts/optional-components.ts` and `DatabaseStorage`'s constructor merge
using `Object.defineProperties(..., Object.getOwnPropertyDescriptors(...))` so
component storages are never eagerly instantiated at startup.

There is exactly one wrapped instance per definition. That matters for more than
tidiness: the read cache holds per-request state, so a second instance is its
own staleness bug.

## What a storage module exports

```ts
/** Raw constructor — called only by `defineStorage({ build })` and tests. */
export function createWorkerBanStorageImpl(): WorkerBanStorage { … }

export const workerBanStorage = defineStorage({
  name: "workerBans",
  logging: workerBanLoggingConfig,
  build: () => createWorkerBanStorageImpl(),
});

/** Convenience accessor returning the wrapped singleton. */
export function createWorkerBanStorage(): WorkerBanStorage {
  return getStorage(workerBanStorage);
}
```

Calling `getStorage(workerBanStorage)` directly (or reading `storage.workerBans`)
returns the exact same singleton instance. Because `server/storage/registry.ts`
does not import `database.ts`, any storage module, service, or plugin can import
a definition and call `getStorage(...)` without creating an import cycle.

## Architecture lint enforcement

The `storage-composition` lint rule (`npx tsx scripts/dev/lint.ts storage-composition`)
enforces three invariants across all non-test code:

1. **No raw factory bypasses** — calling a config-declaring module's raw
   constructor outside its own `defineStorage({ build })` callback, an assembly,
   or a test fails lint.
2. **No manual wrapper calls** — calling `withStorageLogging()` or
   `withStorageReadCache()` directly outside `server/storage/registry.ts`
   (and the middleware modules / tests) fails lint unconditionally.
3. **No production opt-outs** — calling `getStorage(def, options)` with a
   second argument (such as `{ logging: false, cache: false }`) is strictly
   test-only and fails lint in production code.

## Tests are an exception

A test may call `getStorage(def, { logging: false, cache: false })` or call a
raw `…Impl()` factory directly to observe an unwrapped instance or isolate
from the rest of the storage layer. Opt-out calls return isolated instances
without touching the shared singleton cache.

## What the invariant tests check

- `tests/storage/storage-registry.test.ts` tests the registry itself: lazy
  construction, singleton caching, canonical read-cache-inside-logging order,
  exception safety on failed `build()`, isolated test opt-outs, and lint
  scanner coverage.
- `tests/storage/composed-accessor.test.ts` guards the repo-wide invariants:
  - Every `getStorage()`-backed `create…Storage()` accessor resolves to the exact
    same singleton as `storage.<key>` and carries `LOGGING_WRAPPED` when it
    declares logging.
  - Every exported `*LoggingConfig` under `server/storage/` and
    `components/*/server/storage/` is wired into `defineStorage({ logging: ... })`
    in its own module.
  - Core and optional component storages on `storage` are installed as lazy
    getter descriptors.

## Unwrapped by design

These are not oversights and intentionally omit `logging` in `defineStorage(...)`:

- **The log writer itself** (`server/storage/system/logs.ts`) and
  `server/storage/system/processes.ts` — logging its own writes would recurse.
- **Record-history and entity-metadata interception** — it is the mechanism
  that records provenance, not a participant in it.
- **Denorm and derived stores** — derived facts are rebuilt from their sources,
  so an audit row for each recomputation is noise. This is a deliberate
  product decision, not an omission.
- **Raw-SQL, read-only and advisory-lock helpers** — no entity, nothing to
  attribute a change to.
- **Test fixtures**, as above.

## Behavioral notes when adding logging or caching

- **Audit volume.** Adding `logging` to a `defineStorage(...)` definition starts
  producing admin-log rows for its mutations.
  **Decision, 2026-12-09 (owner):** automatic message sends ARE logged through
  `storage.comm` (`commLoggingConfig`), while per-medium detail stores
  (`commSms`, `commEmail`, `commPostal`, `commInapp`) and opt-in stores stay
  unlogged.
- **Read caching.** Adding `readCache` shares a request-scoped answer across
  siblings; verify that every write path invalidates affected keys.
