# Steward / BTU integration separation

## Ownership

- Generic steward startup no longer loads BTU wizard or charge implementations.
- The BTU building-representative wizard, its existing browser steps, the
  unregistered legacy route implementation, and the BTU attendance charge plugin
  now sit alongside the existing core-owned BTU implementations. This is not a
  relocation of the full BTU component.
- The wizard retains its ID, saved data, steps, admin policy, BTU prerequisite,
  and additional steward prerequisite. The attendance plugin retains its ID,
  settings, event handling, and both component gates.
- The existing typed alter mechanism supplies neutral steward contact evidence.
  BTU organizing consumes that evidence; generic stewards never import BTU.
  The read stays inside the report's existing read-only transaction. Missing
  participation returns no rows, but query failures still propagate.
- The neutral declaration is imported on the host startup path before alter
  registration closes, including when the optional steward source is absent.

## Verification

- `npm run check`: passed for server and browser.
- Architecture lint: all 20 checks passed across the initial full run and the
  corrected component-imports rerun after removing the temporary probe.
- `npx tsx scripts/check-migrations.ts --base=origin/main`: passed. This
  change adds no schema migration.
- A temporary Vitest probe loaded the actual steward startup and called its
  `register` contribution with BTU disabled. A throwing mock on BTU worker-import
  loading confirmed that generic startup did not evaluate the BTU identity
  matcher. Steward contact rows and participant facts remained available.
- The probe also exercised BTU organizing's contact read with both components
  enabled, confirmed read failures propagate, then disabled stewards and
  confirmed neither contact nor classification storage was queried. All three
  cases passed. The probe was removed after verification, consistent with the
  project's policy against permanent one-time wiring tests.
- The existing additional-component plugin gating test passed.
- The application workflow restarted successfully; the unauthenticated sign-in
  page rendered. Signed-in steward and wizard UI were not browser-verified.
  The local screenshot transport reported its usual secure-HMR connection
  failure against localhost; the page itself rendered.
- The proxied `/api/boot-status` endpoint returned `ready`, no blocker, and a
  passed drift check.
- The [final retained audit](2026-12-05-2da6c93ef169-2/REPORT.md) scanned
  all staged source, including relocated files and the neutral hook. Its
  `worker.steward` row no longer lists BTU, Event, or Ledger as undeclared
  dependencies; the only remaining observed dependency is bargaining units.
  `rg 'BTU|btu|organizing' components/worker.steward` returned no matches.
  The earlier snapshot in this work predates staging the new locations;
  use the final snapshot for the complete relocation evidence.

## In-app help

No behavior, control, permission, result meaning, or prerequisite was changed.
The existing steward guidance and `system:btu-building-rep-import` guidance at
`/sitespecific/btu/building-rep-import` remain applicable. No help or local
database guidance was modified.

## Scope boundaries

The unused legacy route implementation remains unregistered, as before; moving
its ownership does not expose new endpoints. Other dependencies reported for
stewards (such as bargaining units) are separate from this BTU import cleanup.
