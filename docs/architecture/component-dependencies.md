# Required prerequisites and optional references

Audience: component developers and administrators. Update this section when
the registry, discovery, Components screen or dependency audit contract changes.

`dependsOnComponents` is the single top-level declaration of **mandatory**
prerequisites. `optionalReferences` is a separate top-level literal string array
of component IDs describing **uses if available** integrations:

```ts
dependsOnComponents: ["dispatch"],
optionalReferences: ["dispatch.facility"],
```

Optional references are informational. They do not enter the prerequisite DAG,
enable checks, reverse-disable checks, migration order, or source-presence
requirements. An optional target can be absent from a particular build. Cycles
of optional references are allowed; mandatory cycles remain errors. Discovery
rejects malformed arrays/IDs, duplicates, self-references, and overlap with
mandatory prerequisites. Since absent targets are legal, a well-formed typo
cannot always be distinguished from an intentionally absent component.

Declare an optional reference only after verifying the relevant route, plugin,
hook or UI checks availability. This metadata **does not implement a guard**,
excuse unguarded SQL/foreign keys, or permit a static import of source that might
be removed. Existing import and table-link rules are unchanged. Optional
structural coupling remains visible in audit notes and raw evidence.

The Components page shows required lists and optional lists separately, including
enabled/disabled/not-installed labels for optional targets. These labels report
component state, not schema readiness or integration health. Missing optional
source never prevents using the base component.

The repeatable audit includes both lists, removes declared optional edges from
the undeclared column, and preserves observed optional edges separately in JSON.
Do not convert unresolved coupling into an optional declaration just to reduce
the number of audit findings.

# Component dependencies

Bulk Messaging (`components/bulk/`) has no hard optional-component
prerequisites. Worker/contact lists and the two compliance report hosts are
soft consumers through browser contributions and scoped hooks, not reverse
dependents. Their reporting/selection authority remains available without
Bulk Messaging. Ledger remains the report/token prerequisite, not a
prerequisite for ordinary bulk authoring.

Contract (`components/contract/`) has no mandatory optional-component
prerequisite. Its real reverse dependents remain Contract Chat (and Foray),
grievance linking, BAO and BAO's temporary S1 migration. The extraction's
declaration-derived cumulative omission also removes Bulk Messaging and Card
Check without removing the retained worker/employer/grievance hosts. See
[Contract verification](../../components/contract/docs/extraction-verification.md).

**Audience:** component developers and upgrade operators. **Update when:**
dependency declaration, discovery, prerequisite reporting or enforcement changes.
Declaration rules are maintained; inventories/verification reflect their stated
snapshot. Run the existing audit for a new inventory rather than assuming this
prose is live output.

## Explicit pre-upgrade saved-prerequisite report

Before installing an upgrade, use its source checkout and the target
deployment's normal database configuration to run:

```sh
npm run components:prerequisites
# Usage without connecting to a database:
npm run components:prerequisites -- --help
```

Run this **before starting the upgraded application**, including when the
saved settings would prevent the new application from starting. The command
does not start the server or load application startup, migrations, lifecycle
operations, cron jobs, or queue consumers. It reads the saved `components`
variable and public base-table names in one repeatable, read-only transaction.
It uses the upgrade's existing component declarations and the same dependency
readiness rule used by enable operations, not the runtime component cache.
An absent settings row uses declared defaults; malformed saved flags are an
error, not a silent fallback.

The report checks enabled components and their transitive prerequisites:

- Disabled providers are unavailable even if their tables and data remain.
- Missing declared tables are listed for enabled components and required
  disabled providers. Disabled unrelated components need no tables.
- Enable/repair reference order puts prerequisites first, including
  already-ready providers for context. Follow supported component procedures;
  simply changing a saved flag does not restore a missing table.
- The alternative disable order includes affected enabled components only,
  with dependents first. These are explicit alternatives for an administrator,
  not actions taken by the report. Retaining tables does not waive dependencies.

Exit codes: **0** means these checks passed, **1** means unavailable saved
prerequisites were found, and **2** means readiness could not be determined
(for example, database access failed or saved settings are invalid).
Re-run after corrections. For BAO, resolve Facilities, Elections and Scan
before installing the upgrade; do not start the upgraded app to run the report.

This is **not** a deployment source-omission preview, a full schema drift or
migration audit, or a guarantee of upgrade success. Use the declarations from
the intended upgrade, with dependencies already installed and component
discovery current from normal checkout/build preparation. It never changes
saved settings, pushes schema, runs migrations, or processes/replays queued
work. It does not repair or extract Trust components.

