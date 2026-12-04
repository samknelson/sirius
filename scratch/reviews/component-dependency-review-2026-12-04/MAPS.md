# Complete component adjacency maps

Snapshot: `36910fb24210c4db2b623372730d9a5088901c3f`. 69 components.

Direction: consumer → provider. — means no extracted neighbors.

The observed map contains source-level candidates, not confirmed mandatory
prerequisites. Read REPORT.md for manual dispositions and extraction limits.
In particular it includes shared-helper and dormant-code false positives.

## Declared direct dependencies

| Component | Providers |
| --- | --- |
| `bargainingunits` | — |
| `bookmark` | — |
| `bulk` | — |
| `cardcheck` | — |
| `contract` | — |
| `contract.chat` | `contract` |
| `contract.chat.foray` | `contract.chat` |
| `debug` | — |
| `dispatch` | — |
| `dispatch.asi` | `dispatch` |
| `dispatch.ban` | `dispatch` |
| `dispatch.bullpen` | `dispatch` |
| `dispatch.department` | `dispatch` |
| `dispatch.dnc` | `dispatch` |
| `dispatch.eba` | `dispatch` |
| `dispatch.facility` | `dispatch`, `facility` |
| `dispatch.fore` | `dispatch` |
| `dispatch.hfe` | `dispatch` |
| `dispatch.job_group` | — |
| `dispatch.singleshift` | `dispatch` |
| `edls` | `dispatch.job_group`, `facility` |
| `employer.company` | — |
| `employer.login` | — |
| `event` | — |
| `facility` | — |
| `grievance` | — |
| `grievance.contract` | `grievance`, `contract` |
| `grievance.settlement` | `grievance` |
| `internationalization` | — |
| `internationalization.weglot` | `internationalization` |
| `ledger` | — |
| `ledger.dummy_gateway` | — |
| `ledger.payment.batch` | — |
| `ledger.stripe` | — |
| `sitespecific.bao` | `ledger`, `trust.benefits`, `trust.providers.edi`, `worker.relations`, `facility`, `trust.elections` |
| `sitespecific.bao.s1migration` | `sitespecific.bao`, `cardcheck`, `trust.benefits`, `trust.benefits.eligibility.exemptions`, `trust.elections`, `worker.relations` |
| `sitespecific.btu` | — |
| `sitespecific.btu.political` | — |
| `sitespecific.freeman` | `edls` |
| `sitespecific.freeman.authorization` | — |
| `sitespecific.freeman.edls_migrate` | `edls`, `sitespecific.freeman` |
| `sitespecific.gbhet` | — |
| `sitespecific.gbhet.legal` | `sitespecific.gbhet`, `ledger`, `trust.benefits` |
| `sitespecific.gbhet.pension` | `sitespecific.gbhet`, `ledger` |
| `sitespecific.gbhet.shifts` | `sitespecific.gbhet`, `ledger` |
| `sitespecific.hta` | `dispatch`, `employer.company` |
| `sitespecific.t631` | — |
| `sitespecific.t631.client` | `edls`, `worker.tos`, `worker.aat` |
| `sitespecific.t631.interviews` | `dispatch` |
| `system.mask_mode` | — |
| `system.session_history` | — |
| `system.sftp.client` | — |
| `trust.benefits` | — |
| `trust.benefits.eligibility.exemptions` | `trust.benefits` |
| `trust.benefits.scan` | `trust.benefits` |
| `trust.elections` | — |
| `trust.providers` | — |
| `trust.providers.edi` | `system.sftp.client`, `worker.relations`, `trust.benefits` |
| `trust.providers.login` | — |
| `worker.aat` | `edls` |
| `worker.badges` | — |
| `worker.certifications` | `worker.skills` |
| `worker.comms_compliance` | — |
| `worker.login` | — |
| `worker.ratings` | `edls` |
| `worker.relations` | — |
| `worker.skills` | — |
| `worker.steward` | — |
| `worker.tos` | `edls` |

## Source-observed dependencies

