# Curated audits and evidence

**Audience:** maintainers, reviewers and authorized acceptance owners.
**Lifecycle default:** historical evidence, not current runtime truth or a
production/security clearance. Preserve the original snapshot, verification
limits and unresolved findings. Add dated corrections rather than rewriting
old measurements as current. Machine-read and executable companions still
require human maintenance; their presence is not permission to execute them.

The table identifies each bundle's snapshot and acceptance boundary. Where the
original report has no reliable date, **2026-12-05 retained source snapshot**
means only the date this cleanup preserved it, not a new assessment.

| Bundle / entry | Snapshot and limits / still-open acceptance | Consumers and maintenance |
| --- | --- | --- |
| [Route consumers](routes/README.md) | Rerunnable source-only snapshots; absent in-repository consumers are not deletion clearance | `npm run audit:routes` retains a new report and inventory; architecture lint is advisory and read-only |
| [Component relocation and dependencies](components/README.md) | Rerunnable source snapshots; physical relocation and observed references, not removal/startup certification | Run `npx tsx scripts/tools/audit-components.ts`; preserve each dated table, JSON evidence and manifest in Git |
| [Storage method consumers](storage/README.md) | Rerunnable source-only inventory across core and present components; candidates and dynamic gaps, not safe-removal or reachability proof | Run `npm run audit:storage`; retain dated Markdown, JSON and source manifest. The costly `storage-consumers` lint advisory is opt-in only |
| [Deep software security review](security/README.md) | 2026-12-05 pinned-source assessment; incomplete SAST and deployment limits explicitly recorded; findings are not remediation | Permanent Git-retained reports and sanitized evidence; committed-byte checks run during integration |
| [Test cost](test-cost/REPORT.md) | Original source/environment dates in benchmark-environment.json; mixed cache and bounded synthetic sample, not a current full-suite baseline | Keep all 19 files together. Inventory JSON annotates affected-test resources; four helpers are opt-in reproduction tools, not product tests. Historical paths/hashes remain evidence |
| [Payment initiation safety](payment-safety/checkout-initiation-safety.md) | Retained 2026-12-05; reported employer production impact and target attempt still unverified | Payment reviewers; do not trigger checkout/recovery to investigate |
| [Ledger identity](ledger-identity/ledger-identity-integrity-review.md) + [SQL](ledger-identity/ledger-identity-review.sql) | Retained 2026-12-05; no remote investigation/repair, production impact unverified; mutable attribution and lookup/uniqueness findings retained | Authorized financial review; SQL is aggregate read-only input **also read by the existing PostgreSQL identity test** |
| [Configuration routes](configuration/configuration-route-audit.md) | Retained 2026-12-05; dated source/layout inventory, not canonical current routes | Configuration reviewers; current declarations/source win |
| [Help coverage](help-coverage/in-app-help-coverage-audit.md), [backfill](help-coverage/in-app-help-backfill-coverage.md), [payment addendum](help-coverage/in-app-help-online-payments.md) | 2026-10-14/19/20 plus dated addenda; source/fixture checks do not prove real signed-in dialogs | **First two are literal workflow-test inputs.** Preserve family IDs/fixture semantics and companion links; in-app help itself is maintained separately |
| [EDI readiness](edi/readiness-diagnosis.md) | November 2026 run/plan evidence; local repair/index observations do not close missing affected-deployment verification | EDI reviewers; [owner-local background evidence](../../components/trust.providers.edi/docs/edi-evidence-background-verification.md) retains runtime/headroom limits |
| [Postal layout](postal-layout/lob-letter-layout-verification.md) | 2026-09-17 and later SVG evidence; synthetic test-mode proofs, not Stage diagnosis/acceptance | Postal operators; authenticated Stage proof remains outstanding; no live mail authorized |
| [Balance parity](balance-parity/n6-balance-parity.md) | 2026-02 aggregate dry run; design awaits financial rulings/signoff and freeze-day comparisons | Finance/migration acceptance owners; embedded SQL never run by cleanup; no financial discrepancies declared resolved |
| [Dependency security](dependency-security/security-dependency-audit.md) | August 2026 remediation snapshot; deferred high/moderate findings, not current package clearance | Security reviewers; no new security assessment here |
| [Stripe payments](stripe-payments/stripe-worker-payments.md) | 2026-09-24 and 2026-11-10 development/test observations; real card/ACH/webhook and deployed signed-in acceptance not established | Payment reviewers; current reusable procedures promoted to [Stripe operations](../payments/stripe-operations.md) |
| [Masking research](screen-mask/README.md) | Strict-mode approval/research/implementation and companion SQL retained 2026-12-05; policy superseded | Privacy reviewers; [current screen-only contract](../security/screen-mask-mode.md) governs; no HIPAA certification or live verification inferred |
| [Template editor](template-editor/template-studio-editor-assessment.md) | 2026-09-24 isolated comparative probe, not full accessibility or migration acceptance | Editor maintainers; [current decision](../architecture/architecture-decisions.md) retains existing editor |
| [Postal address transition](postal-address/postal-address-lines-verification.md) | Retained 2026-12-05; synthetic replay/browser evidence, missing authoritative carrier fixtures and no production replay | Import/carrier reviewers; current identity rules in [operator guidance](../operations/imports/postal-address-lines.md) |
| [Worker export performance](performance/worker-export/worker-export-performance.md) | 2026-09-23 synthetic 10,000-worker development sample, not production throughput | Performance reviewers; resource-gated reproduction instructions are opt-in, not an automatic benchmark |

## Owner-local evidence bundles

The final Trust extraction already moved its documents. Keep them removable:

- [Scan queue performance](../../components/trust.benefits.scan/docs/audits/performance/wmb-queue/wmb-queue-performance.md)
  with companion JSON and consolidated fixture-page limits. Producer and evidence
  default paths move together.
- [Coverage-span freshness/cutover evidence](../../components/trust.benefits/docs/coverage-spans-verification.md)
  and [dependent repair](../../components/trust.benefits.scan/docs/wmb-dependent-scan-repair.md):
  retained authorization/no-write constraints still apply.
- [EDI background evidence](../../components/trust.providers.edi/docs/edi-evidence-background-verification.md)
  accompanies the [carrier references](../../components/trust.providers.edi/docs/edi/README.md).

The owner reserved `docs/audits/security/` for permanent security assessments.
The completed assessment and retention proof are indexed there. Preserve its
actual committed files; a Library entry or a link alone is not retained delivery.
