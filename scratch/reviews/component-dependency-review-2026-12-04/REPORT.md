# Component dependency review — 2026-12-04

**Complete review of the four requested dependency questions. Read-only: no application changes.**

This report and its evidence are retained in the **main workspace** at
`scratch/reviews/component-dependency-review-2026-12-04/`.
This is a reconstructed audit, not a recovered copy of the missing isolated
audit. Snapshot: `36910fb24210c4db2b623372730d9a5088901c3f`.
It includes the merged BAO Facilities/Elections prerequisite fix and core WMB
relationship-independence fix.

## Bottom line

1. **Generic features still contain BTU-specific dependencies.** Card Check is
   the most serious: its organizing endpoint directly queries BTU tables without
   requiring BTU. Steward contains two BTU-specific plugins. There are additional
   gated BTU integrations in the ledger and communication-compliance code.
2. **No non-parent BAO/GBHET/Freeman/T631/HTA cross-site dependency was found.**
   The problematic non-parent site-specific target is BTU, used by generic code.
   All five declared dependencies on site-specific components are parent links.
3. **Several undeclared functional dependencies remain.** The highest-priority
   additional ones are benefit scanning → elections, EDI → trust providers,
   BAO → benefit scanning, and the provider/ledger integration.
4. **No declared cycles.** There are real feature-level cycles involving Card
   Check/BTU and Ledger/Trust Providers; a dispatch parent/child feedback path
   with an off-state write hole; and a script-only EDLS/TOS cycle. Not every
   source-graph cycle is a real component prerequisite cycle.

`A → B` means A consumes B. A source integration is not automatically a reason
to make all of A require all of B. Prefer moving site-specific implementations
to their owner and gating optional operations.

## 1. Non-site-specific components using site-specific components

### F1. Card Check → BTU: confirmed ungated data dependency — high priority

- `server/storage/cardchecks.ts:800-829`: `getOrganizingEmployerList` joins
  `sitespecific_btu_school_attributes` and `sitespecific_btu_regions`;
  `getOrganizingSchoolTypes` reads `sitespecific_btu_school_types`.
- `server/modules/cardchecks.ts:467-478`: `/api/employers/organizing` requires
  authentication, staff and **Card Check**, then calls both methods. It does
  not require BTU.
- `shared/components.ts:253-263`: Card Check has no declared BTU dependency.

**Effect:** Card Check without BTU's tables can fail on the employer query.
The school-type method catches every error and returns `[]`, hiding its own
missing-table problem; that does not protect the employer query.
**Recommendation:** move BTU enrichment/report implementation to BTU and
leave a generic organizing result in Card Check. Do not make generic Card
Check require BTU.

### F2. Steward → BTU: confirmed implementation-ownership dependency

- `components/worker.steward/server/plugins/wizards/plugins/btu-building-rep-import.ts:3,89,114-133`:
  BTU building-rep wizard directly imports and uses BTU worker-import storage.
- `components/worker.steward/server/plugins/ledger/charge/plugins/btuStewardAttendance.ts:78-79,107-119`:
  BTU-only attendance charging lives in Steward and calls ledger/events storage.
- `components/worker.steward/server/startup.ts:6-8`: these implementations are
  imported by Steward startup.

The wizard and charge plugin explicitly require BTU at runtime; this is **not**
an unconditional invocation of BTU storage whenever Steward runs. Nevertheless,
generic Steward contains BTU's source implementation and an import into BTU
storage. That is the wrong direction under the requested separation policy.
**Recommendation:** move both plugins into BTU, with their per-operation
requirements on Steward, Ledger and Events where applicable. Keep Steward
generic; do not add a Steward → BTU hard declaration.

There is also an old HTTP implementation under
`components/worker.steward/server/modules/sitespecific/btu/building-rep-import.ts`.
Its registration function has no caller in the scanned production source.
Its ungated route definitions are **dormant code**, not evidence of an exposed
ungated HTTP endpoint.

### F3. Ledger implementation contains a BTU-only charge plugin — gated ownership concern