| Component | Providers |
| --- | --- |
| `bargainingunits` | `cardcheck` |
| `bookmark` | — |
| `bulk` | `cardcheck` |
| `cardcheck` | `bargainingunits`, `sitespecific.btu` |
| `contract` | — |
| `contract.chat` | — |
| `contract.chat.foray` | `contract.chat` |
| `debug` | `dispatch` |
| `dispatch` | `dispatch.facility`, `dispatch.job_group`, `facility` |
| `dispatch.asi` | `dispatch` |
| `dispatch.ban` | `dispatch` |
| `dispatch.bullpen` | `dispatch` |
| `dispatch.department` | `dispatch` |
| `dispatch.dnc` | `dispatch` |
| `dispatch.eba` | `dispatch` |
| `dispatch.facility` | `dispatch`, `facility` |
| `dispatch.fore` | `bulk`, `dispatch` |
| `dispatch.hfe` | `dispatch` |
| `dispatch.job_group` | — |
| `dispatch.singleshift` | `dispatch` |
| `edls` | `dispatch.job_group`, `facility`, `worker.tos` |
| `employer.company` | — |
| `employer.login` | — |
| `event` | `ledger` |
| `facility` | — |
| `grievance` | — |
| `grievance.contract` | `contract`, `grievance` |
| `grievance.settlement` | `grievance` |
| `internationalization` | — |
| `internationalization.weglot` | — |
| `ledger` | `ledger.payment.batch`, `trust.providers` |
| `ledger.dummy_gateway` | — |
| `ledger.payment.batch` | — |
| `ledger.stripe` | — |
| `sitespecific.bao` | `facility`, `ledger`, `trust.benefits`, `trust.benefits.eligibility.exemptions`, `trust.benefits.scan`, `trust.elections`, `trust.providers`, `trust.providers.edi`, `worker.relations` |
| `sitespecific.bao.s1migration` | `cardcheck`, `ledger`, `sitespecific.bao`, `trust.benefits`, `trust.benefits.eligibility.exemptions`, `trust.benefits.scan`, `trust.elections`, `trust.providers`, `worker.relations` |
| `sitespecific.btu` | `bargainingunits`, `cardcheck` |
| `sitespecific.btu.political` | — |
| `sitespecific.freeman` | `dispatch.job_group`, `edls`, `facility` |
| `sitespecific.freeman.authorization` | — |
| `sitespecific.freeman.edls_migrate` | `dispatch.job_group`, `edls`, `facility`, `sitespecific.freeman` |
| `sitespecific.gbhet` | — |
| `sitespecific.gbhet.legal` | `ledger`, `trust.benefits` |
| `sitespecific.gbhet.pension` | `ledger` |
| `sitespecific.gbhet.shifts` | `bargainingunits`, `ledger` |
| `sitespecific.hta` | `dispatch` |
| `sitespecific.t631` | — |
| `sitespecific.t631.client` | `dispatch.job_group`, `edls`, `facility`, `worker.aat`, `worker.tos` |
| `sitespecific.t631.interviews` | `bulk`, `dispatch`, `dispatch.facility` |
| `system.mask_mode` | — |
| `system.session_history` | — |
| `system.sftp.client` | — |
| `trust.benefits` | `trust.benefits.scan` |
| `trust.benefits.eligibility.exemptions` | — |
| `trust.benefits.scan` | `trust.benefits`, `trust.elections`, `worker.relations` |
| `trust.elections` | `trust.benefits` |
| `trust.providers` | `ledger` |
| `trust.providers.edi` | `system.sftp.client`, `trust.benefits`, `trust.providers`, `worker.relations` |
| `trust.providers.login` | — |
| `worker.aat` | `edls` |
| `worker.badges` | — |
| `worker.certifications` | `worker.skills` |
| `worker.comms_compliance` | `sitespecific.btu.political` |
| `worker.login` | — |
| `worker.ratings` | `edls` |
| `worker.relations` | — |
| `worker.skills` | `dispatch` |
| `worker.steward` | `bargainingunits`, `cardcheck`, `event`, `ledger`, `sitespecific.btu` |
| `worker.tos` | `edls` |
