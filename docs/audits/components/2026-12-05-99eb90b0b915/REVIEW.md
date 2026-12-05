# Combined post-cleanup dependency review

Date: 2026-12-05. Source: `99eb90b0b9155cf15b043f5eb8deba3804a0a029`
on **main**, with a clean working tree at scan time. Both prerequisite BTU
cleanups and the approved declarations/EDLS ownership correction are integrated.
This is a source review, not a runtime removal or saved-settings audit.

## Full report

- [Alphabetical table: all 69 components](REPORT.md)
- [Self-contained HTML table](REPORT.html)
- [Machine-readable rows](report.json)
- [All reference locations and source hashes](evidence.json)
- [Payload hashes](manifest.json)

The generator is unchanged. Rerun `npx tsx scripts/tools/audit-components.ts`
to create another snapshot without overwriting this one. This companion
interprets this particular snapshot; the generated table deliberately retains
both real coupling and cautious review candidates.

## What changed

Comparison: the retained pre-cleanup
[a8353def60c2 report](../2026-12-05-a8353def60c2/REPORT.md).
Counts below exclude the same two owner-ignored migration components on
**both** sides, rather than counting their exclusion as a dependency fix.

| Measure | Before | Combined result |
| --- | ---: | ---: |
| Registered components | 69 | 69 |
| Fully moved out of core | 42 | 42 |
| Moved but still referenced in core | 9 | 9 |
| Not moved | 18 | 18 |
| Components with undeclared observations | 28 | 21 |
| Undeclared component pairs | 58 | 36 |
| Pairs supported by more than ID literals | 33 | 19 |

The remaining 17 pairs have only exact component-ID observations. Neither
the 36 total nor the stronger 19 should be read as a count of confirmed bugs.
Relocation classifications did not change: these were dependency/ownership
cleanups, not extraction of another core component.

Verified owner-approved declarations:

| Consumer | Approved prerequisites present |
| --- | --- |
| `edls` | `event`, `worker.tos` |
| `sitespecific.bao` | `contract`, `dispatch`, `event` |
| `sitespecific.btu` | `bargainingunits`, `cardcheck` |
| `sitespecific.gbhet.legal` | `dispatch` |
| `sitespecific.gbhet.shifts` | `bargainingunits`, `dispatch` |
| `sitespecific.t631.client` | `dispatch`, `dispatch.job_group`, `facility` |
| `sitespecific.t631.interviews` | `dispatch.facility` |
| `trust.benefits` | `trust.elections`, `worker.relations` |
| `trust.benefits.scan` | `worker.relations` |
| `trust.elections` | `worker.relations` |
| `worker.ratings` | `dispatch` |
| `worker.steward` | `bargainingunits` |

Existing additional declarations are retained; the full table contains them.
`worker.tos` has **no** EDLS dependency or EDLS source references. The scheduling
page, API, menu and route registration live in EDLS. The combined seed tool
also remains EDLS-owned.

The earlier `worker.steward -> sitespecific.btu` and
`worker.comms_compliance -> sitespecific.btu.political` observations are gone.
Steward's former Event/Ledger observations are also gone after moving
BTU-specific behavior to its owner.

## Answers to the four dependency questions

### 1. Generic components depending on site-specific components

**No declared generic-to-site-specific prerequisite and no stronger-than-ID
generic-component reference was detected in the attributed runtime/tool graph.**
One review candidate remains:

`trust.benefits.scan -> sitespecific.gbhet.legal` is a tool-only ID check at
`components/trust.benefits.scan/scripts/legacy-oneoffs/test-gbhet-hours-impact-horizon.ts:47`.
It is a historical manual fixture that checks Legal availability and stubs
plugin configurations. It does not import Legal implementation, and it is not
Scan's production execution path. Do not make Scan require Legal for it.

This conclusion is deliberately narrower than "all generic core is independent."
The generator leaves unowned core unattributed. For example, generic worker
search still contains component-gated BTU/political SQL at
`server/storage/workers.ts:406,479,506`. The existing proposal to keep worker
directory searches independent of BTU covers that separate core boundary.
It must not be hidden by the cleaner per-component rows.

### 2. Site-specific dependencies other than ancestors

**None detected among the reviewed attributed runtime/tool component pairs.**
The observed declared site-to-site links are:

- `sitespecific.gbhet.legal -> sitespecific.gbhet`
- `sitespecific.gbhet.pension -> sitespecific.gbhet`
- `sitespecific.gbhet.shifts -> sitespecific.gbhet`

These are permitted child-to-parent links. No BAO-to-GBHET, GBHET-to-BAO,
Freeman-to-T631 or similar cross-site link was observed.

As instructed, outgoing review of `sitespecific.bao.s1migration` and
`sitespecific.freeman.edls_migrate` is permanently ignored. Their rows,
declarations and raw observations remain; neither component is exempt from
normal discovery, dependency validation or lint.

### 3. Remaining undeclared references

The full table lists every pair. These groups explain the stronger observations
and distinguish likely action from guards and ownership approximations:

| Consumer → provider | Source evidence | Assessment |
| --- | --- | --- |
| `bargainingunits -> ledger` | `server/modules/bargaining-units.ts:172` | **Review first:** the account-rate write validates an account through Ledger with no Ledger component guard on the route. Decide feature-level availability versus a real whole-component prerequisite; do not silently add the latter. |
| `trust.providers -> ledger` | `components/trust.providers/server/modules/trust/providers.ts:104` | **Review first:** linking a non-null account reads Ledger under a Providers-only component guard. Name-resolution registration adds further structural references. Protect the optional account-linking boundary without making all Providers require Ledger by assumption. |
| `dispatch.fore -> bulk`; `sitespecific.t631.interviews -> bulk` | Their token modules import `WORKER_EXTRA_FIELDS` from `server/storage/bulk/tokens.ts` | **Ownership problem, not evidence that either feature needs messaging.** A generic list of worker extra-field names lives in a Bulk-named module which also imports Card Check tables. The running Bulk extraction already covers generic token independence; avoid duplicate refactor work. |
| `bargainingunits -> cardcheck`; `bulk -> cardcheck`; `trust.benefits -> cardcheck` | `server/storage/bargaining-units.ts:4`; `server/storage/bulk/tokens.ts:2`; Benefits' Card Check eligibility plugin | Real schema/storage references, but feature-specific rather than automatic whole-component prerequisites. The accepted Card Check extraction covers independent consumers and fail-closed optional eligibility. |
| `dispatch -> dispatch.facility`, `dispatch.job_group`, `facility` | `server/modules/dispatch/jobs.ts:35,141`; eligibility registry and storage; job-group routes | Mixed host/child participation and coarse core ownership. Job-group routes are assigned to Dispatch by a broad path prefix. Review before extraction; blindly declaring Facility as a prerequisite of Dispatch would create a cycle. |
| `dispatch -> employer.company` | `server/plugins/dispatch/eligibility/registry.ts:7` | Type-only interface reference, not proof of a mandatory company feature. |
| `ledger -> ledger.payment.batch` | Account-batch page, batch routes, Ledger storage | Mixed ownership inside the still-core Ledger tree; some Batch-owned code is attributed to Ledger by the broad prefix. Not an established whole-Ledger prerequisite. |
| `event -> ledger`; `trust.benefits -> ledger` | Charge-plugin executor/observer imports | Shared charging infrastructure currently sits under a Ledger path. Requires a framework/feature ownership assessment; an import alone does not establish a whole-component prerequisite. No disabled-Ledger runtime test was performed here. |
| `debug -> dispatch` | Debug eligible-workers storage imports Dispatch | Existing documented optional diagnostic integration: the route requires Dispatch. Not a missing hard dependency by itself. |
| `sitespecific.freeman -> dispatch.job_group`, `facility` | `components/sitespecific.freeman/server/storage/edls/passport-export.ts:18` | Existing documented EDLS-backed integration. Freeman already requires EDLS, which requires both providers; the job-group read has its own enabled check. Direct-list observations remain, not new availability gaps. |
| `worker.skills -> dispatch` | Dispatch UI types and eligibility registry imports | Functional integration/type coupling; decide whether the Dispatch integration should stay optional or Skills genuinely requires Dispatch. No new declaration was authorized in this audit. |
| `sitespecific.btu -> worker.steward` | `server/modules/sitespecific/btu/building-rep-import.ts:171,271,288` | The newly visible row comes from a **legacy route registrar with no caller found**. The active BTU building-rep wizard separately declares `requiredComponents: ["worker.steward"]`. Do not turn this structural observation into a mandatory whole-BTU prerequisite. |

Examples among the ID-only observations are ordinary optional integration:
Card Check's bargaining-unit fetch checks `hasComponent("bargainingunits")`,
and Elections' first-time enrollment endpoint explicitly requires Benefits.
T631 menu component IDs and diagnostic-tool IDs are also retained as review
candidates rather than hidden or automatically declared.

### 4. Circular dependencies

**The declared graph has no cycle.** Normal component discovery enforces this.
Adding the observed references to declarations produces three reciprocal pairs:

| Pair | Why it is not a demonstrated hard cycle |
| --- | --- |
| `bargainingunits <-> cardcheck` | Bargaining Units imports Card Check schema; the reverse observation is an ID-gated optional bargaining-unit fetch. |
| `dispatch <-> dispatch.facility` | Facility declares Dispatch, while the host imports/uses its facility integration. Preserve a one-way prerequisite and an optional host boundary. |
| `trust.benefits <-> trust.elections` | Benefits declares Elections; the observed reverse references are guarded optional enrollment UI/API paths. |

These are **cycle risks if undeclared candidates are added indiscriminately**,
not three proven runtime or ES-module cycles. The graph collapses files to
components and includes type-only imports, guards and ID literals; it is not a
module-initialization cycle detector.

## Coverage, timing and retention

- 4,336 source files and 4,325 observations; 69 unique alphabetically sorted rows.
- Four unresolved code imports: three in BAO legacy oneoff files and one in a
  BAO test. **Zero component-runtime unresolved imports.** No ambiguous storage
  namespaces. The paths are retained in `evidence.json`.
- The unchanged opt-in generator fixture passed all 27 assertions.
- No application code, saved settings, database rows or component flags changed.
  No in-app help changes are needed: this task produces source-audit documents
  and does not change any shipped screen, action, prerequisite or help meaning.
- This source snapshot predates the separately running Bulk extraction and the
  subsequent Card Check/Contract extractions; it does not claim to include them.
- The full generated payload was committed on main before interpretation.
  `verification.json` records checks against committed payload bytes and a
  fresh extraction made with `git archive`. The verification record itself is
  retained separately to avoid self-referential manifest hashes.
- All preceding audit directories and manifests are preserved. The actual
  reports/evidence, not merely attachment metadata, are ordinary Git files.
