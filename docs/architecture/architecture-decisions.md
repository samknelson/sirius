# Architecture decisions

**Audience:** developers and reviewers. **Update when:** a shared design decision
or its enforcement changes. Maintained rationale; feature-specific implementation
details belong with the removable owner.

- **One audited storage boundary.** Application database access goes through
  storage for consistent audit, validation and transaction behavior. This is a
  hard rule with narrowly documented exceptions, not a claim that SQL never
  appears in migrations/infrastructure; see the database-access rule in
  [replit.md](../../replit.md).
- **Entity authority is server-owned.** UI visibility is not a grant. Check
  policies for the effective actor and named resource. Dashboard target-user
  views enforce the target's permissions too; see
  [directory/dashboard contracts](directory-and-dashboard-contracts.md).
- **Shared declarations, removable implementations.** Features contribute through
  existing manifests, typed hooks and registries rather than host imports into
  absent source. [Optional components](optional-components.md) is the maintained
  removal/retained-data contract.
- **One plugin framework, not a frozen kind count.** Kinds share registry, gating,
  manifest and administration conventions in
  [the plugin framework](../../server/plugins/_core/README.md). Files self-register;
  loaders import registrations. Read that contract before proposing a new kind.
  Dashboard and client-injection plugins use it rather than ad-hoc routes or
  browser-held vendor secrets.
- **Metadata-driven configuration.** Shared schemas and catalog declarations
  drive validation and forms. Configuration mutation/read/reload semantics follow
  [the coherency contract](configuration-cache-coherency.md).
- **Calendar dates are not instants.** Date-only fields use PostgreSQL `date`
  and `Ymd` (`YYYY-MM-DD`). Never use `new Date(ymd)`; use helpers in
  `shared/utils/date.ts`. SQL month grouping uses `to_char`, not substring.
- **Idempotency belongs to the execution boundary.** Charge executions reconcile
  through their idempotency keys; payment providers do not independently write
  ledger state. Follow [payment contracts](../payments/README.md), not a new
  side-effect path.
- **Two check mechanisms, fixed completion gates.** Structural rules join the
  existing architecture-lint registry; behavioral assertions join fitting Vitest
  subjects only when their regression value earns the permanent cost.
  Completion gates remain lint, typecheck and migrations; do not create a
  workflow per check. See [project instructions](../../replit.md).
- **Keep the current Template Studio editor.** The bounded 2026-09-24 Tiptap/Lexical
  probe lost authored styles, tokenized attributes and page-break content.
  Retain contentEditable plus the sanitized raw-HTML switch. Reconsider only
  after full postal-fixture round trips preserve authored content, with explicit
  source/visual semantics, accessibility and license review. The
  [comparative evidence](../audits/template-editor/template-studio-editor-assessment.md)
  is a historical probe, not a universal claim about either engine.

S1 migration heartbeat rate/ETA and throttled suppression warnings are already
maintained in the [owner's gotchas](../../components/sitespecific.bao.s1migration/docs/GOTCHAS.md);
do not duplicate their implementation narrative centrally.
