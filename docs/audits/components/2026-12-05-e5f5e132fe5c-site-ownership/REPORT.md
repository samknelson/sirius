# Site-specific routes and storage ownership — 2026-12-05

**Audience:** component maintainers and extraction reviewers.

**Status:** completed source assessment, not extraction approval, unused-code
clearance or runtime verification.

**Date:** 2026-12-05 (UTC).

**Source revision:** `e5f5e132fe5cbc4253f59193530d7cfea09120d0`, branch `main`.

**Working tree:** clean at entry; only this dated documentation bundle and its
existing index were changed. A starter report was committed before extended
inspection. The subsequent documentation commit does not change audited source.

## Executive conclusion

The strongest actual core-ownership issue is the **BTU member-status scan**:
its centrally assembled `memberStatusScan` projection namespace, two generic
worker rescan endpoints, cron registration and a shared worker-page action expose
one site's membership algorithm as general worker functionality.

Two other clear cases are **branches**, not whole routes to move:

1. `/api/workers/latest-dues` already serves an explicitly configured account
   for any site; only its legacy `btu-dues-allocation` fallback belongs to BTU.
2. The shared worker-population builder interprets political representatives
   using BTU political tables and field representatives using BTU territories.
   Move those predicates to their respective owners through the existing
   `workers.query.predicates` seam, not the common list/count/export APIs.
   The political branch is already covered by **#2365 (Keep worker directory
   searches independent of BTU)**.

Additional narrower declaration/contract coupling exists in tab access,
record-history/go metadata and `google-civics`' optional BTU cache contract.
The latter has a reusable vendor pipeline: do not move geocoding merely because
BTU political is the current route caller.

**Important exclusions:** Sirius ID and parameterized worker-ID reads,
generic ledger projections and logged domain writes remain legitimate shared
storage. Freeman identity reconciliation is **already component-owned**.
BTU Organizing, BPS imports and BTU-specific CRUD modules also already have a
logical owner, although they remain physically central and statically assembled.
Generated discovery is not an ownership leak.

No route, method, permission, schema, gate, logging, data or runtime behavior
was changed. No application startup, database query, production traffic capture,
vendor request or application test suite was run. Help changes are unnecessary:
this is an internal source audit with no user-facing behavior change.

## Deliverables and evidence hierarchy

- [Semantic decisions and safe boundaries](inventory.json): the complete set
  of adjudicated candidate groups, exact APIs/branches, implementations,
  registration points, resolved caller chains/owners/scopes, rationale,
  confidence, proposed destinations and retained boundaries.
- [Complete surface table](SURFACES.md) and [per-surface JSON](surface-review.json):
  all 525 tabulated forward candidates, including six manually checked BTU
  route-local aliases. These are grouped semantic adjudications, **not 525
  individually proven call graphs**. Unresolved references remain explicit.
- [Original literal forward inventory](forward-surfaces.json): 483 property
  chains, with source locations and production/test/tool/oneoff/migration scope.
- [Source searches and commands](source-searches.json): 11 searches, full argv,
  source lines and path-based owner labels. A path label is not a semantic ruling.
- [Existing structural auditor output](structural-evidence.json): 69 components,
  4,354 source inputs, 4,184 observed dependency/reference edges, source hashes,
  ownership map and unresolved paths. The existing auditor was reused unchanged;
  JSON whitespace was compacted, without dropping fields.
- [Site definitions and contribution manifests](component-declarations.json):
  all 15 site-specific owners, including the 13 discovered directories and
  the two centrally defined BTU owners.
- [Related-task snapshot](related-tasks.json): queue state captured separately
  from source presence.
- [Reproduction and retention method](METHOD.md), [file manifest](manifest.json)
  and [verification record](verification.json).

The semantic inventory takes precedence over lexical counts or the structural
tool's approximate ownership map. Source snippets are repository source only;
there are no credentials, private database records or remote payloads.

## Scope, inclusion criteria and snapshot limits

