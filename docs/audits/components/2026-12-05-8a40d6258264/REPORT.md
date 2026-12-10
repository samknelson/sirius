# Component relocation and dependency audit

Date: 2026-12-05. Reviewed revision: `8a40d62582641c9c76fb60c86c4f8d7d76be5f04`.

69 components; 4325 source files scanned. Source-only structural audit, not enabled-state or removal/startup verification.

## Reading the table

- **Fully moved out of core:** a component directory with runtime source, no core registration and no observed non-generated core runtime/tool references.
- **Moved but still referenced in core:** directory source exists, but core registration or core code references remain. A reference may be a legitimate guard/compatibility link, not a removal blocker.
- **Not moved:** no directory, or only a transitional manifest without runtime implementation.
- **Declared:** direct top-level `dependsOnComponents` only. Parents/transitive dependencies are not treated as direct declarations.
- **Undeclared dependencies / references:** observed imports (including types/barrels), storage/table use, or exact component-ID literals absent from that direct list. **?** means only ID mentions were found: a review candidate, not proof of functional dependency. Other links also require checking runtime guards before changing declarations.
- Runtime and tool code determine the table. Generated bridges, tests and historical migrations are retained in evidence but do not determine status/dependency cells. Comments/docs/scratch are not scanned. The audit generator excludes itself.
- Unmoved core ownership uses declared schema paths and an explicit longest-prefix map. Shared core files with no defensible owner stay unattributed; the evidence retains their inbound references instead of inventing component dependencies.
- Dynamic/computed imports/IDs, storage aliases/destructuring and non-literal SQL may escape detection. See JSON evidence for unresolved imports and namespace ambiguities. A blank cell is “none detected,” not a proof of independence.

## Components

