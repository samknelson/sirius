# Storage audit verification

**Audience:** maintainers accepting the storage-consumer audit.
**Snapshot:** 2026-12-05; use the latest completed report linked from README.
**Update trigger:** append new observations when the engine or supported shapes change.

## Scope and safety

This task changed developer tooling, package commands and retained documentation,
not application storage methods, schemas, permissions, logging configuration or
runtime behavior. There is no user-facing screen/action change, so in-app help
does not need updating. No application startup, browser session, database query,
runtime tracing or external service was used to produce the analysis.

The engine imports TypeScript, Node filesystem/path utilities, and the existing
pure ownership-prefix table. It parses application source without importing it.
External packages are intentionally opaque. Standard ES declarations are needed
for `ReturnType`, `Pick`, promises and generic component contracts; excluding
those declarations produced false negatives during development.

## Commands exercised

```sh
# Dedicated script typecheck; extends the existing scripts configuration but
# deliberately limits roots to this source-only tool and its fixtures.
npx tsc -p scripts/tools/storage-audit/tsconfig.json --noEmit
npx tsx scripts/dev/storage-audit-fixtures.ts

# Actual report generation with all application environment/secrets removed.
env -i PATH="$PATH" node --max-old-space-size=4096 --import tsx scripts/tools/audit-storage.ts

# Same engine, bounded summary, no dated report writes.
npx tsx scripts/dev/lint.ts storage-consumers
```

The ordinary commands for future use are `npm run audit:storage` (new retained
snapshot), and `npm run audit:storage -- --check` (read-only).
The completion process runs the project's existing lint, typecheck and migration
checks separately. No new validation workflow was created.

## Focused permanent source probes

The inexpensive fixture command checks:

- Same method name on different stores does not merge unrelated contracts.
- Imported factories, aliases, destructured methods and destructured namespaces.
- Constructor-assembled singleton storage and nested component storage.
- `ReturnType` component contracts and structural injected contract slices.
- Internal `this` calls, executable logging hooks, bound callbacks and references.
- Passive logging keys and factory-forwarding references are not invocations.
- Test-only, tool-only, internal-only, no-caller and unresolved-key classifications.
- Constant computed properties and optional calls.
- Private `StorageImpl`/`StorageInternal` factories, aliased transparent logging
  wrappers, query factories and concrete audited-wrapper overrides.
- Local factory instances are not mislabeled standalone singletons.
- Unsupported definition syntax is retained in file reconciliation.
- Parse errors are exposed, never reported as a clean scan.
- Two independent analyses of identical in-memory source are deeply equal.

These probes exercise analysis behavior; they do not start the app or claim
production reachability. They are not another automatic lint rule or UI suite.

## Cost and routine-lint decision

Repository-wide development measurements ranged from 35 seconds / 2,077 MiB RSS
for the initial incomplete probe to 97 seconds / 2,686 MiB RSS after consumer
binding was corrected. Earlier faster probes are **not** comparable correctness
baselines. Read the final report's own measurement for its completed engine.

This cost is unsuitable for every lint run. The existing runner therefore
lists `storage-consumers` as **explicit-only advisory** and excludes it from the
default selection. Both explicit paths use the same engine with a 4,096 MiB heap
ceiling, without running either application TypeScript project.

Candidate existence exits successfully. A thrown scanner error, source parse
failure, empty inventory or failed propagation convergence exits unsuccessfully;
generation refuses to write a purported complete report in those cases. Known
coverage limitations are shown in the bounded summary and retained JSON rather
than treated as errors or silently erased.

## Manual surface reconciliation

Reviewed the aggregate constructor, generated component factory, standalone stores,
contacts/address/phone and ledger sub-stores, factory-local instances, storage
logging, structural policy injection, and component bulk-message injection.
The complete per-file reconciliation is
`inventory.coverage.storageFiles`: recognized factories, concrete implementation
IDs and unclaimed method-like syntax remain separate.

Most unclaimed syntax is executable hook/configuration code, not public storage
methods: logging `before`/`after`/entity-label callbacks, alter hooks, catalogs,
wizard policies and injected adapter callbacks. Returned advisory-lock handle
methods are not recursively interpreted as public store construction; their
method declarations remain explicitly unmapped and their arrow member remains
visible in syntax reconciliation.

The reviewed unclaimed list exposed real nonstandard cases during development:
BTU's `createBtuOrganizingQueries`, Trust provider's `StorageInternal` factory,
and the concrete audited bulk-operation wrapper. Those are covered in the final
engine rather than hidden as generic unsupported warnings.

The no-caller tables are candidates, not deletion approvals. Whole-store escapes
in maintenance/test helpers can still create uncertainty for many methods.
Caller evidence is local to source statements, not a recursive liveness proof.

## Repeatability, candidate review and retained-byte proof

Final run evidence and the candidate-by-candidate search review are recorded below.

### Final source snapshot

Use [the final report](2026-12-05T16-41-55-113Z-6f67b75aa4/REPORT.md) and
[complete inventory](2026-12-05T16-41-55-113Z-6f67b75aa4/inventory.json).
It names the committed source revision, exact source hashes and dirty-tree limits.
All 4,308 source-manifest hashes matched the working source after both runs.

