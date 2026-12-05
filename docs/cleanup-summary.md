# Documentation cleanup accounting

**Snapshot:** 2026-12-05, after the Trust extraction merged.
**Audience:** maintainers reviewing this one-time reorganization.
**Lifecycle:** historical disposition record, not another maintained architecture
inventory. Current entry point: [README](README.md).

## Reconciliation and rules

The starting checkout actually contained **79 files under docs**, not the
earlier estimated 88. Test-cost contained **19**, not 18. The final Trust
extraction had already moved ten listed inputs into component ownership:
four carrier references, EDI background evidence, coverage-span guidance,
dependent repair, queue performance report/JSON and queue-page handoff.
`file-inline-trust.md` was an additional current security contract.
No missing historical path was recreated to force the old count.

All 79 starting files are accounted for below. Paths are relative to `docs/`
unless they start with `components/`. “Move” includes repairing links/headers;
it does not assert any acceptance finding was resolved.
Audience, lifecycle, update triggers and tooling consumers are visible on the
maintained pages/directory indexes and the [audit bundle register](audits/README.md).
Those defaults deliberately avoid a metadata parser or new documentation gate.

### Maintained guidance and consolidated handoffs

| Starting file | Disposition / destination | Reason and consumer |
| --- | --- | --- |
| `alter-hooks.md` | Move → `architecture/alter-hooks.md` | Live declaration/registration contract; shared alter source and authoring instructions |
| `architecture-decisions.md` | Merge/rewrite → `architecture/architecture-decisions.md` | Remove duplicate product inventory/frozen plugin-kind count; retain rationale and editor decision; S1 heartbeat/throttle rules already in owner GOTCHAS |
| `architecture.md` | Refresh/move → `architecture/architecture.md` | Package-verified React 18.3/Vite 8/Express 4 overview; PostgreSQL supports both pg and Neon, configured filesystems rather than one assumed provider |
| `component-dependencies.md` | Move → `architecture/component-dependencies.md` | Live declarations/pre-upgrade report; distinguish source inventory from current audit output |
| `configuration-cache-coherency.md` | Move → `architecture/configuration-cache-coherency.md` | Current mutation/read/reload contract |
| `optional-components.md` | Move/consolidate → `architecture/optional-components.md` | Already contains completed worker/trust removal requirements; central framework/tooling consumer |
| `provenance-columns.md` | Move → `architecture/provenance-columns.md` | KEEP/RETIRE tables remain executable check input, not disposable migration prose |
| `GOTCHAS.md` | Move → `development/GOTCHAS.md` | Developer workflow entry point; project instructions |
| `testing-affected.md` | Move → `development/testing-affected.md` | Existing selection CLI guidance/pointers |
| `test-slow.md` | Move → `development/test-slow.md` | Existing timing CLI guidance; test-cost link repaired |
| `aurora.md` | Move/merge → `operations/aurora.md` | Current driver/bootstrap/shell-less diagnostics; runtime diagnostic strings repaired |
| `baselining.md` | Move → `operations/baselining.md` | Authorization-sensitive baseline/drift runbook; runtime diagnostics |
| `cron-scheduler-ownership.md` | Move → `operations/cron-scheduler-ownership.md` | Live lease/non-overlap and recovery boundary; verification remains historical |
| `docker-build-variants.md` | Move → `operations/docker-build-variants.md` | Recipe/checker contract; all ordinary recipe comments repaired together |
| `docker-pdf.md` | Move → `operations/docker-pdf.md` | Optional derived-browser procedure, not normal recipe dependency |
| `first-admin-bootstrap.md` | Merge/delete → `operations/aurora.md#first-administrator-provisioning` | Preserve full effective-email guard, bad-hash and untrusted-network safety rules without a separate page |
| `okta-database-refresh-recovery.md` | Move → `operations/okta-database-refresh-recovery.md` | Authorized staging recovery remains useful; dev success does not close other deployments |
| `process-registry.md` | Move → `operations/process-registry.md` | Current process-observation limits; historical verification explicitly bounded |
| `public-studio-images.md` | Move → `operations/public-studio-images.md` | Irreversible publication/upgrade rules; BAO rollout link repaired |
| `saml-roundtrip.md` | Move → `operations/saml-roundtrip.md` | Keep diagnostic procedure and missing external evidence open |
| `worker-ban-boot-recovery.md` | Move → `operations/worker-ban-boot-recovery.md` | Preserve inspect-first, explicit recovery/rollback constraints |
| `alternate-tax-ids.md` | Move → `operations/imports/alternate-tax-ids.md` | Current import/matching/correction policy; unmatched does not prove new worker |
| `browser-request-protection.md` | Move → `security/browser-request-protection.md` | Current origin/CSRF enforcement contract |
| `local-filesystem-security.md` | Move → `security/local-filesystem-security.md` | Current physical-path/security guidance; no current literal active reader/resource declaration found in this checkout |
| `file-inline-trust.md` | Move → `security/file-inline-trust.md` | Current core-file approval/isolation/cache rollout contract, missing from initial plan inventory |
| `user-email-identity.md` | Move → `security/user-email-identity.md` | Current normalization, collision and provisioning boundaries |
| `user-session-revocation.md` | Move → `security/user-session-revocation.md` | Current account/session/socket authority |
| `webclient-destination-policies.md` | Move → `security/webclient-destination-policies.md` | Current outbound manifest/config enforcement |
| `privacy/screen-mask-mode.md` | Move → `security/screen-mask-mode.md` | Current screen-only policy, not old strict-mode research; correct obsolete build/db:push advice |
| `online-payment-foundations.md` | Move → `payments/online-payment-foundations.md` | Live checkout settings/rollout safety |
| `online-payment-providers.md` | Move → `payments/online-payment-providers.md` | Live gateway/ledger ownership contract |
| `employer-payment-permission-cutover.md` | Rename/move → `payments/employer-payment-authority.md` | Current own-scoped permission + assignment authority and upgrade safety, not discarded cutover |
| `porting/worker-employer-list-spec.md` | Merge/delete → `architecture/directory-and-dashboard-contracts.md` | Retain pending/applied search, AND/OR terms, population/selection, omission/null and route-order rules; discard duplicated receiving-agent snapshot/stale file inventory |
| `task-205-dashboard-widget-visibility-smoke-test.md` | Merge/delete → `architecture/directory-and-dashboard-contracts.md` | Completed source smoke handoff; retain two-layer/target-user access and real-browser limits, not a stale duplicate role matrix |
| `grievance-browser-verification.md` | Merge/delete → `components/grievance/docs/verification-limits.md` | Retain intercepted-browser versus real sign-in/persistence/storage boundary with owner; discard completed assertion table |
| `system-component-relocation.md` | Merge/delete → `architecture/optional-components.md`, `security/user-session-revocation.md`, existing SFTP ownership guidance | Final manifests and existing current guides supersede relocation-stage imports; retain privacy/auth independence and dependency/removal rules, not obsolete future-tense plans |
| `worker-component-relocation.md` | Merge/delete → `architecture/optional-components.md`, existing worker removal evidence | Core-registered snapshot superseded by final normal manifests/owned removal evidence; no deferred acceptance marked passed |
| `retired-call-comms.md` | Consolidate/delete narrative → `operations/retired-call-upgrade.md` | Preserve nonempty-table refusal, import/runtime tombstones, dev-only evidence and database-destination caution; migration README link repaired |
| `dev/worker-comms-compliance-integration.md` | Consolidate/delete narrative → `architecture/worker-comms-compliance.md` | Retain shared population/evidence/draft-lock/no-send contract and open authorized no-send smoke; benefit-specific period ownership stays with Benefits |
| `sharing/worker-comms-compliance/README.md` | Keep | Maintained receiving-agent distribution template; packaging reads bytes directly |
| `sharing/worker-comms-compliance/INTEGRATION.md` | Keep | Maintained companion package input, not obsolete porting or in-app help |