Every component — defined in core (`shared/components.ts`) or in its own
`components/<id>/` directory — declares the components it depends on in ONE
place: the top-level `dependsOnComponents` of its definition. There is no
second list; `schemaManifest.dependsOnComponents` no longer exists and discovery
refuses it.

That one list is read by:

| Reader | Rule |
| --- | --- |
| Discovery (`scripts/optional-components.ts`, runs before dev, check, build, lint, migrations) | A core component may depend only on core components. An optional component may depend on core or on another **present** optional component. Unknown IDs, self-dependencies and cycles are errors. Removing a directory while a dependent remains fails with `Component "X" depends on component "Y", but components/Y is not present. Restore it, or remove "X" too.` |
| Enable flow (`PUT /api/components/config/:id`, `enableComponentSchema`, `repairComponentSchema`) | Refuses (409) unless every listed component is enabled and its declared tables exist. Applies to every component, schema-managing or not. |
| Boot migration runner | Runs per-component migrations dependencies first. |
| `component-imports` lint rule | Reports undeclared hard dependencies: imports, foreign keys, and raw SQL naming another component's declared tables. |

Dependencies are component IDs only — never a capability or provider name.
No component pair has bespoke pairing code: EDI → SFTP is an ordinary
declaration.

## The dotted-ID hierarchy is not a dependency

`dispatch.asi` sits under `dispatch` by name only. The dotted prefix (and the
`category` field) groups components for display; it implies **no** dependency,
is not checked at build or enable time, and nothing at runtime derives
behaviour from it (`getParentComponentId` / `getAncestorComponentIds` /
`getDescendantComponentIds` have no runtime callers). Several dotted parents
are not even components (for example `trust.benefits.eligibility` or `worker`).

When a child really needs its parent, it declares the parent in
`dependsOnComponents` like any other dependency (for example `dispatch.fore`,
`grievance.settlement`, `internationalization.weglot`). A child whose
features merely run inside the parent's flows (an eligibility plugin, a tab on
a parent page, a route guarded by `requireComponent(parent)`) is a soft link.

## Classifications

- **hard** — declared; blocks build (presence) and enable.
- **soft** — gated at runtime (`requireComponent`, `isComponentEnabled*`,
  plugin `requiredComponent`, existence-guarded SQL, contribution slots) and
  safe when the other component is absent or off.
- **to fix** — neither declared nor gated; requires an owner decision before
  changing component availability.

`npx tsx scripts/dev/check-component-imports.ts --audit` prints the
table-level inventory below (foreign keys, raw SQL, Drizzle table imports) from
current source.

## Declared dependencies (updated 2026-12-05)

### Hard — declared