`server/plugins/ledger/charge/plugins/btuDuesAllocation.ts:25-36` defines
`btu-dues-allocation` and requires `sitespecific.btu`.
It does not demonstrate that ordinary ledger operations require BTU. It does
show site-specific implementation in the generic ledger plugin tree.
**Recommendation:** move the plugin into BTU, rather than declaring Ledger
dependent on BTU.

### F4. Worker Comms Compliance → BTU Political — intentional gated integration

`server/storage/worker-comms-compliance.ts:59-72` checks
`isComponentEnabledSync("sitespecific.btu.political")` before querying political
officials. Generic population filtering also contains BTU territory/political
branches guarded by the matching component in `server/storage/workers.ts:445,532,558-559`.

**Effect:** these paths do not establish a mandatory dependency or an unguarded
table read. They do embed BTU concepts in reusable filtering/compliance code.
**Recommendation:** lower-priority extraction behind a component-supplied
population-filter/options contribution, if the policy is to remove *all*
site-specific knowledge from generic code. Do not add a hard dependency.

BTU code still physically lives in several core directories and schemas. Its
registration/import from central startup is not itself a generic component
depending on another site's behavior. It is separately an incomplete extraction.

## 2. Dependencies on a site-specific component other than a parent

The declared graph has exactly these site-specific-target edges:

| Consumer | Provider | Decision |
| --- | --- | --- |
| `sitespecific.bao.s1migration` | `sitespecific.bao` | Allowed parent |
| `sitespecific.freeman.edls_migrate` | `sitespecific.freeman` | Allowed parent |
| `sitespecific.gbhet.legal` | `sitespecific.gbhet` | Allowed parent |
| `sitespecific.gbhet.pension` | `sitespecific.gbhet` | Allowed parent |
| `sitespecific.gbhet.shifts` | `sitespecific.gbhet` | Allowed parent |

No declared non-parent site-specific target was found. The observed
non-parent concerns are **F1–F4**, all involving BTU targets.
No source evidence of GBHET consuming BAO, BAO consuming GBHET, or another
unrelated site-to-site dependency was found in the import, storage-namespace,
literal component-reference and table-reference review.
This is a negative static finding, not a proof about dynamically constructed
identifiers or data-selected plugin configurations.

## 3. Undeclared dependencies beyond the BAO fixes already merged

### F5. Benefit scanning → Trust Elections — high priority

- `shared/components.ts:359-364`: `trust.benefits.scan` declares only
  `trust.benefits`.
- `server/services/benefits-scan.ts:610`: policy resolution unconditionally
  calls `storage.workerTrustElections.getActiveByWorkerAsOf`.
- `server/storage/wmb-scan-queue.ts:166,179,243`: discovery reads
  `worker_trust_elections`.
- `server/services/benefits-scan.ts:422` checks Benefits, not Elections.

**Effect:** an independently enabled scan can hit a missing Elections table
or consume Elections functionality while Elections is disabled.
BAO's new dependency on Elections does not fix a non-BAO scan deployment.
**Recommendation:** either make Elections a declared scan prerequisite, or
implement and gate a genuine election-free policy/discovery path. Do not
assume the provider is enabled because its table was retained.

### F6. Provider EDI → Trust Providers; BAO also consumes that provider — high priority

- `components/trust.providers.edi/shared/component.ts`: declares SFTP,
  Relationships and Benefits, **not** `trust.providers`.
- `components/trust.providers.edi/server/modules/trust/provider-edi-dashboard.ts:89-92,155-158`:
  dashboard always lists trust providers; route gates EDI, not Trust Providers.
- `components/sitespecific.bao/server/modules/sitespecific/bao/premium-files.ts:154`:
  premium generation reads a trust provider to resolve its ledger account.
- The S1 seed tool similarly lists/creates providers at
  `components/sitespecific.bao.s1migration/scripts/s1-migration/seed-trust-config.ts:61,93`.