### Retained dated assessments and evidence

| Starting file | Disposition / destination | Reason / unresolved boundary |
| --- | --- | --- |
| `checkout-initiation-safety.md` | Move → `audits/payment-safety/checkout-initiation-safety.md` | Keep uncertain-provider/reservation/production investigation limits |
| `ledger-identity-integrity-review.md` | Move → `audits/ledger-identity/ledger-identity-integrity-review.md` | Keep financial identity cautions and unresolved exposure |
| `ledger-identity-review.sql` | Move → `audits/ledger-identity/ledger-identity-review.sql` | Keep read-only SQL with report; existing test literal path repaired; not executed here |
| `configuration-route-audit.md` | Move → `audits/configuration/configuration-route-audit.md` | Dated route snapshot, not live canonical truth |
| `in-app-help-coverage-audit.md` | Move → `audits/help-coverage/in-app-help-coverage-audit.md` | Literal test input, family semantics and live verification limits retained |
| `in-app-help-backfill-coverage.md` | Move → `audits/help-coverage/in-app-help-backfill-coverage.md` | Literal test input; sibling/addendum links and selector fixtures repaired |
| `in-app-help-online-payments.md` | Move → `audits/help-coverage/in-app-help-online-payments.md` | Keep dated addendum and signed-in limits with companions |
| `tasks/1026-edi-readiness-diagnosis.md` | Rename/move → `audits/edi/readiness-diagnosis.md` | Keep affected-deployment verification gap; do not infer completion from numeric filename |
| `lob-letter-layout-verification.md` | Move → `audits/postal-layout/lob-letter-layout-verification.md` | Test-mode proofs and SVG work do not establish Stage acceptance |
| `n6-balance-parity.md` | Move → `audits/balance-parity/n6-balance-parity.md` | Financial rulings/signoffs/freeze-day verification still open |
| `security-dependency-audit.md` | Move → `audits/dependency-security/security-dependency-audit.md` | August remediation/deferred findings, not today's clearance |
| `stripe-worker-payments.md` | Move → `audits/stripe-payments/stripe-worker-payments.md` | Keep development/test investigation and acceptance limits; promote reusable safety rules to `payments/stripe-operations.md` |
| `tasks/808-mask-mode-approval.md` | Move → `audits/screen-mask/808-mask-mode-approval.md` | Retain approval history; explicitly superseded by current screen-only policy |
| `tasks/808-mask-mode-hipaa-research.md` | Move → `audits/screen-mask/808-mask-mode-hipaa-research.md` | Retain sources/caveats, not current policy or certification |
| `tasks/808-mask-mode-implementation.md` | Move → `audits/screen-mask/808-mask-mode-implementation.md` | Retain retired strict behavior/verification evidence; current policy link corrected |
| `tasks/808-mask-mode-metadata.sql` | Move → `audits/screen-mask/808-mask-mode-metadata.sql` | Keep indispensable SQL companion; never executed during cleanup |
| `template-studio-editor-assessment.md` | Move → `audits/template-editor/template-studio-editor-assessment.md` | Keep comparative evidence once; durable no-migration decision in architecture |
| `postal-address-lines-verification.md` | Move/promote → `audits/postal-address/postal-address-lines-verification.md` + `operations/imports/postal-address-lines.md` | Missing carrier fixtures and live/production replay remain unproved; preserve evidence rather than discard mixed report |
| `worker-export-performance.md` | Move → `audits/performance/worker-export/worker-export-performance.md` | Bounded synthetic methodology/results, not production throughput |