| Component | Depends on | Evidence |
| --- | --- | --- |
| `dispatch.facility` (core) | `dispatch`, `facility` | FKs from `dispatch_job_facility` |
| `edls` | `dispatch.job_group`, `facility`, `event`, `worker.tos` | FKs, queries, Events and EDLS-owned absence scheduling integration |
| `dispatch.bullpen`, `dispatch.department`, `dispatch.fore` | `dispatch` | FKs into `dispatch_jobs`, migrations, queries |
| `dispatch.asi`, `dispatch.dnc`, `dispatch.eba`, `dispatch.hfe`, `dispatch.ban`, `dispatch.singleshift` | `dispatch` | owner-confirmed functional dependencies; these features require dispatch even without an FK |
| `trust.benefits` | `trust.providers`, `trust.elections`, `worker.relations` | provider FK and owner-approved elections/relationship prerequisites |
| `trust.providers.login` | `trust.providers` | provider contact/account authority requires provider records, not a dotted-name parent |
| `trust.benefits.scan` | `trust.benefits`, `trust.elections`, `worker.relations` | benefit eligibility scanning, election policy resolution, queue discovery and covered relationships |
| `trust.benefits.eligibility.exemptions` | `trust.benefits` | owner-confirmed functional dependency: benefit eligibility plugin exemptions |
| `sitespecific.bao` | `ledger`, `trust.benefits`, `trust.providers`, `trust.providers.edi`, `worker.relations`, `facility`, `trust.elections`, `trust.benefits.scan`, `trust.benefits.eligibility.exemptions`, `contract`, `dispatch`, `event` | existing functional prerequisites plus owner-approved Contracts, Dispatch and Events; no disabled retained-data exception |
| `sitespecific.btu` | `bargainingunits` | Card Check is a local prerequisite of Organizing and Card Check integrations, not of all BTU |
| `sitespecific.gbhet.legal` | `sitespecific.gbhet`, `ledger`, `trust.benefits`, `dispatch` | existing prerequisites plus owner-approved Dispatch |
| `sitespecific.gbhet.shifts` | `sitespecific.gbhet`, `ledger`, `bargainingunits`, `dispatch` | existing prerequisites plus owner-approved Bargaining Units and Dispatch |
| `sitespecific.t631.interviews` | `dispatch`, `dispatch.facility` | dispatch job queries and owner-approved Dispatch Facilities prerequisite |
| `grievance.contract` | `grievance`, `contract` | FKs into `grievances`, `contract_sections`; client calls `/api/grievances` |
| `grievance.settlement` | `grievance` | FK into `grievances`; client calls `/api/grievances` |
| `trust.providers.edi` | `system.sftp.client`, `worker.relations`, `trust.benefits`, `trust.providers` | SFTP subsidiary FK; benefit-driven membership and covered relationships; dashboard reads Trust Providers unconditionally |
| `worker.certifications` | `worker.skills` | imports and schema link |
| `worker.tos` | — | standalone absence records, worker tab, banner and reminders; no EDLS dependency |
| `worker.aat` | `edls` | imports EDLS hooks/storage |
| `worker.ratings` | `edls`, `dispatch` | EDLS integration and owner-approved Dispatch prerequisite |
| `worker.steward` | `bargainingunits` | owner-approved Bargaining Units prerequisite |
| `trust.elections` | `worker.relations` | owner-approved relationship tracking prerequisite |
| `sitespecific.freeman` | `edls` | queries and raw SQL on EDLS tables |
| `sitespecific.freeman.edls_migrate` | `edls`, `sitespecific.freeman` | imports EDLS storage |
| `sitespecific.t631.client` | `edls`, `worker.tos`, `worker.aat`, `dispatch`, `dispatch.job_group`, `facility` | imports and owner-approved direct scheduling prerequisites |
| `contract.chat` | `contract` | contract-scoped chat |
| `contract.chat.foray` | `contract.chat` | provider for contract chat |
| `internationalization.weglot` | `internationalization` | provider for translation |

The owner permanently excludes `sitespecific.bao.s1migration` and
`sitespecific.freeman.edls_migrate` from dependency cleanup and review. Their
existing declarations and raw audit evidence remain intact; the exclusion is
not a bypass of discovery, lint or dependency enforcement.

These declarations do not change saved component settings. The existing
`/config/components` built-in help remains accurate: it instructs administrators
to inspect the dynamic prerequisite list, enable prerequisites separately,
and disable dependents before prerequisites. No help copy changes are needed
because those actions, labels and readiness meanings are unchanged.

### Standalone Time Off Sick

The owner requires `edls -> worker.tos`, never the reverse. EDLS owns the
`/edls/tos` scheduling page, `/api/edls/tos`, its menu entry and its EDLS settings,
assignment and supervisor enrichment. URLs, access policies and both API
component guards are preserved. The combined scheduling/absence seed tool stays
in EDLS.

Time Off Sick owns absence records and their worker APIs, the worker employment
tab, configuration, banner and reminders. It has no scheduling prerequisite.
Disabling or removing EDLS does not require removing Time Off Sick; the usual
reverse-dependency rules still apply to other components that require EDLS.
The EDLS-owned `system:edls-absence-scheduling` built-in help explains this
boundary on `/edls/tos`.

Covered transitively (no new declaration): `sitespecific.freeman` and
`sitespecific.freeman.edls_migrate` import the `dispatch_job_group` and
`facilities` Drizzle tables. Both reach them only through EDLS sheets, and
`edls` hard-depends on `dispatch.job_group` and `facility`, so neither can be
present or enabled without them. `passport-export` also gates the job-group
read with `isComponentEnabledSync("dispatch.job_group")`.

### Soft — runtime-gated

