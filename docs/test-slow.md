# Slow-test reporting from one run

Budgets remain advisory: **250 ms per case**, **2 seconds per module**.
Nothing here adds a completion gate, changes Vitest defaults or provisions test resources.
Choose the usual focused subject and its safe resource options before running.

```sh
# Execute once, print normal test failures plus the timing summary, retain evidence.
npm run test:slow -- --save-report generated-artifacts/test-cost/latest.json tests/<subject>

# Later: read that exact run, without starting Vitest or its fixtures again.
npm run test:slow -- --report generated-artifacts/test-cost/latest.json

# Existing unadorned Vitest JSON works too, but has fewer timing measurements.
npm test -- tests/<subject> --reporter=json --outputFile=generated-artifacts/plain.json
npm run test:slow -- --report generated-artifacts/plain.json

# Reuse the checked-in audit evidence without executing its sample again.
npm run test:slow -- --report docs/audits/test-cost/warm-vite-cache.json
```

Replace `<subject>` with a real subject/file. Keep reports outside Git (the
`generated-artifacts/` directory is already ignored). They contain test names,
paths and failure messages; inspect/redact them before sharing. Do not overwrite
reports you need for comparisons. Without `--save-report`, the command still
executes exactly once and removes its temporary report after printing.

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

See [the audit](audits/test-cost/REPORT.md) and its audit-only `profile.mjs`.
Avoiding a duplicate invocation saved **19.370 seconds in the measured warm
11-file sample**. There is no comparable current full-suite baseline and no
claim of a full-suite saving. This tooling change does not repair the audit's
existing failing fixtures or add permanent browser suites.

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
