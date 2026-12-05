# Slow-test reporting from one run

**Audience:** contributors auditing test cost. **Update when:** timing boundaries,
CLI/report formats, runner versions or import-ranking support changes. Maintained
tool instructions; linked benchmark results remain historical.

Budgets remain advisory: **250 ms per case**, **2 seconds per module**.
Nothing here adds a completion gate, changes Vitest defaults or provisions test resources.
Choose the usual focused subject and its safe resource options before running.

```sh
# Keep working evidence under the one Git-retained working directory.
report_dir="scratch/test-cost/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$report_dir"

# Execute once, print normal test failures plus the timing summary, retain evidence.
npm run test:slow -- --save-report "$report_dir/latest.json" tests/<subject>

# Explicitly request the top 50 observed imports PER MODULE in a focused run.
npm run test:slow -- --imports 50 --save-report "$report_dir/imports.json" tests/<subject> --maxWorkers=1

# Later: read that exact run, without starting Vitest or its fixtures again.
npm run test:slow -- --report "$report_dir/imports.json"

# Existing unadorned Vitest JSON works too, but has fewer timing measurements.
npm test -- tests/<subject> --reporter=json --outputFile="$report_dir/plain.json"
npm run test:slow -- --report "$report_dir/plain.json"

# Reuse the checked-in audit evidence without executing its sample again.
npm run test:slow -- --report docs/audits/test-cost/warm-vite-cache.json
```

Replace `<subject>` with a real subject/file. Working reports belong in scratch
and are tracked by default. They contain test names, paths and failure messages;
inspect/redact them before committing or sharing. Do not overwrite reports you
need for comparisons. Without `--save-report`, the command executes exactly once
and retains `scratch/test-cost/latest.json`; choose a unique explicit path for
comparisons. Only its intermediate files under `scratch/.cache/` are removed.

The wrapper accepts Vitest filters and finite-run options such as `--maxWorkers=1`,
`--config` and `--testNamePattern`; it owns `--reporter` and `--outputFile` and
does not support watch/UI mode. `--report` takes only a saved path. It never
falls back to a new run if the file is missing, malformed or unsupported.

## What the numbers mean

- **Elapsed wall time** is measured outside the launched runner, including
  startup and shutdown. It is unavailable in plain Vitest JSON or reports
  collected directly by the optional reporter, unless an external measurement
  was saved. Audit snapshots retain their external measurement.
- **Collection** is the available module diagnostic, including module
  evaluation and potentially transformation, not pure import CPU.
- **Tests/hooks** is the worker module diagnostic, including suite hooks and
  framework overhead. **Case durations** are reported separately. Do not add
  cases to tests/hooks: they overlap.
- Module totals are **aggregates, not wall time**. Parallel modules overlap;
  missing phases and runner/process overhead prevent complete attribution.
- **Fixture-only duration is unavailable.** Subtracting cases from tests/hooks
  is not a precise fixture stopwatch. Parent-received hook start/end events
  measure IPC delivery intervals and may be batched after synchronous fixture
  commands; they are deliberately not used for fixture timings.
- Plain JSON's first-test-start to last-test-end span excludes collection and
  beforeAll/afterAll. It is not used as a file duration. Missing diagnostics,
  including zero diagnostics on an import failure with no collected cases,
  are labelled unavailable, never zero fixture cost.

The summary shows available phase coverage, outcomes, slow cases and the top
30 modules. Failures and skipped/blocked/incomplete cases remain visible even
outside that timing ranking. The retained report preserves the original JSON,
diagnostics, unhandled errors and (when launched by the wrapper) execution status.

Launch mode returns the runner's exit code, or a nonzero signal-derived status.
A report error after an otherwise successful run returns 2; a failing runner
keeps its original failure status. Evidence-only mode returns 0 on a valid
summary, regardless of the saved test outcome, and prints that outcome/status.
Unreadable or invalid saved evidence returns 2 without running anything.

## Evidence and scope

See [the audit](../audits/test-cost/REPORT.md) and its audit-only `profile.mjs`.
Avoiding a duplicate invocation saved **19.370 seconds in the measured warm
11-file sample**. There is no comparable current full-suite baseline and no
claim of a full-suite saving. This tooling change does not repair the audit's
existing failing fixtures or add permanent browser suites.

## Optional dependency import attribution

`--imports N` (also `--imports=N`) accepts **1–1000** entries per test module.
It enables the installed Vitest's experimental `importDurations.limit=N`, with
`print=false` and **`failOnDanger=false`**. The wrapper owns those options and
rejects raw import-duration flags, so this feature cannot add an import
danger-threshold gate. With no `--imports`, runner settings stay unchanged:
the installed default is limit **0**, not a failed attempt to measure imports.
`--report` rejects run/measurement options; it only reads saved evidence.

The reporter retains the raw available diagnostic entries (`selfTime`,
`totalTime`, `external`, `importer`) and resolved per-project measurement
settings, isolation, pool and module-runner mode. This is an additive extension
to slow-profile version 1; old reports remain readable without claiming they
contain new measurements. A positive limit adds sorting/serialization/reporting
work, so use it for a focused investigation, not a default check or benchmark
comparison against an uninstrumented run. No universal overhead estimate is
claimed. Vitest's evaluator already keeps execution information for other
diagnostics; this switch controls the bounded snapshot retained for reporting.

### Interpretation and coverage

