# Test cost and regression-value audit

**Tooling update:** This document preserves the original audit findings.
The slow-report limitation described below has since been addressed; see
[single-run usage](../../development/test-slow.md) for retained reports and timing boundaries.
That tooling now also supports opt-in dependency rankings via `--imports N`.
The bounded Vitest 5.1.1 experiment and externalization/inclusive-time limits
are documented there; the historical sample below was not re-executed.

**Decision requested:** review the evidence before implementing selection or consolidation changes. **No tests, application code, runner defaults, or completion gates changed.**

## Executive findings

1. Disk, Git and the installed runner agree on **555 Vitest files: 329 core and 226 component**. BAO owns 91 and its S1 migration component owns 36. Dots in component IDs and nested subject directories are already discovered correctly.
2. There is **no comparable current full-suite baseline**. The saved local cache covers 117 existing files from different invocations. It cannot establish a total suite runtime or explain the historical eight-hour extraction.
3. A clean, isolated **11-file sample took 22.583 seconds cold-transform-cache and 19.370 seconds warm**, with one worker. Both runs had 9 passing files and 2 existing setup failures. Neither is a green benchmark of all 555 files.
4. **Import/collection and fixture lifecycle matter.** A configuration-navigation suite spent 2.543 seconds collecting versus 0.075 seconds running tests/hooks on the cold sample. Core balance-history spent about 0.780 seconds in tests/hooks but only 0.025 seconds in test bodies. Removing small assertions is unlikely to solve those costs.
5. The installed affected selector **does include untracked, staged and unstaged files**. Its important blind spots are runtime discovery, file reads, removed dependency edges and component contracts—not an assumed lack of new-file support.
6. The existing slow reporter launches tests again and **understates fixture cost**: its JSON file span runs from the first test start to the last test finish, excluding beforeAll/afterAll and collection. Extend that tool to read saved evidence instead of adding another runner or gate.
7. Preserve financial, authorization, transaction, credential/privacy and destructive-data protection. No suite has been proven wholly redundant. The concrete removal recommendations concern incidental assertions, not a deletion quota.

## Deliverables and confidence

All retained audit inputs and outputs are in this directory, tracked for transfer with the task merge. This is a maintained evidence snapshot, not an ignored personal scratch document. The benchmark executed in an isolated temporary source copy; no claim is made that an ignored file was copied into another workspace.

| File | Contents |
|---|---|
| `inventory.json` | One record for every discovered suite and browser entry/helper: owner, purpose/risk, imports, literal file dependencies, helper dependencies, resources/flags, tier, disposition, confidence and timing provenance |
| `inventory.csv` | Readable spreadsheet subset of that inventory |
| `inventory-summary.json` | Counts by owner, source revision and Git/disk reconciliation |
| `runner-discovery.json` | Actual `vitest list --filesOnly --json` output, paths normalized |
| `reviewed.json` | Targeted assertion-level reviews, including assertions lost and protection retained |
| `cached-timings.json` | Sanitized historical mixed-run cache snapshot, including stale paths |
| `cold-vite-cache.json`, `warm-vite-cache.json` | Per-file module diagnostics, case results and sanitized runner summaries |
| `collection-only.json` | Separate three-file import/collection probe with all cases deliberately filtered out |
| `fixture-probe.json` | Separate private PostgreSQL and blank Chromium startup/cleanup measurements |
| `benchmark-environment.json` | Source, environment, limits, sample, cold/warm definitions and exclusions |
| `standalone-checks.json` | 76 named operational/developer check candidates outside Vitest |
| `entry-points.json` | Actual package commands, workflow definitions and eight component lint declarations |
| `audit.py`, `profile.mjs`, `network-guard.cjs`, `fixture-probe.mjs` | Audit-only reproduction harness; not installed as product tooling |

**Interpretation:** every suite has an explicit recommendation, but the inventory's default `keep` is conservative static triage, **not 555 manual equivalence reviews**. Twenty files received targeted source review. `fast-candidate` means eligible for resource/admission review, not certified hermetic. Resource flags follow direct imports and local test helpers; arbitrary production import effects and mock execution are not statically proven. Registry matches are candidates, not measured shared contracts. `sourceReading` identifies 44 suites with filesystem-reading evidence; it is separate from runtime cost.