**Effect:** these consumers can use Trust Provider functionality with its
component disabled. Provider data is core-retained, so this is not necessarily
a missing-table failure. The missing prerequisite/availability contract is real.
**Recommendation:** declare `trust.providers` on EDI if it is inherently
provider-based. That would also cover BAO transitively through its existing
EDI prerequisite; avoid redundant declarations unless independently justified.

### F7. BAO → Benefit Scan — operational dependency, not declared

- `components/sitespecific.bao/server/services/industry-benefits-rescan.ts:12-13,25-28`:
  the industry-change handler checks BAO and Benefits, then enqueues a scan.
- `server/services/wmb-scan-queue.ts:362-382`: enqueue does not independently
  require `trust.benefits.scan`.
- BAO also reads scan state/history in
  `components/sitespecific.bao/server/services/sitespecific/bao/worker-coverage-dashboard.ts:239`
  and `worker-monthly-coverage-history.ts:383`.
- BAO's updated declaration includes Facilities and Elections, but not Scan.

**Effect:** BAO can enqueue automatic work while scanning is disabled. Its
queue reads are also not component-gated. Historical reads may legitimately
be desired after disabling scans; they should not be conflated with permission
to schedule new scans. The history reader handles rejected queries as partial
results, which is error tolerance, not a component-availability contract.
**Recommendation:** decide whether Scan is required for BAO. If optional,
gate enqueue/drain behavior and explicitly preserve any intended historical
read behavior; otherwise declare the prerequisite.

### F8. Trust Providers ↔ Ledger — undeclared two-way feature coupling

- `server/modules/trust/providers.ts:92-104`: setting a provider ledger account
  calls ledger account storage; the route requires Trust Providers, not Ledger.
- `server/modules/ledger/ea.ts:60-62,321-322`: generic ledger listing/PDF naming
  reads Trust Providers for `trust_provider` entities; routes require Ledger.
- Neither component declares the other.

**Effect:** each can use functionality from the disabled counterpart. The
ledger-to-provider path is conditional on the entity type, so Ledger does not
require Providers for all activity.
**Recommendation:** gate the optional account-link operation on Ledger, and
resolve provider display data through an enabled entity-provider contribution
or explicitly gated enrichment. Do **not** add mutual hard declarations.

### F9. Steward → Bargaining Units — undeclared functional prerequisite candidate

- `components/worker.steward/shared/component.ts` has no dependency list.
- `components/worker.steward/shared/schema/worker/steward/schema.ts:11,21-25`:
  every assignment has a non-null bargaining-unit ID and FK.
- `components/worker.steward/server/storage/worker-steward-assignments.ts:318,401`
  and dashboard `server/plugins/dashboard/plugins/my-steward.ts:40` read
  Bargaining Units without a matching component check.

**Effect:** Steward's data model requires bargaining-unit records while its
enable contract does not require Bargaining Units. Those tables are core
tables, so this is not inherently a missing-table crash.
**Recommendation:** a declared `bargainingunits` prerequisite is the clearest
fit if every steward assignment must keep that non-null relationship.

### F10. Trust Elections → Benefits — undeclared validation dependency

`server/modules/trust/elections.ts:35-40` reads all benefits when validating
multiple selected benefits. `trust.elections` declares no Benefits prerequisite.
**Effect:** Elections consumes disabled Benefits functionality; table retention
may conceal the mismatch.
**Recommendation:** declare the functional prerequisite if Elections is always
benefit-based, or explicitly scope/gate that validation. This is independent
of BAO's corrected Elections declaration.

### F11. GBHET Shifts → Bargaining Units — lower-priority optional enrichment

`components/sitespecific.gbhet.shifts/server/plugins/wizards/engine/types/gbhe_local26_hourly.ts:932-934`
reads all bargaining units to choose Local 26, while the component declares
only GBHET and Ledger. No bargaining-unit component check protects that read.
The importer already warns and permits no matching unit, so this need not
become a global hard prerequisite.
**Recommendation:** gate this optional lookup and use its existing warning/
no-assignment behavior when Bargaining Units is off.

### F12. EDLS seed tool → TOS — undeclared tool dependency

