# Storage consumer audit

**Audience:** maintainers reviewing source consumers, not deciding automatic removals.
**Snapshot:** 2026-12-05T16:31:09.113Z. **Source revision:** f72402e8a9710d97415592afbf79eee8d937387c.
**Source SHA-256:** a94be481db7760dad0f637164dc8d0ffbabd4699d728a297774dff9741bc17b2. **Deterministic analysis SHA-256:** 1c942eb5ec6ddf27e7cf67fdcab1aa32e7bc9c2887377469b95d727b533c2f30.

## Reproduce

```sh
npm run audit:storage
npm run audit:storage -- --check
npx tsx scripts/dev/lint.ts storage-consumers
npx tsx scripts/dev/storage-audit-fixtures.ts
```

Generation adds a new timestamped folder; it never overwrites history. Check mode
is read-only and bounded, uses the identical engine, and exits nonzero on parse
errors, nonconvergence or an empty inventory. Findings never fail the advisory.
Inventory ordering and analysis digest are stable on unchanged source; timestamp,
revision, working-tree state and cost are intentionally outside the analysis digest.

## Source and scope

4308 maintained source files across core, all physically present components,
client, shared, tests, scripts, component scripts, migrations, oneoffs and legacy tools.
Git tracked and nonignored untracked source is included, even disabled components.
Absent components, ignored scratch, build outputs, dependencies, declarations-only
files and consumers outside this checkout are excluded. The source manifest hashes
every scanned file, including this tool; the JSON records the complete file list.
No application module is imported, no code is executed from scanned files, and no
database, credentials, startup or network access is required.

Working-tree state at generation (not a clean-revision claim):

```text
M package.json
 M scripts/dev/lint.ts
?? scripts/dev/check-storage-consumers.ts
?? scripts/dev/storage-audit-fixtures.ts
?? scripts/tools/audit-storage.ts
?? scripts/tools/storage-audit/engine.ts
?? scripts/tools/storage-audit/tsconfig.json
```

## Count reconciliation and cost

223 recognized storage factories; 1730
unique concrete method implementations. Aliases and contracts do not create extra
implementation rows. 84 fallback definitions have unmapped
construction/exposure. All 1730 rows occur in exactly one primary
classification below. Categories have precedence: production direct call,
callback/reference, internal direct call, tool direct call, test direct call,
unresolved access/construction, no caller found. Mixed contexts remain in JSON.
Every row retains all observed callers and uncertainties, not just the sample here.

| Classification | Count |
| --- | --- |
| callback/reference consumers | 6 |
| internal-storage-only | 132 |
| no caller found | 72 |
| production consumers | 318 |
| test-only | 94 |
| tool/oneoff/migration-only | 6 |
| unresolved dynamic | 1102 |

Measured engine plus source collection: 34.739 seconds;
peak process RSS 2077 MiB (Node resourceUsage).
This is source binding, not the full application typecheck. See the companion
verification notes for the routine-lint cost decision and repeatability checks.

## Method and confidence

TypeScript parses files and binds lexical/import symbols with checkout-local
modules and standard ES types. The abstract interpreter follows returned factory objects, local variables,
named imports/reexports, aliases, destructuring, nested properties, spreads,
constant computed access, optional chaining, known logging wrappers, standalone
Storage-suffixed objects, constructor assignments and component assembly.
Factory return types and contextual object types link implementation members to
contract symbols. Actual storage arguments propagate to injected parameter symbols
and matching contract properties to a bounded fixed point (4 passes).
This supports structural slices such as PolicyResolutionStorage without blessing
unrelated objects just because their methods share a name.

Direct calls inside other storage methods count as callers, separately from
application consumers. References and bound callbacks count as source consumers,
not proof of invocation. Interfaces, type-only references, imports, exports,
construction and passive logging/denorm keys do not count as invocations.
Explicit executable hook bodies are scanned normally. Synthesized logging getters
are conditional uncertainty, not an invented direct caller. Unknown-key/reflective
access and opaque escapes retain scoped uncertainty for the affected object, not
every method in the repository.

## Coverage gaps and interpretation

- This is NOT a whole-program interpreter or entry-point reachability proof.
  No caller found means review candidate, never safe to delete.
- External package types are opaque; semantic diagnostics
  from intentionally missing dependencies are not a typecheck result.
- 28 unresolved local imports are listed
  verbatim in inventory.coverage.missingLocalImports. They include assets and
  unavailable/unsupported import shapes; these are coverage limits, not clean reads.
- 130 dynamic/escaped/synthesized sites are listed
  with location, context and source excerpt in inventory.coverage.dynamicSites.
- 2 unsupported construction observations are
  retained in inventory.coverage.unsupported. Factory-private method fallback rows
  are explicitly unmapped, not silently asserted public.
- Storage definitions are recognized in server/storage and component server/storage
  files/directories. Factories use create*Storage/createStorage; standalone objects
  use Storage suffixes. Class-based/nonconventional factories, assignment-built
  objects, custom wrapper return transformations and generated runtime methods
  require manual review. Source-file reconciliation is in the verification notes.
- Propagation unions actual arguments across call sites and contracts, not call
  paths. Assignment mutation, rest destructuring, arbitrary computed factories,
  reflective keys, higher-order return values and untyped framework dispatch can
  remain uncertain. A reference can be inert; no global liveness claim is made.
- Runtime component enablement and logging enablement are not evaluated. Exposure
  means source assembly, not runtime availability.
- Contract locations can include contextual declarations and implementation
  signatures; exact per-method confidence, exposure and evidence are in JSON.

## Complete classifications

## callback/reference consumers (6)

| Identity | Owner | Implementation | Evidence count | Representative evidence / confidence |
| --- | --- | --- | --- | --- |
| storage.contacts.updateName | core | server/storage/contacts.ts:1030 | 4 consumers; 55 uncertain | server/storage/contacts.ts:1245 (callback/reference, internal-storage); server/storage/facility/facilities.ts:284 (direct-call, internal-storage) |
| storage.contacts.updateBirthDate | core | server/storage/contacts.ts:1119 | 2 consumers; 55 uncertain | server/storage/contacts.ts:1248 (callback/reference, internal-storage); server/storage/workers.ts:1450 (direct-call, internal-storage) |
| storage.contacts.updateGender | core | server/storage/contacts.ts:1142 | 2 consumers; 55 uncertain | server/storage/contacts.ts:1249 (callback/reference, internal-storage); server/storage/workers.ts:1464 (direct-call, internal-storage) |
| storage.contacts.deleteContact | core | server/storage/contacts.ts:1196 | 3 consumers; 55 uncertain | server/storage/contacts.ts:1250 (callback/reference, internal-storage); server/storage/facility/facilities.ts:346 (direct-call, internal-storage) |
| storage.employers.updateEmployerPolicy | core | server/storage/employers/employers.ts:186 | 2 consumers; 55 uncertain | server/storage/database.ts:446 (bound-callback/reference, internal-storage); server/storage/employers/policy-history.ts:95 (direct-call, internal-storage) |
| storage.ledger.payments.settleOnline | ledger | server/storage/ledger.ts:951 | 1 consumers; 54 uncertain | tests/ledger/checkout-method-persistence.test.ts:234 (callback/reference, test) |

## internal-storage-only (132)

| Identity | Owner | Implementation | Evidence count | Representative evidence / confidence |
| --- | --- | --- | --- | --- |
| components/dispatch.eba/server/storage/dispatch/worker-eba.ts#createWorkerDispatchEbaStorage.get | dispatch.eba | components/dispatch.eba/server/storage/dispatch/worker-eba.ts:71 | 1 consumers; 6 uncertain | components/dispatch.eba/server/storage/dispatch/worker-eba.ts:57 (direct-call, internal-storage) |
| storage.dispatchJobFore.get | dispatch.fore | components/dispatch.fore/server/storage/dispatch/fore.ts:229 | 1 consumers; 8 uncertain | components/dispatch.fore/server/storage/dispatch/fore.ts:303 (direct-call, internal-storage) |
| storage.edlsAssignments.getAssignmentsForWorkerIds | edls | components/edls/server/storage/edls/assignments.ts:1000 | 1 consumers; 7 uncertain | components/edls/server/storage/edls/assignments.ts:619 (direct-call, internal-storage) |
| storage.edlsAssignments.getBySheetId | edls | components/edls/server/storage/edls/assignments.ts:481 | 1 consumers; 7 uncertain | components/edls/server/storage/edls/assignments.ts:455 (direct-call, internal-storage) |
| storage.edlsCrews.get | edls | components/edls/server/storage/edls/crews.ts:130 | 1 consumers; 8 uncertain | components/edls/server/storage/edls/assignments.ts:1282 (direct-call, internal-storage) |
| storage.edlsCrews.delete | edls | components/edls/server/storage/edls/crews.ts:166 | 1 consumers; 7 uncertain | components/edls/server/storage/edls/crews.ts:181 (direct-call, internal-storage) |
| storage.edlsCrews.getBySheetId | edls | components/edls/server/storage/edls/crews.ts:94 | 1 consumers; 7 uncertain | components/edls/server/storage/edls/crews.ts:178 (direct-call, internal-storage) |
| storage.edlsCrews.getBySheetIdWithRelations | edls | components/edls/server/storage/edls/crews.ts:99 | 1 consumers; 7 uncertain | components/edls/server/storage/edls/crews.ts:188 (direct-call, internal-storage) |
| storage.edlsSheets.getWithRelations | edls | components/edls/server/storage/edls/sheets.ts:424 | 1 consumers; 7 uncertain | components/edls/server/storage/edls/sheets.ts:403 (direct-call, internal-storage) |
| storage.workerEdls.getByWorker | edls | components/edls/server/storage/edls/workers.ts:40 | 2 consumers; 7 uncertain | components/edls/server/storage/edls/workers.ts:92 (direct-call, internal-storage); components/edls/server/storage/edls/workers.ts:109 (direct-call, internal-storage) |
| storage.workerEdls.setActive | edls | components/edls/server/storage/edls/workers.ts:68 | 1 consumers; 7 uncertain | components/edls/server/storage/edls/workers.ts:94 (direct-call, internal-storage) |
| storage.grievanceTimelineTemplates.listSteps | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:127 | 1 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:89 (direct-call, internal-storage) |
| storage.grievanceTimelineTemplates.getLogLabel | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:319 | 1 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:337 (direct-call, internal-storage) |
| storage.grievanceTimelineTemplates.get | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:75 | 3 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:87 (direct-call, internal-storage); components/grievance/server/storage/grievances/grievance-timeline-templates.ts:367 (direct-call, internal-storage) |
| storage.grievances.listRemedies | grievance | components/grievance/server/storage/grievances/grievances.ts:1044 | 1 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievances.ts:461 (direct-call, internal-storage) |
| storage.grievances.getLogLabel | grievance | components/grievance/server/storage/grievances/grievances.ts:1192 | 1 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievances.ts:1252 (direct-call, internal-storage) |
| storage.grievances.get | grievance | components/grievance/server/storage/grievances/grievances.ts:401 | 2 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievances.ts:1281 (direct-call, internal-storage); components/grievance/server/storage/grievances/grievances.ts:1290 (direct-call, internal-storage) |
| storage.grievances.listWorkers | grievance | components/grievance/server/storage/grievances/grievances.ts:557 | 1 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievances.ts:457 (direct-call, internal-storage) |
| storage.grievances.listEmployers | grievance | components/grievance/server/storage/grievances/grievances.ts:676 | 1 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievances.ts:458 (direct-call, internal-storage) |
| storage.grievances.listUsers | grievance | components/grievance/server/storage/grievances/grievances.ts:709 | 1 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievances.ts:459 (direct-call, internal-storage) |
| storage.grievances.getUserAssignment | grievance | components/grievance/server/storage/grievances/grievances.ts:799 | 2 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievances.ts:752 (direct-call, internal-storage); components/grievance/server/storage/grievances/grievances.ts:778 (direct-call, internal-storage) |
| storage.grievances.listComplaints | grievance | components/grievance/server/storage/grievances/grievances.ts:909 | 1 consumers; 7 uncertain | components/grievance/server/storage/grievances/grievances.ts:460 (direct-call, internal-storage) |
| storage.baoCases.isAssignableUser | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:530 | 2 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:547 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:724 (direct-call, internal-storage) |
| storage.baoCases.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:650 | 1 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:784 (direct-call, internal-storage) |
| storage.baoCases.promoteAppealAfterConfirmedMailing | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:927 | 1 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:859 (direct-call, internal-storage) |
| storage.baoCobraCases.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:252 | 15 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:241 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:257 (direct-call, internal-storage) |
| storage.baoCobraCases.getRaw | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:294 | 3 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:593 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:601 (direct-call, internal-storage) |
| storage.baoCobraCases.hasActiveCaseForCoveredPerson | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:397 | 1 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:225 (direct-call, internal-storage) |
| storage.baoCobraCases.hasActiveMedicalOrDentalBenefits | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:421 | 1 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:228 (direct-call, internal-storage) |
| storage.baoCobraRates.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:59 | 6 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:64 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:89 (direct-call, internal-storage) |
| storage.baoCobraRates.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:88 | 2 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:174 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:181 (direct-call, internal-storage) |
| storage.baoDisabilityCredit.getCaseDocument | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1143 | 2 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1180 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1188 (direct-call, internal-storage) |
| storage.baoDisabilityCredit.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:573 | 1 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:550 (direct-call, internal-storage) |
| storage.baoDisabilityCredit.getCase | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:577 | 3 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1065 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1093 (direct-call, internal-storage) |
| storage.baoDisabilityCredit.listOpenCasesForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:583 | 2 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:650 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1263 (direct-call, internal-storage) |
| storage.baoDisabilityCredit.listCaseMonths | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:812 | 2 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:847 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:922 (direct-call, internal-storage) |
| storage.baoDisabilityCredit.getDenialLetter | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:994 | 1 consumers; 1 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1223 (direct-call, internal-storage) |
| storage.baoDistanceCache.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/distance-cache.ts:56 | 4 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/distance-cache.ts:61 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/distance-cache.ts:80 (direct-call, internal-storage) |
| storage.baoDpRates.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:65 | 7 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:70 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:95 (direct-call, internal-storage) |
| storage.baoDpRates.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:94 | 2 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:199 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:206 (direct-call, internal-storage) |
| storage.baoEmployerRates.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:149 | 2 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:248 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:257 (direct-call, internal-storage) |
| storage.baoEmployerRates.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:91 | 6 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:96 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:150 (direct-call, internal-storage) |
| storage.baoImmediateEligibility.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:26 | 5 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:31 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:43 (direct-call, internal-storage) |
| storage.baoImmediateEligibility.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:42 | 2 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:107 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:115 (direct-call, internal-storage) |
| storage.baoNoteTags.listByNote | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/note-tags.ts:65 | 1 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/note-tags.ts:102 (direct-call, internal-storage) |
| storage.baoNoteTags.setForNote | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/note-tags.ts:88 | 3 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:520 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:593 (direct-call, internal-storage) |
| storage.baoPremiumFiles.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-files.ts:79 | 4 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/premium-files.ts:84 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/premium-files.ts:99 (direct-call, internal-storage) |
| storage.baoPremiumRates.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:60 | 6 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:65 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:90 (direct-call, internal-storage) |
| storage.baoPremiumRates.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:89 | 2 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:175 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:182 (direct-call, internal-storage) |
| storage.baoRateSources.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:129 | 6 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:134 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:146 (direct-call, internal-storage) |
| storage.baoRateSources.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:145 | 2 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:293 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:300 (direct-call, internal-storage) |
| storage.baoWithholdingAllocations.upsert | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:127 | 1 consumers; 7 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:184 (direct-call, internal-storage) |
| storage.freemanEdlsMigrateStaging.tableExists | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:83 | 9 consumers; 1 uncertain | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:88 (direct-call, internal-storage); components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:107 (direct-call, internal-storage) |
| storage.freemanCrewleads.tableExists | sitespecific.freeman | components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:36 | 5 consumers; 7 uncertain | components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:41 (direct-call, internal-storage); components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:52 (direct-call, internal-storage) |
| storage.gbhetPension.benefitSchedules.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:194 | 7 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:199 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:210 (direct-call, internal-storage) |
| storage.gbhetPension.accrualTiers.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:287 | 7 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:292 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:303 (direct-call, internal-storage) |
| storage.gbhetPension.annualSummary.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:384 | 9 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:389 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:399 (direct-call, internal-storage) |
| storage.gbhetPension.shareValues.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:514 | 6 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:519 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:530 (direct-call, internal-storage) |
| storage.gbhetPension.planYears.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:594 | 6 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:599 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:610 (direct-call, internal-storage) |
| storage.gbhetPension.employerPlans.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:672 | 5 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:677 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:696 (direct-call, internal-storage) |
| storage.gbhetPension.aiFactors.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:752 | 6 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:757 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:763 (direct-call, internal-storage) |
| storage.gbhetPension.payoutFactors.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:806 | 9 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:811 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:817 (direct-call, internal-storage) |
| storage.gbhetPension.earlyRetirementFactors.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:896 | 5 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:901 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:907 (direct-call, internal-storage) |
| storage.gbhetPension.interestRates.tableExists | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:944 | 5 consumers; 1 uncertain | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:949 (direct-call, internal-storage); components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:955 (direct-call, internal-storage) |
| storage.gbhetShifts.tableExists | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:39 | 6 consumers; 1 uncertain | components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:44 (direct-call, internal-storage); components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:63 (direct-call, internal-storage) |
| storage.wizardWorkLocationMappings.upsert | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/wizard-work-location-mappings.ts:30 | 1 consumers; 1 uncertain | components/sitespecific.gbhet.shifts/server/storage/wizard-work-location-mappings.ts:46 (direct-call, internal-storage) |
| storage.t631Interviews.tableExists | sitespecific.t631.interviews | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:71 | 7 consumers; 7 uncertain | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:76 (direct-call, internal-storage); components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:86 (direct-call, internal-storage) |
| storage.t631Interviews.get | sitespecific.t631.interviews | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:75 | 1 consumers; 8 uncertain | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:138 (direct-call, internal-storage) |
| storage.sftpClientDestinations.getById | system.sftp.client | components/system.sftp.client/server/storage/sftp-client-destinations.ts:31 | 2 consumers; 7 uncertain | components/system.sftp.client/server/storage/sftp-client-destinations.ts:120 (direct-call, internal-storage); components/system.sftp.client/server/storage/sftp-client-destinations.ts:144 (direct-call, internal-storage) |
| storage.trustBenefitEligibilityExemptions.search | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:269 | 3 consumers; 7 uncertain | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:293 (direct-call, internal-storage); components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:298 (direct-call, internal-storage) |
| storage.trustBenefitEligibilityExemptions.grant | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:391 | 1 consumers; 7 uncertain | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:388 (direct-call, internal-storage) |
| storage.wmbScanQueue.getSubscriberIdsForMonth | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:158 | 5 consumers; 2 uncertain | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:240 (direct-call, internal-storage); components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:495 (direct-call, internal-storage) |
| storage.wmbScanQueue.getEmployerWorkerIdsForMonth | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:239 | 1 consumers; 2 uncertain | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:494 (direct-call, internal-storage) |
| storage.trust.wmb.getById | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:280 | 1 consumers; 7 uncertain | components/trust.benefits/server/storage/trust/wmb.ts:561 (direct-call, internal-storage) |
| storage.workerTrustElections.search | trust.elections | components/trust.elections/server/storage/trust/elections.ts:555 | 6 consumers; 7 uncertain | components/trust.elections/server/storage/trust/elections.ts:582 (direct-call, internal-storage); components/trust.elections/server/storage/trust/elections.ts:587 (direct-call, internal-storage) |
| storage.workerTrustElections.getById | trust.elections | components/trust.elections/server/storage/trust/elections.ts:581 | 1 consumers; 8 uncertain | components/trust.elections/server/storage/trust/elections.ts:663 (direct-call, internal-storage) |
| storage.workerTrustElections.getActiveByWorker | trust.elections | components/trust.elections/server/storage/trust/elections.ts:590 | 1 consumers; 7 uncertain | components/trust.elections/server/storage/trust/elections.ts:682 (direct-call, internal-storage) |
| storage.trustProviderContacts.get | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:140 | 12 consumers; 8 uncertain | components/trust.providers/server/storage/trust/provider/contacts.ts:175 (direct-call, internal-storage); components/trust.providers/server/storage/trust/provider/contacts.ts:187 (direct-call, internal-storage) |
| storage.trustProviderContacts.listByContactId | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:224 | 1 consumers; 8 uncertain | components/trust.providers/server/storage/trust/provider/contacts.ts:308 (direct-call, internal-storage) |
| storage.workerAat.getByWorker | worker.aat | components/worker.aat/server/storage/workers/aat.ts:199 | 1 consumers; 7 uncertain | components/worker.aat/server/storage/workers/aat.ts:109 (direct-call, internal-storage) |
| storage.workerSkills.create | worker.skills | components/worker.skills/server/storage/workers/skills.ts:116 | 1 consumers; 7 uncertain | components/worker.certifications/server/storage/workers/certifications.ts:97 (direct-call, internal-storage) |
| storage.workerSkills.delete | worker.skills | components/worker.skills/server/storage/workers/skills.ts:136 | 1 consumers; 7 uncertain | components/worker.certifications/server/storage/workers/certifications.ts:111 (direct-call, internal-storage) |
| storage.workerSkills.getByWorker | worker.skills | components/worker.skills/server/storage/workers/skills.ts:81 | 1 consumers; 7 uncertain | components/worker.certifications/server/storage/workers/certifications.ts:91 (direct-call, internal-storage) |
| storage.commTags.setTags | core | server/storage/comm-tags.ts:119 | 1 consumers; 54 uncertain | server/storage/database.ts:544 (direct-call, internal-storage) |
| storage.commTags.listForComm | core | server/storage/comm-tags.ts:56 | 4 consumers; 54 uncertain | server/storage/comm.ts:236 (direct-call, internal-storage); server/storage/comm.ts:279 (direct-call, internal-storage) |
| storage.commTags.listForComms | core | server/storage/comm-tags.ts:66 | 2 consumers; 54 uncertain | server/storage/comm.ts:215 (direct-call, internal-storage); server/storage/comm.ts:248 (direct-call, internal-storage) |
| storage.comm.getLogLabel | core | server/storage/comm.ts:367 | 2 consumers; 54 uncertain | server/storage/comm.ts:143 (direct-call, internal-storage); server/storage/database.ts:578 (direct-call, internal-storage) |
| server/storage/comm.ts#createCommSmsStorage.getCommSmsByTwilioSid | core | server/storage/comm.ts:396 | 1 consumers; 0 uncertain | server/storage/comm.ts:415 (direct-call, internal-storage) |
| storage.contacts.addresses.getContactPostal | core | server/storage/contacts.ts:385 | 5 consumers; 56 uncertain | server/storage/contacts.ts:1340 (direct-call, internal-storage); server/storage/contacts.ts:1371 (direct-call, internal-storage) |
| storage.contacts.addresses.createContactPostal | core | server/storage/contacts.ts:396 | 1 consumers; 56 uncertain | server/storage/contacts.ts:668 (direct-call, internal-storage) |
| storage.contacts.addresses.findMatchingAddress | core | server/storage/contacts.ts:557 | 2 consumers; 56 uncertain | server/storage/contacts.ts:578 (direct-call, internal-storage); tests/comm/address-identity.test.ts:22 (direct-call, test) |
| storage.contacts.phoneNumbers.getPhoneNumber | core | server/storage/contacts.ts:773 | 3 consumers; 54 uncertain | server/storage/contacts.ts:1482 (direct-call, internal-storage); server/storage/contacts.ts:1513 (direct-call, internal-storage) |
| storage.contracts.getArticle | contract | server/storage/contract.ts:155 | 3 consumers; 54 uncertain | server/storage/contract.ts:325 (direct-call, internal-storage); server/storage/contract.ts:374 (direct-call, internal-storage) |
| storage.contracts.getSection | contract | server/storage/contract.ts:228 | 3 consumers; 54 uncertain | server/storage/contract.ts:410 (direct-call, internal-storage); server/storage/contract.ts:427 (direct-call, internal-storage) |
| storage.dispatches.setStatusPossible | dispatch | server/storage/dispatch/dispatches.ts:563 | 1 consumers; 54 uncertain | server/storage/dispatch/dispatches.ts:647 (direct-call, internal-storage) |
| storage.dispatches.expireRemainingIfJobFull | dispatch | server/storage/dispatch/dispatches.ts:765 | 1 consumers; 54 uncertain | server/storage/dispatch/dispatches.ts:735 (direct-call, internal-storage) |
| storage.dispatchJobFacility.getByJob | dispatch.facility | server/storage/dispatch/facility.ts:104 | 1 consumers; 54 uncertain | server/storage/dispatch/eligible-workers.ts:136 (direct-call, internal-storage) |
| storage.employerCompanies.get | core | server/storage/employers/companies.ts:61 | 1 consumers; 54 uncertain | server/storage/employers/companies.ts:187 (direct-call, internal-storage) |
| storage.employerCompanies.getByEmployerId | core | server/storage/employers/companies.ts:72 | 1 consumers; 54 uncertain | server/storage/dispatch/eligible-workers.ts:151 (direct-call, internal-storage) |
| storage.entityFiles.get | core | server/storage/entity-files.ts:135 | 1 consumers; 54 uncertain | server/storage/entity-files.ts:203 (direct-call, internal-storage) |
| storage.entityNotes.get | core | server/storage/entity-notes.ts:170 | 1 consumers; 55 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:575 (direct-call, internal-storage) |
| storage.entityNotes.create | core | server/storage/entity-notes.ts:176 | 5 consumers; 54 uncertain | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:510 (direct-call, internal-storage); components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:582 (direct-call, internal-storage) |
| storage.facilities.get | facility | server/storage/facility/facilities.ts:199 | 8 consumers; 54 uncertain | server/storage/facility/facilities.ts:95 (direct-call, internal-storage); server/storage/facility/facilities.ts:113 (direct-call, internal-storage) |
| storage.files.getById | core | server/storage/files.ts:111 | 3 consumers; 55 uncertain | server/storage/files.ts:153 (direct-call, internal-storage); server/storage/files.ts:173 (direct-call, internal-storage) |
| storage.ledger.entries.getByEaId | ledger | server/storage/ledger.ts:1125 | 1 consumers; 54 uncertain | server/storage/ledger.ts:1075 (direct-call, internal-storage) |
| storage.ledger.entries.getTransactionsPaginated | ledger | server/storage/ledger.ts:1465 | 1 consumers; 54 uncertain | server/storage/ledger.ts:1653 (direct-call, internal-storage) |
| storage.ledger.entries.create | ledger | server/storage/ledger.ts:1818 | 1 consumers; 54 uncertain | server/storage/ledger.ts:1105 (direct-call, internal-storage) |
| storage.ledger.payments.get | ledger | server/storage/ledger.ts:736 | 3 consumers; 54 uncertain | server/storage/ledger.ts:2944 (direct-call, internal-storage); server/storage/ledger.ts:2966 (direct-call, internal-storage) |
| storage.ledger.paymentAttempts.getByIdempotencyKey | ledger | server/storage/ledger/payment_attempts.ts:41 | 1 consumers; 0 uncertain | server/storage/ledger/payment_attempts.ts:86 (direct-call, internal-storage) |
| storage.btuCsg.tableExists | sitespecific.btu | server/storage/sitespecific/btu/csg.ts:33 | 5 consumers; 54 uncertain | server/storage/sitespecific/btu/csg.ts:38 (direct-call, internal-storage); server/storage/sitespecific/btu/csg.ts:49 (direct-call, internal-storage) |
| storage.btuCsg.get | sitespecific.btu | server/storage/sitespecific/btu/csg.ts:48 | 2 consumers; 54 uncertain | server/storage/sitespecific/btu/csg.ts:137 (direct-call, internal-storage); server/storage/sitespecific/btu/csg.ts:164 (direct-call, internal-storage) |
| storage.btuEmployerMap.get | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:103 | 2 consumers; 54 uncertain | server/storage/sitespecific/btu/employer-map.ts:243 (direct-call, internal-storage); server/storage/sitespecific/btu/employer-map.ts:268 (direct-call, internal-storage) |
| storage.btuEmployerMap.tableExists | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:44 | 9 consumers; 54 uncertain | server/storage/sitespecific/btu/employer-map.ts:49 (direct-call, internal-storage); server/storage/sitespecific/btu/employer-map.ts:104 (direct-call, internal-storage) |
| storage.btuPolitical.tableExists | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:47 | 10 consumers; 54 uncertain | server/storage/sitespecific/btu/political.ts:52 (direct-call, internal-storage); server/storage/sitespecific/btu/political.ts:61 (direct-call, internal-storage) |
| storage.btuPolitical.findOfficialByNameOfficeAndDivision | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:70 | 1 consumers; 54 uncertain | server/storage/sitespecific/btu/political.ts:91 (direct-call, internal-storage) |
| storage.btuRegions.tableExists | sitespecific.btu | server/storage/sitespecific/btu/regions.ts:26 | 5 consumers; 48 uncertain | server/storage/sitespecific/btu/regions.ts:31 (direct-call, internal-storage); server/storage/sitespecific/btu/regions.ts:42 (direct-call, internal-storage) |
| storage.btuSchoolAttributes.tableExists | sitespecific.btu | server/storage/sitespecific/btu/school-attributes.ts:27 | 6 consumers; 48 uncertain | server/storage/sitespecific/btu/school-attributes.ts:32 (direct-call, internal-storage); server/storage/sitespecific/btu/school-attributes.ts:42 (direct-call, internal-storage) |
| storage.btuSchoolTypes.tableExists | sitespecific.btu | server/storage/sitespecific/btu/school-types.ts:26 | 5 consumers; 48 uncertain | server/storage/sitespecific/btu/school-types.ts:31 (direct-call, internal-storage); server/storage/sitespecific/btu/school-types.ts:42 (direct-call, internal-storage) |
| storage.btuTerritories.tableExists | sitespecific.btu | server/storage/sitespecific/btu/territories.ts:37 | 5 consumers; 48 uncertain | server/storage/sitespecific/btu/territories.ts:42 (direct-call, internal-storage); server/storage/sitespecific/btu/territories.ts:53 (direct-call, internal-storage) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.getEmploymentStatusByCode | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:363 | 4 consumers; 0 uncertain | server/storage/sitespecific/btu/worker-import.ts:394 (direct-call, internal-storage); server/storage/sitespecific/btu/worker-import.ts:431 (direct-call, internal-storage) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.terminateEmployment | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:426 | 1 consumers; 0 uncertain | server/storage/sitespecific/btu/worker-import.ts:500 (direct-call, internal-storage) |
| storage.entityMetadataAdmin.countMissing | core | server/storage/system/entity-metadata-admin.ts:364 | 1 consumers; 48 uncertain | server/storage/system/entity-metadata-admin.ts:433 (direct-call, internal-storage) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.recordFirstObservation | core | server/storage/system/entity-metadata.ts:618 | 1 consumers; 0 uncertain | server/storage/system/entity-metadata-admin.ts:424 (direct-call, internal-storage) |
| storage.pluginConfigs.create | core | server/storage/system/plugin-configs.ts:362 | 1 consumers; 54 uncertain | server/storage/system/plugin-configs.ts:602 (direct-call, internal-storage) |
| storage.pluginConfigs.update | core | server/storage/system/plugin-configs.ts:415 | 1 consumers; 54 uncertain | server/storage/system/plugin-configs.ts:616 (direct-call, internal-storage) |
| storage.pluginConfigs.upsertSubsidiary | core | server/storage/system/plugin-configs.ts:502 | 1 consumers; 54 uncertain | server/storage/system/plugin-configs.ts:604 (direct-call, internal-storage) |
| server/storage/unified-options.ts:711:5:list | core | server/storage/unified-options.ts:711 | 2 consumers; 0 uncertain | server/storage/unified-options.ts:744 (direct-call, internal-storage); server/storage/unified-options.ts:778 (direct-call, internal-storage) |
| storage.wsClientGrants.getByClient | core | server/storage/webservices.ts:142 | 1 consumers; 54 uncertain | server/storage/webservices.ts:507 (direct-call, internal-storage) |
| storage.wsClientCredentials.get | core | server/storage/webservices.ts:237 | 1 consumers; 55 uncertain | server/storage/webservices.ts:458 (direct-call, internal-storage) |
| storage.workerBans.get | core | server/storage/worker-bans.ts:138 | 2 consumers; 55 uncertain | server/storage/worker-bans.ts:182 (direct-call, internal-storage); server/storage/worker-bans.ts:211 (direct-call, internal-storage) |
| storage.workerIds.getShowOnListsIdTypes | core | server/storage/workers/ids.ts:219 | 2 consumers; 55 uncertain | server/storage/workers/ids.ts:232 (direct-call, internal-storage); tests/workers/worker-directory-db.test.ts:167 (direct-call, test) |
| storage.workerIds.getWorkerId | core | server/storage/workers/ids.ts:87 | 4 consumers; 55 uncertain | server/storage/workers/ids.ts:115 (direct-call, internal-storage); server/storage/workers/ids.ts:315 (direct-call, internal-storage) |