| Component | Status | Declared dependencies | Undeclared dependencies / references | Notes |
| --- | --- | --- | --- | --- |
| bargainingunits | Not moved | — | cardcheck, ledger | Definition/implementation remains in core; Core references: 25 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| bookmark | Fully moved out of core | — | — | 16 runtime source files in directory |
| bulk | Not moved | — | cardcheck | Definition/implementation remains in core; Core references: 37 runtime, 5 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| cardcheck | Not moved | — | — | Definition/implementation remains in core; Core references: 106 runtime, 2 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| contract | Not moved | — | — | Definition/implementation remains in core; Core references: 39 runtime, 5 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| contract.chat | Fully moved out of core | contract | — | 16 runtime source files in directory |
| contract.chat.foray | Fully moved out of core | contract.chat | contract ? | 4 runtime source files in directory; ID mentions only: contract |
| debug | Moved but still referenced in core | — | dispatch | 15 runtime source files in directory; Core references: 3 runtime, 0 tools |
| dispatch | Not moved | — | dispatch.facility, dispatch.job_group, employer.company, facility | Definition/implementation remains in core; Core references: 203 runtime, 34 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| dispatch.asi | Fully moved out of core | dispatch | — | 10 runtime source files in directory |
| dispatch.ban | Fully moved out of core | dispatch | dispatch.facility ?, dispatch.singleshift ?, facility ? | 7 runtime source files in directory; ID mentions only: dispatch.facility, dispatch.singleshift, facility |
| dispatch.bullpen | Fully moved out of core | dispatch | — | 8 runtime source files in directory |
| dispatch.department | Moved but still referenced in core | dispatch | — | 15 runtime source files in directory; Core references: 0 runtime, 1 tools |
| dispatch.dnc | Fully moved out of core | dispatch | — | 16 runtime source files in directory |
| dispatch.eba | Fully moved out of core | dispatch | — | 17 runtime source files in directory |
| dispatch.facility | Not moved | dispatch, facility | — | Definition/implementation remains in core; Core references: 15 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| dispatch.fore | Fully moved out of core | dispatch | bulk, event ? | 15 runtime source files in directory; ID mentions only: event |
| dispatch.hfe | Fully moved out of core | dispatch | — | 12 runtime source files in directory |
| dispatch.job_group | Not moved | — | — | Definition/implementation remains in core; Core references: 21 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| dispatch.singleshift | Fully moved out of core | dispatch | — | 3 runtime source files in directory |
| edls | Fully moved out of core | dispatch.job_group, facility | event ?, worker.tos | 95 runtime source files in directory; ID mentions only: event |
| employer.company | Not moved | — | — | Definition/implementation remains in core; Core references: 52 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| employer.login | Fully moved out of core | — | — | 1 runtime source files in directory |
| event | Not moved | — | ledger | Definition/implementation remains in core; Core references: 31 runtime, 1 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| facility | Not moved | — | — | Definition/implementation remains in core; Core references: 48 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| grievance | Fully moved out of core | — | bargainingunits ?, event ? | 53 runtime source files in directory; ID mentions only: bargainingunits, event |
| grievance.contract | Fully moved out of core | contract, grievance | — | 10 runtime source files in directory |
| grievance.settlement | Fully moved out of core | grievance | — | 16 runtime source files in directory |
| internationalization | Fully moved out of core | — | — | 1 runtime source files in directory |
| internationalization.weglot | Fully moved out of core | internationalization | — | 3 runtime source files in directory |
| ledger | Not moved | — | ledger.payment.batch | Definition/implementation remains in core; Core references: 124 runtime, 39 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| ledger.dummy_gateway | Not moved | — | — | Definition/implementation remains in core; Core references: 2 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| ledger.payment.batch | Not moved | — | — | Definition/implementation remains in core; Core references: 26 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| ledger.stripe | Not moved | — | — | Definition/implementation remains in core; Core references: 3 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| sitespecific.bao | Fully moved out of core | facility, ledger, trust.benefits, trust.benefits.eligibility.exemptions, trust.benefits.scan, trust.elections, trust.providers, trust.providers.edi, worker.relations | contract ?, dispatch ?, event ? | 257 runtime source files in directory; ID mentions only: contract, dispatch, event |
| sitespecific.bao.s1migration | Fully moved out of core | cardcheck, sitespecific.bao, trust.benefits, trust.benefits.eligibility.exemptions, trust.benefits.scan, trust.elections, worker.relations | bulk ?, debug ?, employer.company ?, facility ?, ledger, ledger.dummy_gateway ?, ledger.payment.batch ?, ledger.stripe ?, system.sftp.client ?, trust.providers, trust.providers.edi ?, trust.providers.login ? | 26 runtime source files in directory; ID mentions only: bulk, debug, employer.company, facility, ledger.dummy_gateway, ledger.payment.batch, ledger.stripe, system.sftp.client, trust.providers.edi, trust.providers.login |
| sitespecific.btu | Not moved | — | bargainingunits, cardcheck | Definition/implementation remains in core; Core references: 76 runtime, 2 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| sitespecific.btu.political | Not moved | — | — | Definition/implementation remains in core; Core references: 19 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| sitespecific.freeman | Fully moved out of core | edls | dispatch.job_group, facility | 26 runtime source files in directory |
| sitespecific.freeman.authorization | Fully moved out of core | — | — | 9 runtime source files in directory |
| sitespecific.freeman.edls_migrate | Fully moved out of core | edls, sitespecific.freeman | dispatch.job_group, event ?, facility | 18 runtime source files in directory; ID mentions only: event |
| sitespecific.gbhet | Fully moved out of core | — | — | 2 runtime source files in directory |
| sitespecific.gbhet.legal | Fully moved out of core | ledger, sitespecific.gbhet, trust.benefits | dispatch ? | 55 runtime source files in directory; ID mentions only: dispatch |
| sitespecific.gbhet.pension | Fully moved out of core | ledger, sitespecific.gbhet | — | 22 runtime source files in directory |
| sitespecific.gbhet.shifts | Fully moved out of core | ledger, sitespecific.gbhet | bargainingunits, dispatch ? | 17 runtime source files in directory; ID mentions only: dispatch |
| sitespecific.hta | Fully moved out of core | dispatch, employer.company | — | 13 runtime source files in directory |
| sitespecific.t631 | Fully moved out of core | — | contract.chat ?, dispatch ?, employer.company ?, facility ?, grievance ? | 2 runtime source files in directory; ID mentions only: contract.chat, dispatch, employer.company, facility, grievance |
| sitespecific.t631.client | Fully moved out of core | edls, worker.aat, worker.tos | dispatch.job_group, facility | 24 runtime source files in directory |
| sitespecific.t631.interviews | Fully moved out of core | dispatch | bulk, dispatch.facility | 21 runtime source files in directory |
| system.mask_mode | Not moved | — | — | Definition/implementation remains in core; Core references: 3 runtime, 0 tools; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| system.session_history | Fully moved out of core | — | — | 14 runtime source files in directory |
| system.sftp.client | Fully moved out of core | — | — | 17 runtime source files in directory |
| trust.benefits | Moved but still referenced in core | trust.providers | cardcheck, ledger, trust.elections ?, worker.relations | 118 runtime source files in directory; Core references: 2 runtime, 0 tools; ID mentions only: trust.elections |
| trust.benefits.eligibility.exemptions | Moved but still referenced in core | trust.benefits | — | 15 runtime source files in directory; Core references: 1 runtime, 0 tools |
| trust.benefits.scan | Moved but still referenced in core | trust.benefits, trust.elections | sitespecific.gbhet.legal ?, worker.relations | 35 runtime source files in directory; Core references: 1 runtime, 0 tools; ID mentions only: sitespecific.gbhet.legal |
| trust.elections | Moved but still referenced in core | — | trust.benefits ?, worker.relations | 28 runtime source files in directory; Core references: 1 runtime, 0 tools; ID mentions only: trust.benefits |
| trust.providers | Moved but still referenced in core | — | ledger | 46 runtime source files in directory; Core references: 1 runtime, 0 tools |
| trust.providers.edi | Moved but still referenced in core | system.sftp.client, trust.benefits, trust.providers, worker.relations | — | 60 runtime source files in directory; Core references: 0 runtime, 1 tools |
| trust.providers.login | Fully moved out of core | trust.providers | — | 10 runtime source files in directory |
| worker.aat | Fully moved out of core | edls | — | 15 runtime source files in directory |
| worker.badges | Fully moved out of core | — | — | 11 runtime source files in directory |
| worker.certifications | Fully moved out of core | worker.skills | — | 14 runtime source files in directory |
| worker.comms_compliance | Not moved | — | bargainingunits ?, sitespecific.btu.political, trust.benefits ? | Definition/implementation remains in core; Core references: 12 runtime, 0 tools; ID mentions only: bargainingunits, trust.benefits; Core ownership is path/schema-based; unattributed shared-core references are retained separately |
| worker.login | Fully moved out of core | — | — | 1 runtime source files in directory |
| worker.ratings | Fully moved out of core | edls | dispatch ? | 23 runtime source files in directory; ID mentions only: dispatch |
| worker.relations | Moved but still referenced in core | — | — | 17 runtime source files in directory; Core references: 0 runtime, 8 tools |
| worker.skills | Fully moved out of core | — | dispatch | 16 runtime source files in directory |
| worker.steward | Moved but still referenced in core | — | bargainingunits, event, ledger, sitespecific.btu | 31 runtime source files in directory; Core references: 4 runtime, 0 tools |
| worker.tos | Fully moved out of core | edls | — | 19 runtime source files in directory |

## Reproduce and inspect

Run `npx tsx scripts/tools/audit-components.ts` from the repository. Every run saves a new snapshot; no prior audit is overwritten. `report.json` contains the same rows, and `evidence.json` contains file/line/type for every observation plus ownership rules, exclusions and source hashes. Commit the actual snapshot files after reviewing them; HTML/Library metadata alone is not retention.
