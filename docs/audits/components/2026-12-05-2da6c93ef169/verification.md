# Worker compliance / BTU boundary verification

- The rerun reports **no** `worker.comms_compliance` → `sitespecific.btu.political`
  edge. The remaining compliance references are the pre-existing bargaining-unit
  and benefit availability guards; neither was changed into a hard dependency.
- The representative options query and population contribution now belong under
  the existing BTU political storage ownership path. Registration is unconditional
  before hook closure; the existing hook framework gates each invocation.
- Generic options retain `politicalEnabled: false` and `representatives: []`
  when that contribution is unavailable. Saved `representativeId` values remain
  readable and editable, but execution refuses an unhandled restriction with
  HTTP 409 before a report or contact-selection query runs.
- Existing permissions, definition storage, wire fields, client controls, benefit
  behavior, and bargaining-unit behavior were not changed.

## Focused checks

Six suites passed together (39 tests):

```sh
npx vitest run \
  tests/comm/worker-comms-compliance.test.ts \
  tests/comm/worker-comms-compliance-service.test.ts \
  tests/comm/worker-comms-compliance-routes.test.ts \
  tests/comm/worker-comms-compliance-ui.test.tsx \
  components/trust.benefits/tests/comm/worker-comms-benefits.test.ts \
  components/trust.benefits/tests/comm/worker-comms-benefits-ui.test.tsx
```

The help suite initially exposed stale setup and benefit-owned assertions in its
base-help test. After correcting the test only, its two tests passed:

```sh
npx vitest run tests/comm/worker-comms-help.test.ts
```

Added assertions cover representative choices and ordering, enabled-to-disabled
transitions without re-registration, no BTU option queries while disabled,
representative predicate parity for report counts/rows/contact selection, saved
definition preservation, and refusal before SQL when the owner is unavailable.

The audit manifest hashes and the absence of the targeted dependency edge were
checked programmatically. `git diff --check` passed. Runtime source did not change
after the audit; the final help-test repair happened after its source snapshot.

## Application and help

The application workflow restarted successfully. A browser snapshot of
`/workers/comms-compliance` rendered the sign-in screen, as expected without an
authenticated session. The signed-in report UI was not browser-verified; route,
service, query and UI tests provide the focused behavior checks.

No in-app help content was changed: the visible workflow is unchanged, and the
existing help already explains optional representative filters and refusal when
a selected filter becomes unavailable.