## no caller found (72)

| Identity | Owner | Implementation | Evidence count | Representative evidence / confidence |
| --- | --- | --- | --- | --- |
| components/trust.benefits/server/storage/benefit-eligibility-configs.ts#createBenefitEligibilitySubsidiaryStorage.get | trust.benefits | components/trust.benefits/server/storage/benefit-eligibility-configs.ts:26 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| components/trust.benefits/server/storage/benefit-eligibility-configs.ts#createBenefitEligibilitySubsidiaryStorage.upsert | trust.benefits | components/trust.benefits/server/storage/benefit-eligibility-configs.ts:31 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| components/trust.benefits/server/storage/benefit-eligibility-configs.ts#createBenefitEligibilitySubsidiaryStorage.buildConditions | trust.benefits | components/trust.benefits/server/storage/benefit-eligibility-configs.ts:43 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| components/trust.providers.edi/server/storage/plugin-configs.ts#createTrustProviderEdiSubsidiaryStorage.get | trust.providers.edi | components/trust.providers.edi/server/storage/plugin-configs.ts:25 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| components/trust.providers.edi/server/storage/plugin-configs.ts#createTrustProviderEdiSubsidiaryStorage.upsert | trust.providers.edi | components/trust.providers.edi/server/storage/plugin-configs.ts:30 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| components/trust.providers.edi/server/storage/plugin-configs.ts#createTrustProviderEdiSubsidiaryStorage.buildConditions | trust.providers.edi | components/trust.providers.edi/server/storage/plugin-configs.ts:38 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommInappStorage.deleteCommInapp | core | server/storage/comm.ts:1024 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommSmsStorage.getCommSms | core | server/storage/comm.ts:384 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommSmsStorage.getCommSmsByComm | core | server/storage/comm.ts:390 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommSmsStorage.updateCommSmsByTwilioSid | core | server/storage/comm.ts:413 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommSmsStorage.deleteCommSms | core | server/storage/comm.ts:453 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommSmsOptinStorage.getSmsOptin | core | server/storage/comm.ts:526 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommSmsOptinStorage.deleteSmsOptin | core | server/storage/comm.ts:610 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailStorage.getCommEmail | core | server/storage/comm.ts:620 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailStorage.getCommEmailByComm | core | server/storage/comm.ts:626 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailStorage.getCommEmailBySendGridId | core | server/storage/comm.ts:632 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailStorage.deleteCommEmail | core | server/storage/comm.ts:661 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailOptinStorage.getEmailOptinByPublicToken | core | server/storage/comm.ts:695 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailOptinStorage.getEmailOptin | core | server/storage/comm.ts:701 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailOptinStorage.getAllEmailOptins | core | server/storage/comm.ts:707 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailOptinStorage.updateEmailOptin | core | server/storage/comm.ts:722 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailOptinStorage.updateEmailOptinByPublicToken | core | server/storage/comm.ts:743 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailOptinStorage.getOrCreatePublicToken | core | server/storage/comm.ts:753 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommEmailOptinStorage.deleteEmailOptin | core | server/storage/comm.ts:777 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommPostalStorage.deleteCommPostal | core | server/storage/comm.ts:858 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommPostalOptinStorage.getPostalOptinByPublicToken | core | server/storage/comm.ts:887 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommPostalOptinStorage.getPostalOptin | core | server/storage/comm.ts:893 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommPostalOptinStorage.updatePostalOptin | core | server/storage/comm.ts:910 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommPostalOptinStorage.updatePostalOptinByPublicToken | core | server/storage/comm.ts:922 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommPostalOptinStorage.getOrCreatePublicToken | core | server/storage/comm.ts:928 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommPostalOptinStorage.deletePostalOptin | core | server/storage/comm.ts:944 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/comm.ts#createCommInappStorage.getCommInappByComm | core | server/storage/comm.ts:974 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/dispatch/eligible-workers.ts#createDispatchEligibleWorkersStorage.checkWorkerAcceptance | dispatch | server/storage/dispatch/eligible-workers.ts:634 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.receive | ledger | server/storage/ledger/payment_attempts.ts:114 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.lockEa | ledger | server/storage/ledger/payment_attempts.ts:120 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.lockAttempt | ledger | server/storage/ledger/payment_attempts.ts:123 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.expireReservations | ledger | server/storage/ledger/payment_attempts.ts:126 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.getReservedAmount | ledger | server/storage/ledger/payment_attempts.ts:127 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.getReservations | ledger | server/storage/ledger/payment_attempts.ts:132 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.listForRecovery | ledger | server/storage/ledger/payment_attempts.ts:136 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.setDefaultIfAbsent | ledger | server/storage/ledger/payment_attempts.ts:144 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.touchRecovery | ledger | server/storage/ledger/payment_attempts.ts:157 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.getByProviderIntent | ledger | server/storage/ledger/payment_attempts.ts:45 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.create | ledger | server/storage/ledger/payment_attempts.ts:50 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.ledger.paymentAttempts.updateStatus | ledger | server/storage/ledger/payment_attempts.ts:91 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.getEmployerByName | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:372 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createChargeSubsidiaryStorage.get | core | server/storage/system/plugin-configs-subsidiary.ts:139 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createChargeSubsidiaryStorage.upsert | core | server/storage/system/plugin-configs-subsidiary.ts:144 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createChargeSubsidiaryStorage.buildConditions | core | server/storage/system/plugin-configs-subsidiary.ts:160 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createDispatchSubsidiaryStorage.get | core | server/storage/system/plugin-configs-subsidiary.ts:176 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createDispatchSubsidiaryStorage.upsert | core | server/storage/system/plugin-configs-subsidiary.ts:181 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createDispatchSubsidiaryStorage.buildConditions | core | server/storage/system/plugin-configs-subsidiary.ts:193 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createDashboardSubsidiaryStorage.get | core | server/storage/system/plugin-configs-subsidiary.ts:207 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createDashboardSubsidiaryStorage.upsert | core | server/storage/system/plugin-configs-subsidiary.ts:212 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createDashboardSubsidiaryStorage.buildConditions | core | server/storage/system/plugin-configs-subsidiary.ts:228 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createQuicksearchSubsidiaryStorage.get | core | server/storage/system/plugin-configs-subsidiary.ts:264 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createQuicksearchSubsidiaryStorage.upsert | core | server/storage/system/plugin-configs-subsidiary.ts:272 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createQuicksearchSubsidiaryStorage.buildConditions | core | server/storage/system/plugin-configs-subsidiary.ts:284 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createWcVendorsSubsidiaryStorage.get | core | server/storage/system/plugin-configs-subsidiary.ts:311 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createWcVendorsSubsidiaryStorage.upsert | core | server/storage/system/plugin-configs-subsidiary.ts:319 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createWcVendorsSubsidiaryStorage.buildConditions | core | server/storage/system/plugin-configs-subsidiary.ts:333 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createEventNotifierSubsidiaryStorage.get | core | server/storage/system/plugin-configs-subsidiary.ts:348 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createEventNotifierSubsidiaryStorage.upsert | core | server/storage/system/plugin-configs-subsidiary.ts:356 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createEventNotifierSubsidiaryStorage.buildConditions | core | server/storage/system/plugin-configs-subsidiary.ts:368 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createCronSubsidiaryStorage.get | core | server/storage/system/plugin-configs-subsidiary.ts:384 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createCronSubsidiaryStorage.upsert | core | server/storage/system/plugin-configs-subsidiary.ts:392 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createCronSubsidiaryStorage.buildConditions | core | server/storage/system/plugin-configs-subsidiary.ts:404 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createFloodSubsidiaryStorage.get | core | server/storage/system/plugin-configs-subsidiary.ts:73 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createFloodSubsidiaryStorage.upsert | core | server/storage/system/plugin-configs-subsidiary.ts:77 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| server/storage/system/plugin-configs-subsidiary.ts#createFloodSubsidiaryStorage.buildConditions | core | server/storage/system/plugin-configs-subsidiary.ts:83 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.processes.countExpired | core | server/storage/system/processes.ts:80 | 0 consumers; 0 uncertain | candidate within supported analysis only |
| storage.processes.getExpiredIds | core | server/storage/system/processes.ts:84 | 0 consumers; 0 uncertain | candidate within supported analysis only |

## production consumers (318)

