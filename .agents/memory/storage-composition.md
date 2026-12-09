---
name: Storage composition
description: Who may construct a storage, why the accessor must be lazy, and what changes when a caller stops bypassing the wrappers.
---

# Storage composition

A storage is logged or unlogged, cached or uncached, **by decision of the
storage layer** — the module declares a `*LoggingConfig` / `*ReadCacheConfig`,
an assembly applies the wrappers once, and callers get that one instance.
A caller constructing its own instance is never expressing a preference; it is
silently opting out of both.

**Why:** the owner stated it directly — "storage operations should either be
logged or unlogged… it's up to the storage layer to decide on logging, not the
clients", and the same for caching. Neither failure announces itself: the
writes just never appear in the admin log viewer, and the reads never join the
request-scoped cache.

**How to apply:**

- Assemblies are `server/storage/database.ts` and
  `components/<id>/server/storage.ts`. Wrap at the assembly, never inside the
  factory (that convention predates this work).
- A config-declaring module exports `create…StorageImpl()` (assembly-only) and
  `create…Storage()` returning `composedStoragePart("<key>")`.
- **The accessor must be lazy.** Callers everywhere do module-scope
  `const s = createXStorage();`, so returning the resolved part would run before
  the composition exists. A Proxy that resolves on first property access is what
  makes a same-name redefinition safe across hundreds of call sites.
- The accessor module must import nothing at runtime (type-only import of
  `IStorage`). A real edge back to `database.ts` reintroduces the storage↔plugin
  cycle that has crash-looped the production esbuild bundle before.
- Exactly ONE instance per module: the read cache holds per-request state, so a
  second wrapped copy is its own staleness bug.
- Tests are a real exception and should call the `Impl`. Several build an
  unwrapped instance deliberately, and a test that never imports the barrel has
  no composed storage to reach.
- A standalone script that calls an accessor must import `server/storage`
  somewhere, or the accessor throws — scripts are the only place this bites.

**Two behavior changes to call out when clearing a bypass** (both are correct,
neither is cosmetic): writes that were invisible start producing admin-log rows
(BAO case notes are the known example), and reads that always hit the database
start sharing a request-scoped answer with their siblings.

Remaining bypasses live in a shrink-only lint baseline; the exceptions that are
unwrapped by design (the log writer itself, record-history interception, denorm
stores, raw-SQL/read-only/advisory-lock helpers) are documented with the rule.

**Renaming a storage factory breaks `vi.mock` factories, silently and at a
distance.** A test that replaces a storage module with
`vi.mock(path, () => ({ createXStorage: … }))` must list every name the
*assembly* imports from that module. Rename the factory to `…StorageImpl`, or
move its logging config from the factory to the assembly, and each of those
mocks throws `No "…" export is defined on the … mock` — but only in the test
files whose import graph happens to reach `server/storage/database.ts`, so a
targeted run looks clean while unrelated suites fail.

**How to apply:** after renaming or re-wiring a storage module, scan every
`vi.mock` of that module (including shared fixture files, which are not
`*.test.ts` and are missed by a test-file-only grep) and compare its keys with
the assembly's import list. Keep the old key alongside the new one when
production code still imports the old name.
