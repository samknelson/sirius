# Contract extraction verification

Verification date: **2026-12-05**. The explicit transfer-phase clock was
recorded at **16:52:55 UTC**; initial merged-tree inventory preceded that
anchor and was not separately timed. Behavioral/source-omission verification
finished before the normal workflow restart at **17:21 UTC**. Final configured
validation results are reported by task completion, not duplicated here as
manual gate runs.

## Ownership inventory

The merged Bulk Messaging and Card Check extractions already supplied ordinary
manifest discovery, generated schema/storage/startup bridges, lazy browser routes,
shared tab and menu contributions, metadata/record-go declarations and scoped
alter hooks. Their evidence was read before editing. Contract needed only:

1. A retained `logs.resolve-host` hook at the existing authenticated log
   operation. The owner resolves its Contract/article/section IDs and staff
   policy; the host enforces authorization. Its declaration loads through
   retained startup before closure, even when every consumer is absent.
2. `navigationAliases` on the existing browser contributions, for the
   `/contract/` singular drill-in belonging to `/contracts`. Aliases are
   projected at lookup time to avoid a navigation initialization cycle.

Everything else moved through existing mechanisms. There are no base-owner
imports of Chat, Foray, grievance linking or BAO. Consumer declarations retain
their real direction. The grievance-link schema import was resolved to its
original Contract schema identity and rebased to the new owner, not to another
same-named schema.

Schema manifest version **1**, component migration version **1**, name
`create_contract_tables`, scope, discovery status, table names, saved IDs,
permissions, routes, ordering and cascades are unchanged. No data migration
was added. The old migration's discovery entry moved from the core aggregator
to the optional manifest. Historical exact ownership recognizes `contracts`,
`contract_articles` and `contract_sections` even on a first-omitting upgrade.

Contract's exclusive PDF importer and its instructions moved together. Its
entrypoint/import resolution was checked from repository root and from the
component directory, using only private fixture database configuration and
the no-argument refusal. No destructive import was executed. The existing
format-specific parser and caller-relative input semantics are unchanged.

## Measured checks and selection

Wall-clock times unless stated otherwise; passing results were retained until
an input they measured changed. No memory-heavy checks were run in parallel.

| Check | Result | Time |
| --- | --- | ---: |
| Initial installed discovery | 54 optional owners | 1.560 s |
| Installed import/FK/raw-SQL dependency audit | passed | 7.013 s |
| Installed server typecheck during transfer | passed | 61.355 s |
| Focused existing consumer/help/navigation batch | 128 passed, 2 unrelated baseline failures; 8 files | 10.173 s wall / 6.77 s Vitest |
| Affected-selection dry run | conservative full fallback, all 582 files | 12.004 s |
| First installed production build | passed | 21.593 s |
| Isolated source copies and initialized Git snapshots | two variants | 30.288 s |
| Contract-absent discovery | 48 optional owners | 1.649 s |
| Contract-absent dependency audit | passed | 5.709 s |
| Contract-absent full server/client typecheck | passed | 98.047 s |
| Initial Contract-absent production build | passed | 24.387 s |
| Cumulative-absent discovery | 46 optional owners | 0.900 s |
| Cumulative-absent dependency audit | passed | 6.021 s |
| Cumulative-absent full server/client typecheck | passed | 95.697 s |
| Initial cumulative-absent production build | passed | 21.078 s |
| Corrected installed browser-initialization build | passed | 21.130 s |
| Corrected Contract-absent production build | passed; artifact reused across all Contract-absent fixtures | 21.737 s |
| Corrected cumulative-absent production build | passed; artifact reused across all cumulative fixtures | 20.410 s |

The browser caught an eager navigation-alias projection reading generated
contributions before initialization. Lazy page declarations alone did not
prevent that circular import. Moving projection to lookup time fixed the actual
browser entrypoint; all three affected builds were refreshed once. No schema,
storage or authorization behavior changed in that correction.

The two focused failures are explicitly **not passing results**:

- `tests/configuration/navigation-layout-coverage.test.ts` still searches
  `client/src/App.tsx` for the previously extracted Trust Benefits edit view.
  Contract's new route alias checks passed; the stale Trust assertion failed.
- `tests/help/workflow-coverage.test.ts` rejects the already-authored
  `system:bargaining-unit-account-rates` entry because the older audit inventory
  does not list it. Contract's F38 cases moved to its owner; their two tests
  passed, as did the retained inventory/count/matching cases.

The affected selector's broad schema/generated/declaration inputs could not
prove a bounded import graph, and selected the entire suite. It was inspected,
not executed. Earlier extraction evidence documents a costly failing full-suite
baseline; another complete run was not justified. The configured lint,
full installed types and migration gates remain the completion authority.
Only the existing Contract help family's coverage was transferred into an
owner-local test. No permanent browser/removal test framework was introduced.

## Installed behavior and consumers

An isolated PostgreSQL cluster contained only fictional records and local
synthetic-account authentication. Child processes received explicit fixture
environments without live vendor credentials. HTTPS proxying, ordinary sign-in,
Secure cookies and browser-origin protection remained enabled. There was no
application authentication bypass.

The successful behavior run reached readiness in **3.699 s** and exercised:

- Contract creation/list/read/edit and persisted `stubSections`.
- Article and section creation, editing, deterministic move-up ordering,
  rejection of injected parent-ID fields, and refusal to create under a
  nonexistent parent.
- Real Chromium article creation/editing and section creation/editing, then
  outline and expanded Full text with the persisted rich content.