| Identity | Owner | Implementation | Evidence count | Representative evidence / confidence |
| --- | --- | --- | --- | --- |
| components/bulk/server/storage/bulk/offline-postal.ts#createOfflinePostalExportStorage.applyOutcomes | bulk | components/bulk/server/storage/bulk/offline-postal.ts:70 | 1 consumers; 6 uncertain | components/bulk/server/modules/bulk/mail-csv.ts:152 (direct-call, production) |
| components/bulk/server/storage/bulk/offline-postal.ts#createOfflinePostalExportStorage.record | bulk | components/bulk/server/storage/bulk/offline-postal.ts:73 | 1 consumers; 6 uncertain | components/bulk/server/modules/bulk/mail-csv.ts:150 (direct-call, production) |
| storage.bulkParticipants.getById | bulk | components/bulk/server/storage/bulk/participants.ts:109 | 2 consumers; 10 uncertain | components/bulk/server/modules/bulk/deliver.ts:173 (direct-call, production); components/bulk/server/modules/bulk/messages.ts:558 (direct-call, production) |
| storage.bulkParticipants.getByMessageId | bulk | components/bulk/server/storage/bulk/participants.ts:118 | 2 consumers; 9 uncertain | components/bulk/server/modules/bulk/messages.ts:526 (direct-call, production); components/bulk/tests/bulk/legacy-mail-csv-benchmark.ts:23 (direct-call, test) |
| storage.bulkParticipants.getPendingByMessageId | bulk | components/bulk/server/storage/bulk/participants.ts:126 | 2 consumers; 9 uncertain | components/bulk/server/plugins/system/cron/plugins/bulkDeliver.ts:114 (direct-call, production); components/bulk/server/plugins/system/cron/plugins/bulkDeliver.ts:145 (direct-call, production) |
| storage.bulkParticipants.create | bulk | components/bulk/server/storage/bulk/participants.ts:189 | 2 consumers; 9 uncertain | components/bulk/server/modules/bulk/messages.ts:254 (direct-call, production); components/bulk/server/modules/bulk/messages.ts:537 (direct-call, production) |
| storage.bulkParticipants.update | bulk | components/bulk/server/storage/bulk/participants.ts:199 | 2 consumers; 9 uncertain | components/bulk/server/modules/bulk/deliver.ts:198 (direct-call, production); components/bulk/server/modules/bulk/deliver.ts:203 (direct-call, production) |
| storage.bulkParticipants.delete | bulk | components/bulk/server/storage/bulk/participants.ts:209 | 1 consumers; 9 uncertain | components/bulk/server/modules/bulk/messages.ts:562 (direct-call, production) |
| storage.bulkParticipants.hasNonPendingForMessage | bulk | components/bulk/server/storage/bulk/participants.ts:231 | 2 consumers; 9 uncertain | components/bulk/server/modules/bulk/messages.ts:145 (direct-call, production); components/bulk/server/modules/bulk/messages.ts:316 (direct-call, production) |
| storage.bulkParticipants.deleteByMessageAndMedium | bulk | components/bulk/server/storage/bulk/participants.ts:244 | 1 consumers; 9 uncertain | components/bulk/server/modules/bulk/messages.ts:330 (direct-call, production) |
| storage.bulkParticipants.getPostalMailingParticipants | bulk | components/bulk/server/storage/bulk/participants.ts:60 | 1 consumers; 9 uncertain | components/bulk/server/modules/bulk/mail-csv.ts:86 (direct-call, production) |
| storage.bulkParticipants.getPostalExportComms | bulk | components/bulk/server/storage/bulk/participants.ts:72 | 1 consumers; 9 uncertain | components/bulk/server/modules/bulk/mail-csv.ts:87 (direct-call, production) |
| storage.bulkParticipants.getMailingContacts | bulk | components/bulk/server/storage/bulk/participants.ts:82 | 2 consumers; 9 uncertain | components/bulk/server/modules/bulk/mail-csv.ts:90 (direct-call, production); components/bulk/tests/bulk/legacy-mail-csv-benchmark.ts:14 (direct-call, test) |
| storage.bulkParticipants.createIfMissing | bulk | components/bulk/server/storage/bulk/participants.ts:98 | 3 consumers; 9 uncertain | components/bulk/server/modules/bulk/enqueue-recipients.ts:18 (direct-call, production); components/bulk/tests/comm/bulk-participant-enrollment-storage.test.ts:32 (direct-call, test) |
| components/dispatch.asi/server/storage/dispatch/worker-asi.ts#createWorkerDispatchAsiStorage.getByWorker | dispatch.asi | components/dispatch.asi/server/storage/dispatch/worker-asi.ts:40 | 3 consumers; 6 uncertain | components/dispatch.asi/scripts/oneoffs/smoke-dispatch-asi.ts:28 (direct-call, tool/oneoff/migration); components/dispatch.asi/server/modules/dispatch/worker-asi.ts:29 (direct-call, production) |
| components/dispatch.asi/server/storage/dispatch/worker-asi.ts#createWorkerDispatchAsiStorage.upsertByWorker | dispatch.asi | components/dispatch.asi/server/storage/dispatch/worker-asi.ts:49 | 5 consumers; 6 uncertain | components/dispatch.asi/scripts/oneoffs/smoke-dispatch-asi.ts:39 (direct-call, tool/oneoff/migration); components/dispatch.asi/scripts/oneoffs/smoke-dispatch-asi.ts:46 (direct-call, tool/oneoff/migration) |
| storage.dispatchJobDepartments.getByJob | dispatch.department | components/dispatch.department/server/storage/dispatch/job-departments.ts:36 | 1 consumers; 1 uncertain | components/dispatch.department/server/plugins/dispatch/eligibility/plugins/department.ts:36 (direct-call, production) |
| storage.workerDispatchDepartments.getByWorker | dispatch.department | components/dispatch.department/server/storage/dispatch/worker-departments.ts:121 | 1 consumers; 7 uncertain | components/dispatch.department/server/plugins/system/denorm/plugins/dispatch/department.ts:41 (direct-call, production) |
| storage.workerDispatchDnc.get | dispatch.dnc | components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts:102 | 3 consumers; 8 uncertain | components/dispatch.dnc/server/modules/dispatch/worker-dnc.ts:67 (direct-call, production); components/dispatch.dnc/server/modules/dispatch/worker-dnc.ts:120 (direct-call, production) |
| storage.workerDispatchDnc.getByWorker | dispatch.dnc | components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts:111 | 2 consumers; 7 uncertain | components/dispatch.dnc/server/modules/dispatch/worker-dnc.ts:44 (direct-call, production); components/dispatch.dnc/server/plugins/system/denorm/plugins/dispatch/dnc.ts:39 (direct-call, production) |
| storage.workerDispatchDnc.getByEmployer | dispatch.dnc | components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts:119 | 1 consumers; 7 uncertain | components/dispatch.dnc/server/modules/dispatch/worker-dnc.ts:55 (direct-call, production) |
| storage.workerDispatchDnc.create | dispatch.dnc | components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts:138 | 1 consumers; 7 uncertain | components/dispatch.dnc/server/modules/dispatch/worker-dnc.ts:108 (direct-call, production) |
| storage.workerDispatchDnc.update | dispatch.dnc | components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts:158 | 1 consumers; 7 uncertain | components/dispatch.dnc/server/modules/dispatch/worker-dnc.ts:144 (direct-call, production) |
| storage.workerDispatchDnc.delete | dispatch.dnc | components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts:181 | 1 consumers; 7 uncertain | components/dispatch.dnc/server/modules/dispatch/worker-dnc.ts:174 (direct-call, production) |
| components/dispatch.eba/server/storage/dispatch/worker-eba.ts#createWorkerDispatchEbaStorage.delete | dispatch.eba | components/dispatch.eba/server/storage/dispatch/worker-eba.ts:128 | 1 consumers; 6 uncertain | components/dispatch.eba/server/plugins/system/data-retention/plugins/expiredEba.ts:54 (direct-call, production) |
| components/dispatch.eba/server/storage/dispatch/worker-eba.ts#createWorkerDispatchEbaStorage.getByWorker | dispatch.eba | components/dispatch.eba/server/storage/dispatch/worker-eba.ts:80 | 2 consumers; 6 uncertain | components/dispatch.eba/server/modules/dispatch/worker-eba.ts:40 (direct-call, production); components/dispatch.eba/server/plugins/system/denorm/plugins/dispatch/eba.ts:39 (direct-call, production) |
| components/dispatch.eba/server/storage/dispatch/worker-eba.ts#createWorkerDispatchEbaStorage.syncDatesForWorker | dispatch.eba | components/dispatch.eba/server/storage/dispatch/worker-eba.ts:88 | 1 consumers; 6 uncertain | components/dispatch.eba/server/modules/dispatch/worker-eba.ts:57 (direct-call, production) |
| components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts#createWorkerDispatchHfeStorage.get | dispatch.hfe | components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts:126 | 5 consumers; 6 uncertain | components/dispatch.hfe/server/modules/dispatch/worker-hfe.ts:63 (direct-call, production); components/dispatch.hfe/server/modules/dispatch/worker-hfe.ts:109 (direct-call, production) |
| components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts#createWorkerDispatchHfeStorage.getByWorker | dispatch.hfe | components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts:135 | 2 consumers; 6 uncertain | components/dispatch.hfe/server/modules/dispatch/worker-hfe.ts:41 (direct-call, production); components/dispatch.hfe/server/plugins/system/denorm/plugins/dispatch/hfe.ts:39 (direct-call, production) |
| components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts#createWorkerDispatchHfeStorage.getByEmployer | dispatch.hfe | components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts:143 | 1 consumers; 6 uncertain | components/dispatch.hfe/server/modules/dispatch/worker-hfe.ts:52 (direct-call, production) |
| components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts#createWorkerDispatchHfeStorage.create | dispatch.hfe | components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts:151 | 1 consumers; 6 uncertain | components/dispatch.hfe/server/modules/dispatch/worker-hfe.ts:98 (direct-call, production) |
| components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts#createWorkerDispatchHfeStorage.update | dispatch.hfe | components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts:170 | 1 consumers; 6 uncertain | components/dispatch.hfe/server/modules/dispatch/worker-hfe.ts:122 (direct-call, production) |
| components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts#createWorkerDispatchHfeStorage.delete | dispatch.hfe | components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts:192 | 2 consumers; 6 uncertain | components/dispatch.hfe/server/modules/dispatch/worker-hfe.ts:151 (direct-call, production); components/dispatch.hfe/server/plugins/system/data-retention/plugins/expiredHfe.ts:48 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:109:3:syncWorkStatus | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:109 | 1 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:167 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:132:3:processContact | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:132 | 1 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:169 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:41:3:run | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:41 | 3 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:165 (direct-call, production); components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:174 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:44:3:employmentStatuses | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:44 | 2 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:161 (direct-call, production); components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:67 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:51:3:mappings | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:51 | 2 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:72 (direct-call, production); components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:82 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:59:3:workStatuses | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:59 | 1 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:112 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:66:3:resolveStatus | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:66 | 1 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:162 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:75:3:validateStatus | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:75 | 1 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:262 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:92:3:classifyUnmappedRow | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:92 | 1 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:163 (direct-call, production) |
| components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:98:3:finalizeValidation | sitespecific.bao | components/sitespecific.bao/server/plugins/wizards/engine/types/bao-monthly-hours-policy.ts:98 | 1 consumers; 0 uncertain | components/sitespecific.bao/server/plugins/wizards/engine/types/bao_monthly_hours.ts:164 (direct-call, production) |
| storage.baoEeContributionRates.create | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/ee-contribution-rates.ts:110 | 1 consumers; 7 uncertain | components/sitespecific.bao/server/modules/sitespecific/bao/ee-contribution-rates.ts:73 (direct-call, production) |
| storage.baoEeContributionRates.update | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/ee-contribution-rates.ts:118 | 1 consumers; 7 uncertain | components/sitespecific.bao/server/modules/sitespecific/bao/ee-contribution-rates.ts:106 (direct-call, production) |
| storage.baoEeContributionRates.delete | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/ee-contribution-rates.ts:129 | 1 consumers; 7 uncertain | components/sitespecific.bao/server/modules/sitespecific/bao/ee-contribution-rates.ts:140 (direct-call, production) |
| storage.baoEeContributionRates.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/ee-contribution-rates.ts:62 | 10 consumers; 7 uncertain | components/sitespecific.bao/server/modules/sitespecific/bao/ee-contribution-rates.ts:47 (direct-call, production); components/sitespecific.bao/server/modules/sitespecific/bao/ee-contribution-rates.ts:66 (direct-call, production) |
| storage.baoEeContributionRates.list | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/ee-contribution-rates.ts:66 | 1 consumers; 7 uncertain | components/sitespecific.bao/server/modules/sitespecific/bao/ee-contribution-rates.ts:54 (direct-call, production) |
| storage.baoEeContributionRates.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/ee-contribution-rates.ts:81 | 4 consumers; 7 uncertain | components/sitespecific.bao/server/modules/sitespecific/bao/ee-contribution-rates.ts:101 (direct-call, production); components/sitespecific.bao/server/modules/sitespecific/bao/ee-contribution-rates.ts:136 (direct-call, production) |
| components/sitespecific.gbhet.legal/server/plugins/wizards/engine/types/gbhet_legal_workers.ts:56:22:processWorker | sitespecific.gbhet.legal | components/sitespecific.gbhet.legal/server/plugins/wizards/engine/types/gbhet_legal_workers.ts:56 | 2 consumers; 0 uncertain | server/plugins/wizards/engine/feed.ts:817 (direct-call, production); server/plugins/wizards/engine/feed.ts:931 (direct-call, production) |
| components/sitespecific.gbhet.legal/server/plugins/wizards/engine/types/gbhet_legal_workers.ts:65:15:finish | sitespecific.gbhet.legal | components/sitespecific.gbhet.legal/server/plugins/wizards/engine/types/gbhet_legal_workers.ts:65 | 1 consumers; 0 uncertain | server/plugins/wizards/engine/feed.ts:1033 (direct-call, production) |
| components/trust.benefits/server/storage/trust/coverage-span-source.ts#createCoverageSpanSourceStorage.read | trust.benefits | components/trust.benefits/server/storage/trust/coverage-span-source.ts:29 | 5 consumers; 0 uncertain | components/trust.benefits/server/plugins/system/denorm/plugins/workerBenefitCoverageSpans.ts:28 (direct-call, production); components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:239 (direct-call, test) |
| server/services/policy-context.ts:130:5:checkPolicy | core | server/services/policy-context.ts:130 | 18 consumers; 1 uncertain | shared/access-policies/cardcheck/edit.ts:30 (direct-call, production); shared/access-policies/cardcheck/view.ts:30 (direct-call, production) |
| server/services/policy-context.ts:138:5:getUserContact | core | server/services/policy-context.ts:138 | 8 consumers; 1 uncertain | server/services/policy-context.ts:163 (direct-call, production); shared/access-policies/contact/email-edit.ts:18 (direct-call, production) |
| server/services/policy-context.ts:157:5:getUserWorker | core | server/services/policy-context.ts:157 | 7 consumers; 1 uncertain | shared/access-policies/contact/edit.ts:21 (direct-call, production); shared/access-policies/contact/view.ts:39 (direct-call, production) |
| server/services/policy-context.ts:63:5:hasPermission | core | server/services/policy-context.ts:63 | 38 consumers; 1 uncertain | shared/access-policies/cardcheck/edit.ts:16 (direct-call, production); shared/access-policies/cardcheck/view.ts:16 (direct-call, production) |
| server/services/policy-context.ts:67:5:hasAnyPermission | core | server/services/policy-context.ts:67 | 2 consumers; 1 uncertain | shared/access-policies/comm/view.ts:28 (direct-call, production); shared/access-policies/contact/email-edit.ts:15 (direct-call, production) |
| server/services/policy-context.ts:85:5:loadEntity | core | server/services/policy-context.ts:85 | 9 consumers; 1 uncertain | shared/access-policies/cardcheck/edit.ts:20 (direct-call, production); shared/access-policies/cardcheck/view.ts:20 (direct-call, production) |
| storage.bargainingUnits.updateBargainingUnit | bargainingunits | server/storage/bargaining-units.ts:103 | 6 consumers; 54 uncertain | server/modules/bargaining-units.ts:126 (direct-call, production); server/modules/bargaining-units.ts:155 (direct-call, production) |
| storage.bargainingUnits.deleteBargainingUnit | bargainingunits | server/storage/bargaining-units.ts:114 | 1 consumers; 54 uncertain | server/modules/bargaining-units.ts:175 (direct-call, production) |
| storage.bargainingUnits.setAccountRate | bargainingunits | server/storage/bargaining-units.ts:123 | 1 consumers; 54 uncertain | server/modules/bargaining-units.ts:224 (direct-call, production) |
| storage.bargainingUnits.updateAccountRate | bargainingunits | server/storage/bargaining-units.ts:142 | 1 consumers; 54 uncertain | server/modules/bargaining-units.ts:259 (direct-call, production) |
| storage.bargainingUnits.removeAccountRateEntry | bargainingunits | server/storage/bargaining-units.ts:165 | 1 consumers; 54 uncertain | server/modules/bargaining-units.ts:284 (direct-call, production) |
| storage.bargainingUnits.getAccountRates | bargainingunits | server/storage/bargaining-units.ts:190 | 1 consumers; 54 uncertain | server/modules/bargaining-units.ts:186 (direct-call, production) |
| storage.bargainingUnits.removeAccountRate | bargainingunits | server/storage/bargaining-units.ts:250 | 1 consumers; 54 uncertain | server/modules/bargaining-units.ts:304 (direct-call, production) |
| storage.bargainingUnits.getAllBargainingUnits | bargainingunits | server/storage/bargaining-units.ts:70 | 2 consumers; 54 uncertain | server/modules/bargaining-units.ts:66 (direct-call, production); server/plugins/wizards/engine/types/btu_dues_allocation.ts:727 (direct-call, production) |
| storage.bargainingUnits.getBargainingUnitById | bargainingunits | server/storage/bargaining-units.ts:75 | 18 consumers; 54 uncertain | components/worker.steward/server/storage/worker-steward-assignments.ts:318 (direct-call, internal-storage); components/worker.steward/server/storage/worker-steward-assignments.ts:401 (direct-call, internal-storage) |
| storage.bargainingUnits.getBargainingUnitBySiriusId | bargainingunits | server/storage/bargaining-units.ts:84 | 3 consumers; 54 uncertain | server/modules/bargaining-units.ts:92 (direct-call, production); server/modules/bargaining-units.ts:120 (direct-call, production) |
| storage.bargainingUnits.createBargainingUnit | bargainingunits | server/storage/bargaining-units.ts:93 | 1 consumers; 54 uncertain | server/modules/bargaining-units.ts:97 (direct-call, production) |
| storage.businessCalendars.listManualByday | core | server/storage/business-calendars.ts:107 | 3 consumers; 48 uncertain | server/modules/business-calendars.ts:224 (direct-call, production); server/modules/business-calendars.ts:252 (direct-call, production) |
| storage.businessCalendars.createManualByday | core | server/storage/business-calendars.ts:116 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:238 (direct-call, production) |
| storage.businessCalendars.deleteManualByday | core | server/storage/business-calendars.ts:122 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:256 (direct-call, production) |
| storage.businessCalendars.listManualVacations | core | server/storage/business-calendars.ts:131 | 4 consumers; 48 uncertain | server/modules/business-calendars.ts:267 (direct-call, production); server/modules/business-calendars.ts:292 (direct-call, production) |
| storage.businessCalendars.createManualVacation | core | server/storage/business-calendars.ts:140 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:281 (direct-call, production) |
| storage.businessCalendars.updateManualVacation | core | server/storage/business-calendars.ts:148 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:299 (direct-call, production) |
| storage.businessCalendars.deleteManualVacation | core | server/storage/business-calendars.ts:161 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:314 (direct-call, production) |
| storage.businessCalendars.listManualOpen | core | server/storage/business-calendars.ts:170 | 3 consumers; 48 uncertain | server/modules/business-calendars.ts:325 (direct-call, production); server/modules/business-calendars.ts:353 (direct-call, production) |
| storage.businessCalendars.createManualOpen | core | server/storage/business-calendars.ts:179 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:339 (direct-call, production) |
| storage.businessCalendars.deleteManualOpen | core | server/storage/business-calendars.ts:185 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:357 (direct-call, production) |
| storage.businessCalendars.getAll | core | server/storage/business-calendars.ts:54 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:42 (direct-call, production) |
| storage.businessCalendars.get | core | server/storage/business-calendars.ts:59 | 6 consumers; 48 uncertain | server/modules/business-calendars.ts:66 (direct-call, production); server/modules/business-calendars.ts:141 (direct-call, production) |
| storage.businessCalendars.getBySiriusId | core | server/storage/business-calendars.ts:65 | 2 consumers; 48 uncertain | server/modules/business-calendars.ts:125 (direct-call, production); server/modules/business-calendars.ts:149 (direct-call, production) |
| storage.businessCalendars.create | core | server/storage/business-calendars.ts:74 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:130 (direct-call, production) |
| storage.businessCalendars.update | core | server/storage/business-calendars.ts:80 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:154 (direct-call, production) |
| storage.businessCalendars.delete | core | server/storage/business-calendars.ts:90 | 1 consumers; 48 uncertain | server/modules/business-calendars.ts:165 (direct-call, production) |
| storage.businessCalendars.getCalendarWithRules | core | server/storage/business-calendars.ts:96 | 2 consumers; 48 uncertain | server/modules/business-calendars.ts:111 (direct-call, production); server/modules/business-calendars.ts:181 (direct-call, production) |
| storage.cardcheckDefinitions.getCardcheckDefinitionById | cardcheck | server/storage/cardcheck-definitions.ts:28 | 3 consumers; 54 uncertain | server/plugins/tokens/plugins/worker.ts:328 (direct-call, production); server/storage/cardcheck-definitions.ts:116 (direct-call, internal-storage) |
| storage.cardchecks.getCardcheckById | cardcheck | server/storage/cardchecks.ts:200 | 4 consumers; 54 uncertain | server/plugins/tokens/plugins/worker.ts:326 (direct-call, production); server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts:196 (direct-call, production) |
| storage.cardchecks.getCardchecksByWorkerId | cardcheck | server/storage/cardchecks.ts:218 | 2 consumers; 54 uncertain | server/plugins/wizards/plugins/btu-cardcheck-sig-import.ts:208 (direct-call, production); server/plugins/wizards/plugins/btu-cardcheck-sig-import.ts:355 (direct-call, production) |
| storage.cardchecks.getCardchecksWithExternalIdMissingEsig | cardcheck | server/storage/cardchecks.ts:234 | 2 consumers; 54 uncertain | server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts:113 (direct-call, production); server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts:129 (direct-call, production) |
| storage.cardchecks.createCardcheck | cardcheck | server/storage/cardchecks.ts:568 | 1 consumers; 54 uncertain | server/plugins/wizards/plugins/btu-cardcheck-sig-import.ts:379 (direct-call, production) |
| storage.cardchecks.updateCardcheck | cardcheck | server/storage/cardchecks.ts:582 | 11 consumers; 54 uncertain | server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts:251 (direct-call, production); server/plugins/wizards/plugins/btu-cardcheck-sig-import.ts:363 (direct-call, production) |
| storage.commTags.findMissingTagIds | core | server/storage/comm-tags.ts:107 | 1 consumers; 54 uncertain | server/modules/comm.ts:52 (direct-call, production) |
| storage.commTags.listByIds | core | server/storage/comm-tags.ts:195 | 2 consumers; 54 uncertain | components/bulk/server/modules/bulk/deliver.ts:118 (direct-call, production); components/bulk/tests/bulk/offline-postal-db.test.ts:34 (direct-call, test) |
| server/storage/comm.ts#createCommInappStorage.getUnreadCountByUser | core | server/storage/comm.ts:1003 | 2 consumers; 0 uncertain | server/modules/comm.ts:138 (direct-call, production); server/modules/comm.ts:987 (direct-call, production) |
| server/storage/comm.ts#createCommInappStorage.createCommInapp | core | server/storage/comm.ts:1012 | 1 consumers; 0 uncertain | server/services/comm/senders/inapp.ts:163 (direct-call, production) |
| server/storage/comm.ts#createCommInappStorage.updateCommInapp | core | server/storage/comm.ts:1018 | 1 consumers; 0 uncertain | server/services/comm/senders/inapp.ts:235 (direct-call, production) |
| storage.comm.getComm | core | server/storage/comm.ts:195 | 6 consumers; 54 uncertain | components/worker.aat/scripts/oneoffs/verify-notifier-comm-writeback.ts:242 (direct-call, tool/oneoff/migration); server/modules/comm.ts:209 (direct-call, production) |
| storage.comm.getCommsByContactWithDetails | core | server/storage/comm.ts:245 | 1 consumers; 54 uncertain | server/modules/comm.ts:161 (direct-call, production) |
| storage.comm.getCommWithDetails | core | server/storage/comm.ts:274 | 7 consumers; 54 uncertain | server/modules/comm.ts:178 (direct-call, production); server/modules/comm.ts:194 (direct-call, production) |
| storage.comm.getCommBySendKey | core | server/storage/comm.ts:298 | 1 consumers; 54 uncertain | server/services/comm/send-key.ts:45 (direct-call, production) |
| storage.comm.createComm | core | server/storage/comm.ts:309 | 11 consumers; 54 uncertain | components/sitespecific.bao.s1migration/scripts/s1-migration/load-enrollment-packet-tags.ts:277 (direct-call, tool/oneoff/migration); components/worker.aat/scripts/oneoffs/verify-notifier-comm-writeback.ts:264 (direct-call, tool/oneoff/migration) |
| storage.comm.updateComm | core | server/storage/comm.ts:336 | 22 consumers; 54 uncertain | components/sitespecific.bao.s1migration/scripts/s1-migration/load-enrollment-packet-tags.ts:509 (direct-call, tool/oneoff/migration); server/services/comm/callback-handlers/handler.ts:184 (direct-call, production) |
| storage.comm.lockComm | core | server/storage/comm.ts:342 | 2 consumers; 54 uncertain | server/services/comm/callback-handlers/handler.ts:141 (direct-call, production); server/services/comm/senders/postal.ts:473 (direct-call, production) |
| server/storage/comm.ts#createCommSmsStorage.createCommSms | core | server/storage/comm.ts:429 | 2 consumers; 0 uncertain | server/services/comm/senders/sms.ts:78 (direct-call, production); server/services/comm/senders/sms.ts:146 (direct-call, production) |
| server/storage/comm.ts#createCommSmsStorage.updateCommSms | core | server/storage/comm.ts:440 | 2 consumers; 0 uncertain | server/services/comm/callback-handlers/handler.ts:201 (direct-call, production); server/services/comm/senders/sms.ts:291 (direct-call, production) |
| server/storage/comm.ts#createCommSmsOptinStorage.getSmsOptinByPhoneNumber | core | server/storage/comm.ts:483 | 7 consumers; 0 uncertain | components/sitespecific.freeman/server/modules/t631/sync-workers.ts:301 (direct-call, production); components/sitespecific.t631.client/scripts/legacy-oneoffs/t631-phone-sync-livetest.ts:49 (direct-call, tool/oneoff/migration) |
| server/storage/comm.ts#createCommSmsOptinStorage.getSmsOptinByPublicToken | core | server/storage/comm.ts:520 | 1 consumers; 0 uncertain | server/modules/phone-numbers.ts:534 (direct-call, production) |
| server/storage/comm.ts#createCommSmsOptinStorage.createSmsOptin | core | server/storage/comm.ts:532 | 2 consumers; 0 uncertain | components/sitespecific.freeman/server/modules/t631/sync-workers.ts:320 (direct-call, production); server/modules/phone-numbers.ts:462 (direct-call, production) |
| server/storage/comm.ts#createCommSmsOptinStorage.updateSmsOptin | core | server/storage/comm.ts:543 | 1 consumers; 0 uncertain | components/sitespecific.freeman/server/modules/t631/sync-workers.ts:312 (direct-call, production) |
| server/storage/comm.ts#createCommSmsOptinStorage.updateSmsOptinByPhoneNumber | core | server/storage/comm.ts:556 | 1 consumers; 0 uncertain | server/modules/phone-numbers.ts:431 (direct-call, production) |
| server/storage/comm.ts#createCommSmsOptinStorage.updateSmsOptinByPublicToken | core | server/storage/comm.ts:571 | 1 consumers; 0 uncertain | server/modules/phone-numbers.ts:578 (direct-call, production) |
| server/storage/comm.ts#createCommSmsOptinStorage.getOrCreatePublicToken | core | server/storage/comm.ts:584 | 1 consumers; 0 uncertain | server/modules/phone-numbers.ts:511 (direct-call, production) |
| server/storage/comm.ts#createCommEmailStorage.createCommEmail | core | server/storage/comm.ts:649 | 2 consumers; 0 uncertain | server/services/comm/senders/email.ts:102 (direct-call, production); server/services/comm/senders/email.ts:195 (direct-call, production) |
| server/storage/comm.ts#createCommEmailStorage.updateCommEmail | core | server/storage/comm.ts:655 | 2 consumers; 0 uncertain | server/services/comm/callback-handlers/handler.ts:215 (direct-call, production); server/services/comm/senders/email.ts:338 (direct-call, production) |
| server/storage/comm.ts#createCommEmailOptinStorage.getEmailOptinByEmail | core | server/storage/comm.ts:688 | 5 consumers; 0 uncertain | components/sitespecific.gbhet.legal/server/plugins/wizards/gbhet-legal-payer.ts:23 (direct-call, production); components/sitespecific.gbhet.legal/server/plugins/wizards/gbhet-legal-payer.ts:53 (direct-call, production) |
| server/storage/comm.ts#createCommEmailOptinStorage.createEmailOptin | core | server/storage/comm.ts:712 | 1 consumers; 0 uncertain | server/modules/comm.ts:667 (direct-call, production) |
| server/storage/comm.ts#createCommEmailOptinStorage.updateEmailOptinByEmail | core | server/storage/comm.ts:732 | 1 consumers; 0 uncertain | server/modules/comm.ts:654 (direct-call, production) |
| server/storage/comm.ts#createCommPostalStorage.getCommPostalByLobLetterId | core | server/storage/comm.ts:814 | 1 consumers; 0 uncertain | server/services/comm/callback-handlers/handler.ts:319 (direct-call, production) |
| server/storage/comm.ts#createCommPostalStorage.createCommPostal | core | server/storage/comm.ts:829 | 2 consumers; 0 uncertain | server/services/comm/senders/postal.ts:154 (direct-call, production); server/services/comm/senders/postal.ts:310 (direct-call, production) |
| server/storage/comm.ts#createCommPostalStorage.updateCommPostal | core | server/storage/comm.ts:835 | 1 consumers; 0 uncertain | server/services/comm/senders/postal.ts:492 (direct-call, production) |
| server/storage/comm.ts#createCommPostalStorage.mergeCommPostalData | core | server/storage/comm.ts:841 | 2 consumers; 0 uncertain | components/sitespecific.bao/tests/sitespecific/bao-case-management.test.ts:1048 (direct-call, test); server/services/comm/callback-handlers/handler.ts:248 (direct-call, production) |
| server/storage/comm.ts#createCommPostalOptinStorage.getPostalOptinByCanonicalAddress | core | server/storage/comm.ts:881 | 4 consumers; 0 uncertain | server/modules/comm.ts:776 (direct-call, production); server/modules/comm.ts:817 (direct-call, production) |
| server/storage/comm.ts#createCommPostalOptinStorage.getAllPostalOptins | core | server/storage/comm.ts:899 | 1 consumers; 0 uncertain | server/modules/comm.ts:948 (direct-call, production) |
| server/storage/comm.ts#createCommPostalOptinStorage.createPostalOptin | core | server/storage/comm.ts:904 | 1 consumers; 0 uncertain | server/modules/comm.ts:908 (direct-call, production) |
| server/storage/comm.ts#createCommPostalOptinStorage.updatePostalOptinByCanonicalAddress | core | server/storage/comm.ts:916 | 2 consumers; 0 uncertain | server/modules/comm.ts:835 (direct-call, production); server/modules/comm.ts:889 (direct-call, production) |
| server/storage/comm.ts#createCommInappStorage.getCommInapp | core | server/storage/comm.ts:968 | 2 consumers; 0 uncertain | server/modules/comm.ts:1035 (direct-call, production); server/services/comm/senders/inapp.ts:210 (direct-call, production) |
| server/storage/comm.ts#createCommInappStorage.getCommInappsByUser | core | server/storage/comm.ts:980 | 3 consumers; 0 uncertain | components/edls/scripts/oneoffs/verify-edls-sheet-notifier.ts:77 (direct-call, tool/oneoff/migration); server/modules/comm.ts:1009 (direct-call, production) |
| storage.contacts.updateNameComponents | core | server/storage/contacts.ts:1058 | 6 consumers; 55 uncertain | components/trust.providers/server/storage/trust/provider/contacts.ts:220 (direct-call, internal-storage); server/services/user-contact-sync.ts:36 (direct-call, production) |
| storage.contacts.updateEmail | core | server/storage/contacts.ts:1105 | 6 consumers; 55 uncertain | components/trust.providers/server/storage/trust/provider/contacts.ts:202 (direct-call, internal-storage); server/services/user-contact-sync.ts:32 (direct-call, production) |
| storage.contacts.addresses.getContactPostalByContact | core | server/storage/contacts.ts:391 | 3 consumers; 56 uncertain | components/bulk/server/modules/bulk/deliver-postal.ts:32 (direct-call, production); server/plugins/tokens/plugins/address.ts:88 (direct-call, production) |
| storage.contacts.phoneNumbers.getPhoneNumbersByContact | core | server/storage/contacts.ts:779 | 3 consumers; 54 uncertain | components/bulk/server/modules/bulk/deliver-sms.ts:17 (direct-call, production); components/worker.steward/server/storage/worker-steward-assignments.ts:329 (direct-call, internal-storage) |
| storage.contacts.phoneNumbers.createPhoneNumber | core | server/storage/contacts.ts:784 | 1 consumers; 54 uncertain | server/plugins/wizards/plugins/employer-onboarding.ts:116 (direct-call, production) |
| storage.contacts.getContact | core | server/storage/contacts.ts:883 | 21 consumers; 55 uncertain | components/bulk/server/modules/bulk/deliver-email.ts:62 (direct-call, production); components/bulk/server/modules/bulk/deliver-inapp.ts:16 (direct-call, production) |
| storage.contacts.getContactByEmail | core | server/storage/contacts.ts:889 | 5 consumers; 55 uncertain | components/sitespecific.gbhet.legal/server/plugins/wizards/plugins/gbhet-legal-workers.ts:199 (direct-call, production); server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts:296 (direct-call, production) |
| storage.contacts.getExistingIds | core | server/storage/contacts.ts:906 | 2 consumers; 55 uncertain | components/bulk/server/modules/bulk/messages.ts:194 (direct-call, production); server/storage/contacts.ts:1243 (callback/reference, internal-storage) |
| storage.contacts.searchWithPrimaryContactInfo | core | server/storage/contacts.ts:916 | 2 consumers; 55 uncertain | components/bulk/server/modules/bulk/messages.ts:576 (direct-call, production); server/storage/contacts.ts:1242 (callback/reference, internal-storage) |
| storage.contacts.createContact | core | server/storage/contacts.ts:993 | 6 consumers; 55 uncertain | server/plugins/wizards/plugins/employer-onboarding.ts:98 (direct-call, production); server/services/user-contact-sync.ts:47 (direct-call, production) |
| storage.dispatches.getByWorker | dispatch | server/storage/dispatch/dispatches.ts:437 | 2 consumers; 54 uncertain | components/dispatch.singleshift/server/plugins/system/denorm/plugins/dispatch/singleshift.ts:43 (direct-call, production); server/plugins/system/denorm/plugins/dispatch/accepted.ts:45 (direct-call, production) |
| storage.dispatches.findByCommId | dispatch | server/storage/dispatch/dispatches.ts:441 | 1 consumers; 54 uncertain | server/services/dispatch/notifications.ts:408 (direct-call, production) |
| storage.dispatches.update | dispatch | server/storage/dispatch/dispatches.ts:517 | 1 consumers; 54 uncertain | server/services/dispatch/notifications.ts:383 (direct-call, production) |
| storage.dispatches.setStatus | dispatch | server/storage/dispatch/dispatches.ts:644 | 1 consumers; 54 uncertain | server/services/dispatch/notifications.ts:418 (direct-call, production) |
| server/storage/dispatch/eligible-workers.ts#createDispatchEligibleWorkersStorage.getEligibleWorkersForJob | dispatch | server/storage/dispatch/eligible-workers.ts:596 | 5 consumers; 0 uncertain | components/sitespecific.t631.interviews/scripts/legacy-oneoffs/verify-t631-offers.ts:25 (direct-call, tool/oneoff/migration); components/sitespecific.t631.interviews/scripts/legacy-oneoffs/verify-t631-offers.ts:26 (direct-call, tool/oneoff/migration) |
| server/storage/dispatch/eligible-workers.ts#createDispatchEligibleWorkersStorage.checkWorkerEligibility | dispatch | server/storage/dispatch/eligible-workers.ts:684 | 1 consumers; 0 uncertain | server/modules/dispatch/jobs.ts:576 (direct-call, production) |
| storage.dispatchJobs.get | dispatch | server/storage/dispatch/jobs.ts:271 | 5 consumers; 55 uncertain | components/dispatch.fore/server/tokens.ts:19 (direct-call, production); components/dispatch.fore/server/tokens.ts:54 (direct-call, production) |
| storage.dispatchJobs.getWithRelations | dispatch | server/storage/dispatch/jobs.ts:277 | 6 consumers; 54 uncertain | components/dispatch.singleshift/server/plugins/system/denorm/plugins/dispatch/singleshift.ts:48 (direct-call, production); server/plugins/system/denorm/plugins/dispatch/accepted.ts:50 (direct-call, production) |
| server/storage/dispatch/worker-status.ts#createWorkerDispatchStatusStorage.get | dispatch | server/storage/dispatch/worker-status.ts:188 | 5 consumers; 6 uncertain | server/modules/dispatch/worker-status.ts:37 (direct-call, production); server/storage/dispatch/worker-status.ts:146 (direct-call, internal-storage) |
| server/storage/dispatch/worker-status.ts#createWorkerDispatchStatusStorage.getByWorker | dispatch | server/storage/dispatch/worker-status.ts:197 | 17 consumers; 6 uncertain | components/dispatch.asi/scripts/oneoffs/smoke-dispatch-asi.ts:29 (direct-call, tool/oneoff/migration); components/dispatch.asi/scripts/oneoffs/smoke-dispatch-asi.ts:42 (direct-call, tool/oneoff/migration) |
| server/storage/dispatch/worker-status.ts#createWorkerDispatchStatusStorage.create | dispatch | server/storage/dispatch/worker-status.ts:208 | 1 consumers; 6 uncertain | server/modules/dispatch/worker-status.ts:61 (direct-call, production) |
| server/storage/dispatch/worker-status.ts#createWorkerDispatchStatusStorage.update | dispatch | server/storage/dispatch/worker-status.ts:238 | 1 consumers; 6 uncertain | server/modules/dispatch/worker-status.ts:131 (direct-call, production) |
| server/storage/dispatch/worker-status.ts#createWorkerDispatchStatusStorage.upsertByWorker | dispatch | server/storage/dispatch/worker-status.ts:269 | 10 consumers; 6 uncertain | components/dispatch.asi/scripts/oneoffs/smoke-dispatch-asi.ts:40 (direct-call, tool/oneoff/migration); components/dispatch.asi/scripts/oneoffs/smoke-dispatch-asi.ts:56 (direct-call, tool/oneoff/migration) |
| server/storage/dispatch/worker-status.ts#createWorkerDispatchStatusStorage.delete | dispatch | server/storage/dispatch/worker-status.ts:313 | 1 consumers; 6 uncertain | server/modules/dispatch/worker-status.ts:150 (direct-call, production) |
| storage.employerCompanies.getAllWithCompanyName | core | server/storage/employers/companies.ts:78 | 1 consumers; 54 uncertain | components/sitespecific.hta/server/plugins/system/denorm/plugins/dispatch/hta-home-employer.ts:105 (direct-call, production) |
| storage.employerCompanies.getByEmployerIdsWithCompanyName | core | server/storage/employers/companies.ts:95 | 1 consumers; 54 uncertain | server/services/employer-compliance.ts:54 (direct-call, production) |
| storage.employerContacts.get | core | server/storage/employers/contacts.ts:196 | 12 consumers; 54 uncertain | server/plugins/tokens/plugins/employer-contact.ts:59 (direct-call, production); server/storage/employers/contacts.ts:253 (direct-call, internal-storage) |
| storage.employerContacts.create | core | server/storage/employers/contacts.ts:45 | 1 consumers; 54 uncertain | server/plugins/wizards/plugins/employer-onboarding.ts:107 (direct-call, production) |
| storage.employers.createEmployer | core | server/storage/employers/employers.ts:116 | 2 consumers; 55 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-cobra-enrollment.ts:95 (direct-call, production); server/plugins/wizards/plugins/employer-onboarding.ts:84 (direct-call, production) |
| storage.employers.getEmployer | core | server/storage/employers/employers.ts:61 | 8 consumers; 57 uncertain | components/trust.benefits.scan/server/modules/wmb-scan-queue.ts:256 (direct-call, production); components/trust.benefits.scan/server/services/benefits-scan.ts:619 (direct-call, production) |
| storage.employers.getBySiriusId | core | server/storage/employers/employers.ts:80 | 2 consumers; 55 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-cobra-enrollment.ts:92 (direct-call, production); components/sitespecific.bao/server/plugins/wizards/plugins/bao-cobra-enrollment.ts:101 (direct-call, production) |
| storage.employerPolicyHistory.getEmployerPolicyHistory | core | server/storage/employers/policy-history.ts:120 | 3 consumers; 55 uncertain | components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:117 (direct-call, production); server/modules/employers/policy-history.ts:27 (direct-call, production) |
| storage.employerPolicyHistory.createEmployerPolicyHistory | core | server/storage/employers/policy-history.ts:171 | 1 consumers; 54 uncertain | server/modules/employers/policy-history.ts:54 (direct-call, production) |
| storage.employerPolicyHistory.updateEmployerPolicyHistory | core | server/storage/employers/policy-history.ts:187 | 1 consumers; 54 uncertain | server/modules/employers/policy-history.ts:78 (direct-call, production) |
| storage.employerPolicyHistory.deleteEmployerPolicyHistory | core | server/storage/employers/policy-history.ts:203 | 1 consumers; 54 uncertain | server/modules/employers/policy-history.ts:97 (direct-call, production) |
| storage.esigs.getEsigById | core | server/storage/esigs.ts:26 | 2 consumers; 54 uncertain | server/modules/esigs.ts:248 (direct-call, production); server/storage/esigs.ts:120 (direct-call, internal-storage) |
| storage.esigs.createEsig | core | server/storage/esigs.ts:56 | 3 consumers; 54 uncertain | server/modules/esigs.ts:116 (direct-call, production); server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts:229 (direct-call, production) |
| storage.files.create | core | server/storage/files.ts:142 | 2 consumers; 54 uncertain | server/modules/esigs.ts:228 (direct-call, production); tests/server/file-inline-trust.test.ts:168 (direct-call, test) |
| storage.helps.getAll | core | server/storage/helps.ts:21 | 1 consumers; 48 uncertain | server/modules/helps.ts:35 (direct-call, production) |
| storage.helps.get | core | server/storage/helps.ts:26 | 1 consumers; 48 uncertain | server/modules/helps.ts:66 (direct-call, production) |
| storage.helps.create | core | server/storage/helps.ts:32 | 1 consumers; 48 uncertain | server/modules/helps.ts:77 (direct-call, production) |
| storage.helps.update | core | server/storage/helps.ts:38 | 1 consumers; 48 uncertain | server/modules/helps.ts:92 (direct-call, production) |
| storage.helps.delete | core | server/storage/helps.ts:44 | 1 consumers; 48 uncertain | server/modules/helps.ts:108 (direct-call, production) |
| storage.helps.findMatchingForPath | core | server/storage/helps.ts:50 | 1 consumers; 48 uncertain | server/modules/helps.ts:49 (direct-call, production) |
| storage.ledger.entries.getBalancesByEntityAndAccount | ledger | server/storage/ledger.ts:1217 | 1 consumers; 54 uncertain | server/services/employer-compliance.ts:60 (direct-call, production) |
| storage.ledger.entries.getMonthlyDeltasByEntityAndAccount | ledger | server/storage/ledger.ts:1243 | 1 consumers; 54 uncertain | server/services/employer-compliance.ts:33 (direct-call, production) |
| storage.ledger.entries.getTransactions | ledger | server/storage/ledger.ts:1289 | 6 consumers; 54 uncertain | server/modules/worker-hours.ts:168 (direct-call, production); server/modules/worker-hours.ts:174 (direct-call, production) |
| storage.ledger.entries.hasNonzeroBalanceHistory | ledger | server/storage/ledger.ts:314 | 4 consumers; 54 uncertain | components/sitespecific.bao/server/services/sitespecific/bao/worker-coverage-dashboard.ts:292 (direct-call, production); components/sitespecific.bao/tests/ledger/balance-history-postgres.test.ts:8 (direct-call, test) |
| storage.ledger.accounts.getAll | ledger | server/storage/ledger.ts:354 | 1 consumers; 54 uncertain | components/sitespecific.bao/server/services/sitespecific/bao/worker-coverage-dashboard.ts:242 (direct-call, production) |
| storage.ledger.accounts.get | ledger | server/storage/ledger.ts:360 | 2 consumers; 55 uncertain | server/modules/bargaining-units.ts:219 (direct-call, production); server/services/employer-compliance.ts:95 (direct-call, production) |
| storage.ledger.accounts.getBySiriusId | ledger | server/storage/ledger.ts:366 | 1 consumers; 54 uncertain | server/plugins/tokens/plugins/compliance.ts:81 (direct-call, production) |
| storage.ledger.ea.getByEntityWithBalance | ledger | server/storage/ledger.ts:535 | 1 consumers; 54 uncertain | components/sitespecific.bao/server/services/sitespecific/bao/worker-coverage-dashboard.ts:241 (direct-call, production) |
| storage.ledger.ea.getOrCreate | ledger | server/storage/ledger.ts:571 | 1 consumers; 54 uncertain | server/plugins/wizards/plugins/employer-onboarding.ts:231 (direct-call, production) |
| storage.letterTemplates.get | core | server/storage/letter-templates.ts:37 | 1 consumers; 55 uncertain | components/bulk/server/services/bulk-enqueue-templates.ts:21 (direct-call, production) |
| server/storage/phone-optin-validation.ts#createPhoneOptinValidationStorage.write | core | server/storage/phone-optin-validation.ts:35 | 1 consumers; 0 uncertain | server/services/comm/validators/phone.ts:178 (direct-call, production) |
| storage.policies.getAllPolicies | core | server/storage/policies.ts:39 | 1 consumers; 54 uncertain | server/modules/policies.ts:23 (direct-call, production) |
| storage.policies.getPolicyById | core | server/storage/policies.ts:44 | 11 consumers; 56 uncertain | components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:128 (direct-call, production); components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:140 (direct-call, production) |
| storage.policies.getPolicyBySiriusId | core | server/storage/policies.ts:53 | 5 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-cobra-enrollment.ts:76 (direct-call, production); components/sitespecific.bao/server/plugins/wizards/plugins/bao-cobra-enrollment.ts:85 (direct-call, production) |
| storage.policies.createPolicy | core | server/storage/policies.ts:62 | 2 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-cobra-enrollment.ts:79 (direct-call, production); server/modules/policies.ts:54 (direct-call, production) |
| storage.policies.updatePolicy | core | server/storage/policies.ts:72 | 1 consumers; 54 uncertain | server/modules/policies.ts:83 (direct-call, production) |
| storage.policies.deletePolicy | core | server/storage/policies.ts:83 | 1 consumers; 54 uncertain | server/modules/policies.ts:128 (direct-call, production) |
| storage.policies.duplicatePolicy | core | server/storage/policies.ts:92 | 1 consumers; 54 uncertain | server/modules/policies.ts:105 (direct-call, production) |
| storage.readOnly.query | core | server/storage/read-only.ts:14 | 48 consumers; 49 uncertain | components/edls/server/plugins/quicksearch/plugins/edls-sheet.ts:244 (direct-call, production); components/grievance/server/plugins/quicksearch/plugins/grievance.ts:136 (direct-call, production) |
| storage.btuPolitical.getDistrictCache | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:198 | 1 consumers; 54 uncertain | server/services/google-civics.ts:105 (direct-call, production) |
| storage.btuPolitical.getOfficial | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:60 | 1 consumers; 54 uncertain | server/services/google-civics.ts:110 (direct-call, production) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.ensureBpsEmployeeIdType | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:110 | 5 consumers; 0 uncertain | server/plugins/wizards/engine/types/btu_dues_allocation.ts:745 (direct-call, production); server/plugins/wizards/engine/types/btu_worker_import.ts:650 (direct-call, production) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.findWorkerByBpsEmployeeId | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:126 | 10 consumers; 0 uncertain | server/modules/sitespecific/btu/building-rep-import.ts:134 (direct-call, production); server/modules/sitespecific/btu/sig-import.ts:201 (direct-call, production) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.findEmployerMapping | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:147 | 2 consumers; 0 uncertain | server/plugins/wizards/engine/types/btu_worker_import.ts:364 (direct-call, production); server/plugins/wizards/engine/types/btu_worker_import.ts:723 (direct-call, production) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.createWorkerWithContact | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:221 | 1 consumers; 0 uncertain | server/plugins/wizards/engine/types/btu_worker_import.ts:463 (direct-call, production) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.updateWorkerContact | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:289 | 2 consumers; 0 uncertain | server/plugins/wizards/engine/types/btu_worker_import.ts:397 (direct-call, production); server/plugins/wizards/engine/types/btu_worker_import.ts:754 (direct-call, production) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.upsertEmploymentRecord | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:381 | 6 consumers; 0 uncertain | server/plugins/wizards/engine/types/btu_worker_import.ts:415 (direct-call, production); server/plugins/wizards/engine/types/btu_worker_import.ts:426 (direct-call, production) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.terminateWorkersNotInList | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:452 | 1 consumers; 0 uncertain | server/plugins/wizards/engine/types/btu_worker_import.ts:573 (direct-call, production) |
| server/storage/sitespecific/btu/worker-import.ts#createBtuWorkerImportStorage.createMissingEmployerMappings | sitespecific.btu | server/storage/sitespecific/btu/worker-import.ts:533 | 2 consumers; 0 uncertain | server/plugins/wizards/engine/types/btu_worker_import.ts:563 (direct-call, production); server/plugins/wizards/engine/types/btu_worker_import.ts:831 (direct-call, production) |
| server/storage/system/component-ownership.ts#componentOwnershipStorage.read | core | server/storage/system/component-ownership.ts:11 | 3 consumers; 0 uncertain | server/services/component/ownership.ts:17 (direct-call, production); server/services/component/ownership.ts:21 (direct-call, production) |
| server/storage/system/component-ownership.ts#componentOwnershipStorage.record | core | server/storage/system/component-ownership.ts:59 | 1 consumers; 0 uncertain | server/services/component/ownership.ts:13 (direct-call, production) |
| server/storage/system/denorm-spans.ts#createDenormSpansStorage.replace | core | server/storage/system/denorm-spans.ts:22 | 5 consumers; 0 uncertain | components/trust.benefits/server/plugins/system/denorm/plugins/workerBenefitCoverageSpans.ts:32 (direct-call, production); components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:101 (direct-call, test) |
| storage.denorm.countByStatusForConfig | core | server/storage/system/denorm.ts:283 | 4 consumers; 48 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:479 (direct-call, test); components/trust.providers.edi/server/services/coverage-spans/source-readiness.ts:22 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.get | core | server/storage/system/entity-metadata.ts:472 | 8 consumers; 0 uncertain | scripts/oneoffs/verify-auth-identity-logging.ts:68 (direct-call, tool/oneoff/migration); scripts/oneoffs/verify-auth-identity-logging.ts:82 (direct-call, tool/oneoff/migration) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.getByMetadataId | core | server/storage/system/entity-metadata.ts:482 | 1 consumers; 0 uncertain | server/services/record-go.ts:114 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.getBySequence | core | server/storage/system/entity-metadata.ts:492 | 1 consumers; 0 uncertain | server/services/record-go.ts:116 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.getMany | core | server/storage/system/entity-metadata.ts:502 | 2 consumers; 0 uncertain | components/edls/server/services/edls-worker-assignment.ts:15 (direct-call, production); server/modules/webservices/admin.ts:71 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.getSnapshotMetadata | core | server/storage/system/entity-metadata.ts:521 | 1 consumers; 0 uncertain | components/edls/server/snapshot-capture.ts:14 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.recordMutation | core | server/storage/system/entity-metadata.ts:527 | 3 consumers; 0 uncertain | components/edls/server/storage/edls/sheets.ts:219 (direct-call, internal-storage); server/storage/contacts.ts:320 (direct-call, internal-storage) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.recordSubrecordTouch | core | server/storage/system/entity-metadata.ts:568 | 1 consumers; 0 uncertain | server/storage/middleware/logging.ts:924 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.recordDeletion | core | server/storage/system/entity-metadata.ts:649 | 1 consumers; 0 uncertain | server/storage/middleware/logging.ts:904 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.listContexts | core | server/storage/system/entity-metadata.ts:657 | 1 consumers; 0 uncertain | server/plugins/system/cron/plugins/entityMetadataOrphanSweep.ts:54 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.checkContext | core | server/storage/system/entity-metadata.ts:669 | 2 consumers; 0 uncertain | server/plugins/system/cron/plugins/entityMetadataOrphanSweep.ts:55 (direct-call, production); server/storage/system/entity-metadata-admin.ts:203 (direct-call, internal-storage) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.findOrphans | core | server/storage/system/entity-metadata.ts:715 | 1 consumers; 0 uncertain | server/plugins/system/cron/plugins/entityMetadataOrphanSweep.ts:61 (direct-call, production) |
| server/storage/system/entity-metadata.ts#createEntityMetadataStorage.removeOrphans | core | server/storage/system/entity-metadata.ts:743 | 1 consumers; 0 uncertain | server/plugins/system/cron/plugins/entityMetadataOrphanSweep.ts:66 (direct-call, production) |
| storage.flood.listFloodEvents | core | server/storage/system/flood.ts:49 | 1 consumers; 48 uncertain | server/modules/system/flood.ts:12 (direct-call, production) |
| storage.flood.getDistinctEventTypes | core | server/storage/system/flood.ts:66 | 1 consumers; 48 uncertain | server/modules/system/flood.ts:23 (direct-call, production) |
| storage.flood.deleteFloodEvent | core | server/storage/system/flood.ts:76 | 1 consumers; 48 uncertain | server/modules/system/flood.ts:31 (direct-call, production) |
| storage.flood.deleteFloodEventsByType | core | server/storage/system/flood.ts:81 | 1 consumers; 48 uncertain | server/modules/system/flood.ts:42 (direct-call, production) |
| storage.flood.deleteAllFloodEvents | core | server/storage/system/flood.ts:91 | 1 consumers; 48 uncertain | server/modules/system/flood.ts:43 (direct-call, production) |
| storage.logs.getLogsByHostEntityIds | core | server/storage/system/logs.ts:175 | 3 consumers; 48 uncertain | components/bulk/server/modules/bulk/messages.ts:488 (direct-call, production); tests/logs/timestamps.test.ts:36 (direct-call, test) |
| storage.logs.create | core | server/storage/system/logs.ts:220 | 4 consumers; 48 uncertain | server/services/logs-transport.ts:77 (direct-call, production); tests/logs/private-log-events.test.ts:20 (direct-call, test) |
| storage.pluginConfigs.getByKindAndPlugin | core | server/storage/system/plugin-configs.ts:343 | 3 consumers; 54 uncertain | components/trust.providers.edi/server/plugins/trust/provider-edi/coverage-readiness.ts:30 (direct-call, production); components/trust.providers.edi/server/plugins/trust/provider-edi/maintained-coverage.ts:78 (direct-call, production) |
| storage.pluginConfigs.getWithSubsidiary | core | server/storage/system/plugin-configs.ts:516 | 1 consumers; 54 uncertain | components/trust.providers.edi/server/plugins/wizards/plugins/trust-provider-edi.ts:219 (direct-call, production) |
| storage.pluginConfigs.search | core | server/storage/system/plugin-configs.ts:531 | 9 consumers; 54 uncertain | components/sitespecific.bao/server/services/sitespecific/bao/worker-coverage-dashboard.ts:193 (direct-call, production); components/sitespecific.gbhet.legal/server/plugins/wizards/gbhet-legal-benefits.ts:16 (direct-call, production) |
| storage.processes.get | core | server/storage/system/processes.ts:55 | 1 consumers; 0 uncertain | server/plugins/system/status/plugins/process.ts:22 (direct-call, production) |
| server/storage/system/semaphores.ts#semaphoreStorage.status | core | server/storage/system/semaphores.ts:103 | 2 consumers; 1 uncertain | server/plugins/system/status/plugins/semaphores.ts:37 (direct-call, production); server/plugins/system/status/plugins/semaphores.ts:70 (direct-call, production) |
| storage.sessions.getSessions | core | server/storage/system/sessions.ts:116 | 1 consumers; 55 uncertain | server/modules/system/sessions.ts:14 (direct-call, production) |
| storage.sessions.deleteSession | core | server/storage/system/sessions.ts:148 | 4 consumers; 55 uncertain | server/auth/session-store.ts:73 (direct-call, production); server/auth/session-store.ts:129 (direct-call, production) |
| storage.sessions.getSessionData | core | server/storage/system/sessions.ts:177 | 1 consumers; 55 uncertain | server/auth/session-store.ts:89 (direct-call, production) |
| storage.sessions.upsertSession | core | server/storage/system/sessions.ts:188 | 20 consumers; 55 uncertain | components/system.session_history/tests/auth/session-device-storage.test.ts:65 (direct-call, test); components/system.session_history/tests/auth/session-device-storage.test.ts:88 (direct-call, test) |
| storage.sessions.touchSession | core | server/storage/system/sessions.ts:275 | 3 consumers; 55 uncertain | components/system.session_history/tests/auth/session-device-storage.test.ts:120 (direct-call, test); components/system.session_history/tests/auth/session-device-storage.test.ts:133 (direct-call, test) |
| storage.variables.delete | core | server/storage/system/variables.ts:127 | 1 consumers; 57 uncertain | server/services/worker-comms-compliance.ts:65 (direct-call, production) |
| storage.variables.getByName | core | server/storage/system/variables.ts:69 | 16 consumers; 58 uncertain | components/dispatch.eba/server/modules/dispatch/eba-config.ts:17 (direct-call, production); components/sitespecific.hta/server/plugins/system/denorm/plugins/dispatch/hta-home-employer.ts:38 (direct-call, production) |
| storage.variables.getByNamePrefix | core | server/storage/system/variables.ts:75 | 1 consumers; 57 uncertain | server/services/worker-comms-compliance.ts:13 (direct-call, production) |
| storage.variables.create | core | server/storage/system/variables.ts:88 | 2 consumers; 57 uncertain | server/modules/business-calendars.ts:74 (direct-call, production); server/services/worker-comms-compliance.ts:58 (direct-call, production) |
| storage.variables.update | core | server/storage/system/variables.ts:99 | 4 consumers; 57 uncertain | server/modules/business-calendars.ts:71 (direct-call, production); server/modules/business-calendars.ts:78 (direct-call, production) |
| storage.tokenEntities.getContactRow | core | server/storage/token-entities.ts:109 | 3 consumers; 48 uncertain | components/bulk/server/plugins/tokens/plugins/bulk-participant.ts:131 (direct-call, production); server/plugins/tokens/plugins/contact.ts:10 (direct-call, production) |
| storage.tokenEntities.getContactsBasicByIds | core | server/storage/token-entities.ts:119 | 1 consumers; 48 uncertain | components/bulk/server/modules/bulk/messages.ts:941 (direct-call, production) |
| storage.tokenEntities.getWorkerRowByContactId | core | server/storage/token-entities.ts:134 | 1 consumers; 48 uncertain | server/plugins/tokens/plugins/worker.ts:17 (direct-call, production) |
| storage.tokenEntities.getWorkerRowById | core | server/storage/token-entities.ts:151 | 4 consumers; 48 uncertain | components/dispatch.fore/server/tokens.ts:33 (direct-call, production); components/sitespecific.t631.interviews/server/plugins/tokens/plugins/sitespecific-t631-interview.ts:110 (direct-call, production) |
| storage.tokenEntities.getEmployerRow | core | server/storage/token-entities.ts:168 | 3 consumers; 48 uncertain | server/plugins/tokens/plugins/employer.ts:98 (direct-call, production); server/plugins/tokens/plugins/employer.ts:125 (direct-call, production) |
| storage.tokenEntities.getFirstEmployerLinkRowForContact | core | server/storage/token-entities.ts:178 | 1 consumers; 48 uncertain | server/plugins/tokens/plugins/employer.ts:129 (direct-call, production) |
| storage.tokenEntities.getBargainingUnitRow | core | server/storage/token-entities.ts:189 | 1 consumers; 48 uncertain | server/plugins/tokens/plugins/worker.ts:229 (direct-call, production) |
| storage.tokenEntities.getWorkStatusRow | core | server/storage/token-entities.ts:199 | 1 consumers; 48 uncertain | server/plugins/tokens/plugins/worker.ts:255 (direct-call, production) |
| storage.tokenEntities.getMemberStatusNames | core | server/storage/token-entities.ts:209 | 1 consumers; 48 uncertain | server/plugins/tokens/plugins/worker.ts:285 (direct-call, production) |
| storage.tokenEntities.getLatestCardcheckForWorker | core | server/storage/token-entities.ts:220 | 1 consumers; 48 uncertain | server/plugins/tokens/plugins/worker.ts:349 (direct-call, production) |
| storage.tokenEntities.getNameByReference | core | server/storage/token-entities.ts:249 | 1 consumers; 48 uncertain | server/plugins/tokens/plugins/field.ts:47 (direct-call, production) |
| storage.tokenEntities.getRowByReference | core | server/storage/token-entities.ts:258 | 1 consumers; 48 uncertain | server/plugins/tokens/plugins/entity-relations.ts:270 (direct-call, production) |
| storage.users.getUser | core | server/storage/users.ts:111 | 1 consumers; 54 uncertain | server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts:294 (direct-call, production) |
| storage.users.getUserByEmail | core | server/storage/users.ts:117 | 5 consumers; 54 uncertain | components/bulk/server/modules/bulk/deliver-inapp.ts:18 (direct-call, production); server/plugins/wizards/plugins/employer-onboarding.ts:145 (direct-call, production) |
| storage.users.createUser | core | server/storage/users.ts:162 | 3 consumers; 54 uncertain | server/plugins/wizards/plugins/employer-onboarding.ts:155 (direct-call, production); tests/auth/user-email-identity.test.ts:57 (direct-call, test) |
| storage.users.getRoleByName | core | server/storage/users.ts:479 | 1 consumers; 54 uncertain | server/plugins/wizards/plugins/employer-onboarding.ts:174 (direct-call, production) |
| storage.users.assignRoleToUser | core | server/storage/users.ts:564 | 2 consumers; 54 uncertain | server/plugins/wizards/plugins/employer-onboarding.ts:178 (direct-call, production); server/plugins/wizards/plugins/employer-onboarding.ts:197 (direct-call, production) |
| storage.users.getUserRoles | core | server/storage/users.ts:582 | 2 consumers; 54 uncertain | server/plugins/wizards/plugins/employer-onboarding.ts:176 (direct-call, production); server/plugins/wizards/plugins/employer-onboarding.ts:193 (direct-call, production) |
| storage.users.getUsersWithAnyPermission | core | server/storage/users.ts:769 | 1 consumers; 54 uncertain | server/modules/event-notifier-meta.ts:41 (direct-call, production) |
| storage.users.getUsersWithAnyPermissionInRole | core | server/storage/users.ts:805 | 1 consumers; 54 uncertain | server/modules/event-notifier-meta.ts:36 (direct-call, production) |
| storage.users.getUsersByIds | core | server/storage/users.ts:841 | 1 consumers; 54 uncertain | server/modules/event-notifier-meta.ts:33 (direct-call, production) |
| server/storage/utils/validation.ts:148:5:validate | core | server/storage/utils/validation.ts:148 | 1 consumers; 0 uncertain | server/storage/utils/validation.ts:158 (direct-call, production) |
| server/storage/utils/validation.ts:181:5:validate | core | server/storage/utils/validation.ts:181 | 1 consumers; 0 uncertain | server/storage/utils/validation.ts:191 (direct-call, production) |
| storage.wcCache.read | core | server/storage/wc-cache.ts:198 | 1 consumers; 49 uncertain | server/services/webclient/client.ts:237 (direct-call, production) |
| storage.wcCache.writeSuccess | core | server/storage/wc-cache.ts:223 | 1 consumers; 49 uncertain | server/services/webclient/client.ts:332 (direct-call, production) |
| storage.wcCache.writeFailure | core | server/storage/wc-cache.ts:260 | 1 consumers; 49 uncertain | server/services/webclient/client.ts:360 (direct-call, production) |
| storage.wcCache.canStore | core | server/storage/wc-cache.ts:296 | 2 consumers; 49 uncertain | server/services/webclient/client.ts:284 (direct-call, production); server/services/webclient/wc-vendor-context.ts:550 (direct-call, production) |
| storage.wcStats.recordCall | core | server/storage/wc-stats.ts:173 | 1 consumers; 48 uncertain | server/services/webclient/client.ts:137 (direct-call, production) |
| storage.wizardEmployerMonthly.listAllEmployersWithUploadsForRange | core | server/storage/wizard_employer_monthly.ts:130 | 2 consumers; 48 uncertain | server/services/employer-compliance.ts:51 (direct-call, production); tests/employers/compliance-upload-storage.test.ts:52 (direct-call, test) |
| storage.wizardEmployerMonthly.listEmployerWithUploadsForRange | core | server/storage/wizard_employer_monthly.ts:134 | 5 consumers; 48 uncertain | server/services/employer-compliance.ts:101 (direct-call, production); tests/employers/compliance-upload-storage.test.ts:41 (direct-call, test) |
| storage.wizardEmploymentStatusMappings.getByEmployer | core | server/storage/wizard-employment-status-mappings.ts:84 | 2 consumers; 54 uncertain | components/sitespecific.gbhet.shifts/server/plugins/wizards/plugins/gbhe-local26-hourly.ts:233 (direct-call, production); server/plugins/wizards/plugins/feed-steps.ts:577 (direct-call, production) |
| storage.wizardEmploymentStatusMappings.upsert | core | server/storage/wizard-employment-status-mappings.ts:92 | 2 consumers; 54 uncertain | components/sitespecific.gbhet.shifts/server/plugins/wizards/plugins/gbhe-local26-hourly.ts:276 (direct-call, production); server/plugins/wizards/plugins/feed-steps.ts:618 (direct-call, production) |
| storage.wizards.getById | core | server/storage/wizards.ts:136 | 12 consumers; 54 uncertain | components/sitespecific.gbhet.legal/server/plugins/tokens/plugins/legal-upload.ts:35 (direct-call, production); components/sitespecific.gbhet.legal/server/plugins/wizards/plugins/gbhet-legal-workers.ts:201 (direct-call, production) |
| storage.wizards.create | core | server/storage/wizards.ts:147 | 6 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-care-incentives.ts:505 (direct-call, production); components/sitespecific.bao/server/plugins/wizards/plugins/bao-exemptions.ts:106 (direct-call, production) |
| storage.wizards.createMonthlyWizard | core | server/storage/wizards.ts:158 | 4 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-monthly-hours.ts:429 (direct-call, production); components/sitespecific.gbhet.legal/server/plugins/wizards/plugins/gbhet-legal-workers.ts:373 (direct-call, production) |
| storage.wizards.findMonthlyWizardsForPeriod | core | server/storage/wizards.ts:178 | 2 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-monthly-hours.ts:417 (direct-call, production); components/sitespecific.gbhet.legal/server/plugins/wizards/plugins/gbhet-legal-workers.ts:359 (direct-call, production) |
| storage.wizards.findCompletedMonthlyWizardForPeriod | core | server/storage/wizards.ts:195 | 1 consumers; 54 uncertain | components/sitespecific.gbhet.legal/server/plugins/wizards/plugins/gbhet-legal-workers.ts:395 (direct-call, production) |
| storage.wizards.update | core | server/storage/wizards.ts:213 | 8 consumers; 54 uncertain | server/plugins/wizards/plugins/btu-cardcheck-scrape-import.ts:49 (direct-call, production); tests/wizards/mutation-policy.test.ts:70 (direct-call, test) |
| storage.wizards.mergeData | core | server/storage/wizards.ts:249 | 4 consumers; 54 uncertain | components/trust.providers.edi/server/plugins/wizards/plugins/trust-provider-edi.ts:429 (direct-call, production); tests/wizards/mutation-policy.test.ts:71 (direct-call, test) |
| storage.wizards.saveReportData | core | server/storage/wizards.ts:314 | 12 consumers; 54 uncertain | components/edls/server/plugins/wizards/plugins/report-edls-scheduled-too-soon.ts:131 (direct-call, production); components/edls/server/plugins/wizards/plugins/report-edls-soop.ts:56 (direct-call, production) |
| storage.wizards.getReportData | core | server/storage/wizards.ts:333 | 5 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-care-incentives.ts:400 (direct-call, production); components/sitespecific.bao/server/plugins/wizards/plugins/bao-care-incentives.ts:474 (direct-call, production) |
| storage.wizards.deleteReportData | core | server/storage/wizards.ts:353 | 6 consumers; 54 uncertain | components/edls/server/plugins/wizards/plugins/report-edls-scheduled-too-soon.ts:128 (direct-call, production); components/edls/server/plugins/wizards/plugins/report-edls-soop.ts:53 (direct-call, production) |
| storage.wizards.withOwnedRun | core | server/storage/wizards.ts:87 | 4 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-care-incentives.ts:318 (direct-call, production); components/sitespecific.bao/server/plugins/wizards/plugins/bao-care-incentives.ts:409 (direct-call, production) |
| storage.wizards.list | core | server/storage/wizards.ts:97 | 1 consumers; 54 uncertain | components/sitespecific.gbhet.legal/server/plugins/wizards/plugins/gbhet-legal-workers.ts:315 (direct-call, production) |
| storage.workerBans.getByWorker | core | server/storage/worker-bans.ts:144 | 3 consumers; 54 uncertain | components/dispatch.ban/server/plugins/system/denorm/plugins/dispatch/ban.ts:49 (direct-call, production); components/dispatch.ban/server/plugins/system/denorm/plugins/dispatch/banFacility.ts:51 (direct-call, production) |
| storage.workerHours.getCurrentEmployment | core | server/storage/worker-hours.ts:173 | 1 consumers; 54 uncertain | components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:106 (direct-call, production) |
| storage.workerHours.getWorkerHoursById | core | server/storage/worker-hours.ts:207 | 2 consumers; 54 uncertain | server/modules/worker-hours.ts:87 (direct-call, production); server/modules/worker-hours.ts:162 (direct-call, production) |
| storage.workerHours.getWorkerHours | core | server/storage/worker-hours.ts:232 | 1 consumers; 54 uncertain | server/modules/worker-hours.ts:38 (direct-call, production) |
| storage.workerHours.getWorkerHoursCurrent | core | server/storage/worker-hours.ts:258 | 3 consumers; 54 uncertain | components/worker.steward/server/storage/worker-steward-assignments.ts:293 (direct-call, internal-storage); server/modules/worker-hours.ts:28 (direct-call, production) |
| storage.workerHours.getWorkerHoursHistory | core | server/storage/worker-hours.ts:311 | 1 consumers; 54 uncertain | server/modules/worker-hours.ts:31 (direct-call, production) |
| storage.workerHours.getWorkerHoursMonthly | core | server/storage/worker-hours.ts:381 | 1 consumers; 54 uncertain | server/modules/worker-hours.ts:34 (direct-call, production) |
| storage.workerHours.createWorkerHours | core | server/storage/worker-hours.ts:457 | 1 consumers; 54 uncertain | server/modules/worker-hours.ts:59 (direct-call, production) |
| storage.workerHours.updateWorkerHours | core | server/storage/worker-hours.ts:520 | 1 consumers; 54 uncertain | server/modules/worker-hours.ts:106 (direct-call, production) |
| storage.workerHours.deleteWorkerHours | core | server/storage/worker-hours.ts:596 | 1 consumers; 54 uncertain | server/modules/worker-hours.ts:138 (direct-call, production) |
| storage.workerHours.getEmployerMonthRowsByWorkerStatusAndMonths | core | server/storage/worker-hours.ts:822 | 1 consumers; 54 uncertain | components/sitespecific.hta/server/plugins/system/denorm/plugins/dispatch/hta-home-employer.ts:86 (direct-call, production) |
| storage.workerMsh.getWorkerMsh | core | server/storage/worker-msh.ts:115 | 2 consumers; 54 uncertain | components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:367 (direct-call, production); server/modules/worker-msh.ts:16 (direct-call, production) |
| storage.workerMsh.createWorkerMsh | core | server/storage/worker-msh.ts:137 | 2 consumers; 54 uncertain | components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:370 (direct-call, production); server/modules/worker-msh.ts:29 (direct-call, production) |
| storage.workerMsh.updateWorkerMsh | core | server/storage/worker-msh.ts:150 | 1 consumers; 54 uncertain | server/modules/worker-msh.ts:52 (direct-call, production) |
| storage.workerMsh.deleteWorkerMsh | core | server/storage/worker-msh.ts:174 | 1 consumers; 54 uncertain | server/modules/worker-msh.ts:76 (direct-call, production) |
| storage.workerWsh.createWorkerWsh | core | server/storage/worker-wsh.ts:104 | 1 consumers; 54 uncertain | server/modules/worker-wsh.ts:30 (direct-call, production) |
| storage.workerWsh.updateWorkerWsh | core | server/storage/worker-wsh.ts:117 | 1 consumers; 54 uncertain | server/modules/worker-wsh.ts:53 (direct-call, production) |
| storage.workerWsh.deleteWorkerWsh | core | server/storage/worker-wsh.ts:144 | 1 consumers; 54 uncertain | server/modules/worker-wsh.ts:77 (direct-call, production) |
| storage.workerWsh.getWorkerWsh | core | server/storage/worker-wsh.ts:83 | 1 consumers; 54 uncertain | server/modules/worker-wsh.ts:16 (direct-call, production) |
| storage.workers.getWorkerDisplayName | core | server/storage/workers.ts:1007 | 7 consumers; 54 uncertain | components/dispatch.fore/server/tokens.ts:54 (direct-call, production); components/sitespecific.t631.interviews/server/plugins/tokens/plugins/sitespecific-t631-interview.ts:71 (direct-call, production) |
| storage.workers.getWorkerBySSN | core | server/storage/workers.ts:1049 | 1 consumers; 54 uncertain | components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:333 (direct-call, production) |
| storage.workers.getWorkersBySSNs | core | server/storage/workers.ts:1080 | 1 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-monthly-hours.ts:110 (direct-call, production) |
| storage.workers.findPotentialSsnMatches | core | server/storage/workers.ts:1107 | 1 consumers; 54 uncertain | components/sitespecific.bao/server/plugins/wizards/plugins/bao-monthly-hours.ts:148 (direct-call, production) |
| storage.workers.createWorker | core | server/storage/workers.ts:1350 | 2 consumers; 54 uncertain | components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:351 (direct-call, production); components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:594 (direct-call, production) |
| storage.workers.updateWorkerContactNameComponents | core | server/storage/workers.ts:1403 | 2 consumers; 54 uncertain | components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:342 (direct-call, production); components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:354 (direct-call, production) |
| storage.workers.updateWorkerContactBirthDate | core | server/storage/workers.ts:1441 | 1 consumers; 54 uncertain | components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:599 (direct-call, production) |
| storage.workers.updateWorkerContactGender | core | server/storage/workers.ts:1455 | 2 consumers; 54 uncertain | components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:621 (direct-call, production); components/trust.benefits/server/plugins/wizards/plugins/life-event-enrollment.ts:269 (direct-call, production) |
| storage.workers.updateWorkerSSN | core | server/storage/workers.ts:1469 | 1 consumers; 54 uncertain | components/trust.benefits/server/plugins/wizards/enrollment/foundation.ts:596 (direct-call, production) |
| storage.workers.getWorker | core | server/storage/workers.ts:949 | 17 consumers; 54 uncertain | components/sitespecific.bao/server/services/sitespecific/bao/worker-coverage-dashboard.ts:189 (direct-call, production); components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:130 (direct-call, production) |
| storage.workerIds.getWorkerIdByTypeAndValue | core | server/storage/workers/ids.ts:165 | 11 consumers; 55 uncertain | components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:159 (direct-call, production); components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:191 (direct-call, production) |
| storage.workerIds.getWorkerIdsByWorkerId | core | server/storage/workers/ids.ts:81 | 4 consumers; 55 uncertain | components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:112 (direct-call, production); tests/wizard-feeds/tax-identity-persistence.test.ts:41 (direct-call, test) |
| storage.workerIds.createWorkerId | core | server/storage/workers/ids.ts:94 | 6 consumers; 55 uncertain | components/sitespecific.freeman/server/modules/sitespecific/freeman/second-shift.ts:359 (direct-call, production); components/sitespecific.freeman/tests/sitespecific/t631-overhead-replay.test.ts:45 (direct-call, test) |
| shared/alter/index.ts:118:5:register | core | shared/alter/index.ts:118 | 1 consumers; 0 uncertain | shared/alter/index.ts:106 (direct-call, production) |
| shared/alter/index.ts:151:5:runSync | core | shared/alter/index.ts:151 | 1 consumers; 0 uncertain | shared/alter/index.ts:178 (direct-call, production) |
| shared/currency.ts:102:5:quantize | core | shared/currency.ts:102 | 2 consumers; 0 uncertain | shared/currency.ts:76 (direct-call, production); shared/currency.ts:99 (direct-call, production) |