`components/edls/scripts/oneoffs/seed-sheets-and-tos.ts:279,305` writes TOS
without a component preflight. TOS declares EDLS, not vice versa.
**Recommendation:** move the combined sample-data tool to TOS and require the
needed components before it writes. Do not make EDLS require TOS.

## 4. Circular dependencies: actual versus apparent

| Cycle or apparent cycle | Classification | Concern / disposition |
| --- | --- | --- |
| Declared graph | **No cycles** | All 69 component declarations inspected. |
| Card Check → BTU → Card Check | **Real feature coupling** | F1 plus BTU dashboard's cardcheck queries in `server/plugins/dashboard/plugins/btu-bu-summary.ts:16,63-82`. BTU is required there; Card Check is not. Extract BTU organizing implementation and gate Card Check stats as an optional BTU integration. |
| Ledger → Trust Providers → Ledger | **Real conditional feature coupling** | F8. Optional integration operations should not become mutual hard dependencies. |
| Dispatch → Dispatch Facility → Dispatch | **Parent/child feedback with a write-guard gap** | Child declares Dispatch. Parent delegates facility updates in `server/storage/dispatch/jobs.ts:174-180`. Non-null IDs are checked, but `validateJobFacility` at `server/modules/dispatch/jobs.ts:27-35` returns success for `null` before checking the child. Update passes null through at `:327-334`; child `clearForJob` deletes its table at `server/storage/dispatch/facility.ts:157-161`. With child off and table absent, clearing can fail. The facility GET route **is** correctly gated at `server/modules/dispatch/jobs.ts:130-131`. Gate the optional write path, not a reverse hard declaration. |
| EDLS → TOS → EDLS | **Tool-only cycle** | F12. Not a production runtime cycle. |
| Bargaining Units → Card Check → Bargaining Units | **Dormant reverse method** | `getCardcheckSignedSummary` at `server/storage/bargaining-units.ts:198-233` has no caller beyond its own declaration/implementation. Card Check actively reads BUs at `server/modules/cardchecks.ts:535`. Do not call this a confirmed live cycle. Retire or relocate the unused specialized summary. |
| Benefits → Scan → Elections → Benefits | **Overstated by source-level SCC** | Benefits imports `wmbScanWindow` at `server/storage/trust/wmb.ts:21`; that module is a pure calendar calculation, not use of the optional Scan service. Exclude that helper edge from functional prerequisite cycles. F5/F10 still stand independently. |

These are component/capability cycles, not proof of JavaScript module
initialization cycles. Callbacks and shared registries were not converted into
pairwise hard dependencies.

## Candidate links reviewed but not treated as new hard-dependency defects

- **BAO → Facilities/Elections:** now declared by the merged fix; not outstanding.
- **Core WMB → Relationships:** the merged fix guards relationship-backed reads.
  Queue discovery probes `tableExists("worker_relations")` at
  `server/storage/wmb-scan-queue.ts:155` before constructing that branch.
  Do not reintroduce a universal Relationships prerequisite.
- **BAO → Exemptions:** intentional guarded integration.
  `cases.ts:40` checks availability; `appeal-outcomes.ts:88-112` validates the
  component before granting; `bao-exemptions.ts:103,187-191` declares the
  plugin's required component and rechecks gating during processing.
- **Debug → Dispatch:** correctly gated route at
  `components/debug/server/modules/eligible-workers-sql.ts:8`.
- **Worker Skills → Dispatch:** registration of an eligibility plugin in the
  shared dispatch framework; import alone does not prove Skills requires
  Dispatch enabled.
- **Steward → Card Check:** registration against an organizing alter hook in
  `components/worker.steward/server/host-participation.ts:7-12`; optional host
  integration, not a reason to make Steward require Card Check.
- **Steward → Ledger/Events:** the BTU attendance plugin slice. Track with F2;
  do not force every generic Steward deployment to enable the whole slice.
- **Dispatch Fore/T631 Interviews → Bulk:** imports of `WORKER_EXTRA_FIELDS`
  in token producers are shared metadata reuse, not demonstrated use of the
  optional bulk-message service.
