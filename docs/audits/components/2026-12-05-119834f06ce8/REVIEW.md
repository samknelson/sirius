# Optional-reference review

Audience: component maintainers and administrators. Snapshot:
`119834f06ce83dbd89b180da72c709e6c4f9090e`, 2026-12-05.
Keep this review with its immutable source table and evidence. Rerun the maintained
generator for later code; do not treat this snapshot as current clearance.

## Result

The registry now distinguishes mandatory `dependsOnComponents` from informational
`optionalReferences`. The Components screen displays **Required components** and
**Uses if available**, with enabled/disabled/not-installed labels for the latter.
Optional labels do not promise schema health, permissions or integration success.
The built-in Components help explains those limits.

There are **12 optional links across seven components**, **22 remaining
undeclared pairs across 15 components**, including **15 stronger-than-ID pairs**
and seven ID-only pairs. These are structural observations, not 22 proven bugs.
All 69 component rows remain alphabetical.

Relocation counts: 42 fully moved, 10 moved but still referenced in core, 17 not
moved. Source discovery still validates mandatory prerequisites and refuses
mandatory cycles. Optional edges do not enter that graph or lifecycle decisions.
No component settings or database schema were changed.

## Optional declarations made

| Component | Uses if available | Why this is an optional integration |
| --- | --- | --- |
| bulk | ledger | `components/bulk/server/routes/compliance.ts` requires both Ledger and Bulk for the employer-compliance enqueue endpoint. `server/plugins/tokens/compliance.ts` under Bulk declares both as plugin requirements. Ordinary Bulk messaging is independent. |
| debug | dispatch | `components/debug/server/modules/eligible-workers-sql.ts` requires Dispatch and Debug on the diagnostic endpoint. Other Debug tools remain independent. A direct Dispatch implementation import is still structural coupling, recorded in the new table and evidence. |
| dispatch.ban | dispatch.facility | `components/dispatch.ban/server/plugins/dispatch/eligibility/plugins/ban-facility.ts` returns no facility eligibility condition when Dispatch Facility is disabled. Dispatch remains a required prerequisite; Dispatch Facility does not become one. |
| grievance | bargainingunits | `components/grievance/client/src/components/grievances/grievance-form.tsx` gates both the query and picker with `hasComponent("bargainingunits")`; detail/edit pages also gate display. |
| sitespecific.t631 | contract.chat, dispatch, employer.company, facility, grievance | Each corresponding entry in `components/sitespecific.t631/server/plugins/menu/plugins/t631.ts` has an explicit component gate, plus policy or permission checks where applicable. |
| trust.elections | trust.benefits | `components/trust.elections/server/modules/trust/elections.ts` explicitly requires Benefits for first-time enrollment eligibility. This is not a prerequisite for all Elections operations. Benefits' existing mandatory Elections prerequisite is unchanged. |
| worker.comms_compliance | bargainingunits, trust.benefits | `server/storage/worker-comms-compliance.ts` conditionally offers options and refuses saved population restrictions when the owning component is unavailable, instead of silently widening the report. |

The declarations describe verified availability boundaries, not complete
source-removal certification. Imports, SQL and foreign keys retain their existing
checks; optional declarations do not exempt them. Every observed optional edge
remains in `evidence.json` with `optionalDeclared: true`. Rows retain
`optionalObserved` and `optionalStructural`; the Debug structural edge is not
hidden just because its intended integration is optional.

## Every remaining undeclared pair

The following groups cover all 22 pairs, without inventing hard or optional
relationships just to reduce the count.

