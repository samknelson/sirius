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
- A **composite module is the assembly for its own namespace.** Where the
  composed object exposes a namespace rather than a top-level key (contacts,
  ledger), the composite builds its sub-storages, applies their configs and
  hands the finished object over. Converting each sub-factory instead would
  mean inventing top-level keys that do not exist; treat the composite as an
  assembly and keep its parameterized signature so tests can still build an
  unwrapped namespace.
- A part under a namespace is reached by **dotted path** with an explicit type
  (`composedStoragePart<TrustWmbStorage>("trust.wmb")`); the resolver walks the
  path and names the segment that is missing.
- **A raw `Impl` never defaults a sibling storage.** When the raw constructor
  needs another storage, make the parameter required: defaulting it either
  builds a second unwrapped instance or reaches for the composition, and a
  test that builds the Impl without a composition then fails deep inside a
  send path with a business error rather than a wiring one.
- **Converting the module is cheaper than converting its callers.** Renaming
  the raw factory to `…Impl` and republishing the old name as the accessor
  fixes every call site with no edit at the call sites, and avoids adding
  storage→plugin import edges.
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

**Converting a module whose callers wrapped it themselves double-logs.** Before
moving a wrapper into the assembly, grep for `withStorageLogging(createX…(),
xLoggingConfig)` outside assemblies. Those callers survive the rename
untouched, so they wrap the already-wrapped composed instance: every mutation
writes two audit rows and runs its before/after reads twice. Worse, the wrapper
enumerates the storage's keys at module scope, which forces the lazy accessor
to resolve during import and throws "storage layer has not been composed yet"
when that module loads early. Neither shows up in a typecheck.

**A wiring check must pair a factory with its config by NAME, not by module.**
One module can hold several storages and audit only some of them (comm audits
the comm, not the per-medium detail rows). A "this module declares a config
anywhere" heuristic flags every sibling. Pair `create…Storage(Impl)` with
`…LoggingConfig` on the shared base name, and add a second assertion that every
declared config is applied somewhere, so a config whose factory is named
differently is still covered.

**A test that exercises a real send path has to compose.** Once senders reach
their storages through the composed object, a fixture that hands a hand-built
object to the function under test is no longer enough — the sender resolves the
composition, not the argument. Publish the fixture object with
`publishComposedStorage` and include the parts that path touches.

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