- Actual Help dialog rendering with headings/content. API lookup retained
  `system:contracts-articles` and `system:rich-editor-formatting`; owner-local
  tests cover supported routes, the `/contractual/` near miss and withdrawal.
- Article cascade deletion, a now-missing section, and durable child deletion
  history in the consolidated Contract log API.
- A separately signed-in nonstaff account receiving 403 for list, Contract,
  article, section and consolidated log access.
- Live startup followed by enabling grievance linking; same-Contract sections
  could be linked, a foreign Contract's section was refused with 400.
- Record-go resolving the Contract via its discovered metadata/access mapping.
  Saved Chat vendor settings survived absence/restoration; existing Chat and
  Foray consumer suites passed. No paid/remote chat request was made.

The final installed browser run had **zero uncaught page exceptions**.
Early disposable browser attempts were not counted as passes: they exposed
the real navigation cycle, and then fixture assumptions about toast wording,
post-save remount timing and collapsed full-text accordions were corrected.
Expected 400/403/404 checks and missing optional/static resources are distinct
from uncaught browser exceptions.

## Declaration-derived omission matrix

The exact Contract closure at verification time was:

`contract`, `contract.chat`, `contract.chat.foray`, `grievance.contract`,
`sitespecific.bao`, `sitespecific.bao.s1migration`.

The cumulative closure adds exactly `bulk` and `cardcheck`. Neither the broader
grievance owner nor BTU, workers or employers is a required reverse dependent.
These sets came from installed `dependsOnComponents`, not dotted ancestry.

Every row below reached **complete application readiness**, registered routes,
and passed the normal schema drift gate. Health-listener startup alone was not
accepted. One production artifact per absent-source variant served all of that
variant's fixture states.

| Source/database scenario | Startup | Result |
| --- | ---: | --- |
| Contract absent, recorded ownership, saved on | 3.684 s | retained hash unchanged |
| Contract absent, recorded ownership, saved off | 3.707 s | retained hash unchanged |
| Contract absent, no historical optional ownership/state, saved on | 3.847 s | exact historical tables recognized; hash unchanged |
| Contract absent, no historical optional ownership/state, saved off | 3.581 s | same |
| Installed Contract disabled, retained tables | 3.649 s | Contract API 403; retained hash unchanged |
| Contract absent, genuinely fresh missing tables | 4.987 s | API 404; no Contract table was created |
| All three absent, recorded ownership, saved on | 3.641 s | retained hash unchanged |
| All three absent, recorded ownership, saved off | 4.025 s | retained hash unchanged |
| All three absent, no historical optional ownership/state, saved on | 3.690 s | retained worker/configuration browser usable; hash unchanged |
| All three absent, no historical optional ownership/state, saved off | 3.816 s | retained hash unchanged |
| All three absent, genuinely fresh missing tables | 5.403 s | removed tables stay absent; retained hosts usable |
| Restored source after legacy saved-on omission | 4.116 s | same IDs/content/link/help and hash; full-text browser passed |

The legacy fixtures removed prior optional ownership/schema state for the
**three formerly core owners**, not for consumers which were already optional
before this extraction. Existing consumer ownership evidence was retained.
BAO and Foray were not enabled merely to run a base-Contract fixture; their
source was nevertheless removed with its actual declaration-derived closure.
This is not a claim of a new end-to-end BAO feature test.

Hashes cover all three owners' retained tables plus grievance link tables,
Contract/child metadata, consolidated Contract audit rows, a saved disabled Chat
vendor configuration with extension JSON, a local database-authored help row,
saved component switches, the core migration counter and every pre-existing
relevant component migration counter. Restoration may establish previously
absent optional state; it cannot replay or change a counter already present.

Absent Contract, Chat and grievance-link endpoints returned 404 rather than
success. Attempts to enable the absent owner were refused. Cumulative builds
also returned 404 for Bulk/Card Check APIs, removed their navigation offers,
and refused a saved Card Check population restriction with 400 rather than
silently widening the worker directory. Worker/employer APIs remained usable.
The actual retained worker browser and restored Contract full-text browser
passed without uncaught exceptions.

## Help, evidence and remaining compatibility vocabulary

Compact results, closure lists and screenshots live in
`scratch/contract-extraction/`. Private databases, TLS material, source copies,
builds, logs and disposable proof scripts are ignored in `scratch/.cache/`;
none is required by the application or shipped as an extraction-test framework.
No local database-authored help or shared saved component setting was changed
for verification.

Intentional retained references:

| Surface | Why it remains |
| --- | --- |
| `shared/legacy-component-ownership.ts` | exact historical Contract table names; compatibility data only |
| Generated schema/storage/startup/shared/browser/migration modules | normal discovery output, not hand-maintained forwarders |
| Grievance-link and Chat/Foray/BAO directories | real consumers; removed through the declared reverse closure |
| Shared HTML policy description mentioning contracts | example of shared rich-document sanitization, not feature code |
| Generic “contract” type/interface comments, architecture/history/audit documents | shared vocabulary or historical evidence; no Contract execution |
| Grievance help's mention of checking a contract | existing consumer-oriented guidance, not base Contract registration |
| Existing deployment `contract.chat*` exclusion | unchanged approved deployment policy; not broadened for extraction |

The normal workspace workflow was restarted after the coherent edits and
reported ready/passed drift through the proxied development URL. Its signed-out
screen was visually checked. Signed-in checks used private production fixtures,
not shared accounts. The localhost capture's development HMR warning is not
production browser evidence. Live providers, arbitrary role combinations,
destructive PDF reimports and a power set of unrelated feature switches were
deliberately not exercised.
