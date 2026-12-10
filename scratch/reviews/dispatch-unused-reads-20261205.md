# Dispatch directory reads: preservation review

**Audience:** maintainers reviewing the three dispatch `getAll` candidates.
**Snapshot:** 2026-12-05, isolated task checkout on `main`.
**Scope:** only the EBA, HFE and worker-status storage implementations and their
matching interface declarations. The retained storage audit is historical evidence,
not a deletion approval; none of its files were replaced or modified.

## Per-method disposition

| Method | Current-source caller review | Disposition |
| --- | --- | --- |
| `createWorkerDispatchEbaStorage().getAll` | Factory-local route alias `storage` uses `getByWorker` and `syncDatesForWorker`. Denorm alias `ebaStorage` uses `getByWorker`; retention wraps the factory and calls `delete`, whose logging hook uses `get`. No `getAll` caller or method reference found. | Disabled; full implementation and `WorkerDispatchEbaStorage` declaration preserved in place as line comments with the exact dated marker. |
| `createWorkerDispatchHfeStorage().getAll` | Factory-local route alias `storage` uses `get`, `getByWorker`, `getByEmployer`, `create`, `update`, `delete`. Denorm alias `hfeStorage` uses `getByWorker`; retention calls `delete`, whose logging hook uses `get`. No `getAll` caller or method reference found. | Disabled; full implementation and `WorkerDispatchHfeStorage` declaration preserved in place as line comments with the exact dated marker. |
| `createWorkerDispatchStatusStorage().getAll` | Route alias `storage` uses per-record/per-worker reads and status writes. Status denorm uses `getByWorker`; primary-unavailable, ASI sign-in, seniority reset, dispatch acceptance and smoke tools use per-worker reads/writes. Dispatch tokens use `get(id)`. No `getAll` caller or method reference found. | Disabled; full implementation and `WorkerDispatchStatusStorage` declaration preserved in place as line comments with the exact dated marker. |

## Evidence and boundary review

- Rechecked the three individual rows in
  `docs/audits/storage/2026-12-05T16-41-55-113Z-6f67b75aa4/inventory.json`:
  each has its own factory identity, one local contract, factory-only exposure,
  no callers and no uncertainties. Compared with its `REPORT.md`,
  `candidate-name-probes.json` and `docs/audits/storage/VERIFICATION.md`.
- Repeated current source searches for each factory, interface and storage
  identity across core, components, tests, scripts and shared source. Reviewed
  factory consumers, local aliases, wrappers and denorm compute bodies separately.
  These factories are local instances, not aggregate-storage namespaces.
- Repeated the repository source `getAll` name probe (234 matching lines in
  server/components/tests/scripts/shared/client TS/TSX/MTS, versus 235 historical
  probe entries). Other calls belong to other stores, options adapters, registries,
  query caches or URL parameters. No unrelated `getAll` method was changed.
- Logging's `for ... in storage` loop forwards/wraps methods, not invokes them.
  These three logging configs neither declare nor synthesize a `getAll` call.
  Denorm `reads` declarations name dependencies, not a dynamic enumeration method;
  their executable consumers use `getByWorker`. Retention selects expired IDs
  directly and deletes individually; it does not enumerate via `getAll`.
- No candidate-specific helper/import became unused: the client getter, table and
  row types are still required by active methods. Pre-existing unused imports and
  relation interfaces were deliberately left unchanged, not recursively cleaned up.
- Only the six candidate blocks changed. Existing comments, status guards,
  after-commit events, eligibility queries, routes, component gates, schemas,
  factory exports and wrappers remain intact. External callers outside this
  checkout cannot be proven absent; the code is **apparently** unused and fully
  restorable, not approved for permanent deletion or age-based purging.

## Verification

- Before editing: `npm run audit:storage -- --check` passed on current source:
  4,340 files, 1,681 implementations, 32 no-caller candidates, 203 uncertain sites,
  28 opaque imports and two unmapped definitions; 129.195 seconds, 2,678 MiB RSS.
  This advisory is not a whole-program reachability proof.
  Source digest: `9d06b684b5db94695ba83d68f7f1bef744957d5a7924156707906645aa004b77`.
  Analysis digest: `983b9b3ca795249525c337ea2f902cf6e82ae9c46556f8520fb976b2967b3643`.
- `npm test -- tests/dispatch/job-started-eligibility.test.ts tests/storage/table-exists-cache.test.ts components/dispatch.asi/tests/access-policy-startup.test.ts components/dispatch.dnc/tests/access-policy-startup.test.ts`:
  passed, four files / 32 tests. These exercise existing eligibility, storage
  absence/cache handling and component policy boundaries, not a new UI suite.
- `npx tsx scripts/dev/lint.ts denorm-declarations storage-encapsulation`:
  passed; 32 denorm plugins / nine sole-writer claims checked, no new storage
  encapsulation violations.
- A one-off, non-retained restoration check removed only the six markers and
  line-comment prefixes in memory and compared each complete source file to
  `git show HEAD:<path>`: all three matched exactly. Each file has exactly two
  standard markers. `git diff --check` passed.
- Restarted `Start application` once after all source edits. Workflow logs
  confirmed full initialization; the unauthenticated preview rendered sign-in.
  The capture's localhost HMR WebSocket failed and unauthenticated resources
  returned 401/404; no signed-in UI was exercised or changed.
- Full `lint`, `typecheck` (`npm run check`, server and client) and `migrations`
  are the existing task-completion gates; their completion results are recorded
  by the task, not replaced by historical workflow log output.
- This note is retained in Git; its full committed bytes were compared with a
  fresh Git archive extraction in the isolated task checkout on `main`.
  Read-back in the main application workspace after merge is not claimed here.

## Help and behavior

No in-app help update is needed: this disables only three independently reviewed,
apparently uncalled internal directory reads. No user-facing screen, action, label,
permission, prerequisite, eligibility rule or status meaning is intended to change;
existing help remains accurate. No new runtime stub, database operation, migration,
UI test or permanent test was introduced.