Disposition defaults distinguish `keep`, `rewrite`, `consolidate`, and conditional `retire-with-feature`. No whole-file `remove` recommendation is justified by the evidence. The JSON preserves titles/imports and source hashes so a reviewer can inspect every recommendation. Owners are code boundaries, not guessed individual maintainers. Component flags do not necessarily prevent a component's test from being discovered or imported.

## Execution inventory and actual entry points

- `npm test` runs the default full Vitest discovery. `npm run test:watch` starts watch mode. Neither is a completion gate.
- Normal development guidance already recommends a file/subject or `npm run test:affected -- <base>`; default base is `origin/main`.
- `npm run test:affected -- --dry-run` prints broad-impact reasons and the runner command, **not the actual selected file set or skip explanations**.
- `npm run test:slow -- <filters>` runs another invocation with JSON reporting, prints the top 30 tests/files above 250/2,000 ms, then deletes its report. It cannot currently reuse a just-completed run.
- `vitest.wizard-isolated.config.ts` adds the existing private-database setup file and one worker. That setup creates a private cluster and full schema **per fork**, including all schema tables/FKs. It is not enabled by `npm test` and is not a blanket certification that every suite is isolated.
- Six npm browser commands cover postal templates, mask mode, message defaults, configuration navigation, top navigation and worker-comms compliance. The inventory finds **19 standalone browser entry scripts and 7 browser helpers**. Those are not 26 extra Vitest files. Other browser checks require direct commands or specialized runtime setup.
- Real-browser coverage also lives inside Vitest: for example enrollment Next and letter-PDF suites. PDF checks can additionally require `pdfimages`, `pdftotext` and `pdftoppm`. A filename containing “browser” is not a reliable resource classifier.
- `standalone-checks.json` lists the additional 76 tracked scripts named `test-*`, `smoke-test-*` or `verify-*`, across core and component script directories. This is a reproducible candidate census, not permission to execute them. Some deliberately operate on application data, such as component schema smokes and legacy recovery tools. Other executable operational audits may not use those names.
- Component `developer-checks.json` files supply architecture-lint data/exemptions, not another automatic test runner.
- The three documented completion checks are **lint**, **typecheck**, and **migrations**. The lint registry currently has 19 rules; the older “fifteen” prose is stale. Typecheck resolves tests as part of its imported source set, but it does not execute them.
- The checked-in `.replit` **Project** workflow actually starts the app and the three checks in parallel; selecting **Start application** starts just the app. This differs from the blanket “starting the project runs the app only” sentence. Neither workflow adds Vitest.
- `scripts/dev/push-branch.sh` performs Git reconciliation/push work, not Vitest execution. Deployment-branch CI definitions and external task/merge execution history are unavailable in this main-workspace snapshot; no assumption is made about their gates.

Important opt-ins include `BALANCE_HISTORY_PG`, `NOTES_DELETE_PG`, `S1_CLEANUP_PG`, `RUN_WORKER_DIRECTORY_DB`, `RUN_WORKER_EXPORT_DB_SCALE`, `RUN_WORKER_SIRIUS_ID_POSTGRES`, `WMB_QUEUE_INDEX_PG`, `WMB_QUEUE_STORAGE_PG`, and `WORKER_DEPENDENT_HISTORY_PG`. See each row's direct/helper flag lists. Some names occur in synthetic environment fixtures and are not runner opt-ins. Enabling every flag indiscriminately would be unsafe.

## Measurement method and boundaries

The benchmark used Node 24.22.3, Vitest 5.1.1, Linux x86_64, 8 visible CPUs, **maxWorkers=1**, forks, default per-file isolation, UTC and unchanged 30-second test/hook defaults. The supplied sample was selected to cover cheap source checks, help contracts, component migration structure and private PostgreSQL work—not randomly sampled for statistical extrapolation.