| From | To | Gate |
| --- | --- | --- |
| `dispatch.ban` | `dispatch.facility`, `dispatch.singleshift` | `isComponentEnabled` checks in the facility-ban plugin and verify script |
| `debug` | `dispatch` | eligible-workers SQL route guarded by `requireComponent("dispatch")` (it imports the core `worker_dispatch_status` table and core dispatch eligibility query) |
| `worker.steward` | `sitespecific.btu` | BTU steward-attendance charge plugin and BTU building-rep wizard declare `requiredComponent: "sitespecific.btu"` |
| `sitespecific.t631.client`, `sitespecific.freeman.edls_migrate`, `worker.*`, `contract.chat` | their declared parents | additionally gate routes with `requireComponent` (belt and braces on top of the hard declaration) |
| core | every optional component | core reaches optional components only through generated registration modules, alter hooks, contribution slots and component-enabled checks (enforced by the import rule) |
| core `configuration-revision-ddl` | `trust.providers.edi` | existence-guarded trigger table name for `plugin_configs_trust_provider_edi` (documented retained-data exception) |
| core historical migrations | component tables | authored global migrations that are existence-guarded or scoped to the component's migration runner |

Core-defined components without their own directory (for example `dispatch`,
`sitespecific.btu`) have their code in core. Core references to
their tables are their own code and cannot be attributed statically; the
`--audit` listing shows them as `(core) -> <component>`. They become checkable
when the component moves into its own directory.

### Owner decisions (2026-11-26)

All four previously pending questions are resolved:

1. **`dispatch.ban` → `dispatch`** is declared. The original ungated-script
   finding was stale: the script now lives at
   `components/dispatch.ban/scripts/verify-dispatch-eligibility-enforcement.ts`
   and checks that dispatch, ban and single-shift are enabled before querying
   dispatch tables. Keep that runtime preflight in addition to the declaration.
2. **Steward import stays with its owner**, rather than being retired:
   `components/worker.steward/scripts/import-stewards.ts`. Run it with
   `npx tsx components/worker.steward/scripts/import-stewards.ts <steward-csv-path>`.
   Its SQL on `worker_steward_assignments` is now an owner-local reference;
   removing the component removes the tool too. The old core oneoff is removed,
   not kept as a forwarding script.
3. **All six reviewed dispatch children require dispatch**:
   `dispatch.asi`, `dispatch.dnc`, `dispatch.eba`, `dispatch.hfe`,
   `dispatch.ban`, and `dispatch.singleshift` now declare it, like
   `dispatch.bullpen`, `dispatch.department`, and `dispatch.fore`.
   Functional requirements, not only foreign keys, justify a hard dependency.
   Existing route and plugin gates remain as additional protection.
4. **Both benefit children require `trust.benefits`**:
   `trust.benefits.eligibility.exemptions` and `trust.benefits.scan` declare it
   in their discovered definitions. Exemptions act on benefit eligibility plugins;
   the scan runs benefit eligibility.

These are explicit declarations, not a change to the dotted-ID hierarchy
rule. They do not automatically enable components or change saved settings.
There are no remaining owner-review items from this audit.

### Benefit Scan Elections prerequisite (2026-12-04)

Benefit Scan (`trust.benefits.scan`) directly requires both Trust Benefits
(`trust.benefits`) and Trust Elections (`trust.elections`). Scan policy resolution
and queue discovery unconditionally consume elections, so the owner chose a
declared prerequisite rather than an election-free fallback or an additional
runtime-only check. Both Scan and Elections are core-defined; Elections is not
owned by Provider Data Interchange (`trust.providers.edi`), and scanning does not
require EDI.

The existing enable checks refuse Scan when either prerequisite is disabled or
its declared tables are missing, identifying the unavailable prerequisite.
Elections cannot be disabled while Scan is enabled, even when retaining data;
administrators must disable Scan first. Scan does not manage its own schema, so
the existing schema-repair operation is not applicable to it and refuses without
changes. This declaration does not automatically enable components, alter saved
settings, or change scan runtime behavior.

### BAO availability decision (2026-12-04)

The owner explicitly requires Facilities (`facility`), Trust Elections
(`trust.elections`), and Trust Benefit Scan (`trust.benefits.scan`) to be
installed and enabled for BAO. This applies across
facility options, geographic configuration validation and evaluation, and all
election-backed BAO consumers, including COBRA lifecycle evaluation. Existing
caller-specific authorization and component gates remain in force. The BAO
facility-options alias that bypassed Facilities availability is removed; the
ordinary authenticated Facilities options route supplies the same records.
BAO enqueues benefit rescans after employer industry changes and consumes scan
status and coverage history. The owner chose requiring Scan rather than a
scan-disabled or historical-only BAO mode.

