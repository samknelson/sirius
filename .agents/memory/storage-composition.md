---
name: Storage composition
description: Self-declaring storage registry (`defineStorage`/`getStorage`), lazy assembly getters, and lint invariants.
---

# Storage composition

A storage is logged or unlogged, cached or uncached, **by decision of the
storage layer** — each module declares itself with `defineStorage({ name,
readCache?, logging?, build })` in `server/storage/registry.ts`, and callers
obtain the one wrapped singleton via `getStorage(def)` or the lazy getter on
`storage`.

**Why:** the owner stated it directly — "storage operations should either be
logged or unlogged… it's up to the storage layer to decide on logging, not the
clients", and the same for caching. Self-declaring definitions eliminate
manual wrapper calls in assemblies, guarantee canonical wrapper ordering
(read-cache inside logging), defer construction until first use, and avoid
circular imports through `database.ts`.

**How to apply:**

- Declare every storage with `defineStorage(...)` in its own module. Pass
  `readCache` and/or `logging` directly in the definition — never call
  `withStorageLogging()` or `withStorageReadCache()` outside
  `server/storage/registry.ts` (enforced unconditionally by
  `storage-composition` lint).
- Expose core storages as lazy getters on `DatabaseStorage.prototype` and
  optional component storages as lazy getter descriptors returned from
  `components/<id>/server/storage.ts` (merged via `Object.defineProperties` /
  `Object.getOwnPropertyDescriptors`, never `Object.assign` or `{ ...part }`,
  which would eagerly invoke getters at startup).
- **A raw `Impl` never defaults a sibling storage.** When a storage needs a
  sibling storage, resolve it via `getStorage(siblingDef)` inside `build` (or
  pass a required dependency parameter to the `Impl` for tests).
- Calling `getStorage(def, { logging: false, cache: false })` is **test-only**
  (enforced by `storage-composition` lint) and returns an isolated instance
  without touching the shared singleton cache.
- **Keep `vi.mock` of `middleware/logging` complete in tests.** Because
  `defineStorage(...)` calls `registerLoggedTables(def.logging)` at module load
  time whenever `logging` is present, any test mocking
  `server/storage/middleware/logging` must export `registerLoggedTables` (and
  `withStorageLogging` if `getStorage()` runs).
- **Unwrapped by design:** the log writer (`logs`), `processes`, record-history
  / entity-metadata interception, denorm / derived stores, and raw-SQL /
  read-only / advisory-lock helpers intentionally omit `logging`.