Source came from `git archive HEAD` into a temporary directory. Only locked installed dependencies were shared; test source was not edited. An allowlist environment inherited PATH/HOME/LANG, not database URLs, vendor credentials or session secrets. Selected tests used their own new private clusters, not application data. A Node connection guard refused non-loopback TCP and non-temporary Unix sockets as defense in depth. **This guard is not a general network sandbox**; only reviewed self-contained samples ran. No operational CLI or app-data fixture was run.

“Cold” means a fresh source/transform-cache directory—not a cold OS page cache, dependency install or CPU. “Warm” reused the transform cache but started a fresh runner, forks and private DBs. Shared-host contention was not controlled. Limits are recorded in the environment manifest; these are single observations, not distributions.

Exactly two 11-file passes ran, **41.953 seconds total measured wall time**. There were zero automatic case retries/repeats and no failure-repair cycle. A separate warm collection-only probe took 4.647 seconds. It deliberately skipped all 97 cases in its three files, with zero case or beforeAll fixture execution. A private fixture-only lifecycle probe ran separately. **No full-suite run occurred**, and none was repeated to produce slow reporting.

The cold/warm sample collected 158 cases: 136 passed, 22 failed, none skipped. A second failing file could not collect cases. Remaining **544 files are unmeasured in the current sample**; only the mixed historical cache is available for some of them.

### Current sample, ranked by warm collection plus tests/hooks

Times are seconds. Collection includes module evaluation and can include transformation; it is not pure import CPU. “Cases” sums test-body durations. “Run” is Vitest's tests-and-hooks diagnostic. **Do not sum these columns into wall time**, or add fixture costs twice. A collection failure with zero diagnostics is unavailable work, not a free suite.

| Suite (abbreviated; exact paths in inventory) | Cold collect | Cold run | Warm collect | Warm run | Warm cases |
|---|---:|---:|---:|---:|---:|
| EDI coverage-spans PostgreSQL | 1.725 | 4.449 | 0.935 | 4.251 | 3.425 |
| Core help workflow coverage | 1.467 | 1.426 | 0.556 | 1.399 | 1.394 |
| Core help HTTP routes | 1.339 | 0.738 | 1.408 | 0.720 | 0.705 |
| BAO balance-history PostgreSQL | 0.664 | 0.730 | 0.810 | 0.777 | 0.021 |
| Core balance-history PostgreSQL | 0.643 | 0.780 | 0.687 | 0.779 | 0.024 |
| Configuration navigation/layout | 2.543 | 0.075 | 1.405 | 0.063 | 0.061 |
| BAO note help | 0.563 | 0.386 | 0.626 | 0.447 | 0.443 |
| Immutable identity help — failing | 0.574 | 0.013 | 0.596 | 0.014 | 0.012 |
| S1 timezone-pin structure | 0.019 | 0.037 | 0.018 | 0.040 | 0.038 |
| Payment attachment UI source checks | 0.025 | 0.006 | 0.011 | 0.006 | 0.004 |
| Immutable identity PostgreSQL | unavailable: import failed | — | unavailable: import failed | — | — |

Successful-module diagnostics total 9.561/7.053 seconds collection and 8.641/8.495 seconds tests/hooks, cold/warm respectively. These are module aggregates, not elapsed time. Failed collection time, runner startup, process coordination, transforms and shutdown prevent a complete additive attribution.

The separate collection-only probe confirmed nonzero work with no cases running: EDI 0.941 seconds, help coverage 0.662 seconds and navigation/layout 1.616 seconds collecting. Per-dependency `importDurations` was empty in that reporter output: dependency-level import rankings are **unavailable for this historical sample**, so none are invented. A later bounded investigation confirmed the installed runner defaults to zero retained entries; an explicitly positive experimental limit yields useful advisory measurements in new runs (see the tooling update above).

### Fixture lifecycle and cleanup

One independent local probe measured:

| Operation | Milliseconds |
|---|---:|
| PostgreSQL initdb | 559.8 |
| PostgreSQL start, Unix socket only | 111.7 |
| psql connect + tiny schema/table/query | 29.8 |
| PostgreSQL stop | 102.4 |
| Remove private cluster | 7.0 |
| Chromium launch, pipe transport | 1,449.8 |
| Blank local page creation/content | 68.8 |
| Chromium close | 103.3 |

This is **not** a full-schema wizard/browser fixture benchmark. It excludes Vite startup, application compilation, navigation, authentication and rendering product screens. Full BAO enrollment browser execution and configuration multiprocess execution were not certified safe in this audit environment and were not run. Configuration multiprocess requires cloning public table definitions and an explicitly disposable full-schema DB for the parent and children.

The balance-history suites' warm run-minus-case gaps are roughly 755 and 756 ms. Those gaps include hooks and framework overhead, not just DB startup, but agree with the independent lifecycle probe. A shared fixture may save part of one lifecycle; it must not trade away isolation.

Reporter hook start/end events are retained only as **parent IPC receipt intervals**. Synchronous child commands can cause event batching, so those intervals do not reliably measure hook execution. They are not used as fixture timings. The dedicated microprobe and module diagnostics avoid that attribution error.

### Existing failures, not repairs performed

- `tests/ledger/immutable-identity-help.test.ts`: 22 cases fail with **“Alter registration has not closed.”** The isolated file reads shared help without closing the alter registry. One source-only case passes. Fix the test fixture lifecycle, not production registry behavior.
- `tests/ledger/immutable-identity-postgres.test.ts`: import reaches `server/storage/configuration-revisions.ts` and the real DB module before its private fixture; collection refuses the clean environment with **“EXTERNAL_DATABASE_URL or DATABASE_URL must be set.”** Its private PG beforeAll never ran. Do not “fix” this by inheriting the application DB URL. Isolate the import or provision an explicitly private full target.

Failure repair time was **zero** in this audit: no edits/retries were made to make these suites green. Historical failure-repair effort is unavailable. A benchmark of a blocked suite cannot establish its successful execution cost.

### Historical evidence

The pre-benchmark cache's slowest entries include BAO enrollment browser 34.025 seconds, EDI coverage-spans PG 29.851, core balance-history PG 17.234, core immutable-identity PG 15.788, BAO balance-history PG 15.582, core help routes 11.966 and BAO note help 6.157. These are mixed historical module durations, not simultaneous measurements, and normally exclude collection.

The supplied historical BAO merge summary reports 119 seconds, 300 files and 56 failing files with substantial import overhead. The underlying log was not found in the available named local logs, so its provenance remains the task's supplied evidence, not a reverified raw capture. It establishes neither the whole suite's present runtime nor how an eight-hour extraction divided among code work, failures, repair, builds, merges, waiting and repeated checks. **There is no evidence to attribute that eight hours primarily to test execution.**

## Regression-value recommendations

The full file-level dispositions are in the inventory; targeted assertion maps are in `reviewed.json`. These recommendations are conditional on owner review. “Consolidate” does not mean delete first and find replacement coverage later.