The single dependency declaration governs source discovery, enable readiness
and reverse disable checks. Missing source is a discovery/build error; enabling
requires an enabled provider with its declared tables present. A fresh disabled
provider without tables and a disabled provider retaining rows both fail that
requirement. Retaining data does not permit disabling a provider while BAO is
enabled. No settings are automatically enabled and no retained rows are deleted.
BAO also checks these three providers against the same declaration
at startup before starting its listeners: an already-enabled installation with
unavailable Facilities, Trust Elections, or Trust Benefit Scan refuses startup instead of continuing
with partial coverage or billing behavior. Enable these providers before
upgrading such an installation, including enabling Benefit Scan before this
upgrade. To disable Scan, first disable BAO and any other enabled dependents,
even when retaining data; there is no automatic cascade. This requirement does
not change scan scheduling, eligibility, billing, or queue processing and does
not clean up or replay queued work. Other, pre-existing dependencies retain their
existing lifecycle behavior; this decision does not add unrelated startup refusals.

### Eligibility Exemptions source ownership

Eligibility Exemptions is discovered from its own directory and requires
Trust Benefits. BAO declares Exemptions because its appeal outcomes, case
routes and import wizards call the exemption storage API and interpret its
provenance. The temporary BAO S1 migration retains its existing direct
Exemptions prerequisite. Remove the declared reverse dependency closure with
Exemptions, not the prerequisite by itself. Neither Exemptions nor Elections
acquires a Scan dependency: exemption evidence invalidates coverage through
the Benefits host's evidence-range hook, which an available Scan consumes.

### EDI Providers availability decision (2026-12-04)

Provider Data Interchange requires Trust Providers to be enabled, even when a
disabled Providers installation retains its data. The single declaration above
supplies the Components prerequisite display, enable readiness and reverse-disable
refusal. Enable Trust Providers before EDI; disable EDI before Trust Providers.
BAO already requires EDI and therefore gains Providers transitively, without a
redundant direct edge. Disable BAO first if it prevents disabling EDI.

An already-enabled EDI installation checks only this newly approved Providers
requirement at startup through the existing lifecycle checker and error formatter.
Enable Trust Providers before upgrading an inconsistent installation (or explicitly
disable EDI and its dependents). A refusal propagates through application bootstrap
and leaves the boot-status gate closed, rather than serving EDI functionality.
Disabled EDI adds no startup blocker. This is not a global startup dependency
policy and does not add startup enforcement for EDI's pre-existing dependencies.
No settings, retained data, membership rules, delivery behavior or runtime gates
are changed automatically.

### Benefit Scan source ownership

Scan retains its approved direct Benefits and Elections prerequisites. S1
migration declares Scan directly because it resets Scan-owned queues and uses
Scan execution helpers; BAO already declares it for real rescan behavior.
Neither EDI nor worker relationships gains a mandatory Scan dependency.

The worker host offers `worker.relationship-owners.query` for bounded SQL
population resolution. Relationships supplies its owning-worker query; Scan
does not name or load relationship tables. Missing authority refuses a scan
population that has retained dependent coverage, without inventing identities.

Benefits owns decision-evidence and termination-replay hooks. Scan supplies its
queue reads and per-person saved snapshots through them; EDI consumes the
Benefits contract. Unavailable replay refuses replacement and retains saved
endings. The termination evidence producer requires both Benefits and Scan.
The exact legacy Scan table names in the retained-ownership compatibility
catalog are historical data only, not executable component behavior.

### Historical conditional SQL is not a runtime prerequisite

Three old migrations conditionally repair the `trust_wmb.source_relation_id`
foreign key: Benefits-owned global migration 1137, Benefits migration 003 and
the retained, currently undiscovered worker-relationships migration 001.
Global 1137 also conditionally reads retained elections for its historical
backfill. Their SQL checks the optional tables' physical existence. None is
live relationship or election authority, and none justifies a runtime
dependency cycle. Their scopes, versions and discovery status are unchanged.

Benefits owns its ten exclusively scoped historical global migrations through
`coreMigrations`; ownership does not turn them into component-version migrations.
Mixed global migration 1145 remains core: its employer-contact change always
runs, while the provider-contact change runs only when that table exists.
Missing Benefits tables are skipped before any of their historical DDL or
backfills, including creation of the benefit color-options table.

Each owner records its exact migration file, target table and reason in its
existing developer-check declaration. The import audit permits only the named
raw SQL reference in an owner-local migration; ordinary queries, schema FKs,
other files and stale declarations are not exempt. Checking the SQL directly
keeps these historical declarations valid when the target source is absent.