## test-only (94)

| Identity | Owner | Implementation | Evidence count | Representative evidence / confidence |
| --- | --- | --- | --- | --- |
| storage.edlsAssignments.listStatusAssignments | edls | components/edls/server/storage/edls/assignment-explorer.ts:78 | 1 consumers; 7 uncertain | components/edls/tests/edls/assignment-explorer.test.ts:48 (direct-call, test) |
| storage.edlsAssignments.exportStatusAssignments | edls | components/edls/server/storage/edls/assignment-explorer.ts:86 | 1 consumers; 7 uncertain | components/edls/tests/edls/assignment-explorer.test.ts:50 (direct-call, test) |
| storage.edlsSheets.create | edls | components/edls/server/storage/edls/sheets.ts:510 | 2 consumers; 7 uncertain | components/edls/tests/edls/sheets-storage-writes.test.ts:116 (direct-call, test); components/edls/tests/edls/sheets-storage-writes.test.ts:132 (direct-call, test) |
| storage.edlsSheets.update | edls | components/edls/server/storage/edls/sheets.ts:540 | 2 consumers; 7 uncertain | components/edls/tests/edls/sheets-storage-writes.test.ts:96 (direct-call, test); components/edls/tests/edls/sheets-storage-writes.test.ts:144 (direct-call, test) |
| storage.edlsSheets.replaceFromImport | edls | components/edls/server/storage/edls/sheets.ts:628 | 1 consumers; 7 uncertain | components/edls/tests/edls/sheets-storage-writes.test.ts:152 (direct-call, test) |
| storage.baoLedger.getMonthlyAccountHistoryByEntityAndAccount | sitespecific.bao | components/sitespecific.bao/server/storage/ledger-evidence.ts:122 | 1 consumers; 1 uncertain | components/sitespecific.bao/tests/ledger/balance-history-postgres.test.ts:12 (direct-call, test) |
| storage.baoDpRates.getEffectiveRatesForMonth | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:127 | 1 consumers; 7 uncertain | components/sitespecific.bao/tests/sitespecific/bao-dp-report-storage-bulk.test.ts:178 (direct-call, test) |
| storage.sessionHistory.getUserPage | system.session_history | components/system.session_history/server/storage/system/session-history.ts:108 | 2 consumers; 1 uncertain | components/system.session_history/tests/auth/session-history-page.test.ts:24 (direct-call, test); components/system.session_history/tests/auth/session-history-page.test.ts:48 (direct-call, test) |
| storage.sessionHistory.create | system.session_history | components/system.session_history/server/storage/system/session-history.ts:37 | 1 consumers; 1 uncertain | components/system.session_history/tests/auth/session-device-storage.test.ts:176 (direct-call, test) |
| storage.sessionHistory.recordSignIn | system.session_history | components/system.session_history/server/storage/system/session-history.ts:44 | 3 consumers; 1 uncertain | components/system.session_history/tests/auth/session-device-storage.test.ts:177 (direct-call, test); components/system.session_history/tests/auth/session-device-storage.test.ts:189 (direct-call, test) |
| storage.wmbScanQueue.getWorkerIdsWithActiveElectionInMonth | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:243 | 2 consumers; 2 uncertain | components/trust.benefits.scan/tests/wmb/wmb-queue-storage-postgres.test.ts:164 (direct-call, test); components/trust.benefits.scan/tests/wmb/wmb-queue-storage-postgres.test.ts:167 (direct-call, test) |
| storage.wmbScanQueue.getWorkerScanState | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:456 | 3 consumers; 2 uncertain | components/trust.benefits.scan/tests/wmb/wmb-queue-storage-postgres.test.ts:89 (direct-call, test); components/trust.benefits.scan/tests/wmb/wmb-queue-storage-postgres.test.ts:92 (direct-call, test) |
| storage.wmbScanQueue.enqueueMonth | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:487 | 4 consumers; 2 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:470 (direct-call, test); components/trust.benefits.scan/tests/wmb/wmb-scan-queue-storage.test.ts:128 (direct-call, test) |
| storage.wmbScanQueue.enqueueWorker | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:607 | 1 consumers; 2 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:447 (direct-call, test) |
| storage.wmbScanQueue.claimNextJob | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:686 | 4 consumers; 2 uncertain | components/trust.benefits.scan/tests/wmb/wmb-queue-storage-postgres.test.ts:105 (direct-call, test); components/trust.benefits.scan/tests/wmb/wmb-queue-storage-postgres.test.ts:109 (direct-call, test) |
| storage.wmbScanQueue.claimJobById | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:734 | 1 consumers; 2 uncertain | components/trust.benefits.scan/tests/wmb/wmb-queue-storage-postgres.test.ts:112 (direct-call, test) |
| storage.wmbScanQueue.recordJobResult | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:775 | 5 consumers; 2 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:535 (direct-call, test); components/trust.benefits.scan/tests/wmb/wmb-queue-storage-postgres.test.ts:119 (direct-call, test) |
| storage.wmbScanQueue.invalidateWorkerScans | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:935 | 1 consumers; 2 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:471 (direct-call, test) |
| storage.trustWmbEvents.replaceForWorkerAndType | trust.benefits | components/trust.benefits/server/storage/trust/wmb-events.ts:101 | 11 consumers; 1 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:542 (direct-call, test); components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:298 (direct-call, test) |
| storage.trustWmbEvents.getWorkerScanResults | trust.benefits | components/trust.benefits/server/storage/trust/wmb-events.ts:209 | 1 consumers; 1 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:503 (direct-call, test) |
| storage.trust.wmb.getSubscriberDependentHistoryStart | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:140 | 4 consumers; 7 uncertain | components/trust.benefits/tests/sitespecific/worker-dependent-coverage-storage-postgres.test.ts:96 (direct-call, test); components/trust.benefits/tests/sitespecific/worker-dependent-coverage-storage-postgres.test.ts:115 (direct-call, test) |
| storage.trust.wmb.getSubscriberDependentHistory | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:155 | 7 consumers; 7 uncertain | components/trust.benefits/tests/sitespecific/worker-dependent-coverage-storage-postgres.test.ts:86 (direct-call, test); components/trust.benefits/tests/sitespecific/worker-dependent-coverage-storage-postgres.test.ts:94 (direct-call, test) |
| storage.trust.wmb.getWorkersBenefitPresenceForMonth | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:349 | 2 consumers; 7 uncertain | components/sitespecific.bao/tests/sitespecific/bao-dp-report-storage-bulk.test.ts:70 (direct-call, test); components/sitespecific.bao/tests/sitespecific/bao-dp-report-storage-bulk.test.ts:91 (direct-call, test) |
| storage.workerTrustElections.getActiveByWorkersAsOf | trust.elections | components/trust.elections/server/storage/trust/elections.ts:611 | 3 consumers; 7 uncertain | components/sitespecific.bao/tests/sitespecific/bao-dp-report-storage-bulk.test.ts:62 (direct-call, test); components/sitespecific.bao/tests/sitespecific/bao-dp-report-storage-bulk.test.ts:89 (direct-call, test) |
| storage.trustProviderContacts.updateContactEmail | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:190 | 1 consumers; 8 uncertain | components/trust.providers/tests/contacts/email-access-cache.test.ts:68 (direct-call, test) |
| storage.workerBadgesDenorm.getGrantState | worker.badges | components/worker.badges/server/storage/system/worker-badges-denorm.ts:121 | 1 consumers; 1 uncertain | components/worker.badges/tests/worker-badges.test.ts:84 (direct-call, test) |
| storage.workerBadgesDenorm.insertGrant | worker.badges | components/worker.badges/server/storage/system/worker-badges-denorm.ts:133 | 1 consumers; 1 uncertain | components/worker.badges/tests/worker-badges.test.ts:96 (direct-call, test) |
| server/services/policy-context.ts:134:5:isComponentEnabled | core | server/services/policy-context.ts:134 | 1 consumers; 1 uncertain | tests/wizards/attachments-behavior.test.ts:502 (direct-call, test) |
| storage.cardchecks.signCardcheck | cardcheck | server/storage/cardchecks.ts:652 | 1 consumers; 54 uncertain | tests/event-notifier/cardcheck-storage-events.test.ts:130 (direct-call, test) |
| server/storage/comm.ts#createCommPostalStorage.getCommPostal | core | server/storage/comm.ts:802 | 1 consumers; 0 uncertain | components/sitespecific.bao/tests/sitespecific/bao-case-management.test.ts:1057 (direct-call, test) |
| server/storage/comm.ts#createCommPostalStorage.getCommPostalByComm | core | server/storage/comm.ts:808 | 1 consumers; 0 uncertain | components/sitespecific.bao/tests/sitespecific/bao-case-management.test.ts:1006 (direct-call, test) |
| storage.contacts.addresses.updateContactPostal | core | server/storage/contacts.ts:417 | 1 consumers; 56 uncertain | tests/comm/address-identity.test.ts:29 (direct-call, test) |
| storage.contacts.addresses.createOrMatchAddress | core | server/storage/contacts.ts:577 | 2 consumers; 56 uncertain | tests/comm/address-identity.test.ts:44 (direct-call, test); tests/comm/address-identity.test.ts:45 (direct-call, test) |
| storage.entityFiles.list | core | server/storage/entity-files.ts:123 | 2 consumers; 54 uncertain | tests/server/template-assets-postgres.test.ts:131 (direct-call, test); tests/server/template-assets-postgres.test.ts:158 (direct-call, test) |
| storage.entityFiles.createWithFile | core | server/storage/entity-files.ts:165 | 4 consumers; 54 uncertain | tests/server/template-assets-postgres.test.ts:147 (direct-call, test); tests/server/template-assets-postgres.test.ts:149 (direct-call, test) |
| storage.entityFiles.update | core | server/storage/entity-files.ts:189 | 1 consumers; 54 uncertain | tests/server/template-assets-postgres.test.ts:162 (direct-call, test) |
| storage.entityFiles.findOrphans | core | server/storage/entity-files.ts:226 | 1 consumers; 54 uncertain | tests/server/template-assets-postgres.test.ts:160 (direct-call, test) |
| storage.entityFiles.deleteWithFile | core | server/storage/entity-files.ts:246 | 1 consumers; 54 uncertain | tests/server/template-assets-postgres.test.ts:161 (direct-call, test) |
| storage.entityFiles.transferFileOwnership | core | server/storage/entity-files.ts:290 | 1 consumers; 54 uncertain | tests/server/template-assets-postgres.test.ts:163 (direct-call, test) |
| storage.entityNotes.update | core | server/storage/entity-notes.ts:183 | 2 consumers; 54 uncertain | tests/entity-note-denorm-events.test.ts:43 (direct-call, test); tests/entity-note-denorm-events.test.ts:55 (direct-call, test) |
| storage.entityNotes.delete | core | server/storage/entity-notes.ts:194 | 7 consumers; 54 uncertain | tests/entity-note-denorm-events.test.ts:44 (direct-call, test); tests/entity-note-denorm-events.test.ts:56 (direct-call, test) |
| storage.files.update | core | server/storage/files.ts:152 | 4 consumers; 54 uncertain | tests/server/file-inline-trust.test.ts:170 (direct-call, test); tests/server/file-inline-trust.test.ts:177 (direct-call, test) |
| storage.files.invalidateInlineApproval | core | server/storage/files.ts:185 | 1 consumers; 54 uncertain | tests/server/file-inline-trust.test.ts:182 (direct-call, test) |
| storage.files.delete | core | server/storage/files.ts:190 | 1 consumers; 54 uncertain | tests/server/template-assets-postgres.test.ts:164 (direct-call, test) |
| storage.ledger.paymentBatchAssignments.assignPayment | ledger | server/storage/ledger.ts:2788 | 5 consumers; 48 uncertain | tests/ledger/payment-batch-assignment.test.ts:52 (direct-call, test); tests/ledger/payment-batch-assignment.test.ts:65 (direct-call, test) |
| storage.ledger.accounts.update | ledger | server/storage/ledger.ts:382 | 2 consumers; 54 uncertain | tests/ledger/immutable-identity-audit.test.ts:45 (direct-call, test); tests/ledger/immutable-identity-audit.test.ts:55 (direct-call, test) |
| storage.ledger.payments.create | ledger | server/storage/ledger.ts:860 | 1 consumers; 54 uncertain | tests/ledger/payment-type-options-postgres.test.ts:52 (direct-call, test) |
| storage.ledger.paymentAttempts.markMethodSaved | ledger | server/storage/ledger/payment_attempts.ts:152 | 1 consumers; 0 uncertain | tests/ledger/checkout-method-persistence.test.ts:224 (direct-call, test) |
| storage.ledger.paymentAttempts.get | ledger | server/storage/ledger/payment_attempts.ts:37 | 12 consumers; 0 uncertain | tests/ledger/checkout-method-persistence.test.ts:330 (direct-call, test); tests/ledger/checkout-method-persistence.test.ts:357 (direct-call, test) |
| storage.ledger.paymentMethods.upsertProviderMethod | ledger | server/storage/ledger/payment_methods.ts:149 | 1 consumers; 54 uncertain | tests/ledger/checkout-method-persistence.test.ts:470 (direct-call, test) |
| storage.ledger.paymentMethods.get | ledger | server/storage/ledger/payment_methods.ts:71 | 4 consumers; 55 uncertain | tests/ledger/checkout-method-persistence.test.ts:328 (direct-call, test); tests/ledger/checkout-method-persistence.test.ts:337 (direct-call, test) |
| storage.btuTerritories.getFieldRepOptions | sitespecific.btu | server/storage/sitespecific/btu/territories.ts:29 | 1 consumers; 48 uncertain | tests/workers/worker-directory-db.test.ts:135 (direct-call, test) |
| storage.jobRuns.getById | core | server/storage/system/cron.ts:100 | 1 consumers; 48 uncertain | tests/cron/history-timestamps.test.ts:38 (direct-call, test) |
| storage.jobRuns.getLatestByConfigurationId | core | server/storage/system/cron.ts:109 | 1 consumers; 48 uncertain | tests/cron/history-timestamps.test.ts:40 (direct-call, test) |
| storage.jobRuns.getLatestByPlugin | core | server/storage/system/cron.ts:122 | 2 consumers; 48 uncertain | tests/cron/history-timestamps.test.ts:39 (direct-call, test); tests/cron/history-timestamps.test.ts:57 (direct-call, test) |
| storage.jobRuns.interruptAbandonedCronRuns | core | server/storage/system/cron.ts:183 | 1 consumers; 48 uncertain | tests/cron/history-timestamps.test.ts:65 (direct-call, test) |
| storage.jobRuns.list | core | server/storage/system/cron.ts:68 | 2 consumers; 48 uncertain | tests/cron/history-timestamps.test.ts:36 (direct-call, test); tests/cron/history-timestamps.test.ts:37 (direct-call, test) |
| storage.denorm.get | core | server/storage/system/denorm.ts:179 | 26 consumers; 48 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:446 (direct-call, test); components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:449 (direct-call, test) |
| storage.denorm.claimStaleBatchForConfig | core | server/storage/system/denorm.ts:223 | 1 consumers; 48 uncertain | components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:444 (direct-call, test) |
| storage.denorm.claimStaleForEntity | core | server/storage/system/denorm.ts:260 | 11 consumers; 48 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:476 (direct-call, test); components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:157 (direct-call, test) |
| storage.denorm.upsertStatus | core | server/storage/system/denorm.ts:319 | 6 consumers; 48 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:445 (direct-call, test); components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:466 (direct-call, test) |
| storage.denorm.markComputedIfGeneration | core | server/storage/system/denorm.ts:349 | 1 consumers; 48 uncertain | components/trust.benefits.scan/tests/wmb/dependent-linked-outcomes.test.ts:477 (direct-call, test) |
| storage.denorm.markErrorIfGeneration | core | server/storage/system/denorm.ts:379 | 1 consumers; 48 uncertain | components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:158 (direct-call, test) |
| storage.denorm.insertStaleBatch | core | server/storage/system/denorm.ts:424 | 6 consumers; 48 uncertain | components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:155 (direct-call, test); components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:160 (direct-call, test) |
| storage.denorm.clearForConfig | core | server/storage/system/denorm.ts:455 | 2 consumers; 48 uncertain | components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:219 (direct-call, test); components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:285 (direct-call, test) |
| storage.logs.getLogById | core | server/storage/system/logs.ts:164 | 2 consumers; 48 uncertain | tests/logs/timestamps.test.ts:35 (direct-call, test); tests/logs/timestamps.test.ts:62 (direct-call, test) |
| storage.logs.getLogs | core | server/storage/system/logs.ts:96 | 1 consumers; 48 uncertain | tests/logs/timestamps.test.ts:34 (direct-call, test) |
| storage.processes.heartbeat | core | server/storage/system/processes.ts:29 | 2 consumers; 0 uncertain | tests/processes/storage.test.ts:25 (direct-call, test); tests/processes/storage.test.ts:37 (direct-call, test) |
| storage.processes.end | core | server/storage/system/processes.ts:43 | 1 consumers; 0 uncertain | tests/processes/storage.test.ts:26 (direct-call, test) |
| storage.processes.getPage | core | server/storage/system/processes.ts:61 | 1 consumers; 0 uncertain | tests/processes/storage.test.ts:41 (direct-call, test) |
| storage.processes.deleteExpired | core | server/storage/system/processes.ts:90 | 1 consumers; 0 uncertain | tests/processes/storage.test.ts:32 (direct-call, test) |
| server/storage/system/semaphores.ts#semaphoreStorage.claim | core | server/storage/system/semaphores.ts:138 | 3 consumers; 1 uncertain | tests/cron/semaphore-storage.test.ts:17 (direct-call, test); tests/cron/semaphore-storage.test.ts:23 (direct-call, test) |
| server/storage/system/semaphores.ts#semaphoreStorage.renew | core | server/storage/system/semaphores.ts:150 | 1 consumers; 1 uncertain | tests/cron/semaphore-storage.test.ts:17 (direct-call, test) |
| server/storage/system/semaphores.ts#semaphoreStorage.release | core | server/storage/system/semaphores.ts:158 | 1 consumers; 1 uncertain | tests/cron/semaphore-storage.test.ts:17 (direct-call, test) |
| server/storage/system/semaphores.ts#semaphoreStorage.guarded | core | server/storage/system/semaphores.ts:164 | 1 consumers; 1 uncertain | tests/cron/semaphore-storage.test.ts:45 (direct-call, test) |
| storage.sessions.transitionMaskMode | core | server/storage/system/sessions.ts:84 | 6 consumers; 55 uncertain | tests/privacy/session-storage.test.ts:105 (direct-call, test); tests/privacy/session-storage.test.ts:106 (direct-call, test) |
| storage.users.hasOtherUserWithEmail | core | server/storage/users.ts:128 | 1 consumers; 54 uncertain | tests/auth/user-email-identity.test.ts:48 (direct-call, test) |
| storage.users.upsertUser | core | server/storage/users.ts:137 | 2 consumers; 54 uncertain | tests/auth/user-email-identity.test.ts:58 (direct-call, test); tests/auth/user-email-identity.test.ts:70 (direct-call, test) |
| storage.users.updateUser | core | server/storage/users.ts:178 | 4 consumers; 54 uncertain | tests/auth/account-revocation-storage.test.ts:57 (direct-call, test); tests/auth/account-revocation-storage.test.ts:110 (direct-call, test) |
| storage.wizards.writeStepProgress | core | server/storage/wizards.ts:263 | 7 consumers; 54 uncertain | components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:371 (direct-call, test); components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:381 (direct-call, test) |
| storage.wizards.delete | core | server/storage/wizards.ts:307 | 3 consumers; 54 uncertain | tests/wizards/mutation-policy.test.ts:74 (direct-call, test); tests/wizards/mutation-policy.test.ts:77 (direct-call, test) |
| storage.workerCommsCompliance.options | worker.comms_compliance | server/storage/worker-comms-compliance.ts:68 | 3 consumers; 0 uncertain | components/trust.benefits/tests/comm/worker-comms-benefit-history-db.test.ts:39 (direct-call, test); tests/comm/worker-comms-compliance.test.ts:91 (direct-call, test) |
| storage.workerCommsCompliance.report | worker.comms_compliance | server/storage/worker-comms-compliance.ts:85 | 7 consumers; 0 uncertain | components/trust.benefits/tests/comm/worker-comms-benefit-history-db.test.ts:43 (direct-call, test); components/trust.benefits/tests/comm/worker-comms-benefit-history-db.test.ts:90 (direct-call, test) |
| storage.workerCommsCompliance.contacts | worker.comms_compliance | server/storage/worker-comms-compliance.ts:99 | 6 consumers; 0 uncertain | components/trust.benefits/tests/comm/worker-comms-benefit-history-db.test.ts:93 (direct-call, test); components/trust.benefits/tests/comm/worker-comms-benefit-history-db.test.ts:94 (direct-call, test) |
| storage.workers.getWorkerDisplayNames | core | server/storage/workers.ts:1024 | 3 consumers; 54 uncertain | components/sitespecific.bao/tests/sitespecific/bao-dp-report-storage-bulk.test.ts:79 (direct-call, test); components/sitespecific.bao/tests/sitespecific/bao-dp-report-storage-bulk.test.ts:93 (direct-call, test) |
| storage.workers.findIdsMissingDenorm | core | server/storage/workers.ts:686 | 1 consumers; 54 uncertain | components/trust.providers.edi/tests/edi/coverage-spans-postgres.test.ts:434 (direct-call, test) |
| storage.workers.getWorkersWithDetailsPaginated | core | server/storage/workers.ts:744 | 2 consumers; 54 uncertain | tests/workers/worker-directory-db.test.ts:87 (direct-call, test); tests/workers/worker-export-db-scale.test.ts:150 (direct-call, test) |
| storage.workers.getWorkersForExportBatch | core | server/storage/workers.ts:777 | 3 consumers; 54 uncertain | tests/workers/worker-directory-db.test.ts:92 (direct-call, test); tests/workers/worker-export-db-scale.test.ts:136 (direct-call, test) |
| storage.workers.getAllMatchingContactIds | core | server/storage/workers.ts:818 | 1 consumers; 54 uncertain | tests/workers/worker-directory-db.test.ts:88 (direct-call, test) |
| storage.workerIds.updateWorkerId | core | server/storage/workers/ids.ts:112 | 6 consumers; 55 uncertain | components/sitespecific.freeman/tests/sitespecific/t631-overhead-replay.test.ts:114 (direct-call, test); components/sitespecific.freeman/tests/sitespecific/t631-overhead-replay.test.ts:147 (direct-call, test) |
| storage.workerIds.deleteWorkerId | core | server/storage/workers/ids.ts:137 | 3 consumers; 55 uncertain | components/sitespecific.freeman/tests/sitespecific/t631-overhead-replay.test.ts:48 (direct-call, test); components/sitespecific.freeman/tests/sitespecific/t631-overhead-replay.test.ts:117 (direct-call, test) |
| storage.workerIds.getByTypeAndValues | core | server/storage/workers/ids.ts:144 | 6 consumers; 55 uncertain | components/sitespecific.freeman/tests/sitespecific/t631-overhead-replay.test.ts:113 (direct-call, test); components/sitespecific.freeman/tests/sitespecific/t631-overhead-replay.test.ts:115 (direct-call, test) |
| storage.workerIds.getWorkerIdsForListByWorkerIds | core | server/storage/workers/ids.ts:229 | 2 consumers; 55 uncertain | tests/workers/worker-directory-db.test.ts:169 (direct-call, test); tests/workers/worker-directory-db.test.ts:172 (direct-call, test) |
| storage.workerIds.getWorkerIdsByTypeForWorkerIds | core | server/storage/workers/ids.ts:251 | 1 consumers; 55 uncertain | tests/wizard-feeds/tax-identity-persistence.test.ts:49 (direct-call, test) |