The review covers all discovered `sitespecific.*` component definitions and
contributions plus retained BTU/political declarations and runtime source.
Forward entry roots include component server/client/runtime plugins and
maintained tools, plus BTU-named wizard engines/plugins, dashboards, cron,
scraping, imports and the member-status service outside site-specific folders.
The enumerated set contains **980 source files**, including test/migration/tool
evidence; it is not a count of production modules.

Reverse searches cover tracked `server`, `shared`, `client/src`, `components`,
`scripts` and `tests` source, with a separate retained/core production
site-identity sweep. These catch raw optional-table references, stored plugin
IDs, generic-looking route/helpers and static central assembly. Exact candidate
symbols are then searched across all maintained source. Comments, declarations,
logging callbacks, generated bridges and mocks are not treated as production
entrypoints just because a lexical search finds them.

Only checked-out source is assessed. No pending/ready task's isolated files,
untracked application source, ignored artifacts, historical branches,
deployment-specific injections, external clients or live configuration were
inspected. No inference about historical authorship is made, so no Git-history
search was needed. All recommendation confidence is source confidence, not
runtime or production-impact confidence.

The owner's two migration-component exclusions are honored:
`sitespecific.bao.s1migration` and `sitespecific.freeman.edls_migrate` retain raw
evidence, definitions and discovery participation but receive no dependency
cleanup recommendation. Oneoffs' permitted direct SQL is not a cleanup finding.

## Ownership baseline

| Owner | Definition / contributions / storage status in this source |
| --- | --- |
| `sitespecific.btu` | Central definition in `shared/components.ts`; no component directory. Schema, CRUD/report/import storage and routes remain under retained site-specific paths. Central route/storage/app-init/plugin assembly remains. Declares bargainingunits and cardcheck. |
| `sitespecific.btu.political` | Independent central definition/schema; no directory. Political route/storage modules and compliance contributions already carry this logical owner. No top-level dependencies declared. |
| `sitespecific.bao` | Directory definition, startup/routes/plugins, owned logged storage and `baoLedger`; discovered assembly. |
| `sitespecific.bao.s1migration` | Directory-owned; excluded from dependency cleanup, not hidden from raw evidence. |
| `sitespecific.freeman` | Directory definition, startup/worker-sync strategy, `freemanCrewleads` and `freemanWorkerIdentities` storage exports, export plugin and client contributions. Declares EDLS. |
| `sitespecific.freeman.authorization` | Directory-owned bearer provider and startup compatibility upgrade; generic webservice-client mutation stays shared. No storage export required. |
| `sitespecific.freeman.edls_migrate` | Directory-owned staging/storage/startup; excluded from dependency cleanup. |
| `sitespecific.gbhet` | Directory definition/contribution owner; no bespoke storage export. |
| `sitespecific.gbhet.legal` | Directory startup/plugins/client; cancellation routes already owner-registered despite generic wizard URLs. Uses shared logged storage. |
| `sitespecific.gbhet.pension` | Directory startup/routes/storage export `gbhetPension`. |
| `sitespecific.gbhet.shifts` | Directory plugins/storage exports `gbhetShifts` and `wizardWorkLocationMappings`. |
| `sitespecific.hta` | Directory startup hook contributions and plugins; generic dispatch/company APIs remain provider-owned. |
| `sitespecific.t631` | Directory shared/client contributions, with declared optional integrations; no bespoke storage export. |
| `sitespecific.t631.client` | Directory vendor/status/cron/startup/public-arrival/client integration; worker sync calls the generic dispatcher rather than importing Freeman implementation into core. |
| `sitespecific.t631.interviews` | Directory startup/routes/storage/notifier/denorm contributions; depends on dispatch and dispatch.facility. |

Exact discovered declarations, outgoing edges and source files are in the
structural evidence. Its “fully moved” label is a structural observation, not
source-removal/startup certification or proof of correct declarations. For
example, observed Freeman facility/job-group references still require a separate
dependency ruling; they are not evidence that Freeman storage leaked into core.