| Reconciliation | Count |
| --- | ---: |
| Scanned source files | 4,308 |
| Storage-area source files, including helpers/configuration | 275 |
| Recognized factories and transforming wrapper | 227 |
| Unique implementation rows | 1,679 |
| Unmapped returned-handle method declarations | 2 |
| Unclaimed method-like syntax, primarily hooks/private adapters | 1,261 |
| Dynamic/escaped/conditional access sites | 203 |
| Unresolved local imports, including assets/legacy references | 28 |
| Propagation passes to convergence | 4 |
| Source syntax failures | 0 |

The seven mutually exclusive classification counts reconcile to 1,679:
1,421 production-consumed; 84 internal-storage-only; 112 unresolved dynamic;
32 no caller found; 14 tool/oneoff/migration-only; 15 test-only; and one
callback/reference-consumed. Mixed contexts and uncertainty remain in each row.

Generation with the application environment removed took **84.215 seconds**,
with **2,687.5 MiB** peak RSS. The subsequent explicit lint advisory took
**87.627 seconds**, with **2,727 MiB** peak RSS, and passed.
Both returned identical source and analysis digests:

```text
source   9a431af45ffbd683877d0e882b86e176392a14b5e54fc9800d54df5b0015894f
analysis 572e578b6d82c88732bd9f90bd721684e7fae6155930d2c726c8ce50086da8ae
```

The digest excludes timing, timestamp and working-tree metadata, not analysis
content. `cli-verification.txt` in that snapshot retains the actual paired
command output. Historical report, inventory and source-manifest checksums were
unchanged by the explicit advisory. Candidate findings did not fail that run.

The shared lint-runner change is additive and independent of the concurrent
site-route audit: one selectable rule plus an `explicitOnly` default-selection
filter. Preserve other rule registrations when merging. No route-audit output,
engine or task is required by this scanner.

### Review of all 32 no-caller candidates

[Candidate name probes](2026-12-05T16-41-55-113Z-6f67b75aa4/candidate-name-probes.json)
retain all untruncated matching lines from the exact source manifest, linked by
implementation ID. These are supplementary literal identifier searches,
including comments/types/mocks; they do not replace the symbol-aware engine.
Every candidate was checked against those results and its declaring factory.

| Candidate group | Count | Manual interpretation |
| --- | ---: | --- |
| Communication detail/consent helpers in `server/storage/comm.ts` | 26 | Most names occur only in their contract and implementation. `getPostalOptin` also names an unrelated test mock wired to `getPostalOptinByCanonicalAddress`. Email/postal `getOrCreatePublicToken` are not consumed by the SMS call with the same name in `server/modules/phone-numbers.ts:511`. Retain as candidates, not verified safe removals. |
| EBA, HFE and worker-status `getAll` | 3 | Reviewed all 235 repository occurrences of `getAll` and the three factory consumers. Other calls target different stores, registries, options adapters or URL search parameters; they do not establish callers for these three implementations. Denorm declarations and interface names do not invoke them. |
| BTU worker-import `getEmployerByName` | 1 | Only its contract and implementation occur by that exact identifier. Other worker-import methods, including internal `this` calls, remain independently consumed. |
| Unified options `getMetadata` / `getAllTypes` | 2 | `getAllTypes` has just its declaration/implementation. Reviewed all 72 `getMetadata` occurrences: registry extractors, snapshot adapters and test mocks are different owners. Unified options' active `getDefinition` / `getAllDefinitions` methods remain separate. |

No candidate was deleted, and no contract or application behavior was changed.
This review does not investigate consumers outside the checkout or prove callers
reachable from a production entry point. Unresolved dynamic cases stay separate,
even when a method-name search looks empty.

### Representative non-candidate cross-checks

- `sessions.getSessionData` has the actual session-store caller rather than merely
  the passive session logging declaration.
- `PolicyResolutionStorage` calls link back to employer/history/policy/variable
  implementations through the injected structural contract.
- `bulkMessages.getAll` records real component-route/cron consumers rather than
  borrowing an unrelated store's `getAll` calls.
- Trust provider methods behind a `StorageInternal` implementation retain their
  route and EDI/dashboard callers.
- BTU organizing query methods retain real report-route callers.
- The audited bulk wrapper and raw factory methods have distinct implementation
  IDs. Root `storage.pluginConfigs.bulkUpdate` maps to the wrapper override.
  The raw method retains its own uncertainty instead of borrowing that call.
- Subsidiary `get`/`upsert`/`buildConditions` use generic contract dispatch evidence;
  logging `methods` keys alone do not establish a caller.

### Retention verification

After committing the completed bundle, a fresh `git archive HEAD
docs/audits/storage` extraction was made under the ignored technical cache in
`scratch/.cache/`. All **20 tracked audit files** were byte-for-byte identical
to the working copies. Each of the **five final bundle payloads** also passed
the byte-length and SHA-256 checks in `bundle-manifest.json`.

The workspace verified was this task's isolated checkout on branch `main`.
This is proof that the committed files survive Git extraction here, not a
claim that task integration into another workspace has already happened.
The finished report, full JSON, source manifest and supplemental evidence are
ordinary tracked files, not Library-only metadata or ignored deliverables.