| Candidate | Concrete recommendation | Assertions lost / necessary protection |
|---|---|---|
| `tests/ledger/payment-attachment-ui.test.tsx` | Remove incidental import spelling, blanket `private`/`worker-facing` text bans and preview labels; retain unresolved area wiring until equivalence exists | Loses syntax/copy pins, not proven runtime access protection. EA attachment suite retains cancel/no-upload, returned-ID upload, single payment across retries, pending-submit locks and non-staff refusal. Staff view/batch wiring and object-URL cleanup are **not** proven equivalent; retain or replace before deleting those assertions. |
| `tests/help/workflow-coverage.test.ts` | Remove the historical 40-family/38-source-complete/B0 accounting assertion; consolidate repeat sanitization/source checks | Loses a historical report snapshot. Keep dynamic contribution enable/disable/freshness, unique IDs, sanitization, actual positive/negative routes and critical warning distinctions. Exact prose pins are maintenance cost, not demonstrated runtime cost. |
| Help HTTP / immutable-identity help / BAO note help | Parameterize generic registry checks; retain HTTP authorization and local-content non-mutation separately | May lose duplicate sanitizer/source assertions and exact markup. Keep BAO's owned path cases and core fallback when disabled; keep immutable-identity warnings and narrow help scope. Current failing identity-help fixture needs repair before any coverage-equivalence claim. |
| Core + BAO `balance-history-postgres.test.ts` | Consolidate shared vectors/lifecycle, potentially one private cluster for two boundaries | Identical three decimal pairs and fixture startup are observed duplication. **Assertions are not duplicates:** core answers a boolean with entity/currency/error exclusions; BAO returns monthly `hadNonzeroBalance` and `balanceDelta`. Both contracts must remain. |
| `tests/configuration/navigation-layout-coverage.test.ts` | Replace incidental JSX parser/string assumptions with shared metadata where available | Exact JSX spelling can go only with an equivalent auth/layout contract. Keep navigation ownership, descendants and redirect classification. Removing it wholesale loses shared-registry coverage. |
| BAO migration registry | Generic disk-to-registration conformance instead of frozen names/version tails | Lose historical name/tail snapshots. Retain file/version identity completeness; count equality alone can hide one omitted and one duplicate registration. A shipped missing migration previously skipped forever, so this is not disposable ceremony. |
| S1 financial-link repair wiring | Fold method-name checks into the existing repair fixture **if** it can prove no EA updates | Candidate host suites are not yet proven equivalent. Keep no-permanent-ownership-mutation protection until that proof exists. |
| S1 timezone-pin structure and other active migration/recovery coverage | Retire with the shipped migration/sync/recovery feature, not because of age or site ownership | Runtime date conversion tests do not enumerate every writer entry point. The structure suite enforces gating on new loaders, no user-zone imports and no host-zone parsing. Its measured cost is tiny. |
| EDI coverage-spans PG | Keep; separate synthetic planner/backfill workload from fast readiness logic if useful | Preserve failed/stale readiness refusal, generation fencing, atomic replacement/rollback, role/config ambiguity and historical source identity. Index/backfill assertions remain in a resource tier. |
| Immutable-identity PG, identity audit, multiprocess configuration, enrollment browser | Keep high-value boundary protections; make resource requirements explicit | Authorization order, SQL bypass resistance, transaction atomicity, provenance refusal, cross-process cache consistency, signatures and pricing are not redundant with typecheck or source-string tests. |

**Observed duplication:** shared decimal vectors/cluster setup, generic help sanitizer/source checks, historical report counts alongside live contract assertions. **Suspected only:** browser helper/lifecycle duplication, equivalence of financial-repair wiring to its behavioral hosts, and other unreviewed same-named component suites.

Five suites delegate assertions entirely to shared fixture functions, including core/BAO current-election checks, owned dependent-age checks and core/BAO provider-EDI conformance. Their small wrapper size is **evidence of existing reuse**, not absent coverage or a reason to remove the owned invocation. Core and BAO EDI conformance feed different registered providers/layouts into the same contract.

## Proposed selective-development workflow

Improve `test-affected.ts` and `test-slow.ts`; do not introduce a parallel test registry/runner. **Selection scope and resource tier are separate dimensions.** A component can have fast contracts and costly DB/browser cases; a core test can consume optional components.

### Installed changed-file semantics, verified from Vitest 5.1.1

The installed `GitVCSProvider` uses:

1. `git diff --name-only -z <base>...HEAD`;
2. `git diff --cached --name-only -z`;
3. `git ls-files -z --other --modified --exclude-standard`.

The changed set therefore includes new, staged and modified files. Committed/staged deletions appear in diff output; that does **not** restore deleted import edges. Its resolver walks transitive local dependency graphs, treats setup/config/environment dependencies specially, understands mocks and directly selects changed test modules. Nonliteral runtime paths, filesystem reads and directory enumeration are not made complete by this static graph. Git changed mode also does not automatically append every previously failing cached file; the installed failed-spec fallback is specific to the mtime provider.