## tool/oneoff/migration-only (6)

| Identity | Owner | Implementation | Evidence count | Representative evidence / confidence |
| --- | --- | --- | --- | --- |
| storage.trustWmbEvents.getWorkerBenefitCoverage | trust.benefits | components/trust.benefits/server/storage/trust/wmb-events.ts:196 | 1 consumers; 1 uncertain | components/sitespecific.bao.s1migration/server/plugins/system/oneoff/plugins/s1-migration/wmb-events.ts:53 (direct-call, tool/oneoff/migration) |
| storage.trust.wmb.createWorkerBenefit | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:416 | 1 consumers; 7 uncertain | components/trust.benefits.scan/scripts/oneoffs/benchmark-worker-benefit-role-history.ts:127 (direct-call, tool/oneoff/migration) |
| storage.trust.wmb.enqueueBenefitRoleHistoryInvalidations | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:494 | 1 consumers; 7 uncertain | components/trust.benefits.scan/scripts/oneoffs/benchmark-worker-benefit-role-history.ts:122 (direct-call, tool/oneoff/migration) |
| storage.comm.deleteComm | core | server/storage/comm.ts:361 | 5 consumers; 54 uncertain | components/sitespecific.bao.s1migration/scripts/s1-migration/load-enrollment-packet-tags.ts:476 (direct-call, tool/oneoff/migration); components/sitespecific.bao.s1migration/scripts/s1-migration/load-enrollment-packet-tags.ts:690 (direct-call, tool/oneoff/migration) |
| server/storage/comm.ts#createCommSmsOptinStorage.getSmsOptinsByPhoneNumbers | core | server/storage/comm.ts:492 | 2 consumers; 0 uncertain | components/worker.aat/scripts/oneoffs/verify-edls-removed-worker-notices.ts:406 (direct-call, tool/oneoff/migration); components/worker.aat/scripts/oneoffs/verify-notifier-comm-writeback.ts:152 (direct-call, tool/oneoff/migration) |
| storage.entityMetadataSeed.seedFromColumns | core | server/storage/system/entity-metadata-seed.ts:167 | 3 consumers; 48 uncertain | scripts/migrate/core/1092_seed_dispatch_provenance.ts:31 (direct-call, tool/oneoff/migration); scripts/migrate/core/1094_seed_users_roles_provenance.ts:31 (direct-call, tool/oneoff/migration) |

## unresolved dynamic (1102)