### Related work not to duplicate

At the captured queue state:

- #2370 (Extract Card Check Component) is ready in another workspace, **not in
  this source**: Card Check is still centrally declared/assembled here. Its plan
  also covers BTU Card Check imports/scraping and their owner-side integration,
  so those parts of A4/A5 are not new extraction work to queue.
- #2371 (Extract Contract Management Component) is queued behind it and absent.
- #2383 (Remove unused paths that could charge other saves twice) is ready
  elsewhere; those removals are not assumed present.
- #2384 (Audit unconsumed routes with reusable lint scan) and #2385 (Audit unused
  storage methods with rerunnable scan) are concurrent separate audits. Their new
  scanner outputs were not available here; no competing scanner/lint was built.
- #2362 (Keep steward management independent of BTU), #2363 (Keep worker compliance
  reports independent of BTU), #2317 (Move Organizing into BTU), #2326 (Move BTU
  charge plugin ownership) and #2369 (Extract Bulk Messaging Component) are merged;
  their owner-side seams are visible and were used as the baseline.
- #2186 (Move member status scan queries into storage) already put projection
  SQL into storage. R1 recommends changing its owner, **not undoing that boundary**.
- #2365 already covers the political worker predicate. #195's wizard spike and
  #2367's building-representative CSV work are not new recommendations here.

## Prioritized recommendations

| Priority / ID | Smallest coherent change | What must not move |
| --- | --- | --- |
| 1 — R1/R2 | BTU scan service, its 12-method scan projection, cron contribution and two rescan actions, including the shared-page action's ownership seam | Generic MSH CRUD, logged membership writes, ledger/bargaining-unit/plugin-config reads and cron locking |
| 2 — D1 | Delegate only the latest-dues BTU fallback account choice | Shared endpoint, explicit account precedence, staff gate, cap of 100, ledger reads and response shape |
| 2 — D2 | BTU political representative EXISTS through existing query hooks; coordinate with #2365 | Worker list/count/IDs/export, common parser and saved-definition refusal |
| 2 — D3 | BTU territory field-representative EXISTS through the same hooks | Generic worker/contact domains and query row grain |
| 3 — D4 | BTU tab/entity-history/go declarations through existing owner contribution mechanisms | Access enforcement, metadata eligibility, retained-table safety and generic history/go routes |
| 3 — D5 | Narrow the civic lookup's existing injected cache interface; keep BTU persisted-record adaptation owner-side | Generic vendor pipeline, WC guard/cache and communication geocoding |
| Extraction closure — A1–A5/A9 | Relocate already-owned BTU modules and central declarations into independently discovered owners | Shared host implementations; do not call all central files “core business logic” |

### R1/R2: scan evidence and safety boundary

`server/storage/member-status-scan.ts` selects `paid`, `pend`, `delinquent` and
`non`, derives an industry from those codes, joins signed cards and computes
the latest employed-hours population. The service additionally interprets
`btu-dues-allocation`, `accountIds[0]`, `memberStatusDelinquentDays` and a
60-day default. That positive evidence makes the **cohesive scan bundle**
BTU-specific even though some individual reads could be expressed generically.
Do not relocate `workers.getWorker` simply because the scan has a similarly named
projection; keep the projection bundle with its rule.

All resolved direct service callers are:

- the single-worker POST and all-worker POST in `server/modules/worker-msh.ts`;
- BTU dues-allocation wizard engine processing;
- `btu-member-status-scan` cron execution.

The shared worker member-status page calls the single-worker URL. No maintained
HTTP consumer of the all-worker URL was resolved; it may have external users.
The cron invokes the service, **not** that URL.

MSH writes still go through logged `workerMsh.createWorkerMsh/updateWorkerMsh`.
Single-worker scan updates an existing same-day row; the bulk path creates rows
and counts per-worker failures. There is no encompassing scan transaction in
the inspected service. A move must not silently introduce one, change the
single/bulk date interpretations, suppress provenance or duplicate mutations.
The cron metadata lacks a required BTU component; both rescan endpoints lack a
BTU gate. Changing their off/absent-owner behavior needs an explicit decision
and compatibility plan rather than being described as a purely mechanical move.