- **Inclusive** (`totalTime`) is elapsed import/evaluation time including nested
  imports. **Self** excludes tracked nested imports. Both can contain async
  waits, resolution/loader overhead and other non-CPU work. The sequential
  chain experiment below establishes useful advisory attribution, not a CPU
  profiler or a guarantee for every concurrent module graph. Overlapping async
  evaluation can blur the evaluator's stack-based self attribution.
- The non-externalized graph gets module-level detail. The runtime also exposes
  **externalized/opaque** entry imports: their self and inclusive times are
  equal, and their internally loaded dependencies are not individually traced.
  A large external self value therefore does not isolate that file's own code.
- The snapshot is taken after test-module import, before running tests (also
  attempted when collection throws). It may contain setup/harness imports,
  the test entry itself and builtins. It is not all of collection, transform,
  suite-callback or test-body work. Native module-runner mode, caching and
  externalization can yield empty or limited evidence even with a positive cap.
- The runner retains only the **top N by inclusive time per module**, not top N
  by self time. Reaching N means **possibly truncated**; the original number of
  observed entries is not provided. Being below the cap does not prove a
  complete dependency graph. The summary separately caps display at 30 module
  contexts and 10 entries each; the saved report retains everything provided.
- Each ranking names its test-module context and first recorded importer, not
  every edge. A shared dependency normally appears once in that snapshot;
  repeated cached imports are not new charges. Isolation-off runs can carry
  worker cache/history across files; settings and a warning make that limitation
  visible. Do not infer independent per-file charges from those snapshots.
- **Do not sum import rows**, nested inclusive times, shared-module observations
  or self values into collection totals, CPU or wall time. No such totals or
  failure thresholds are calculated. Compare entries in context.
- Failed collection can retain useful but partial import evidence while its
  phase totals remain unavailable. Interrupted evaluation can leave zero
  placeholders. Missing settings, disabled retention, enabled-but-empty
  snapshots and old/plain reports are labelled explicitly, not free imports.
  Saved failure outcomes and execution status remain visible; a successful
  evidence read still returns 0.

### Bounded mechanism experiment

Verified with installed **Vitest 5.1.1**, one fork, default per-file isolation,
and a disposable configuration containing only synthetic local modules.
The child process inherited only PATH/HOME, not application database or vendor
credentials. No app fixtures or full suite ran.

Exact runner controls were
`--experimental.importDurations.limit=20`,
`--experimental.importDurations.print=false` and
`--experimental.importDurations.failOnDanger=false`.
The sequential test entry imported a parent (30 ms async wait), which imported
a shared leaf (70 ms async wait); the test entry also imported the leaf directly.
Observed leaf inclusive/self was **70.7/70.7 ms**, parent **103.9/33.2 ms**.
The leaf appeared once, attributed to its first importer (the parent).
An externalized CommonJS entry with a 40 ms child wait and 20 ms own wait
reported **61.7/61.7 ms**, with no separate child row. This demonstrates both
useful non-externalized detail and the opaque external boundary.

Source inspection confirmed: configuration defaults to zero retention;
`getImportDurations()` sorts execution records by inclusive time then slices
to the limit; collection captures that result on success and failure;
`onTestRunEnd` exposes the retained snapshot via `TestModule.diagnostic()`.
The evaluator uses elapsed timers with nested-time subtraction, not CPU samples.
The audit's old empty rankings did not enable this positive limit.

Disposable wrapper checks verified:

- A focused passing launch retained full settings and entries, returned 0,
  and showed opaque external imports honestly.
- A three-file run with limit 2 retained cap warnings, a passing case, an
  intentional failing case and a failed collection; its launch returned 1.
- Re-reading both reports produced identical summaries and left a fixture
  execution marker unchanged. The failed report read returned 0.
- A default launch retained limit 0 and empty timings. Synthetic enabled-empty,
  absent-diagnostic, plain JSON and the original warm audit reports all read
  without executing tests.
- Zero, fractional, excessive or repeated limits, report/run conflicts, raw
  danger-gate flags and missing reports were refused before execution.
- A no-matching-files launch returned 1 and retained the requested run settings
  despite having no module evidence; its saved summary returned 0. Synthetic
  retained evidence verified both display caps and advisory over-budget output.
- Existing scripts and targeted slow-tool TypeScript checks passed. This
  bounded tooling change adds no permanent suite, app UI/help or browser work.

## Implementation verification

Checked using a disposable four-file Vitest configuration, not the application
suite or browser/database fixtures:

- One launch retained the passing, intentionally failing, skipped, todo,
  beforeAll-blocked and import-failed outcomes and returned exit status 1.
- Re-reading that report returned 0, produced the identical timing summary,
  and left a fixture execution marker unchanged: no second test run occurred.
- Module tests/hooks included deliberate beforeAll/afterAll delays, while case
  totals did not. Failed-import phase measurements were unavailable.
- A successful focused launch returned 0; no matching files returned 1.
- Plain JSON lacked collection/hooks/wall measurements as expected. The retained
  warm audit summarized 158 cases (136 passed, 22 failed), 10/11 measured modules
  and 19,370.2 ms external wall time without rerunning the sample.
- Saved over-budget evidence remained advisory (exit 0); malformed, unsupported,
  missing or conflicting report arguments returned 2 without executing tests.
- Both the existing scripts typecheck and a targeted typecheck covering these
  new tool files passed. No permanent test suite or completion gate was added.