The wrapper independently enumerates committed, unstaged, staged and untracked paths for broad-impact fallback. Its listed broad patterns cover package/config files, shared schemas, plugin core, app-init, database/transaction context and tests/setup/helpers. They do **not** enumerate every runtime registry, all component declarations, owned schema/fixture paths or the isolated config. Some configuration imports are broadened automatically by Vitest, but undeclared dynamic relationships are not. Invalid base refs already fail explicitly; retain that behavior. Prefer NUL-safe path handling when expanding the wrapper.

### Selection matrix

| Change | Normal selected scope | Resource expansion / full escape |
|---|---|---|
| Component-internal settled calculation | Changed/related owned suites, plus directly shared contracts | Owned resource cases only for affected behavior; not every component test |
| Component public API, schema or alter-hook implementation | Owned tests + consuming contracts + reverse-transitive declared dependents | Related PG/migration/authorization contracts; broaden on unknown relationships |
| Component add/remove/rename, `component.json`, dependency declaration | Discover before selection; compare base **and** worktree owners/dependency graph; include retained consumers | Run installed-source/registry/removal contracts; unresolved removed edges force broader/full selection |
| Core service or shared framework | Related core files and every implementing/consuming component conformance suite | Shared financial/auth/transaction/resource contracts as relevant; ambiguous fan-out broadens |
| Plugin/alter/help/catalog/route registration or dynamic directory read | Explicit existing contract families for that registry, including optional-component contributions | Don't rely only on static imports; new/removed members must participate |
| Source/prose file read by tests, help paths, docs consumed at runtime by tests | Include its readers and their contract family even with no import edge | Pure wording should not trigger unrelated PG/browser work unless actual behavior/scoping changed |
| Shared test fixture/setup, browser registry/harness | All importing tests transitively, across core/component boundaries | Preserve required DOM/PG/browser/multiprocess lane; no silent opt-in skip |
| New or untracked suite | Select it directly and discover its new owner/dependencies | If requirements cannot be provisioned, report unavailable—not passing |
| Deleted/renamed source/suite | Use old-path tombstone + base graph and retained consumers; consider renames as delete+add | Full/broad fallback if base or ownership cannot be resolved; never silently return no tests |
| Shared schema, DB/transaction infrastructure, runner/packages/lockfile, broad generated registry machinery | Existing full fallback; include dependent component contracts | One final isolated full run when safe; resource lanes separately declared and available |
| Known failing file outside the changed graph | Show failure in the plan and explicitly include or justify exclusion | Never hide an existing failure as a selective green baseline |
| Docs-only audit not read by tests | No behavior suites required | Still run the existing configured completion checks |

Use `dependsOnComponents` to compute reverse-transitive component reachability, not dotted-name ancestry. Consult both base and current declarations for removals. Static imports supplement declared contracts; neither declarations nor import tracing alone proves dynamic coverage. Generated optional-component discovery must happen before planning and execution. Shared source-reading fixtures need explicit reader mappings or a conservative family/full fallback—start with the known high-risk readers, not a giant handwritten mirror of all tests.

Every proposed execution plan should explain **why selected**, **why skipped**, resource prerequisites, opt-ins that are off, prior failures and unknown dependencies. A skipped resource file is not successful verification. Missing base/source history, unresolved dynamic ownership or unsafe fixtures should broaden the plan or stop with a clear unavailable result, never silently guess.

Provide an explicit **full-suite escape hatch** through the existing `npm test`/runner, not an implicit no-tests success. Run one full pass only for broad changes at final integration, after certifying disposable resources and vendor guards. Scheduled or pre-release full verification remains useful for dependency/runner upgrades, registry/discovery changes, component packaging/additions/removals and cross-cutting financial/auth/transaction changes; do not turn every small edit into a full run. Resource-only runs are additional dimensions and should not masquerade as complete suite verification.

## Prioritized implementation after review