### D1–D3: keep shared hosts, delegate only site rules

The latest-dues route first uses `getMembershipColumnSettings().accountId`.
Only if absent does it search enabled BTU charge configs, apply
`pickFirstByAccountOrder`, adapt the envelope with `toChargeConfig` and select
`accountIds[0]`. Keep the host and generic helpers. The only resolved production
HTTP consumer is `workers-table.tsx`'s batch query. No explicit BTU component
check exists in the current fallback.

`buildWorkerPopulationCondition` is used by ordinary list/export/contact-ID
paths and by worker-comms compliance. Its political branch queries
`sitespecific_btu_political_worker_reps`; its field-rep branch queries
`btu_territory_workers` joined to `btu_territory_reps`. Each currently suppresses
its SQL while its component is off. Reuse the existing synchronous
`workers.query.normalize` / `workers.query.predicates` mechanisms rather than
adding per-list registries. Retain singular and array wire fields, sentinel
normalization and correlated `EXISTS` row grain. Never move the whole shared
worker endpoint or export into BTU.

The already-owner-side compliance hook carries representative selection to the
host; compliance refuses a retained representative restriction when its
contributor is unavailable. That refusal must survive source removal. Other
saved-filter widening questions already have separate follow-up work; this
audit does not claim they are fixed.

### D4/D5: smaller declarations and injected contracts

The generic `POST /api/access/tabs` contains a `btu_csg` base-policy entry,
but its value equals the generic `authenticated` fallback. This is an
owner-declaration closure item, not proof of a different authorization rule.
The shared history registry names three BTU tables, and `record-go.ts` names the
CSG access requirement. Move those declarations through existing metadata/tab
mechanisms when extracting, preserving retained-disabled-table discoverability.
Do not use an enabled-only hook to describe retained schema/history.

`google-civics.ts` imports `BtuPoliticalStorage` and accepts that entire type as
an optional cache provider. The political route passes `storage.btuPolitical`
in both single/bulk flows. The service then calls the alias
`cacheStorage.getDistrictCache/getOfficial`. A maintenance test invokes it
without that provider. This is a resolved transitive consumer invisible to a
simple `storage.btuPolitical` search inside the service. Narrow the existing
injected read contract/adapter, not the reusable Google/Open States pipeline.
Keep the current cache-error fallback and do not make a new paid vendor request
as part of extraction verification.

## Justified exclusions and already-owned implementations

| IDs | Decision / supporting semantics |
| --- | --- |
| C1/C2 | Sirius ID, exact-set and prefix worker-ID reads take type/value arguments and return identity evidence; T631 fallback order and ambiguity policy remain in the caller. The optional-prefix primitive also has a worker-ratings caller. |
| C3 | Ledger reference/config/balance reads and duplicate-match lookup are parameterized ledger semantics. `getOutstandingStatementMonths` groups outstanding statement months for an EA, excludes a caller-supplied month and returns full count plus up to 12 samples; BAO chooses the eligibility threshold outside it. `hasNonzeroBalanceHistory` is injected into BAO's evidence storage, not moved there. |
| C4 | Shared domain writes retain logging, actor/provenance, validation, events and transaction semantics even when only one site currently invokes them. Component orchestration calling logged storage is the intended boundary. |
| C5 | Read-only/transaction/locking, options, wizard storage, generic worker-sync strategy dispatch and optional-storage contract checks remain infrastructure. Generated storage/startup bridges do not create site ownership. |
| C6 | The early browser guard names two BAO upload shapes to protect them. These are security-coverage declarations, not BAO business rules; do not weaken the pre-parser guard to remove site strings. A later declarative seam would need explicit retained/early-startup safety. |
| A1 | BTU CRUD/political factories already own their data semantics. Central assembly is the remaining extraction work. Preserve actual logging differences: CSG/employer-map/political are centrally wrapped, while territories/school reference stores lack the same wrappers. |
| A2/A3 | Organizing report queries and BPS worker-import factory are already BTU-owned. Generic-looking Organizing URLs do not make it generic Card Check. Optional steward participation goes through the existing hook. |
| A4/A5/A9 | BTU charge/dashboard/wizard/scrape/menu/tab declarations already state a site owner. Physically relocate and register them from that owner later; generic dispatchers and vendor enforcement remain shared. |
| A6 | Freeman reconciliation/crewlead storage, identity policy and strategy are already under `components/sitespecific.freeman`. Keep generic worker-ID writes/locks shared inside its transaction; no core-leak finding. |
| A7/A8 | BAO COBRA evidence, GBHET pension/shifts, T631 interviews and Legal cancellation routes already belong to discovered components. The Legal routes' generic `/api/wizards/...` spelling does not change that. |