### Test-cost bundle: all 19 inputs retained in place

All paths below begin `audits/test-cost/`. Only REPORT.md's developer-tool link
was repaired. Evidence bytes, inventory paths/hashes, HTML and helper scripts
otherwise remain unchanged; old measured paths are intentionally not rewritten
as though they were new observations.

| File | Reason / consumer |
| --- | --- |
| `REPORT.md` | Original findings/limitations; readable audit entry |
| `REPORT.html` | Retained rendered report |
| `inventory.json` | Historical suite inventory; active resource-annotation reader in `scripts/tools/test-affected-resources.ts` |
| `inventory.csv` | Readable inventory subset |
| `inventory-summary.json` | Counts/source reconciliation |
| `runner-discovery.json` | Captured runner discovery |
| `reviewed.json` | Assertion-level review evidence |
| `cached-timings.json` | Mixed historical cache, not a comparable current baseline |
| `cold-vite-cache.json` | Bounded cold observation |
| `warm-vite-cache.json` | Bounded warm observation |
| `collection-only.json` | Collection probe |
| `fixture-probe.json` | Independent fixture lifecycle observation |
| `benchmark-environment.json` | Source/environment/sample provenance |
| `standalone-checks.json` | Candidate census, not authority to execute checks |
| `entry-points.json` | Captured commands/workflows/declarations |
| `audit.py` | Opt-in inventory/reproduction helper |
| `profile.mjs` | Opt-in bounded runner probe |
| `network-guard.cjs` | Probe network guard, not a general sandbox |
| `fixture-probe.mjs` | Opt-in fixture probe |