- **Ledger → Payment Batch:** the table imports in `server/storage/ledger.ts:8`
  serve batch storage factories later in that shared file (starting `:2686`).
  Whole-file attribution falsely labels them as generic Ledger behavior.
- **Dispatch → Job Groups:** the job-group route module gates its own component;
  whole-directory ownership labels can overstate this as an ungated parent edge.
- **T631 Interviews → Dispatch Facility:** optional interview enrichment catches
  lookup failures at `components/sitespecific.t631.interviews/server/modules/sitespecific/t631/interviews.ts:460`.
  It should explicitly check the component rather than using catch as availability
  detection, but is not evidence Interviews requires facility support to work.
- **Freeman → Job Groups/Facility:** transitively covered through EDLS; not an
  undeclared prerequisite.
- **BTU → Bargaining Units:** genuine integration in
  `server/modules/sitespecific/btu/csg.ts:625`, but unlike BTU → Card Check it
  does not create a cross-site dependency. Review whether the CSG slice should
  require Bargaining Units or gate it locally.
- **Event → Ledger:** use of charge-framework integration in the events module;
  not independently established as a mandatory Ledger prerequisite.

## Priority order

1. Remove BTU table assumptions from generic Card Check (F1).
2. Resolve Scan → Elections (F5).
3. Resolve EDI → Providers and BAO's transitive provider availability (F6).
4. Define BAO scan-off behavior (F7).
5. Move BTU-specific Steward and Ledger implementations to BTU (F2/F3).
6. Gate the Ledger/Providers linking/enrichment operations and Dispatch Facility
   clear path rather than adding circular declarations (F8 / cycle table).
7. Resolve Steward → Bargaining Units and Elections → Benefits (F9/F10).
8. Gate GBHET's optional BU lookup, move the EDLS seed tool, and clean dormant
   specialized methods (F11/F12).
9. Extract the already-gated BTU political/filter knowledge if complete generic
   source isolation is desired (F4).

These are recommendations only. No dependencies were added and no remediation
tasks were created by this review.

## Complete maps, evidence and reproducibility

- `MAPS.md`: full per-component declared and source-observed adjacency tables,
  including components with no edges.
- `maps.json`: all 69 declarations, direct dependency lists, transitive closure,
  observed neighbor sets, candidate SCCs, storage namespace ownership and
  explicit core-source ownership prefixes.
- `edge-inventory.json`: 2,485 deduplicated evidence records from 3,709 tracked
  TypeScript files, with source location, edge kind, component ownership,
  direct/transitive declaration coverage and code-scope classification.
- `rebuild.ts`: retained disposable extraction tool.
- `candidates.txt` / `rebuild.log`: raw discrepancy/cycle candidates, **not**
  the reviewed findings. Use this report for adjudication.
- `REPORT.html`: self-contained report plus complete adjacency tables.

Extraction: `npx tsx scratch/reviews/component-dependency-review-2026-12-04/rebuild.ts`.
No schema, component settings, application source, dependency packages or
application workflows were changed or executed to produce this review.

### Important limits

The reconstructed extraction is narrower than the missing audit's advertised
inventory; its record count must not be compared as a measure of improvement.
It resolves literal imports/re-exports, explicit storage namespace accesses,
literal component gates and the existing schema/table audit. It does not
resolve every barrel-exported symbol, destructured/aliased storage call,
computed property, client request-to-route edge, dynamic plugin selection,
event flow or injected callback. Framework-mediated interactions were manually
distinguished where relevant, not exhaustively enumerated.

Ownership of core-resident components is explicit path/namespace attribution,
not a claim that directory names prove ownership of every function. Shared
files can contain child implementations and pure helpers; the reviewed
exceptions above correct such false positives. File-level gate markers in
the inventory are candidates only, never proof a particular call is guarded.
No runtime absence/disable matrix was executed; concrete failure cases are
source-based findings. No claim of exhaustive absence of hidden dependencies
is made.

The original report was not recovered. This retained report supplies the
answers, maps and evidence for the current review rather than pretending to
be that original document.
