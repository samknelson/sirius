# Debug / Dispatch optional SQL diagnostic

## Result

The eligible-worker SQL diagnostic now belongs to Dispatch:

- `server/modules/dispatch/eligible-workers-sql.ts` is registered by the existing
  Dispatch job-route registrar.
- `server/storage/dispatch/eligible-workers-sql.ts` compiles the normal Dispatch
  eligibility query.
- Debug startup imports neither file, nor the Dispatch query builder. It registers
  only its own Event Bus routes. No new registry or mandatory dependency was added.
- Dispatch declares its Debug reference optional. Debug's existing optional
  Dispatch reference remains. Neither declaration turns the other feature on.

The public URL remains `/api/dispatch-jobs/:id/eligible-workers-sql`. Middleware
order is still Dispatch, admin access, Debug. Filtering, pagination, sorting,
parameter order, missing-job response, error response and response fields are
unchanged. Both exported implementation bodies were compared byte-for-byte
against the pre-move source, in addition to compiling a parameterized SQL fixture.

## Verification

| Check | Result |
| --- | --- |
| `npm run check` | Passed server and browser typechecks after the implementation move. |
| `npx tsx scripts/dev/lint.ts component-imports storage-encapsulation` | Both checks passed. |
| `npx vitest run components/debug/tests` | 24 checks passed across both existing Debug suites. |
| `npx vitest run --config scratch/reviews/debug-dispatch/vitest.config.ts` | Eight explicitly invoked one-time checks passed. |
| Missing Dispatch implementation at the Debug boundary | Debug's complete owned startup import graph bundled with Dispatch imports forbidden; only startup, SAML capture and Event Bus modules were included. Core host contracts were external to this isolated check. |
| No Dispatch route registration | Starting/registering Debug alone left the SQL diagnostic unregistered (404). |
| Disabled Dispatch | Debug Event Bus catalog, recent events and clear still succeeded; the separately registered diagnostic refused before invoking its query builder. |
| Disabled Debug, non-admin or anonymous diagnostic caller | Refused before invoking the query builder. |
| Both enabled | Preserved exact SQL, bound parameters, applied conditions, trimming, default pagination and the 500-row cap in the fixture. |
| Application startup | Restarted successfully; `/api/boot-status` reached ready with schema drift passed. |
| Browser smoke check | Anonymous sign-in page rendered. Signed-in Debug pages were not visually verified. |

The isolated source check intentionally excludes core host implementation from
its graph: Dispatch is still core-registered, not yet an independently removable
component directory. This change removes Debug's ownership-level import into
Dispatch; it does not claim to extract all of Dispatch or make the current
monolithic host independently buildable after deleting arbitrary core files.
The existing component middleware refuses unavailable component IDs. Actual
stored component switches and private application records were not changed.

The one-time verification is retained under `scratch/reviews/debug-dispatch/`,
outside default test discovery. It uses no live records or credentials.
Existing Debug checks now exercise only Debug-owned behavior.

## Reading the structural audit

The new `debug` row has **no outgoing structural Dispatch edge**:
`optionalStructural` and `optionalObserved` are empty. The source evidence includes
both relocated files. The remaining inbound `debug` reference is the literal
`requireComponent("debug")` in the Dispatch-owned route, not an import into Debug.
It is intentionally retained as a runtime refusal, and declared optional on
Dispatch. The auditor conservatively calls Debug "Moved but still referenced in
core" because it counts that literal. No audit exception hides it.

The earlier new runs at `2026-12-05-f7e4f182575a` and
`2026-12-05-f7e4f182575a-2` are retained as intermediate evidence. The first
preceded staging the two relocated files (the generator scans Git-indexed
paths); the second includes them but precedes the reciprocal optional
declaration. This run is the complete source inventory. Existing snapshots,
including `2026-12-05-119834f06ce8`, are unchanged.

Four pre-existing unresolved imports remain in the repository-wide audit.
This work makes no claim to resolve unrelated ownership observations.

## Help

No built-in help update: there is no change to visible controls, labels, SQL
results or prerequisites. The existing Debug README now states that Dispatch
owns the route/compiler.