### Already extracted ownership, reconciled without core copies

| Original planned path | Final retained owner / decision |
| --- | --- |
| `edi/README.md`, `edi/smf-delta-dental.md`, `edi/termination-policy.md`, `edi/carrier-layout-qa.md` | Keep together in `components/trust.providers.edi/docs/edi/`; repair pre-extraction source/test pointers and source/fixture citations; implemented optional feature, no production-use inference |
| `edi-evidence-background-verification.md` | Keep in `components/trust.providers.edi/docs/`; repair reproduction pointers, preserve missing target/headroom evidence |
| `tasks/1038-coverage-spans-verification.md` | Keep in `components/trust.benefits/docs/coverage-spans-verification.md`; do not undo extraction ownership |
| `wmb-dependent-scan-repair.md` | Keep in `components/trust.benefits.scan/docs/`; inspect/rescan approval and no-write boundaries retained |
| `wmb-queue-performance.md`, `wmb-queue-performance-evidence.json` | Move together inside owner → `components/trust.benefits.scan/docs/audits/performance/wmb-queue/`; producer default repaired |
| `wmb-queue-page-verification.md` | Merge/delete inside owner → same performance report; preserve isolated-fixture method, cold-start timing and all unverified live/authorization limits |

## Consumers and verification boundaries

- Repaired active source comments, diagnostics, Docker recipes/checker,
  provenance checker, CLI help, literal help/ledger test paths and selector
  synthetic fixtures. Historical migration **comments only** changed; migration
  bodies, versions and behavior are untouched.
- Distribution templates remain together. The existing source-only packaging
  verifier can reconstruct the known historical source revision; output now
  defaults to `scratch/sharing` with an optional output root, not another root
  working directory. Current HEAD packaging has a pre-existing reference to a
  test moved by Trust extraction; do not claim the historical dry run proves
  a current complete feature distribution.
- No UI/help, application, billing, auth, database, carrier configuration or
  transfer behavior changed. No help update is needed because no in-app labels,
  permissions, actions, prerequisites or meanings changed.
- No SQL, production diagnostics, audit helpers, data repairs, carrier transfers
  or live financial actions were run. Open findings remain visible in their
  bundles; the planned security assessment was neither performed nor replaced.

### Verification performed in the task workspace

- Read-only accounting matched **79/79** starting docs files to this record;
  relative Markdown targets resolved across all 76 checked central/affected
  owner pages. Empty `porting`, `tasks`, `dev` and `privacy` directories are gone.
- All 19 test-cost files remain; 18 companions are byte-identical to the starting
  source. REPORT.md changed only its relocated developer-guide link.
- `npx vitest run tests/help/workflow-coverage.test.ts tests/tools/test-affected.test.ts`:
  **74 passed across two files**. No permanent documentation tests were added.
- `npx tsc -p tsconfig.scripts.json --noEmit`: passed without running operational
  scripts. Existing completion gates run separately at task completion.
- Source-only package dry run used the known historical integration revision
  `1140796ab763f4aab7f543f0afbc75c644f767af`, with the current retained templates:
  **40 artifacts verified; all 22 source reconstructions matched**. The final
  relative `--output-root` run passed. Disposable generated package copies were
  removed after verification; no duplicate source distribution is delivered by
  this cleanup. The current-HEAD package-list limitation above remains explicit.
- Normal `Start application` restart reached fully initialized/ready. The
  unsigned preview rendered the sign-in screen; no signed-in UI was changed or
  claimed verified. The screenshot transport's local Vite HMR socket failed,
  which is not a documentation/application behavior change.
- `git diff --check` passed. No SQL/audit/benchmark helper or resource-gated
  financial/carrier suite was executed for a file relocation.