| Priority | Work | Measured benefit / uncertainty | Risk | Effort |
|---|---|---|---|---|
| 1 | Extend existing affected dry-run to show selected files/reasons; conservatively include known filesystem readers and component add/remove contracts | Prevents false selective greens and makes scope reviewable. 555-file universe is known; runtime savings depend on real changes and cannot be estimated from this sample | Medium: false negatives are worse than extra tests | Small first patch for named readers, then staged dependency expansion |
| 1 | Make the two existing identity fixtures hermetic without supplying app credentials | Removes 22 setup failures and one collection blocker in this clean sample; no claim about successful-suite runtime yet | Low/medium; preserve financial assertions | Small/medium |
| 2 | Let `test-slow` consume a retained report from the just-completed run and distinguish collection/run/fixture costs | Avoids one duplicate invocation: **19.370 seconds for this warm sample**, not an estimated full-suite saving. Current JSON alone cannot recover collection/beforeAll/afterAll | Low; preserve original failure exit status and report skipped/incomplete files | Small/medium |
| 3 | Reuse one private fixture lifecycle for the two related balance-history boundaries while retaining all assertions | At most roughly **0.75 seconds run/hook overhead** plus some repeated import work per sample execution; actual saved time must be remeasured. Not a reason to globally disable isolation | Medium: state leakage/ownership matters | Medium |
| 3 | Separate EDI planner/backfill cases from cheap readiness checks in the existing resource scheme | Two synthetic workload cases account for about **3 seconds** of case time here; resource lane still runs them when affected. No permanent coverage loss | Medium | Medium |
| 4 | Remove historical audit-count assertions and consolidate incidental prose/source pins | Maintenance benefit clearer than runtime benefit. Payment source suite has only **4 ms warm case time**; deleting it is not a material speed strategy | Low for historical counts; higher for access/cleanup wiring | Small, assertion-by-assertion |

**Smallest useful next change:** improve the existing affected dry-run for known filesystem readers and component discovery/removal contracts, with explicit resource/unavailable reasons. Review that plan before widening automation. Separately, allow slow reporting from saved execution evidence. No deletion or new default gate is required for either.

### Test admission and repeated-run policy

Keep the existing admission policy: settled behavior, concrete silent failure, not already caught by types/lint/an existing contract, cheap execution and a fitting subject suite. Do not create a permanent test or browser suite as the default output of every task. Site-specific presentation or copy checks normally fail admission. Existing costly settled financial/security/destructive-data protections require review and resource isolation—not deletion just because they do not meet the ideal cheap-test rule.

Before adding a case, name the assertion, the existing protection it does not duplicate and why its long-term cost is justified. Prefer adding a row to a shared contract over another family-member suite. Keep active migration/recovery safeguards with their removable owner. Retire true cutover-only verification only after confirming the tool/feature no longer ships.

During development run the file/subject/affected set. Retain its result once; generate slow summaries from that evidence. A changed measured input invalidates that measurement, not unrelated completed checks. Do not rerun a full suite merely for a different report format or to reconfirm an unchanged result. No application restart or help-content update is necessary for this documentation-only audit.

## Reproduction and evidence checks

From the repository root:

```sh
# Inventory only: reads source/cache, does not execute tests.
python3 docs/audits/test-cost/audit.py inventory

# Explicit opt-in: bounded sample twice plus collection/fixture probes.
# Requires installed locked deps, Node 24, initdb/pg_ctl/psql and Chromium.
# Never change SAMPLE to all files without a separate isolation review.
python3 docs/audits/test-cost/audit.py benchmark

# Normalize paths/IPC labels, rebuild inventory and assert runner reconciliation.
# Does not rerun tests.
python3 docs/audits/test-cost/audit.py finish
```

Benchmark outputs are deliberately overwritten by an explicit new benchmark; preserve this snapshot if comparisons are needed. The historical cache snapshot is reused until deliberately replaced. The temporary source directory recorded in the environment manifest is diagnostic only, not durable storage. Retained sanitized JSON and this report are the deliverables.

For validation, check all JSON parses, unique inventory paths, exact equality of runner/disk/Git suite sets, all 555 required classification records, sample evidence/counts and reviewed assertions. The configured completion checks remain unchanged. Runtime evidence is explicitly partial and includes the failures above; the report does not assert the application or entire test suite was reverified.