| Identity | Owner | Implementation | Evidence count | Representative evidence / confidence |
| --- | --- | --- | --- | --- |
| storage.bookmarks.getBookmark | bookmark | components/bookmark/server/storage/bookmarks.ts:149 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.bookmarks.findBookmark | bookmark | components/bookmark/server/storage/bookmarks.ts:155 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bookmarks.createBookmark | bookmark | components/bookmark/server/storage/bookmarks.ts:170 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bookmarks.deleteBookmark | bookmark | components/bookmark/server/storage/bookmarks.ts:180 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bookmarks.getUserBookmarks | bookmark | components/bookmark/server/storage/bookmarks.ts:79 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bookmarks.getEnrichedUserBookmarks | bookmark | components/bookmark/server/storage/bookmarks.ts:83 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessages.getByIdForUpdate | bulk | components/bulk/server/storage/bulk/messages.ts:23 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessages.markDeliveryStarted | bulk | components/bulk/server/storage/bulk/messages.ts:28 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessages.getAll | bulk | components/bulk/server/storage/bulk/messages.ts:36 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessages.getById | bulk | components/bulk/server/storage/bulk/messages.ts:54 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.bulkMessages.create | bulk | components/bulk/server/storage/bulk/messages.ts:63 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessages.update | bulk | components/bulk/server/storage/bulk/messages.ts:73 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessages.delete | bulk | components/bulk/server/storage/bulk/messages.ts:90 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesEmail.getById | bulk | components/bulk/server/storage/bulk/messages/email.ts:19 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesEmail.getByBulkId | bulk | components/bulk/server/storage/bulk/messages/email.ts:28 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesEmail.create | bulk | components/bulk/server/storage/bulk/messages/email.ts:37 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesEmail.update | bulk | components/bulk/server/storage/bulk/messages/email.ts:47 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesEmail.delete | bulk | components/bulk/server/storage/bulk/messages/email.ts:57 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesInapp.getById | bulk | components/bulk/server/storage/bulk/messages/inapp.ts:19 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesInapp.getByBulkId | bulk | components/bulk/server/storage/bulk/messages/inapp.ts:28 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesInapp.create | bulk | components/bulk/server/storage/bulk/messages/inapp.ts:37 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesInapp.update | bulk | components/bulk/server/storage/bulk/messages/inapp.ts:47 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesInapp.delete | bulk | components/bulk/server/storage/bulk/messages/inapp.ts:57 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesPostal.getById | bulk | components/bulk/server/storage/bulk/messages/postal.ts:19 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesPostal.getByBulkId | bulk | components/bulk/server/storage/bulk/messages/postal.ts:28 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesPostal.create | bulk | components/bulk/server/storage/bulk/messages/postal.ts:37 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesPostal.update | bulk | components/bulk/server/storage/bulk/messages/postal.ts:47 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesPostal.delete | bulk | components/bulk/server/storage/bulk/messages/postal.ts:57 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesSms.getById | bulk | components/bulk/server/storage/bulk/messages/sms.ts:19 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesSms.getByBulkId | bulk | components/bulk/server/storage/bulk/messages/sms.ts:28 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesSms.create | bulk | components/bulk/server/storage/bulk/messages/sms.ts:37 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesSms.update | bulk | components/bulk/server/storage/bulk/messages/sms.ts:47 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkMessagesSms.delete | bulk | components/bulk/server/storage/bulk/messages/sms.ts:57 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.bulkParticipants.listForMessageWithRelations | bulk | components/bulk/server/storage/bulk/participants.ts:139 | 0 consumers; 9 uncertain | limited: unresolved construction/access |
| storage.bulkParticipants.getDeliveryStats | bulk | components/bulk/server/storage/bulk/participants.ts:174 | 0 consumers; 9 uncertain | limited: unresolved construction/access |
| storage.bulkParticipants.existsForMessageAndContact | bulk | components/bulk/server/storage/bulk/participants.ts:218 | 0 consumers; 9 uncertain | limited: unresolved construction/access |
| storage.dispatchJobEvents.listHostJobIdsMissingEvent | dispatch.bullpen | components/dispatch.bullpen/server/storage/dispatch/job-events.ts:122 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.dispatchJobEvents.filterHostJobIds | dispatch.bullpen | components/dispatch.bullpen/server/storage/dispatch/job-events.ts:138 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.dispatchJobEvents.getByJob | dispatch.bullpen | components/dispatch.bullpen/server/storage/dispatch/job-events.ts:46 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.dispatchJobEvents.upsertForJob | dispatch.bullpen | components/dispatch.bullpen/server/storage/dispatch/job-events.ts:55 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.dispatchJobDepartments.getByJobIds | dispatch.department | components/dispatch.department/server/storage/dispatch/job-departments.ts:49 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.dispatchJobDepartments.setForJob | dispatch.department | components/dispatch.department/server/storage/dispatch/job-departments.ts:67 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.dispatchJobDepartments.clearForJob | dispatch.department | components/dispatch.department/server/storage/dispatch/job-departments.ts:80 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerDispatchDepartments.get | dispatch.department | components/dispatch.department/server/storage/dispatch/worker-departments.ts:112 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.workerDispatchDepartments.create | dispatch.department | components/dispatch.department/server/storage/dispatch/worker-departments.ts:138 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerDispatchDepartments.delete | dispatch.department | components/dispatch.department/server/storage/dispatch/worker-departments.ts:164 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerDispatchDnc.getByWorkerAndEmployer | dispatch.dnc | components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts:127 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerDispatchDnc.getAll | dispatch.dnc | components/dispatch.dnc/server/storage/dispatch/worker-dnc.ts:97 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| components/dispatch.eba/server/storage/dispatch/worker-eba.ts#createWorkerDispatchEbaStorage.getAll | dispatch.eba | components/dispatch.eba/server/storage/dispatch/worker-eba.ts:66 | 0 consumers; 6 uncertain | limited: unresolved construction/access |
| storage.dispatchJobFore.getByJob | dispatch.fore | components/dispatch.fore/server/storage/dispatch/fore.ts:171 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.dispatchJobFore.getByWorker | dispatch.fore | components/dispatch.fore/server/storage/dispatch/fore.ts:202 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.dispatchJobFore.getByJobAndWorker | dispatch.fore | components/dispatch.fore/server/storage/dispatch/fore.ts:235 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.dispatchJobFore.getEligibleWorkers | dispatch.fore | components/dispatch.fore/server/storage/dispatch/fore.ts:244 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.dispatchJobFore.create | dispatch.fore | components/dispatch.fore/server/storage/dispatch/fore.ts:281 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.dispatchJobFore.delete | dispatch.fore | components/dispatch.fore/server/storage/dispatch/fore.ts:297 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts#createWorkerDispatchHfeStorage.getAll | dispatch.hfe | components/dispatch.hfe/server/storage/dispatch/worker-hfe.ts:121 | 0 consumers; 6 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getStatusCounts | edls | components/edls/server/storage/edls/assignment-explorer.ts:59 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getNextAssignmentsForWorkerIds | edls | components/edls/server/storage/edls/assignments.ts:1004 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getWorkerAssignmentDetails | edls | components/edls/server/storage/edls/assignments.ts:1150 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getMemberStatusSummaryByYmd | edls | components/edls/server/storage/edls/assignments.ts:1251 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getSheetIdsByCommId | edls | components/edls/server/storage/edls/assignments.ts:414 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getByCrewId | edls | components/edls/server/storage/edls/assignments.ts:423 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.exportBySheetId | edls | components/edls/server/storage/edls/assignments.ts:454 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getWorkerIdsBySheetId | edls | components/edls/server/storage/edls/assignments.ts:466 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getSmsTargetsBySheetId | edls | components/edls/server/storage/edls/assignments.ts:571 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.get | edls | components/edls/server/storage/edls/assignments.ts:634 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.create | edls | components/edls/server/storage/edls/assignments.ts:640 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.delete | edls | components/edls/server/storage/edls/assignments.ts:693 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.deleteByCrewId | edls | components/edls/server/storage/edls/assignments.ts:706 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.updateData | edls | components/edls/server/storage/edls/assignments.ts:720 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.setAccepted | edls | components/edls/server/storage/edls/assignments.ts:753 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.setCommId | edls | components/edls/server/storage/edls/assignments.ts:795 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getAvailableWorkersForSheet | edls | components/edls/server/storage/edls/assignments.ts:832 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getFutureOutOfPopulationAssignments | edls | components/edls/server/storage/edls/assignments.ts:848 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getAssignmentsForWorker | edls | components/edls/server/storage/edls/assignments.ts:886 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsAssignments.getSummaryPopulation | edls | components/edls/server/storage/edls/available-workers-query.ts:109 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsCrews.create | edls | components/edls/server/storage/edls/crews.ts:136 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsCrews.createMany | edls | components/edls/server/storage/edls/crews.ts:143 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsCrews.update | edls | components/edls/server/storage/edls/crews.ts:149 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsCrews.deleteBySheetId | edls | components/edls/server/storage/edls/crews.ts:176 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsCrews.exportBySheetId | edls | components/edls/server/storage/edls/crews.ts:187 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsCrews.getCrewsTotalWorkerCount | edls | components/edls/server/storage/edls/crews.ts:199 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsSheets.getAll | edls | components/edls/server/storage/edls/sheets.ts:251 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsSheets.getPaginated | edls | components/edls/server/storage/edls/sheets.ts:256 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsSheets.get | edls | components/edls/server/storage/edls/sheets.ts:395 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.edlsSheets.export | edls | components/edls/server/storage/edls/sheets.ts:402 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsSheets.getByEmployer | edls | components/edls/server/storage/edls/sheets.ts:502 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsSheets.delete | edls | components/edls/server/storage/edls/sheets.ts:770 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.edlsWorkerDirectory.list | edls | components/edls/server/storage/edls/worker-directory.ts:61 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerEdls.getActiveWorkersWithCurrentMs | edls | components/edls/server/storage/edls/workers.ts:32 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerEdls.hasEdlsPresence | edls | components/edls/server/storage/edls/workers.ts:49 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerEdls.ensure | edls | components/edls/server/storage/edls/workers.ts:91 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| components/edls/tests/comm/view-access.test.ts:203:7:status | edls | components/edls/tests/comm/view-access.test.ts:203 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| components/edls/tests/comm/view-access.test.ts:204:7:json | edls | components/edls/tests/comm/view-access.test.ts:204 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| components/edls/tests/comm/view-access.test.ts:205:7:setHeader | edls | components/edls/tests/comm/view-access.test.ts:205 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| components/edls/tests/comm/view-access.test.ts:206:7:vary | edls | components/edls/tests/comm/view-access.test.ts:206 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.grievanceContracts.getLink | grievance.contract | components/grievance.contract/server/storage/grievances/grievance-contract-links.ts:122 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceContracts.getCatalog | grievance.contract | components/grievance.contract/server/storage/grievances/grievance-contract-links.ts:137 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceContracts.setContract | grievance.contract | components/grievance.contract/server/storage/grievances/grievance-contract-links.ts:196 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceContracts.clearContract | grievance.contract | components/grievance.contract/server/storage/grievances/grievance-contract-links.ts:241 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceContracts.addSections | grievance.contract | components/grievance.contract/server/storage/grievances/grievance-contract-links.ts:258 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceContracts.removeSection | grievance.contract | components/grievance.contract/server/storage/grievances/grievance-contract-links.ts:316 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceContracts.moveSection | grievance.contract | components/grievance.contract/server/storage/grievances/grievance-contract-links.ts:330 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceContracts.getSections | grievance.contract | components/grievance.contract/server/storage/grievances/grievance-contract-links.ts:97 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceSettlements.list | grievance.settlement | components/grievance.settlement/server/storage/grievances/grievance-settlements.ts:129 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceSettlements.getById | grievance.settlement | components/grievance.settlement/server/storage/grievances/grievance-settlements.ts:139 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceSettlements.get | grievance.settlement | components/grievance.settlement/server/storage/grievances/grievance-settlements.ts:148 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceSettlements.create | grievance.settlement | components/grievance.settlement/server/storage/grievances/grievance-settlements.ts:165 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceSettlements.update | grievance.settlement | components/grievance.settlement/server/storage/grievances/grievance-settlements.ts:190 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceSettlements.delete | grievance.settlement | components/grievance.settlement/server/storage/grievances/grievance-settlements.ts:222 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceStatusHistory.list | grievance | components/grievance/server/storage/grievances/grievance-status-history.ts:196 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceStatusHistory.getById | grievance | components/grievance/server/storage/grievances/grievance-status-history.ts:220 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceStatusHistory.get | grievance | components/grievance/server/storage/grievances/grievance-status-history.ts:229 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceStatusHistory.create | grievance | components/grievance/server/storage/grievances/grievance-status-history.ts:246 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceStatusHistory.update | grievance | components/grievance/server/storage/grievances/grievance-status-history.ts:277 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceStatusHistory.delete | grievance | components/grievance/server/storage/grievances/grievance-status-history.ts:311 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceStatusHistory.setTimelineAdjustment | grievance | components/grievance/server/storage/grievances/grievance-status-history.ts:333 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.update | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:104 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.delete | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:117 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.getStep | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:156 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.createStep | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:173 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.updateStep | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:196 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.deleteStep | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:270 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.statusesExist | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:284 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.stepExists | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:295 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.isStatusReferenced | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:304 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.list | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:67 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.getWithSteps | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:84 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceTimelineTemplates.create | grievance | components/grievance/server/storage/grievances/grievance-timeline-templates.ts:93 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.removeComplaint | grievance | components/grievance/server/storage/grievances/grievances.ts:1030 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.addRemedy | grievance | components/grievance/server/storage/grievances/grievances.ts:1064 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.updateRemedy | grievance | components/grievance/server/storage/grievances/grievances.ts:1088 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.removeRemedy | grievance | components/grievance/server/storage/grievances/grievances.ts:1160 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.complaintOptionExists | grievance | components/grievance/server/storage/grievances/grievances.ts:1174 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.remedyOptionExists | grievance | components/grievance/server/storage/grievances/grievances.ts:1183 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.findIdsMissingDenorm | grievance | components/grievance/server/storage/grievances/grievances.ts:1205 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.findDenormWidowIds | grievance | components/grievance/server/storage/grievances/grievances.ts:1219 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.getWorkersForName | grievance | components/grievance/server/storage/grievances/grievances.ts:1230 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.search | grievance | components/grievance/server/storage/grievances/grievances.ts:283 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.getWithDetails | grievance | components/grievance/server/storage/grievances/grievances.ts:422 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.create | grievance | components/grievance/server/storage/grievances/grievances.ts:473 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.update | grievance | components/grievance/server/storage/grievances/grievances.ts:489 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.delete | grievance | components/grievance/server/storage/grievances/grievances.ts:545 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.addWorkerForGrievance | grievance | components/grievance/server/storage/grievances/grievances.ts:573 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.updateWorker | grievance | components/grievance/server/storage/grievances/grievances.ts:620 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.removeWorker | grievance | components/grievance/server/storage/grievances/grievances.ts:654 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.getWorkerStats | grievance | components/grievance/server/storage/grievances/grievances.ts:664 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.addEmployer | grievance | components/grievance/server/storage/grievances/grievances.ts:689 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.removeEmployer | grievance | components/grievance/server/storage/grievances/grievances.ts:699 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.addUser | grievance | components/grievance/server/storage/grievances/grievances.ts:728 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.updateUser | grievance | components/grievance/server/storage/grievances/grievances.ts:746 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.removeUser | grievance | components/grievance/server/storage/grievances/grievances.ts:774 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.roleOptionExists | grievance | components/grievance/server/storage/grievances/grievances.ts:820 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.getAssignmentTitleInfo | grievance | components/grievance/server/storage/grievances/grievances.ts:830 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.getAssignmentTitleInfoMany | grievance | components/grievance/server/storage/grievances/grievances.ts:855 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.rolePermittedSystemRoleIds | grievance | components/grievance/server/storage/grievances/grievances.ts:887 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.userExists | grievance | components/grievance/server/storage/grievances/grievances.ts:900 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.addComplaint | grievance | components/grievance/server/storage/grievances/grievances.ts:929 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievances.updateComplaint | grievance | components/grievance/server/storage/grievances/grievances.ts:954 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.grievanceNameDenorm.getByGrievance | grievance | components/grievance/server/storage/system/grievance-name-denorm.ts:25 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.grievanceNameDenorm.replaceForGrievance | grievance | components/grievance/server/storage/system/grievance-name-denorm.ts:34 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.grievanceStepsDenorm.listForGrievance | grievance | components/grievance/server/storage/system/grievance-steps-denorm.ts:104 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.grievanceStepsDenorm.replaceForGrievance | grievance | components/grievance/server/storage/system/grievance-steps-denorm.ts:141 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.grievanceStepsDenorm.findIdsMissingDenorm | grievance | components/grievance/server/storage/system/grievance-steps-denorm.ts:172 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.grievanceStepsDenorm.findDenormWidowIds | grievance | components/grievance/server/storage/system/grievance-steps-denorm.ts:186 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.grievanceStepsDenorm.listOpenStepsWithDueDate | grievance | components/grievance/server/storage/system/grievance-steps-denorm.ts:202 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.grievanceStepsDenorm.getOpenStep | grievance | components/grievance/server/storage/system/grievance-steps-denorm.ts:231 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| components/sitespecific.bao.s1migration/scripts/oneoffs/smoke-s1-write-fence.ts:143:5:query | sitespecific.bao.s1migration | components/sitespecific.bao.s1migration/scripts/oneoffs/smoke-s1-write-fence.ts:143 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| components/sitespecific.bao.s1migration/scripts/oneoffs/smoke-s1-write-fence.ts:148:5:release | sitespecific.bao.s1migration | components/sitespecific.bao.s1migration/scripts/oneoffs/smoke-s1-write-fence.ts:148 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| storage.baoLedger.listEeContributionCoverage | sitespecific.bao | components/sitespecific.bao/server/storage/coverage-evidence.ts:104 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoLedger.getPremiumCoverage | sitespecific.bao | components/sitespecific.bao/server/storage/coverage-evidence.ts:33 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoLedger.getEeContributionCoverage | sitespecific.bao | components/sitespecific.bao/server/storage/coverage-evidence.ts:68 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoLedger.getBaoEeAccountIdsByWorker | sitespecific.bao | components/sitespecific.bao/server/storage/ledger-evidence.ts:109 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoLedger.getCobraStatementMonthEvidence | sitespecific.bao | components/sitespecific.bao/server/storage/ledger-evidence.ts:22 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoLedger.getCobraLifecycleEvidence | sitespecific.bao | components/sitespecific.bao/server/storage/ledger-evidence.ts:71 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoBeneficiaries.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/beneficiaries.ts:33 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoBeneficiaries.set | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/beneficiaries.ts:38 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCases.hasMailingAddress | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:1022 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.countByStatus | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:1039 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.countByResolution | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:1043 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.listCaseDocuments | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:1047 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.attachCaseDocument | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:1053 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.recordMemberLetter | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:1065 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.recordAppealOutcome | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:1089 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:526 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.create | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:542 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.updateLifecycle | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:672 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.listLapsedOpenCases | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:765 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.addNote | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:781 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.list | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:802 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.getByNoteId | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:819 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.getByNoteIds | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:824 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.getAppeal | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:833 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.linkComm | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:848 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.reconcileAppealNoticeComm | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:862 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCases.listLetters | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cases.ts:993 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.getForUpdate | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:235 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.listLifecycleCandidates | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:240 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.search | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:256 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:285 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.create | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:303 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.update | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:313 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.createEnforcingInvariants | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:334 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.updateEnforcingInvariants | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:353 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.delete | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:382 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.classifyMedicalDentalBenefit | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:446 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.listActiveUnelectedCasesForCoveredPerson | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:470 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.listForCoveredPersonEffective | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:491 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.listActiveCasesForCoveredPersonWithDetails | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:512 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.listElectedActiveCases | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:530 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraCases.listElectedActiveCasesForCoveredPerson | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-cases.ts:549 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraRates.create | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:121 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraRates.update | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:130 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraRates.delete | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:148 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraRates.list | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:63 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoCobraRates.getEffectiveRate | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/cobra-rates.ts:97 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listDenialLettersForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1003 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.createDenialLetter | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1012 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.voidDenialLetter | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1026 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.addDocument | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1060 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.attachCaseDocumentWithFile | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1084 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listDocumentsForCase | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1123 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listCaseDocumentsWithFiles | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1132 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getCaseDocumentByFileId | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1156 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.updateCaseDocument | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1169 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listDocumentsForDenialLetter | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1191 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.supersedeDocument | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1200 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.openCaseExtension | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1238 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listEventsForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1312 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listEventsForCase | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1321 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.withWorkerSerialization | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1330 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.ensureDcFundIdentities | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1338 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getQualifyingHoursForWorkerMonth | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1411 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getHoursRowsForWorkerEmployerMonth | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1436 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getMonthById | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1456 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getApplicableMonthForWorkerMonth | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1465 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listMonthsForWorkerMonth | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1483 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listQueuedMonths | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1491 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.applyMonthGrantTransition | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1500 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listMonthsByStatuses | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1560 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listApplicableMonthCountsByWorkerYear | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1570 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listFmlaMonthRows | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1588 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listAllNonVoidedDenialLetters | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1629 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listRetiredDisabilityHoursRows | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1638 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listGrantActivityEvents | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1697 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listGrantedMonthCountsByWorkMonth | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1712 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listReportedHoursMonthsForWorkers | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1727 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getWorkerRefs | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1745 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getLatestEventPerWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1761 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getFmlaMonthsForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1782 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listNonVoidedDenialLettersForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:1820 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listCasesForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:597 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listCasesByStatus | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:606 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listRecentlyDeniedCases | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:615 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.withCaseSerialization | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:630 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.openCase | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:643 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.transitionCase | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:688 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.updateCaseAttestations | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:750 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.replaceCaseMonths | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:821 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.countApplicableMonthsForWorkerYear | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:926 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listApplicableMonthsForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:941 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.getWmbMonthsForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:958 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDisabilityCredit.listQualifyingHoursByMonthForWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/disability-credit.ts:967 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.baoDistanceCache.listAll | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/distance-cache.ts:112 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDistanceCache.listStraightLine | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/distance-cache.ts:123 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDistanceCache.getByCoords | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/distance-cache.ts:60 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDistanceCache.upsert | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/distance-cache.ts:79 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDpRates.getEffectiveRate | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:103 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDpRates.create | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:143 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDpRates.update | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:152 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDpRates.delete | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:173 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoDpRates.list | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/dp-rates.ts:69 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoEeContributionRates.getEffectiveRate | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/ee-contribution-rates.ts:88 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoEmployerRates.getEffectiveRate | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:161 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoEmployerRates.bulkUpsert | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:186 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoEmployerRates.update | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:206 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoEmployerRates.delete | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:222 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoEmployerRates.list | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/employer-rates.ts:95 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoImmediateEligibility.getByEmployerId | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:30 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoImmediateEligibility.create | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:54 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoImmediateEligibility.update | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:66 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoImmediateEligibility.delete | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/immediate-eligibility.ts:79 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoNoteTags.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/note-tags.ts:61 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoNoteTags.listByNotes | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/note-tags.ts:76 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumFiles.getRows | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-files.ts:112 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumFiles.isMonthSwept | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-files.ts:138 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumFiles.generate | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-files.ts:157 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumFiles.list | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-files.ts:83 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumFiles.get | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-files.ts:98 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumRates.create | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:122 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumRates.update | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:131 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumRates.delete | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:149 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumRates.list | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:64 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoPremiumRates.getEffectiveRate | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/premium-rates.ts:98 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoRateSources.list | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:133 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoRateSources.create | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:159 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoRateSources.update | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:181 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoRateSources.missingEmployerAssociations | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:238 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoRateSources.delete | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/rate-sources.ts:260 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.getByWizards | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:103 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.getByConsumingPayment | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:109 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.getConsumingPaymentId | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:117 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.removeForWizardWorker | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:188 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.listEligibleUploads | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:210 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.consume | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:252 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.release | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:297 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:94 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.baoWithholdingAllocations.getByWizard | sitespecific.bao | components/sitespecific.bao/server/storage/sitespecific/bao/withholding-allocations.ts:98 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.openEnrollmentWindows.create | sitespecific.bao | components/sitespecific.bao/server/storage/trust/open-enrollment-windows.ts:103 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.openEnrollmentWindows.update | sitespecific.bao | components/sitespecific.bao/server/storage/trust/open-enrollment-windows.ts:115 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.openEnrollmentWindows.delete | sitespecific.bao | components/sitespecific.bao/server/storage/trust/open-enrollment-windows.ts:129 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.openEnrollmentWindows.tableExists | sitespecific.bao | components/sitespecific.bao/server/storage/trust/open-enrollment-windows.ts:45 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.openEnrollmentWindows.getAll | sitespecific.bao | components/sitespecific.bao/server/storage/trust/open-enrollment-windows.ts:49 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.openEnrollmentWindows.get | sitespecific.bao | components/sitespecific.bao/server/storage/trust/open-enrollment-windows.ts:58 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.openEnrollmentWindows.getByPlanYear | sitespecific.bao | components/sitespecific.bao/server/storage/trust/open-enrollment-windows.ts:69 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.openEnrollmentWindows.getActiveWindow | sitespecific.bao | components/sitespecific.bao/server/storage/trust/open-enrollment-windows.ts:82 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.listNids | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:106 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.getByNid | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:115 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.count | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:123 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.upsertNodes | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:132 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.deleteNidsNotIn | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:166 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.setFieldRows | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:184 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.setTargetSheetId | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:201 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.deleteAll | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:230 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanEdlsMigrateStaging.listAll | sitespecific.freeman.edls_migrate | components/sitespecific.freeman.edls_migrate/server/storage/sitespecific/freeman/edls-migrate-staging.ts:87 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.freemanCrewleads.lockForImport | sitespecific.freeman | components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:30 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.freemanCrewleads.getAll | sitespecific.freeman | components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:40 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.freemanCrewleads.get | sitespecific.freeman | components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:51 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.freemanCrewleads.create | sitespecific.freeman | components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:63 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.freemanCrewleads.update | sitespecific.freeman | components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:75 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.freemanCrewleads.delete | sitespecific.freeman | components/sitespecific.freeman/server/storage/sitespecific/freeman/crewleads.ts:91 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.freemanWorkerIdentities.resolveT631Identity | sitespecific.freeman | components/sitespecific.freeman/server/storage/worker-identities.ts:14 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.freemanWorkerIdentities.reconcileWorkerId | sitespecific.freeman | components/sitespecific.freeman/server/storage/worker-identities.ts:44 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| components/sitespecific.gbhet.legal/tests/wizard-feeds/legal-run-persistence.test.ts:34:38:status | sitespecific.gbhet.legal | components/sitespecific.gbhet.legal/tests/wizard-feeds/legal-run-persistence.test.ts:34 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.benefitSchedules.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:198 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.benefitSchedules.get | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:209 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.benefitSchedules.getByYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:221 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.benefitSchedules.getByYearAndPlan | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:233 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.benefitSchedules.create | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:248 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.benefitSchedules.update | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:260 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.benefitSchedules.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:273 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.accrualTiers.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:291 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.accrualTiers.get | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:302 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.accrualTiers.getByYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:314 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.accrualTiers.getEffectiveTiersForYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:326 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.accrualTiers.create | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:345 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.accrualTiers.update | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:357 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.accrualTiers.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:370 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:388 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.get | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:398 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.getByWorkerAndYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:410 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.getByWorker | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:425 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.getByYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:437 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.upsert | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:448 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.create | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:475 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.update | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:487 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.annualSummary.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:500 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.shareValues.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:518 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.shareValues.get | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:529 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.shareValues.getCurrentValue | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:541 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.shareValues.create | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:555 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.shareValues.update | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:567 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.shareValues.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:580 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.planYears.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:598 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.planYears.get | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:609 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.planYears.getByYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:621 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.planYears.create | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:633 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.planYears.update | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:645 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.planYears.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:658 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.employerPlans.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:676 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.employerPlans.get | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:695 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.employerPlans.getByEmployerId | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:707 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.employerPlans.upsert | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:719 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.employerPlans.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:738 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.aiFactors.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:756 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.aiFactors.get | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:762 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.aiFactors.getByAge | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:769 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.aiFactors.upsert | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:776 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.aiFactors.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:790 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.aiFactors.deleteAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:797 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:810 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.getByElectionType | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:816 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.getByElectionTypeAndYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:824 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.lookup | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:832 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.upsert | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:848 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:862 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.deleteByElectionType | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:869 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.deleteByElectionTypeAndYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:878 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.payoutFactors.deleteAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:887 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.earlyRetirementFactors.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:900 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.earlyRetirementFactors.getByReason | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:906 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.earlyRetirementFactors.upsert | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:914 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.earlyRetirementFactors.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:928 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.earlyRetirementFactors.deleteAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:935 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.interestRates.getAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:948 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.interestRates.getByYear | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:954 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.interestRates.upsert | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:962 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.interestRates.delete | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:976 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetPension.interestRates.deleteAll | sitespecific.gbhet.pension | components/sitespecific.gbhet.pension/server/storage/sitespecific/gbhet/pension.ts:983 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetShifts.getByWorkerAndStatement | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:100 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetShifts.getByWorkerAndMonth | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:115 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetShifts.delete | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:132 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetShifts.upsert | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:43 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetShifts.bulkUpsert | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:62 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.gbhetShifts.getByWorker | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/sitespecific/gbhet/shifts.ts:88 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.wizardWorkLocationMappings.getByEmployer | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/wizard-work-location-mappings.ts:22 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.wizardWorkLocationMappings.upsertBatch | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/wizard-work-location-mappings.ts:43 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.wizardWorkLocationMappings.delete | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/wizard-work-location-mappings.ts:52 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.wizardWorkLocationMappings.deleteByEmployerAndSource | sitespecific.gbhet.shifts | components/sitespecific.gbhet.shifts/server/storage/wizard-work-location-mappings.ts:61 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.t631Interviews.getByJob | sitespecific.t631.interviews | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:105 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.t631Interviews.create | sitespecific.t631.interviews | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:115 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.t631Interviews.update | sitespecific.t631.interviews | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:128 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.t631Interviews.delete | sitespecific.t631.interviews | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:149 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.t631Interviews.getForUpdate | sitespecific.t631.interviews | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:85 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.t631Interviews.getByWorker | sitespecific.t631.interviews | components/sitespecific.t631.interviews/server/storage/sitespecific/t631/interviews.ts:96 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.sessionHistory.deleteExpired | system.session_history | components/system.session_history/server/storage/system/session-history.ts:101 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.sessionHistory.countBefore | system.session_history | components/system.session_history/server/storage/system/session-history.ts:82 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.sessionHistory.getExpiredIds | system.session_history | components/system.session_history/server/storage/system/session-history.ts:89 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.sftpClientDestinations.getAll | system.sftp.client | components/system.sftp.client/server/storage/sftp-client-destinations.ts:26 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.sftpClientDestinations.getBySiriusId | system.sftp.client | components/system.sftp.client/server/storage/sftp-client-destinations.ts:40 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.sftpClientDestinations.create | system.sftp.client | components/system.sftp.client/server/storage/sftp-client-destinations.ts:49 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.sftpClientDestinations.update | system.sftp.client | components/system.sftp.client/server/storage/sftp-client-destinations.ts:59 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.sftpClientDestinations.delete | system.sftp.client | components/system.sftp.client/server/storage/sftp-client-destinations.ts:69 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.getEffectivePluginWaivers | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:238 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.resolveWorkerIdentifier | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:252 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.getById | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:292 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.listByWorker | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:297 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.listBySource | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:301 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.create | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:305 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.update | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:330 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.delete | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:377 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefitEligibilityExemptions.grantOpenEnded | trust.benefits.eligibility.exemptions | components/trust.benefits.eligibility.exemptions/server/storage/trust/eligibility-exemptions.ts:387 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.cancelPendingForStatus | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:1024 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.resumeCanceledForStatus | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:1048 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getMonthStatus | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:196 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getStatusById | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:208 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getAllMonthStatuses | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:222 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getWorkerIdsWithBenefitInMonth | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:255 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getAllWorkerIds | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:265 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.createMonthStatus | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:271 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.updateMonthStatus | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:281 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getQueuedWorkers | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:292 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getQueueEntriesWithWorkerInfo | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:301 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getQueueEntriesPaged | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:329 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getWorkerQueueEntry | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:425 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getWorkerCoverageHistoryScans | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:445 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.wmbScanQueue.getPendingSummary | trust.benefits.scan | components/trust.benefits.scan/server/storage/wmb-scan-queue.ts:997 | 0 consumers; 2 uncertain | limited: unresolved construction/access |
| storage.trustBenefits.isColorOptionReferenced | trust.benefits | components/trust.benefits/server/storage/trust/benefits.ts:103 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefits.createTrustBenefit | trust.benefits | components/trust.benefits/server/storage/trust/benefits.ts:112 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefits.updateTrustBenefit | trust.benefits | components/trust.benefits/server/storage/trust/benefits.ts:129 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefits.deleteTrustBenefit | trust.benefits | components/trust.benefits/server/storage/trust/benefits.ts:147 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefits.getAllTrustBenefits | trust.benefits | components/trust.benefits/server/storage/trust/benefits.ts:29 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefits.getActiveTrustBenefitOptions | trust.benefits | components/trust.benefits/server/storage/trust/benefits.ts:61 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustBenefits.getTrustBenefit | trust.benefits | components/trust.benefits/server/storage/trust/benefits.ts:71 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.trustWmbEvents.countWorkersByBenefitForMonth | trust.benefits | components/trust.benefits/server/storage/trust/wmb-events.ts:167 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.trustWmbEvents.listByWorkerAndType | trust.benefits | components/trust.benefits/server/storage/trust/wmb-events.ts:85 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.trustWmbEvents.listAllByType | trust.benefits | components/trust.benefits/server/storage/trust/wmb-events.ts:93 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.trust.wmb.getSubscriberDependentCoverage | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:207 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trust.wmb.getActiveBenefitWorkerCountsByEmployerLatestPeriod | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:221 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trust.wmb.countWorkersByBenefitForMonths | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:253 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trust.wmb.getWorkerBenefits | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:290 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trust.wmb.getWorkerBenefitPresence | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:313 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trust.wmb.deleteWorkerBenefit | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:456 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trust.wmb.listByEmployerPeriod | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:498 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trust.wmb.workerBenefitExists | trust.benefits | components/trust.benefits/server/storage/trust/wmb.ts:517 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerBenefitRoleHistory.replaceForWorker | trust.benefits | components/trust.benefits/server/storage/trust/worker-benefit-role-history.ts:103 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerBenefitRoleHistory.computeForWorker | trust.benefits | components/trust.benefits/server/storage/trust/worker-benefit-role-history.ts:46 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerCurrentBenefits.getCurrent | trust.benefits | components/trust.benefits/server/storage/worker-current-benefits.ts:11 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.listByWorker | trust.elections | components/trust.elections/server/storage/trust/elections.ts:586 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.getActiveByWorkerAsOf | trust.elections | components/trust.elections/server/storage/trust/elections.ts:595 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.hasActiveMedicalOrDentalElection | trust.elections | components/trust.elections/server/storage/trust/elections.ts:637 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.checkDualCoverage | trust.elections | components/trust.elections/server/storage/trust/elections.ts:652 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.searchViews | trust.elections | components/trust.elections/server/storage/trust/elections.ts:657 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.getViewById | trust.elections | components/trust.elections/server/storage/trust/elections.ts:662 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.getActiveViewsByWorkers | trust.elections | components/trust.elections/server/storage/trust/elections.ts:669 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.getActiveViewByWorker | trust.elections | components/trust.elections/server/storage/trust/elections.ts:681 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.create | trust.elections | components/trust.elections/server/storage/trust/elections.ts:688 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.update | trust.elections | components/trust.elections/server/storage/trust/elections.ts:728 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTrustElections.delete | trust.elections | components/trust.elections/server/storage/trust/elections.ts:811 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.trustProviderContacts.update | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:165 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.trustProviderContacts.updateContactName | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:207 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.trustProviderContacts.getByUserEmail | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:247 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.trustProviderContacts.delete | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:258 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.trustProviderContacts.create | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:38 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.trustProviderContacts.listByProvider | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:70 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.trustProviderContacts.getAll | trust.providers | components/trust.providers/server/storage/trust/provider/contacts.ts:90 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.workerAat.getByAccessUuid | worker.aat | components/worker.aat/server/storage/workers/aat.ts:209 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerAat.ensureAccessUuid | worker.aat | components/worker.aat/server/storage/workers/aat.ts:231 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerAat.setAccessUuid | worker.aat | components/worker.aat/server/storage/workers/aat.ts:270 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerAat.setAccessCode | worker.aat | components/worker.aat/server/storage/workers/aat.ts:274 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerAat.clearAccessCode | worker.aat | components/worker.aat/server/storage/workers/aat.ts:278 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerBadgesDenorm.findNoteWidows | worker.badges | components/worker.badges/server/storage/system/worker-badges-denorm.ts:104 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerBadgesDenorm.getByWorker | worker.badges | components/worker.badges/server/storage/system/worker-badges-denorm.ts:58 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerBadgesDenorm.validateNoteRule | worker.badges | components/worker.badges/server/storage/system/worker-badges-denorm.ts:73 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerBadgesDenorm.getQualifyingNote | worker.badges | components/worker.badges/server/storage/system/worker-badges-denorm.ts:87 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerBadgesDenorm.findNoteCandidates | worker.badges | components/worker.badges/server/storage/system/worker-badges-denorm.ts:92 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| storage.workerCertifications.getAll | worker.certifications | components/worker.certifications/server/storage/workers/certifications.ts:233 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerCertifications.getByWorker | worker.certifications | components/worker.certifications/server/storage/workers/certifications.ts:238 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerCertifications.get | worker.certifications | components/worker.certifications/server/storage/workers/certifications.ts:255 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.workerCertifications.create | worker.certifications | components/worker.certifications/server/storage/workers/certifications.ts:274 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerCertifications.update | worker.certifications | components/worker.certifications/server/storage/workers/certifications.ts:296 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerCertifications.delete | worker.certifications | components/worker.certifications/server/storage/workers/certifications.ts:332 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerCertifications.findExpiredButActive | worker.certifications | components/worker.certifications/server/storage/workers/certifications.ts:349 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerCertifications.findNotExpiredButInactive | worker.certifications | components/worker.certifications/server/storage/workers/certifications.ts:364 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRatings.get | worker.ratings | components/worker.ratings/server/storage/workers/ratings.ts:114 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.workerRatings.getByWorkerAndRating | worker.ratings | components/worker.ratings/server/storage/workers/ratings.ts:133 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRatings.create | worker.ratings | components/worker.ratings/server/storage/workers/ratings.ts:145 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRatings.update | worker.ratings | components/worker.ratings/server/storage/workers/ratings.ts:154 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRatings.delete | worker.ratings | components/worker.ratings/server/storage/workers/ratings.ts:164 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRatings.upsert | worker.ratings | components/worker.ratings/server/storage/workers/ratings.ts:173 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRatings.getByWorker | worker.ratings | components/worker.ratings/server/storage/workers/ratings.ts:97 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRelations.readEvidence | worker.relations | components/worker.relations/server/storage/relationship-evidence.ts:12 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRelations.searchWorkerRelations | worker.relations | components/worker.relations/server/storage/workers/relations.ts:252 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRelations.findActiveBetween | worker.relations | components/worker.relations/server/storage/workers/relations.ts:355 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRelations.get | worker.relations | components/worker.relations/server/storage/workers/relations.ts:379 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.workerRelations.listByIdsWithType | worker.relations | components/worker.relations/server/storage/workers/relations.ts:385 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRelations.create | worker.relations | components/worker.relations/server/storage/workers/relations.ts:410 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRelations.update | worker.relations | components/worker.relations/server/storage/workers/relations.ts:432 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerRelations.delete | worker.relations | components/worker.relations/server/storage/workers/relations.ts:478 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerSkills.getByWorkerAndSkill | worker.skills | components/worker.skills/server/storage/workers/skills.ts:107 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerSkills.getAll | worker.skills | components/worker.skills/server/storage/workers/skills.ts:76 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerSkills.get | worker.skills | components/worker.skills/server/storage/workers/skills.ts:98 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.getAllAssignments | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:103 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.createAssignment | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:140 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.updateAssignment | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:159 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.deleteAssignment | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:181 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.findExistingAssignment | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:208 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.isWorkerSteward | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:221 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.getAssignmentsByWorkerId | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:60 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.getAssignmentsByEmployerId | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:86 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerStewardAssignments.getAssignmentById | worker.steward | components/worker.steward/server/storage/worker-steward-assignments.ts:94 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.getByWorker | worker.tos | components/worker.tos/server/storage/workers/tos.ts:151 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.get | worker.tos | components/worker.tos/server/storage/workers/tos.ts:160 | 0 consumers; 8 uncertain | limited: unresolved construction/access |
| storage.workerTos.getBySiriusId | worker.tos | components/worker.tos/server/storage/workers/tos.ts:166 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.listActive | worker.tos | components/worker.tos/server/storage/workers/tos.ts:176 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.listActiveWithWorker | worker.tos | components/worker.tos/server/storage/workers/tos.ts:184 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.getOpenIdsIn | worker.tos | components/worker.tos/server/storage/workers/tos.ts:205 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.getActiveForWorker | worker.tos | components/worker.tos/server/storage/workers/tos.ts:215 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.create | worker.tos | components/worker.tos/server/storage/workers/tos.ts:225 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.update | worker.tos | components/worker.tos/server/storage/workers/tos.ts:242 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.workerTos.delete | worker.tos | components/worker.tos/server/storage/workers/tos.ts:280 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| server/plugins/system/cron/scheduler.ts:44:15:acquired | core | server/plugins/system/cron/scheduler.ts:44 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/plugins/system/cron/scheduler.ts:47:11:lost | core | server/plugins/system/cron/scheduler.ts:47 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/plugins/system/cron/scheduler.ts:48:13:report | core | server/plugins/system/cron/scheduler.ts:48 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/plugins/system/denorm/registry.ts:44:16:handler | core | server/plugins/system/denorm/registry.ts:44 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/services/policy-context.ts:76:5:hasAllPermissions | core | server/services/policy-context.ts:76 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| server/services/webclient/twilio-http.ts:50:7:toString | core | server/services/webclient/twilio-http.ts:50 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| storage.advisoryLock.tryAcquireSession | core | server/storage/advisory-lock.ts:124 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| server/storage/advisory-lock.ts:169:15:assertHeld | core | server/storage/advisory-lock.ts:169 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/storage/advisory-lock.ts:190:15:release | core | server/storage/advisory-lock.ts:190 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| storage.advisoryLock.withTransactionLock | core | server/storage/advisory-lock.ts:230 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.authIdentities.getByProviderAndExternalId | core | server/storage/auth-identities.ts:180 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.getByUserId | core | server/storage/auth-identities.ts:193 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.getWorkerIdForUser | core | server/storage/auth-identities.ts:200 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.getByUserIdAndProvider | core | server/storage/auth-identities.ts:212 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.create | core | server/storage/auth-identities.ts:225 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.getOrCreate | core | server/storage/auth-identities.ts:235 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.update | core | server/storage/auth-identities.ts:261 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.updateLastUsed | core | server/storage/auth-identities.ts:289 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.delete | core | server/storage/auth-identities.ts:299 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.authIdentities.upsertLocalPasswordHash | core | server/storage/auth-identities.ts:308 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.bargainingUnits.getCardcheckSignedSummary | bargainingunits | server/storage/bargaining-units.ts:198 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardcheckDefinitions.getAllCardcheckDefinitions | cardcheck | server/storage/cardcheck-definitions.ts:23 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardcheckDefinitions.getCardcheckDefinitionBySiriusId | cardcheck | server/storage/cardcheck-definitions.ts:37 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardcheckDefinitions.createCardcheckDefinition | cardcheck | server/storage/cardcheck-definitions.ts:46 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardcheckDefinitions.updateCardcheckDefinition | cardcheck | server/storage/cardcheck-definitions.ts:56 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardcheckDefinitions.deleteCardcheckDefinition | cardcheck | server/storage/cardcheck-definitions.ts:67 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardchecks.getAllCardchecks | cardcheck | server/storage/cardchecks.ts:195 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardchecks.getCardcheckByEsigId | cardcheck | server/storage/cardchecks.ts:209 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardchecks.getCardchecksByDefinitionId | cardcheck | server/storage/cardchecks.ts:226 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardchecks.getCardcheckStatusSummary | cardcheck | server/storage/cardchecks.ts:249 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardchecks.getSignedWorkerIds | cardcheck | server/storage/cardchecks.ts:294 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardchecks.getCardcheckReport | cardcheck | server/storage/cardchecks.ts:311 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.cardchecks.deleteCardcheck | cardcheck | server/storage/cardchecks.ts:640 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.commTags.getOrCreateBySiriusId | core | server/storage/comm-tags.ts:205 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.commTags.addTag | core | server/storage/comm-tags.ts:83 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.commTags.removeTag | core | server/storage/comm-tags.ts:98 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.comm.getByIds | core | server/storage/comm.ts:201 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.comm.getCommsByContact | core | server/storage/comm.ts:207 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.comm.getCommsByContactWithSms | core | server/storage/comm.ts:212 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.comm.getCommWithSms | core | server/storage/comm.ts:231 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| server/storage/comm.ts#createCommStorage.updateWithTags | core | server/storage/comm.ts:351 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contactLinks.getWorkersByContactIds | core | server/storage/contact-links.ts:29 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.contactLinks.getEmployerContactsByContactIds | core | server/storage/contact-links.ts:38 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.contactLinks.getContactNames | core | server/storage/contact-links.ts:53 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.contacts.addresses.getAllContactPostal | core | server/storage/contacts.ts:380 | 0 consumers; 56 uncertain | limited: unresolved construction/access |
| storage.contacts.addresses.deleteContactPostal | core | server/storage/contacts.ts:482 | 0 consumers; 56 uncertain | limited: unresolved construction/access |
| storage.contacts.addresses.setAddressAsPrimary | core | server/storage/contacts.ts:522 | 0 consumers; 56 uncertain | limited: unresolved construction/access |
| storage.contacts.addresses.listActiveMissingCoordinates | core | server/storage/contacts.ts:689 | 0 consumers; 56 uncertain | limited: unresolved construction/access |
| storage.contacts.addresses.markUndeliverable | core | server/storage/contacts.ts:700 | 0 consumers; 56 uncertain | limited: unresolved construction/access |
| storage.contacts.addresses.updateDeliverabilityStatus | core | server/storage/contacts.ts:747 | 0 consumers; 56 uncertain | limited: unresolved construction/access |
| storage.contacts.phoneNumbers.getAllPhoneNumbers | core | server/storage/contacts.ts:768 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contacts.phoneNumbers.updatePhoneNumber | core | server/storage/contacts.ts:802 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contacts.phoneNumbers.deletePhoneNumber | core | server/storage/contacts.ts:827 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contacts.phoneNumbers.setPhoneNumberAsPrimary | core | server/storage/contacts.ts:833 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.createContract | contract | server/storage/contract.ts:117 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.update | contract | server/storage/contract.ts:123 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.delete | contract | server/storage/contract.ts:133 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.deleteByName | contract | server/storage/contract.ts:139 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.listArticles | contract | server/storage/contract.ts:146 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.createArticle | contract | server/storage/contract.ts:161 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.updateArticle | contract | server/storage/contract.ts:167 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.deleteArticle | contract | server/storage/contract.ts:177 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.moveArticle | contract | server/storage/contract.ts:186 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.listSections | contract | server/storage/contract.ts:219 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.createSection | contract | server/storage/contract.ts:234 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.updateSection | contract | server/storage/contract.ts:240 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.deleteSection | contract | server/storage/contract.ts:250 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.moveSection | contract | server/storage/contract.ts:259 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.list | contract | server/storage/contract.ts:60 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.getById | contract | server/storage/contract.ts:70 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.getByName | contract | server/storage/contract.ts:76 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.getCounts | contract | server/storage/contract.ts:82 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.contracts.listLogHostIds | contract | server/storage/contract.ts:99 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| server/storage/database.ts:520:27:resolveCommLabel | core | server/storage/database.ts:520 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| storage.comm.updateWithTags | core | server/storage/database.ts:530 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatches.getAll | dispatch | server/storage/dispatch/dispatches.ts:355 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatches.get | dispatch | server/storage/dispatch/dispatches.ts:360 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.dispatches.getWithRelations | dispatch | server/storage/dispatch/dispatches.ts:366 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatches.getByJob | dispatch | server/storage/dispatch/dispatches.ts:433 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatches.create | dispatch | server/storage/dispatch/dispatches.ts:451 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatches.delete | dispatch | server/storage/dispatch/dispatches.ts:557 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatches.hasAcceptedPrimary | dispatch | server/storage/dispatch/dispatches.ts:743 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatches.findWorkerIdsAvailableWithAcceptedPrimary | dispatch | server/storage/dispatch/dispatches.ts:747 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobFacility.setForJob | dispatch.facility | server/storage/dispatch/facility.ts:122 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobFacility.clearForJob | dispatch.facility | server/storage/dispatch/facility.ts:157 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobEmployerContacts.get | dispatch | server/storage/dispatch/job-employer-contacts.ts:115 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.dispatchJobEmployerContacts.create | dispatch | server/storage/dispatch/job-employer-contacts.ts:124 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobEmployerContacts.delete | dispatch | server/storage/dispatch/job-employer-contacts.ts:133 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobEmployerContacts.listByJob | dispatch | server/storage/dispatch/job-employer-contacts.ts:97 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.get | dispatch.job_group | server/storage/dispatch/job-groups.ts:140 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.getBySiriusId | dispatch.job_group | server/storage/dispatch/job-groups.ts:146 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.getByName | dispatch.job_group | server/storage/dispatch/job-groups.ts:152 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.getActiveOnDate | dispatch.job_group | server/storage/dispatch/job-groups.ts:158 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.create | dispatch.job_group | server/storage/dispatch/job-groups.ts:172 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.update | dispatch.job_group | server/storage/dispatch/job-groups.ts:179 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.delete | dispatch.job_group | server/storage/dispatch/job-groups.ts:192 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.getAll | dispatch.job_group | server/storage/dispatch/job-groups.ts:86 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobGroups.getPaginated | dispatch.job_group | server/storage/dispatch/job-groups.ts:91 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobs.getPaginated | dispatch | server/storage/dispatch/jobs.ts:186 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobs.getByEmployer | dispatch | server/storage/dispatch/jobs.ts:332 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobs.create | dispatch | server/storage/dispatch/jobs.ts:340 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobs.update | dispatch | server/storage/dispatch/jobs.ts:349 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.dispatchJobs.delete | dispatch | server/storage/dispatch/jobs.ts:379 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.deleteAllByCategory | dispatch | server/storage/dispatch/worker-elig-denorm.ts:110 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.replaceForDenorm | dispatch | server/storage/dispatch/worker-elig-denorm.ts:119 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.getByWorker | dispatch | server/storage/dispatch/worker-elig-denorm.ts:36 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.getByWorkerAndCategory | dispatch | server/storage/dispatch/worker-elig-denorm.ts:44 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.getDistinctWorkersByCategory | dispatch | server/storage/dispatch/worker-elig-denorm.ts:55 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.countByWorkerAndCategory | dispatch | server/storage/dispatch/worker-elig-denorm.ts:64 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.create | dispatch | server/storage/dispatch/worker-elig-denorm.ts:76 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.createMany | dispatch | server/storage/dispatch/worker-elig-denorm.ts:86 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerDispatchEligDenorm.deleteByWorkerAndCategory | dispatch | server/storage/dispatch/worker-elig-denorm.ts:98 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| server/storage/dispatch/worker-status.ts#createWorkerDispatchStatusStorage.getAll | dispatch | server/storage/dispatch/worker-status.ts:182 | 0 consumers; 6 uncertain | limited: unresolved construction/access |
| storage.employerCompanies.getEmployersByCompanyId | core | server/storage/employers/companies.ts:114 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerCompanies.create | core | server/storage/employers/companies.ts:127 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerCompanies.delete | core | server/storage/employers/companies.ts:133 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.companies.getAll | core | server/storage/employers/companies.ts:28 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.companies.get | core | server/storage/employers/companies.ts:33 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.companies.create | core | server/storage/employers/companies.ts:39 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.companies.update | core | server/storage/employers/companies.ts:45 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.companies.delete | core | server/storage/employers/companies.ts:51 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerCompanies.getByCompanyId | core | server/storage/employers/companies.ts:67 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.listByContactId | core | server/storage/employers/contacts.ts:101 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.getAll | core | server/storage/employers/contacts.ts:124 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.getByEmployerIds | core | server/storage/employers/contacts.ts:174 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.update | core | server/storage/employers/contacts.ts:221 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.updateContactEmail | core | server/storage/employers/contacts.ts:269 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.updateContactName | core | server/storage/employers/contacts.ts:287 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.getByUserEmail | core | server/storage/employers/contacts.ts:312 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.delete | core | server/storage/employers/contacts.ts:323 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.getUserAccountStatuses | core | server/storage/employers/contacts.ts:329 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.isLinkedToEmployerContact | core | server/storage/employers/contacts.ts:370 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.getContactIndicatorsByEmployer | core | server/storage/employers/contacts.ts:382 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.hasAssignment | core | server/storage/employers/contacts.ts:410 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerContacts.listByEmployer | core | server/storage/employers/contacts.ts:81 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employers.updateEmployer | core | server/storage/employers/employers.ts:133 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.employers.deleteEmployer | core | server/storage/employers/employers.ts:197 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.employers.getAllEmployers | core | server/storage/employers/employers.ts:51 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.employers.listActive | core | server/storage/employers/employers.ts:56 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.employers.searchByName | core | server/storage/employers/employers.ts:67 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.employers.getByIds | core | server/storage/employers/employers.ts:86 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.employers.getEmployerWorkers | core | server/storage/employers/employers.ts:92 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.employerPolicyHistory.getAllEmployerPolicyHistory | core | server/storage/employers/policy-history.ts:154 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.employerPolicyHistory.getCurrentPolicyByEmployer | core | server/storage/employers/policy-history.ts:99 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.entityFiles.getByFileId | core | server/storage/entity-files.ts:150 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.entityFiles.countByTypeId | core | server/storage/entity-files.ts:217 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.entityNotes.listByEntity | core | server/storage/entity-notes.ts:147 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.entityNotes.countByTypeId | core | server/storage/entity-notes.ts:210 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.entityNotes.findOrphanIds | core | server/storage/entity-notes.ts:219 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.esigs.updateEsig | core | server/storage/esigs.ts:66 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.events.delete | event | server/storage/events.ts:110 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventOccurrences.getAll | event | server/storage/events.ts:120 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventOccurrences.get | event | server/storage/events.ts:127 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.eventOccurrences.getByDateRange | event | server/storage/events.ts:133 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventOccurrences.create | event | server/storage/events.ts:143 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventOccurrences.createMany | event | server/storage/events.ts:149 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventOccurrences.update | event | server/storage/events.ts:155 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventOccurrences.delete | event | server/storage/events.ts:165 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventOccurrences.deleteByEventId | event | server/storage/events.ts:171 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventParticipants.getByEventId | event | server/storage/events.ts:214 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventParticipants.get | event | server/storage/events.ts:238 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.eventParticipants.getByEventAndContact | event | server/storage/events.ts:244 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventParticipants.create | event | server/storage/events.ts:254 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventParticipants.update | event | server/storage/events.ts:260 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.eventParticipants.delete | event | server/storage/events.ts:270 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.events.getAll | event | server/storage/events.ts:81 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.events.get | event | server/storage/events.ts:86 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.events.create | event | server/storage/events.ts:92 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.events.update | event | server/storage/events.ts:99 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.getAll | facility | server/storage/facility/facilities.ts:161 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.getPaginated | facility | server/storage/facility/facilities.ts:166 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.getWithContact | facility | server/storage/facility/facilities.ts:205 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.getByContactId | facility | server/storage/facility/facilities.ts:216 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.getBySiriusId | facility | server/storage/facility/facilities.ts:225 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.create | facility | server/storage/facility/facilities.ts:231 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.update | facility | server/storage/facility/facilities.ts:255 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.updateContactEmail | facility | server/storage/facility/facilities.ts:290 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.updateContactName | facility | server/storage/facility/facilities.ts:298 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.updateContactNameComponents | facility | server/storage/facility/facilities.ts:314 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.facilities.delete | facility | server/storage/facility/facilities.ts:336 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.files.getByStoragePath | core | server/storage/files.ts:117 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.files.getByStoragePaths | core | server/storage/files.ts:126 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.files.updateInlineApproval | core | server/storage/files.ts:172 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.files.listPage | core | server/storage/files.ts:198 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.files.renameStoragePathPrefix | core | server/storage/files.ts:226 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.files.listDistinctFileSystemIds | core | server/storage/files.ts:251 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.files.list | core | server/storage/files.ts:77 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.applyCheckoutCreditTransfers | ledger | server/storage/ledger.ts:1071 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getAll | ledger | server/storage/ledger.ts:1114 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.get | ledger | server/storage/ledger.ts:1119 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getOutstandingStatementMonths | ledger | server/storage/ledger.ts:1131 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getBalancesByEaIds | ledger | server/storage/ledger.ts:1177 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getLatestByAccountAndEntities | ledger | server/storage/ledger.ts:1195 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getByReference | ledger | server/storage/ledger.ts:1273 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getByReferenceIds | ledger | server/storage/ledger.ts:1282 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getByAccountId | ledger | server/storage/ledger.ts:1461 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getByAccountIdPaginated | ledger | server/storage/ledger.ts:1652 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getTransactionEntityTypes | ledger | server/storage/ledger.ts:1656 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getAccountMonthlySummary | ledger | server/storage/ledger.ts:1685 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getAccountMonthDrilldown | ledger | server/storage/ledger.ts:1752 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getRawByAccountId | ledger | server/storage/ledger.ts:1799 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.bulkCreate | ledger | server/storage/ledger.ts:1863 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.update | ledger | server/storage/ledger.ts:1937 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.delete | ledger | server/storage/ledger.ts:1973 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.deleteByReference | ledger | server/storage/ledger.ts:1989 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getByChargePluginKey | ledger | server/storage/ledger.ts:2001 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getByReferenceAndConfig | ledger | server/storage/ledger.ts:2021 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getByReferencesAndConfig | ledger | server/storage/ledger.ts:2050 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.listByChargePluginAndConfig | ledger | server/storage/ledger.ts:2098 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.listReferenceIdsByConfigAndType | ledger | server/storage/ledger.ts:2115 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.getByFilter | ledger | server/storage/ledger.ts:2129 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.deleteByChargePluginKey | ledger | server/storage/ledger.ts:2154 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.deleteOrphansByChargePluginAndKnownKeys | ledger | server/storage/ledger.ts:2166 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.entries.findByAccountEntityDatePlugin | ledger | server/storage/ledger.ts:2192 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.invoices.listForEa | ledger | server/storage/ledger.ts:2399 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ledger.invoices.getDetails | ledger | server/storage/ledger.ts:2495 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatches.getAll | ledger | server/storage/ledger.ts:2674 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatches.getByAccountId | ledger | server/storage/ledger.ts:2679 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatches.get | ledger | server/storage/ledger.ts:2686 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatches.create | ledger | server/storage/ledger.ts:2692 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatches.update | ledger | server/storage/ledger.ts:2699 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatches.delete | ledger | server/storage/ledger.ts:2708 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatchAssignments.getSummaryByBatchId | ledger | server/storage/ledger.ts:2724 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatchAssignments.getPaymentsByBatchId | ledger | server/storage/ledger.ts:2744 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatchAssignments.getBatchIdsByPaymentId | ledger | server/storage/ledger.ts:2779 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentBatchAssignments.unassign | ledger | server/storage/ledger.ts:2812 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentTypes.getByIds | ledger | server/storage/ledger.ts:336 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ledger.accounts.create | ledger | server/storage/ledger.ts:375 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.accounts.delete | ledger | server/storage/ledger.ts:398 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.accounts.getParticipants | ledger | server/storage/ledger.ts:404 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.getAll | ledger | server/storage/ledger.ts:497 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.get | ledger | server/storage/ledger.ts:502 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.getByEntity | ledger | server/storage/ledger.ts:508 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.getByEntityIdsWithAccount | ledger | server/storage/ledger.ts:517 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.getByEntityAndAccount | ledger | server/storage/ledger.ts:560 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.getBalance | ledger | server/storage/ledger.ts:628 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.create | ledger | server/storage/ledger.ts:639 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.update | ledger | server/storage/ledger.ts:646 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.ea.delete | ledger | server/storage/ledger.ts:662 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.verifyUploadLinkSchema | ledger | server/storage/ledger.ts:672 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.withLocked | ledger | server/storage/ledger.ts:688 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.getByUpload | ledger | server/storage/ledger.ts:694 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.getEmployerReview | ledger | server/storage/ledger.ts:697 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.createForUpload | ledger | server/storage/ledger.ts:709 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.updateEmployerSubmission | ledger | server/storage/ledger.ts:722 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.getAll | ledger | server/storage/ledger.ts:730 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.getByIds | ledger | server/storage/ledger.ts:750 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.getByLedgerEaId | ledger | server/storage/ledger.ts:757 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.getByAccountIdWithEntity | ledger | server/storage/ledger.ts:772 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.getByAccountIdWithEntityPaginated | ledger | server/storage/ledger.ts:807 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.update | ledger | server/storage/ledger.ts:895 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.payments.delete | ledger | server/storage/ledger.ts:961 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.gatewayCustomers.get | ledger | server/storage/ledger/gateway_customers.ts:28 | 0 consumers; 7 uncertain | limited: unresolved construction/access |
| storage.ledger.gatewayCustomers.upsert | ledger | server/storage/ledger/gateway_customers.ts:41 | 0 consumers; 6 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentMethods.update | ledger | server/storage/ledger/payment_methods.ts:104 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentMethods.delete | ledger | server/storage/ledger/payment_methods.ts:114 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentMethods.setAsDefault | ledger | server/storage/ledger/payment_methods.ts:122 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentMethods.getAll | ledger | server/storage/ledger/payment_methods.ts:58 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentMethods.getByEntity | ledger | server/storage/ledger/payment_methods.ts:78 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.ledger.paymentMethods.create | ledger | server/storage/ledger/payment_methods.ts:95 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.letterTemplates.getAll | core | server/storage/letter-templates.ts:23 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.letterTemplates.create | core | server/storage/letter-templates.ts:45 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.letterTemplates.update | core | server/storage/letter-templates.ts:53 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.letterTemplates.delete | core | server/storage/letter-templates.ts:62 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getSignedCardWorkerIds | core | server/storage/member-status-scan.ts:101 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getWorkerLedgerAccounts | core | server/storage/member-status-scan.ts:108 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getLatestPayments | core | server/storage/member-status-scan.ts:116 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getCurrentStatuses | core | server/storage/member-status-scan.ts:127 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getStatusDefinitions | core | server/storage/member-status-scan.ts:24 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getIndustryId | core | server/storage/member-status-scan.ts:32 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getWorker | core | server/storage/member-status-scan.ts:39 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getCurrentStatus | core | server/storage/member-status-scan.ts:47 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.hasSignedCard | core | server/storage/member-status-scan.ts:59 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getLatestPayment | core | server/storage/member-status-scan.ts:68 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getHistoryOnDate | core | server/storage/member-status-scan.ts:77 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.memberStatusScan.getActiveWorkers | core | server/storage/member-status-scan.ts:86 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.policies.getData | core | server/storage/policies.ts:132 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.policies.setData | core | server/storage/policies.ts:147 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.rawSql.execute | core | server/storage/raw-sql.ts:19 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.rawSql.dropTableIfEmpty | core | server/storage/raw-sql.ts:24 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuCsg.getAll | sitespecific.btu | server/storage/sitespecific/btu/csg.ts:37 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuCsg.create | sitespecific.btu | server/storage/sitespecific/btu/csg.ts:60 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuCsg.update | sitespecific.btu | server/storage/sitespecific/btu/csg.ts:73 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuCsg.delete | sitespecific.btu | server/storage/sitespecific/btu/csg.ts:87 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuEmployerMap.create | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:115 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuEmployerMap.update | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:128 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuEmployerMap.delete | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:142 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuEmployerMap.deleteAll | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:154 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuEmployerMap.getUniqueDepartments | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:165 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuEmployerMap.getUniqueLocations | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:179 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuEmployerMap.getUniqueEmployerNames | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:193 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuEmployerMap.getAll | sitespecific.btu | server/storage/sitespecific/btu/employer-map.ts:48 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.deleteOfficial | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:107 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.getWorkerReps | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:117 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.setWorkerReps | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:136 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.getWorkersByOfficialId | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:156 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.getWorkersWithDetailsByOfficialId | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:170 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.getAllOfficialIds | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:189 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.setDistrictCache | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:211 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.getOfficials | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:51 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuPolitical.upsertOfficial | sitespecific.btu.political | server/storage/sitespecific/btu/political.ts:87 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.btuRegions.getAll | sitespecific.btu | server/storage/sitespecific/btu/regions.ts:30 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuRegions.get | sitespecific.btu | server/storage/sitespecific/btu/regions.ts:41 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuRegions.create | sitespecific.btu | server/storage/sitespecific/btu/regions.ts:53 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuRegions.update | sitespecific.btu | server/storage/sitespecific/btu/regions.ts:65 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuRegions.delete | sitespecific.btu | server/storage/sitespecific/btu/regions.ts:78 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolAttributes.getAll | sitespecific.btu | server/storage/sitespecific/btu/school-attributes.ts:31 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolAttributes.get | sitespecific.btu | server/storage/sitespecific/btu/school-attributes.ts:41 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolAttributes.getByEmployerId | sitespecific.btu | server/storage/sitespecific/btu/school-attributes.ts:53 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolAttributes.create | sitespecific.btu | server/storage/sitespecific/btu/school-attributes.ts:65 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolAttributes.update | sitespecific.btu | server/storage/sitespecific/btu/school-attributes.ts:77 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolAttributes.delete | sitespecific.btu | server/storage/sitespecific/btu/school-attributes.ts:90 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolTypes.getAll | sitespecific.btu | server/storage/sitespecific/btu/school-types.ts:30 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolTypes.get | sitespecific.btu | server/storage/sitespecific/btu/school-types.ts:41 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolTypes.create | sitespecific.btu | server/storage/sitespecific/btu/school-types.ts:53 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolTypes.update | sitespecific.btu | server/storage/sitespecific/btu/school-types.ts:65 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuSchoolTypes.delete | sitespecific.btu | server/storage/sitespecific/btu/school-types.ts:78 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuTerritories.getAll | sitespecific.btu | server/storage/sitespecific/btu/territories.ts:41 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuTerritories.get | sitespecific.btu | server/storage/sitespecific/btu/territories.ts:52 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuTerritories.create | sitespecific.btu | server/storage/sitespecific/btu/territories.ts:64 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuTerritories.update | sitespecific.btu | server/storage/sitespecific/btu/territories.ts:76 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.btuTerritories.delete | sitespecific.btu | server/storage/sitespecific/btu/territories.ts:89 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.jobRuns.getLastSuccessfulLiveRun | core | server/storage/system/cron.ts:135 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.jobRuns.create | core | server/storage/system/cron.ts:151 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.jobRuns.update | core | server/storage/system/cron.ts:159 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.jobRuns.interruptIfRunning | core | server/storage/system/cron.ts:168 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.jobRuns.delete | core | server/storage/system/cron.ts:198 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.denorm.listByStatus | core | server/storage/system/denorm.ts:188 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.denorm.existingEntityIdsForConfig | core | server/storage/system/denorm.ts:193 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.denorm.listEntityIdsForConfig | core | server/storage/system/denorm.ts:203 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.denorm.getStaleBatchForConfig | core | server/storage/system/denorm.ts:213 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.denorm.countByStatusByConfig | core | server/storage/system/denorm.ts:298 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.denorm.releaseClaimIfGeneration | core | server/storage/system/denorm.ts:402 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.denorm.deleteByEntityIdsForConfig | core | server/storage/system/denorm.ts:428 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.denorm.markAllStaleForConfig | core | server/storage/system/denorm.ts:438 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.replaceForEntity | core | server/storage/system/ebs.ts:170 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.getDue | core | server/storage/system/ebs.ts:185 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.getExpiredUnfired | core | server/storage/system/ebs.ts:203 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.claimForDelivery | core | server/storage/system/ebs.ts:215 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.markStatus | core | server/storage/system/ebs.ts:225 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.forceSetSent | core | server/storage/system/ebs.ts:237 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.purgeExpired | core | server/storage/system/ebs.ts:248 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.listScheduled | core | server/storage/system/ebs.ts:257 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.countScheduled | core | server/storage/system/ebs.ts:270 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.listSent | core | server/storage/system/ebs.ts:279 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.countSent | core | server/storage/system/ebs.ts:292 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.distinctEventTypes | core | server/storage/system/ebs.ts:302 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.getScheduledById | core | server/storage/system/ebs.ts:311 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.ebs.getSentById | core | server/storage/system/ebs.ts:323 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.entityMetadataAdmin.list | core | server/storage/system/entity-metadata-admin.ts:251 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.entityMetadataAdmin.listPeople | core | server/storage/system/entity-metadata-admin.ts:335 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.entityMetadataAdmin.backfill | core | server/storage/system/entity-metadata-admin.ts:386 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.flood.recordFloodEvent | core | server/storage/system/flood.ts:23 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.flood.countEventsInWindow | core | server/storage/system/flood.ts:33 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.logs.getLogFilters | core | server/storage/system/logs.ts:145 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.logs.getModuleOperationStats | core | server/storage/system/logs.ts:261 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.logs.countByModuleOperationOlderThan | core | server/storage/system/logs.ts:280 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.logs.purgeByModuleOperation | core | server/storage/system/logs.ts:310 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.pluginConfigs.getAll | core | server/storage/system/plugin-configs.ts:316 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.pluginConfigs.get | core | server/storage/system/plugin-configs.ts:327 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.pluginConfigs.getByKind | core | server/storage/system/plugin-configs.ts:333 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.pluginConfigs.findBySiriusId | core | server/storage/system/plugin-configs.ts:353 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.pluginConfigs.delete | core | server/storage/system/plugin-configs.ts:427 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.pluginConfigs.bulkCreateWithSubsidiary | core | server/storage/system/plugin-configs.ts:454 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.pluginConfigs.bulkUpdate | core | server/storage/system/plugin-configs.ts:479 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.pluginConfigs.acquireWriteLock | core | server/storage/system/plugin-configs.ts:570 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.sessions.countActiveSessions | core | server/storage/system/sessions.ts:167 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.sessions.getExpiredSessionSids | core | server/storage/system/sessions.ts:310 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.sessions.deleteExpiredSession | core | server/storage/system/sessions.ts:320 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.snapshots.listByEntity | core | server/storage/system/snapshots.ts:100 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.snapshots.getLatestIdsByEntity | core | server/storage/system/snapshots.ts:126 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.snapshots.listRecent | core | server/storage/system/snapshots.ts:140 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.snapshots.get | core | server/storage/system/snapshots.ts:166 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.snapshots.delete | core | server/storage/system/snapshots.ts:182 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.snapshots.create | core | server/storage/system/snapshots.ts:72 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.variables.upsertJsonBooleanKey | core | server/storage/system/variables.ts:112 | 0 consumers; 57 uncertain | limited: unresolved construction/access |
| storage.variables.deleteByNamePrefix | core | server/storage/system/variables.ts:134 | 0 consumers; 57 uncertain | limited: unresolved construction/access |
| storage.variables.setComponentEnabled | core | server/storage/system/variables.ts:44 | 0 consumers; 57 uncertain | limited: unresolved construction/access |
| storage.variables.setByName | core | server/storage/system/variables.ts:52 | 0 consumers; 57 uncertain | limited: unresolved construction/access |
| storage.variables.getAll | core | server/storage/system/variables.ts:57 | 0 consumers; 57 uncertain | limited: unresolved construction/access |
| storage.variables.get | core | server/storage/system/variables.ts:63 | 0 consumers; 58 uncertain | limited: unresolved construction/access |
| storage.variables.getJsonState | core | server/storage/system/variables.ts:79 | 0 consumers; 57 uncertain | limited: unresolved construction/access |
| storage.workerEmploymentDenorm.getByWorker | core | server/storage/system/worker-employment-denorm.ts:35 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerEmploymentDenorm.replaceForWorker | core | server/storage/system/worker-employment-denorm.ts:43 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerMshDenorm.getByWorker | core | server/storage/system/worker-msh-denorm.ts:25 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerMshDenorm.replaceForWorker | core | server/storage/system/worker-msh-denorm.ts:33 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerWshDenorm.getByWorker | core | server/storage/system/worker-wsh-denorm.ts:34 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.workerWshDenorm.setForWorker | core | server/storage/system/worker-wsh-denorm.ts:43 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| server/storage/unified-options.ts:722:5:get | core | server/storage/unified-options.ts:722 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| server/storage/unified-options.ts:730:5:create | core | server/storage/unified-options.ts:730 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/storage/unified-options.ts:759:5:update | core | server/storage/unified-options.ts:759 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/storage/unified-options.ts:819:5:delete | core | server/storage/unified-options.ts:819 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/storage/unified-options.ts:830:5:getMetadata | core | server/storage/unified-options.ts:830 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/storage/unified-options.ts:834:5:getDefinition | core | server/storage/unified-options.ts:834 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/storage/unified-options.ts:854:5:getAllDefinitions | core | server/storage/unified-options.ts:854 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/storage/unified-options.ts:875:5:getAllTypes | core | server/storage/unified-options.ts:875 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| storage.users.updateUserLastLogin | core | server/storage/users.ts:237 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.deleteUser | core | server/storage/users.ts:247 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.deleteUserAccount | core | server/storage/users.ts:262 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getAllUsers | core | server/storage/users.ts:290 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getAllUsersWithRoles | core | server/storage/users.ts:295 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.searchUsers | core | server/storage/users.ts:341 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.userHasAnyRole | core | server/storage/users.ts:417 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.hasAnyUsers | core | server/storage/users.ts:427 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.countUsers | core | server/storage/users.ts:433 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.countUsersLoggedInSince | core | server/storage/users.ts:442 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.updateUserData | core | server/storage/users.ts:451 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getUserData | core | server/storage/users.ts:461 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getAllRoles | core | server/storage/users.ts:468 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getRole | core | server/storage/users.ts:473 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.createRole | core | server/storage/users.ts:485 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.updateRole | core | server/storage/users.ts:494 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.deleteRole | core | server/storage/users.ts:504 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.updateRoleSequence | core | server/storage/users.ts:534 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getAllPermissions | core | server/storage/users.ts:548 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getPermissionByKey | core | server/storage/users.ts:553 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.permissionExists | core | server/storage/users.ts:558 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.unassignRoleFromUser | core | server/storage/users.ts:573 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getUsersWithRole | core | server/storage/users.ts:598 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.assignPermissionToRole | core | server/storage/users.ts:621 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.assignPermissionsToRoleBulk | core | server/storage/users.ts:635 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.unassignPermissionFromRole | core | server/storage/users.ts:673 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getRolePermissions | core | server/storage/users.ts:682 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getRolesWithPermission | core | server/storage/users.ts:697 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getAllRolePermissions | core | server/storage/users.ts:713 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.getUserPermissions | core | server/storage/users.ts:740 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.users.userHasPermission | core | server/storage/users.ts:758 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| server/storage/utils/validation.ts:157:5:validateOrThrow | core | server/storage/utils/validation.ts:157 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| server/storage/utils/validation.ts:190:5:validateOrThrow | core | server/storage/utils/validation.ts:190 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| storage.wcCache.purgeExpired | core | server/storage/wc-cache.ts:312 | 0 consumers; 49 uncertain | limited: unresolved construction/access |
| storage.wcCache.countExpired | core | server/storage/wc-cache.ts:325 | 0 consumers; 49 uncertain | limited: unresolved construction/access |
| storage.wcCache.listRequestTypes | core | server/storage/wc-cache.ts:338 | 0 consumers; 49 uncertain | limited: unresolved construction/access |
| storage.wcCache.list | core | server/storage/wc-cache.ts:374 | 0 consumers; 49 uncertain | limited: unresolved construction/access |
| storage.wcCache.count | core | server/storage/wc-cache.ts:404 | 0 consumers; 49 uncertain | limited: unresolved construction/access |
| storage.wcCache.getById | core | server/storage/wc-cache.ts:412 | 0 consumers; 49 uncertain | limited: unresolved construction/access |
| storage.wcCache.deleteById | core | server/storage/wc-cache.ts:440 | 0 consumers; 49 uncertain | limited: unresolved construction/access |
| storage.wcStats.countsByDay | core | server/storage/wc-stats.ts:214 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wcStats.countsByServiceType | core | server/storage/wc-stats.ts:228 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wcStats.countsByConfiguration | core | server/storage/wc-stats.ts:232 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wcStats.countsByService | core | server/storage/wc-stats.ts:269 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wcStats.listDimensions | core | server/storage/wc-stats.ts:282 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wsClients.get | core | server/storage/webservices.ts:102 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.wsClients.create | core | server/storage/webservices.ts:111 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClients.update | core | server/storage/webservices.ts:120 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClients.delete | core | server/storage/webservices.ts:130 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientGrants.getByConfig | core | server/storage/webservices.ts:151 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientGrants.has | core | server/storage/webservices.ts:160 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientGrants.replaceForClient | core | server/storage/webservices.ts:172 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientCredentials.getByClient | core | server/storage/webservices.ts:222 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientCredentials.getByClientKey | core | server/storage/webservices.ts:246 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientCredentials.create | core | server/storage/webservices.ts:255 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientCredentials.deactivate | core | server/storage/webservices.ts:284 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientCredentials.reactivate | core | server/storage/webservices.ts:293 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientCredentials.delete | core | server/storage/webservices.ts:302 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientCredentials.validateSecret | core | server/storage/webservices.ts:310 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientCredentials.recordUsage | core | server/storage/webservices.ts:333 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientIpRules.getByClient | core | server/storage/webservices.ts:345 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientIpRules.get | core | server/storage/webservices.ts:354 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.wsClientIpRules.create | core | server/storage/webservices.ts:363 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientIpRules.update | core | server/storage/webservices.ts:372 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientIpRules.delete | core | server/storage/webservices.ts:382 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClientIpRules.isIpAllowed | core | server/storage/webservices.ts:390 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClients.updateAuthenticationSelection | core | server/storage/webservices.ts:89 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wsClients.getAll | core | server/storage/webservices.ts:94 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizardEmployerMonthly.listByEmployer | core | server/storage/wizard_employer_monthly.ts:107 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wizardEmployerMonthly.findWizards | core | server/storage/wizard_employer_monthly.ts:139 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wizardEmployerMonthly.delete | core | server/storage/wizard_employer_monthly.ts:185 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wizardEmployerMonthly.create | core | server/storage/wizard_employer_monthly.ts:88 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wizardEmployerMonthly.getByWizardId | core | server/storage/wizard_employer_monthly.ts:98 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wizardFeedMappings.delete | core | server/storage/wizard_feed_mappings.ts:112 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizardFeedMappings.listByUser | core | server/storage/wizard_feed_mappings.ts:121 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizardFeedMappings.create | core | server/storage/wizard_feed_mappings.ts:88 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizardFeedMappings.update | core | server/storage/wizard_feed_mappings.ts:98 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizardEmploymentStatusMappings.delete | core | server/storage/wizard-employment-status-mappings.ts:105 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizardEmploymentStatusMappings.deleteByEmployerAndSource | core | server/storage/wizard-employment-status-mappings.ts:114 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizards.listAll | core | server/storage/wizards.ts:125 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizards.getLatestReportData | core | server/storage/wizards.ts:342 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizards.deleteReportDataById | core | server/storage/wizards.ts:362 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.wizards.withLocked | core | server/storage/wizards.ts:80 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.getAll | core | server/storage/worker-bans.ts:133 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.create | core | server/storage/worker-bans.ts:153 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.update | core | server/storage/worker-bans.ts:180 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.delete | core | server/storage/worker-bans.ts:209 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.findExpiredButActive | core | server/storage/worker-bans.ts:232 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.findNotExpiredButInactive | core | server/storage/worker-bans.ts:236 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.setDenormActive | core | server/storage/worker-bans.ts:240 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.findIdsMissingDenorm | core | server/storage/worker-bans.ts:250 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerBans.findDenormWidowIds | core | server/storage/worker-bans.ts:264 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerHours.getDistinctWorkerCountsByEmployer | core | server/storage/worker-hours.ts:159 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerHours.getWorkerYearlyHoursTotal | core | server/storage/worker-hours.ts:445 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerHours.upsertWorkerHours | core | server/storage/worker-hours.ts:663 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerHours.listByEmployerPeriod | core | server/storage/worker-hours.ts:748 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerHours.getWorkerHoursForMonth | core | server/storage/worker-hours.ts:767 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerHours.getWorkerHoursForEmployerMonth | core | server/storage/worker-hours.ts:780 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerHours.getDistinctWorkerIdsByStatusAndMonths | core | server/storage/worker-hours.ts:801 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerMsh.getWorkerIdsWithCurrentMs | core | server/storage/worker-msh.ts:105 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerMsh.getCurrentMemberStatusIds | core | server/storage/worker-msh.ts:76 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerWsh.getCurrentWorkStatusId | core | server/storage/worker-wsh.ts:72 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkerIdsBySiriusId | core | server/storage/workers.ts:1071 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkerByContactEmail | core | server/storage/workers.ts:1181 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkersByContactEmail | core | server/storage/workers.ts:1218 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkerByContactId | core | server/storage/workers.ts:1265 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkerIdsByExactName | core | server/storage/workers.ts:1274 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getSmsContactsByWorkerIds | core | server/storage/workers.ts:1287 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkersByHomeEmployerId | core | server/storage/workers.ts:1318 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.createWorkerWithNameParts | core | server/storage/workers.ts:1373 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.updateWorkerContactName | core | server/storage/workers.ts:1389 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.updateWorkerContactEmail | core | server/storage/workers.ts:1427 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.updateWorkerBargainingUnit | core | server/storage/workers.ts:1482 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.deleteWorker | core | server/storage/workers.ts:1496 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getMemberStatusCodesByIndustry | core | server/storage/workers.ts:1544 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getAllWorkers | core | server/storage/workers.ts:680 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.findDenormWidowIds | core | server/storage/workers.ts:700 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.searchWorkers | core | server/storage/workers.ts:711 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkersWithDetails | core | server/storage/workers.ts:739 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getContactExportDataByIds | core | server/storage/workers.ts:847 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkersEmployersSummary | core | server/storage/workers.ts:897 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getWorkerContactId | core | server/storage/workers.ts:943 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.getData | core | server/storage/workers.ts:980 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workers.setData | core | server/storage/workers.ts:995 | 0 consumers; 54 uncertain | limited: unresolved construction/access |
| storage.workerIds.getTypeIdBySiriusId | core | server/storage/workers/ids.ts:155 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.workerIds.getWorkerIdsByTypeAndDigits | core | server/storage/workers/ids.ts:179 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.workerIds.getWorkerIdsByTypeAndLeadingNonNumericPrefix | core | server/storage/workers/ids.ts:191 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.workerIds.getWorkerIdsByTypeAndValueWithOptionalPrefix | core | server/storage/workers/ids.ts:207 | 0 consumers; 55 uncertain | limited: unresolved construction/access |
| storage.wsStats.recordCall | core | server/storage/ws-stats.ts:314 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wsStats.report | core | server/storage/ws-stats.ts:330 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wsStats.usage | core | server/storage/ws-stats.ts:352 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| storage.wsStats.listDimensions | core | server/storage/ws-stats.ts:394 | 0 consumers; 48 uncertain | limited: unresolved construction/access |
| shared/alter/index.ts:100:5:registerSync | core | shared/alter/index.ts:100 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/alter/index.ts:108:5:declare | core | shared/alter/index.ts:108 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/alter/index.ts:137:5:close | core | shared/alter/index.ts:137 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/alter/index.ts:176:5:run | core | shared/alter/index.ts:176 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/alter/index.ts:190:5:implementations | core | shared/alter/index.ts:190 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/alter/index.ts:197:5:declarations | core | shared/alter/index.ts:197 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/alter/index.ts:200:15:isClosed | core | shared/alter/index.ts:200 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/alter/index.ts:90:5:declareSync | core | shared/alter/index.ts:90 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/currency.ts:75:5:format | core | shared/currency.ts:75 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| shared/currency.ts:89:5:parse | core | shared/currency.ts:89 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/auth/session-lifecycle.test.ts:64:5:save | core | tests/auth/session-lifecycle.test.ts:64 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/auth/session-lifecycle.test.ts:69:5:destroy | core | tests/auth/session-lifecycle.test.ts:69 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/auth/session-lifecycle.test.ts:76:22:isAuthenticated | core | tests/auth/session-lifecycle.test.ts:76 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/auth/session-lifecycle.test.ts:79:5:logout | core | tests/auth/session-lifecycle.test.ts:79 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/auth/session-lifecycle.test.ts:87:5:status | core | tests/auth/session-lifecycle.test.ts:87 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/auth/session-lifecycle.test.ts:91:5:json | core | tests/auth/session-lifecycle.test.ts:91 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/cardchecks/organizing-access.test.ts:46:109:json | core | tests/cardchecks/organizing-access.test.ts:46 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/cardchecks/organizing-access.test.ts:46:52:status | core | tests/cardchecks/organizing-access.test.ts:46 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/comm/lob-status-callback.test.ts:119:5:status | core | tests/comm/lob-status-callback.test.ts:119 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/comm/lob-status-callback.test.ts:123:5:send | core | tests/comm/lob-status-callback.test.ts:123 | 0 consumers; 0 uncertain | limited: unresolved construction/access |
| tests/comm/worker-comms-compliance-routes.test.ts:52:27:status | core | tests/comm/worker-comms-compliance-routes.test.ts:52 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/comm/worker-comms-compliance-routes.test.ts:53:7:json | core | tests/comm/worker-comms-compliance-routes.test.ts:53 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/contacts/email-identity.test.ts:104:5:status | core | tests/contacts/email-identity.test.ts:104 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/contacts/email-identity.test.ts:105:5:json | core | tests/contacts/email-identity.test.ts:105 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/cron-history.test.ts:27:116:json | core | tests/cron-history.test.ts:27 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/cron-history.test.ts:27:53:status | core | tests/cron-history.test.ts:27 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/ledger/event-participation-charging.test.ts:118:5:status | core | tests/ledger/event-participation-charging.test.ts:118 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/ledger/event-participation-charging.test.ts:119:5:sendStatus | core | tests/ledger/event-participation-charging.test.ts:119 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/server/file-inline-trust.test.ts:201:7:status | core | tests/server/file-inline-trust.test.ts:201 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/server/file-inline-trust.test.ts:202:7:json | core | tests/server/file-inline-trust.test.ts:202 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/server/file-inline-trust.test.ts:203:7:send | core | tests/server/file-inline-trust.test.ts:203 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/server/file-inline-trust.test.ts:204:7:set | core | tests/server/file-inline-trust.test.ts:204 | 0 consumers; 1 uncertain | limited: unresolved construction/access |
| tests/server/file-inline-trust.test.ts:205:7:setHeader | core | tests/server/file-inline-trust.test.ts:205 | 0 consumers; 1 uncertain | limited: unresolved construction/access |