## Unresolved cases and coverage reconciliation

The structural scan found **4 unresolved imports**, all in BAO legacy tools or a
BAO test, and **0 ambiguous storage namespaces**. Exact paths/specifiers are
retained. A missing code path is not silently counted as independent.

The complete literal review table contains 525 rows: 483 original property
chains and 42 additional method chains from six verified local BTU route
aliases. Categories and counts are recorded in `verification.json`; method
references are not endpoint counts: 239 shared primitives, 269 already-owned
component/provider surfaces, 12 BTU scan projection methods and 5 unresolved
aggregate/missing-method references. The **25 reviewed semantic groups** additionally
cover factory-owned Organizing/import methods, helper branches, framework
dispatch and declarations that cannot be represented as a literal aggregate
storage chain. Every row has a group or explicit unresolved classification.

All resolved literal reverse references are retained per surface, with scope
and reference-kind labels. They are not automatically equated with invocations:
metadata callbacks, test setup and `.bind` references remain evidence, not
extra production entrypoints. The six explicit route aliases and the scan,
Organizing, civic cache, worker-sync and generic dispatch chains were checked
manually. Local aliases in other extracted owners are retained in raw contract
searches but not exhaustively resolved into a whole-program graph.

- **U1:** three legacy BTU import route registrars have declarations but no
  tracked literal invocation. Framework wizard implementations are separate.
  Whether a deployment or dynamic consumer still needs them is unresolved.
  Their declaration paths/verbs remain in the HTTP evidence; no deletion is
  recommended. Refer registration/usage adjudication to #2384.
- **U2:** a legacy BAO tool and old test still name
  `ledger.entries.getCobraStatementMonthEvidence`, but core has no implementation;
  the real method lives in `baoLedger`. A legacy optional
  `employers.searchEmployers` reference also does not establish a present method.
  These are stale/uncertain consumer leads, not more core leakage.
- **U3:** aggregate-only references, injected contracts without resolved
  implementations, arbitrary aliases, computed URLs/imports/property calls,
  untracked source and external clients remain limits. Test-only mocks are
  never sufficient production ownership evidence.
- Non-site-named code with no site-identity string and no reachable forward
  edge can escape these searches. This is a **bounded ownership audit**, not
  repository-wide non-site feature review or formal whole-program analysis.
- No production enabled-state, external URL usage, database shape or vendor
  behavior was established. Future extraction must resolve those compatibility
  questions before removing or gating a public surface.

## Verification and retained delivery

The verification record identifies the source hash checks, JSON parse checks,
inventory reconciliation, link/path checks, documentation-only Git diff,
manifest hashes and fresh extraction byte read-back. The final full bundle is
committed, not merely attached in chat or left in an ignored directory.
Read-back was performed in this **isolated task workspace**; the main workspace
after merge was not available to this audit and is not claimed verified.

No application/UI screenshot is applicable to a documentation-only assessment.
No new tests, scanner, lint gate, dependency or runtime contribution was added.
Configured completion checks, if run by task completion, are separate from
application verification and do not certify the recommendations.
