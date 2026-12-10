# Eligibility Exemptions ownership

This directory owns the `trust.benefits.eligibility.exemptions` component,
including its table, validation, storage and audit configuration, API routes,
worker tab and editor, built-in help, event and original component migrations.
Trust Benefits is a required prerequisite. The dotted name does not add other
prerequisites.

The eligibility executor asks its waiver hook for the subscriber, benefit and
evaluation date. This component supplies the existing inclusive date predicate
and check descriptions through storage; it never returns the private `data`
column. Missing or disabled source supplies no waivers.

Exemption saves retain the `trust.exemption.saved` event and after-commit
delivery. Date edits announce both previous and current ranges. The evidence
range hook lets an available scan owner enqueue the affected months without
requiring exemptions to depend on scanning. Exemption CRUD and programmatic
grants remain independent of whether automatic scanning is enabled.

Provenance owners extend the existing source-read hook. An unavailable source
owner remains **System-created**, not manual or linked. Programmatic grants
retain their transactional serialization and covering-grant reuse.

## Removing source

Stop the application, remove this directory **and every installed declared
dependent**, regenerate discovery, build and restart. BAO uses exemption grants
and provenance, and its temporary S1 migration uses the storage contracts, so
their declared closure must be removed too. Discovery refuses an incomplete
removal. No automatic enable/disable cascade is provided.

Removing source does not delete the table, component settings, local help,
audit history or migration counter. Existing retained-ownership metadata lets
startup recognize the table without treating its absent schema as active.
Restoring this directory restores the same component and migration identities.

The built-in help retains ID `system:benefit-exemptions` and page pattern
`/workers/%/benefits/exemptions`. Admin-authored help is independent and is
never rewritten by this component.
