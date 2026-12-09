# Storage composition

**Audience:** anyone adding a storage module, or wondering why their writes
are missing from the admin log viewer.
**Update when:** the assembly files move, or the exception list below changes.

## The rule

Whether a storage's writes are audited, and whether its reads are cached, is
decided by the **storage layer**, never by the caller.

A storage module says what it wants by exporting a config:

```ts
export const workerBanLoggingConfig = defineLoggingConfig<WorkerBanStorage>({ … });
export const edlsCrewsReadCacheConfig = defineReadCacheConfig<EdlsCrewsStorage>({ … });
```

An **assembly** file applies the matching wrappers, once, and the result is a
property on the shared `storage` object:

| Owner | Assembly |
| --- | --- |
| core | `server/storage/database.ts` |
| a component | `components/<component-id>/server/storage.ts` |
| a namespace | `server/storage/contacts.ts`, `server/storage/ledger.ts` |

A **namespace assembly** is the third case. `storage.contacts.*` and
`storage.ledger.*` have no top-level key of their own: the composite module
builds each sub-storage, applies the config its namespace declares, and hands
the finished object to `database.ts`, which composes it like any other part.
That makes the composite the assembly for its own parts. Calling one of those
sub-factories from anywhere else is still a bypass, and the lint rule says so.

There is exactly one wrapped instance per module. That matters for more than
tidiness: the read cache holds per-request state, so a second instance is its
own staleness bug.

## What a storage module exports

```ts
/** Assembly-only. */
export function createWorkerBanStorageImpl(): WorkerBanStorage { … }

/** The composed `storage.workerBans`. */
export function createWorkerBanStorage(): WorkerBanStorage {
  return composedStoragePart("workerBans");
}
```

A part that lives under a namespace is named by its dotted path, with the type
given explicitly:

```ts
export function createTrustWmbStorage(): TrustWmbStorage {
  return composedStoragePart<TrustWmbStorage>("trust.wmb");
}
```

`composedStoragePart` (`server/storage/composed.ts`) returns a lazy handle, so
the common module-scope `const bans = createWorkerBanStorage();` is safe however
early the module loads — nothing resolves until a method actually runs. The
module imports nothing at runtime, so a storage module can use it without an
import cycle back through `database.ts`.

`server/storage/composed.ts` also exports `getComposedStorage()` for code that
cannot import the storage barrel at module scope. It throws if the composition
has not happened yet, which in practice only affects a standalone script that
never imports `server/storage`; import the barrel there.

Calling the raw `…Impl()` constructor yourself produces a storage with no
wrappers at all. Nothing fails and nothing warns — the writes just never reach
the admin log viewer, and the reads never join the request-scoped cache. The
`storage-composition` lint rule (`npm run lint -- storage-composition`) is what
keeps that from happening by accident.

## Tests are an exception

A test may call `…Impl()` directly. Several do so deliberately: to observe an
unwrapped instance, or to run without composing the whole storage. The lint
rule allows any file under a `tests/` directory or named `*.test.ts`.

## What the wiring test checks

`tests/storage/composed-accessor.test.ts` guards the two silent failures the
lint rule cannot see:

- Every published accessor resolves to the part it names on the composed
  object, and that part carries the logging wrapper its module declares.
- Every factory whose module declares the matching config is assembled with
  that config applied — wrapped at the assembly, or handed the config to apply
  itself. A declared-but-never-applied config is the failure this catches: the
  module reads as audited and the writes are not. The pairing is by name
  (`createWorkerHoursStorage` ↔ `workerHoursLoggingConfig`), because one module
  can hold several storages and audit only some of them: `server/storage/comm.ts`
  audits the comm itself, not the per-medium rows hanging off it.
- Every declared logging config is applied by some assembly, which catches a
  config whose factory is named differently from the config.

## Unwrapped by design

These are not oversights and will never appear in the baseline:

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

## The baseline

`scripts/dev/storage-composition-baseline.json` lists the call sites that still
build a config-declaring storage directly. **It is empty as of 2026-12-09**:
every caller now reaches a storage through the composed object. It only
shrinks: the rule fails on a new entry, and also on an entry that no longer
bypasses anything, so the fix and the baseline edit land together.

Clearing one is mechanical:

1. Give the module a composed home in its assembly, if it has none.
2. Rename its raw constructor to `create…StorageImpl`.
3. Publish `create…Storage()` returning `composedStoragePart("<key>")`.
4. Point assemblies and tests at the `Impl`, and drop the baseline entries.

Two things to weigh before you do, because routing a caller through the composed
storage **changes behavior**:

- **Audit volume.** A write that was invisible starts producing admin-log rows.
  That is usually the point, but say so in the change. The known example is
  BAO case notes, which create notes through an unwrapped notes storage.

  **Decision, 2026-12-09 (owner):** automatic message sends ARE logged. The
  comm senders (`server/services/comm/senders/*`, the callback handlers and
  `server/modules/comm.ts`) used to build their own unwrapped comm storage, so
  an automatic send left no admin-log entry. They now use the composed
  `storage.comm`, which carries `commLoggingConfig`: creating a comm, updating
  one (including a delivery-status change from a vendor callback) and deleting
  one each write a log line. Bulk sends therefore write one line per recipient.
  The per-medium rows (`storage.commSms`, `commEmail`, `commPostal`,
  `commInapp`) and the opt-in stores stay unlogged — they are detail rows under
  a comm that already has its own entry.
- **Read caching.** A read that always hit the database starts sharing a
  request-scoped answer with its siblings. For a caller that writes and then
  re-reads inside one request, check that the write path invalidates.