| Consumer | Remaining target(s) | Review / why not declared here |
| --- | --- | --- |
| bargainingunits | cardcheck; ledger | Card Check summary implementation still has cross-owner imports; the active Card Check extraction covers it. Ledger account validation needs its own availability boundary; its active fix is not assumed merged in this snapshot. Neither should automatically require the whole other feature. |
| cardcheck | bargainingunits | Gated optional bargaining-unit query/display is a clear optional candidate. Its definition is being relocated by the active Card Check task, so this change deliberately does not edit that task's files. |
| contract.chat.foray | contract | ID-only `kind: "contract"` in the vendor's routing response. Entity vocabulary is not proof of a component prerequisite; do not declare it for that reason alone. |
| dispatch | dispatch.facility; dispatch.job_group; employer.company; facility | Mixed host/child integration, storage and type references. Core ownership prefixes also group some child-owned routes under Dispatch. Establish per-feature gating and ownership before declaring these; declaring a parent-to-child mandatory edge can create a cycle. |
| dispatch.ban | dispatch.singleshift; facility | Singleshift is mentioned by a verification tool; `facility` is a denormalized ban's entity-kind string. These are not demonstrated functional optional integrations. |
| dispatch.fore | event | Synthetic event token roots in a verification script, not a dependency on the Events feature. |
| event | ledger | The owner explicitly wants optional participation charging. Direct charge-executor calls remain; a complete Ledger-off execution boundary and source-safe integration seam were not demonstrated. Keep this visible rather than calling the current implementation safely optional by metadata alone. |
| grievance | event | Synthetic event entity/token roots in manual verification tools, not ordinary Events functionality. |
| ledger | ledger.payment.batch | Batch pages/routes/storage under broad Ledger ownership. Determine the child-owned boundary before inventing a whole-Ledger prerequisite or certifying it optional. |
| sitespecific.btu | worker.steward | Legacy building-representative route registrar has no caller found in the prior review; the live wizard already requires both components at the plugin level. This does not justify making all BTU require Steward. |
| sitespecific.freeman | dispatch.job_group; facility | Passport export references are supplied transitively through the existing EDLS prerequisite. A direct-only audit reports them, but they are not automatically optional; removing a transitive prerequisite would require reconsideration. |
| trust.benefits | cardcheck; ledger | Configured Card Check eligibility is covered by the active extraction; do not assume its unmerged changes. Charging has direct Ledger executor/observer coupling and needs an explicit availability/source boundary before certification. |
| trust.benefits.scan | sitespecific.gbhet.legal | Only a historical manual script's explicit component-ID check. Not a production Scan dependency and not a reason to couple generic Scan to GBHET. |
| trust.providers | ledger | Account linking needs the active per-action availability fix. No whole-Providers Ledger prerequisite is added, and no unmerged fix is represented as complete. |
| worker.skills | dispatch | UI types and Dispatch eligibility registration. Decide and verify the integration boundary before calling it either a mandatory prerequisite or a safely guarded optional integration. |

`sitespecific.bao.s1migration` and `sitespecific.freeman.edls_migrate` remain
permanently excluded from dependency cleanup/review as instructed. Their rows,
declarations and raw evidence remain; discovery/lint exemptions were not added.

## Comparison and the original risk questions

Compared with the prior combined snapshot `2026-12-05-99eb90b0b915`, undeclared
pairs fell from 36 to 22 and stronger-than-ID pairs from 19 to 15. This combines
real Bulk extraction changes with optional classification, not 14 coupling fixes:

- Bulk no longer owns generic Card Check token dependencies, and Fore/T631
  Interviews no longer depend on Bulk merely for generic worker token fields.
- Bulk now owns the deliberately guarded Ledger compliance-delivery integration.
- Twelve reviewed links are explicitly optional, without changing functionality.

No generic-to-site-specific or cross-site optional declarations were introduced.
The remaining generic Scan-to-GBHET observation is tool-only, as explained above.
No non-parent site-to-site functional dependency was established by this review.
This is scoped to attributed source evidence, not a proof that unowned core code
is free of site-specific references.

The mandatory graph is acyclic. Elections optionally using Benefits while
Benefits requires Elections is **not** a mandatory dependency cycle. Likewise,
observed Card Check/Bargaining Units and Dispatch/Dispatch Facility reciprocal
references are not instructions to add reciprocal prerequisites.

## Verification and limits

- Application server/client typechecks and the scripts typecheck passed.
- All 20 architecture rules passed after the main registry/UI/audit change;
  the final additional declarations and literal-validation changes passed
  typechecks and the focused fixture. Existing import/table lint was not weakened.
- The opt-in generator fixture passed: optional/required/undeclared
  classification, retained structural evidence, no declaration-only phantom
  observations, absent optional source, optional reciprocal links, malformed IDs,
  duplicates, self-reference, overlap, forbidden nesting, unchanged prerequisite
  checks, and mandatory-cycle refusal.
- Built-in help `system:component-administration` still matches exactly
  `/config/components`; unrelated and near-miss paths were checked. New wording
  survived the existing rich-document sanitizer. Registration was preserved;
  no admin-authored help rows were modified.
- The application was restarted after shared changes. Browser capture is
  anonymous: the signed-in Components screen and Help dialog could not be
  exercised. Labels and metadata projection were checked in source; do not read
  the screenshot as authenticated UI verification.
- Four unresolved imports remain in historical BAO scripts/tests; zero were
  found in component runtime source. Dynamic/computed references and coarse
  core ownership remain coverage limits.

The snapshot includes merged Bulk extraction. It does not include the still
isolated Card Check extraction or the provider/bargaining-unit Ledger fixes.
Future audits should use their actual merged revisions, not expected outcomes.

## Retention

The full table, JSON evidence, source hashes and manifest were committed on
**main** before this narrative review. This review is also committed and included
in the payload manifest. A separate `verification.json` records comparison of
committed payload bytes against a fresh Git archive extraction. It is outside
the payload hash list to avoid a circular receipt hash. Earlier reports were
preserved. Nothing in this archive is excluded from Git or dependent on the
lifetime of this chat or a helper.
