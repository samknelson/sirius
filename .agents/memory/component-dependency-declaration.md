---
name: Component dependency declaration
description: One dependsOnComponents list per component; what reads it, what the hierarchy means, and why some links are only audited
---
Mandatory prerequisites belong only in top-level `dependsOnComponents`; the nested schema-manifest list was retired. Core may require only core. Dotted-ID parents are naming, never an implied dependency.

**Why:** two lists were read differently by build and enable; the hierarchy can't be a dependency because several dotted parents are not components at all.

**How to apply:** FKs and raw SQL into another component's declared tables fail lint; Drizzle table imports and core references are audit-only (`check-component-imports.ts --audit`) because many are runtime-gated soft links. Keep docs/component-dependencies.md in sync when declaring new links.

The owner wants optional integrations declared separately from mandatory
prerequisites and visible to administrators, without changing lifecycle rules.

**Why:** Undeclared-reference audits otherwise mix intentionally guarded
integrations with actual missing prerequisites.

**How to apply:** Record only demonstrably optional links as optional references.
Never use the label to conceal unsafe execution or source coupling; retain that
evidence and review it separately. Optional links do not justify a hard
dependency or an automatic enable/disable.

Owner-approved policy: a functional prerequisite can justify a hard dependency even without a foreign key. Do not infer that every runtime-gated link should become hard.

**Why:** the owner explicitly chose hard prerequisites for the reviewed dispatch children and benefit scan/exemptions, rather than keeping the FK-driven split. Dotted naming alone remains insufficient.

**How to apply:** evaluate whether the feature is useful without the other component; preserve existing route/plugin checks alongside approved declarations.

Component disabling refuses enabled dependents rather than cascading, even when retaining tables.

**Why:** keeping a table does not keep the dependency's features available, and an implicit cascade would turn off unrelated features without separate administrator consent.

**How to apply:** use the same declared dependency edges in reverse; administrators disable dependents explicitly before their prerequisites.

Benefit Scan's Elections prerequisite is owner-approved; do not replace it with
an election-free fallback or infer that Provider Data Interchange is required.

**Why:** scan policy resolution and queue discovery rely on Elections, whose
ownership is independent of provider EDI.

**How to apply:** preserve the declared prerequisite and existing runtime checks;
do not automatically change saved component settings to satisfy it.

Readiness summaries are operator visibility, not new lifecycle enforcement.

**Why:** The owner scoped prerequisite visibility separately from enable/disable
rules and explicitly retained administrator-controlled actions without cascades.

**How to apply:** Show unavailable prerequisites without changing saved flags,
automatically repairing tables, or introducing additional refusal rules.

Time Off Sick must remain independent of EDLS. The owner permits
`edls -> worker.tos` and explicitly rejects `worker.tos -> edls`.

**Why:** Absence tracking is standalone worker functionality; scheduling is a
consumer of that functionality. Historical placement of scheduling integration
inside the absence component does not justify reversing this product boundary.

**How to apply:** Keep absence records, worker-facing management and generic
absence behavior scheduler-independent. EDLS-specific absence views, scheduling
enrichment and supervisor integration belong with EDLS. Do not resolve a cycle
by retaining the forbidden dependency or moving a scheduling tool into TOS.

Events and Ledger must not require one another as whole components. Event
participation charging is an optional integration, available only when both
participating features are available.

**Why:** The owner explicitly distinguished optional event charging from a
prerequisite for ordinary event participation or ordinary Ledger use.

**How to apply:** Gate the integration's offers and execution through the existing
component/plugin mechanisms. Keep the base components independently usable and
eventually source-removable; an enabled-state check alone does not make a static
cross-owner import safe. Classify such references as optional integrations with
any remaining structural coupling, not automatic missing hard declarations.
