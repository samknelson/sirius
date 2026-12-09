# Architecture guidance

**Audience:** developers and agents. **Lifecycle:** maintained contracts.
Update the affected page in the same change as its framework, declaration,
ownership or authority boundary. Dated verification within a page is evidence,
not a promise that every deployment was checked.

- [System overview](architecture.md) and [decisions](architecture-decisions.md).
- [Optional components](optional-components.md) and [dependency declarations](component-dependencies.md).
- [Alter hooks](alter-hooks.md) and [configuration coherency](configuration-cache-coherency.md).
- [Storage composition](storage-composition.md): who may build a storage, and why
  a storage built anywhere else is silently unaudited and uncached.
- [Provenance inventory](provenance-columns.md): **machine-read input** to
  `scripts/dev/check-provenance-columns.ts`; keep table syntax and checker aligned.
- [Directory and dashboard contracts](directory-and-dashboard-contracts.md).
- [Worker communications compliance](worker-comms-compliance.md).

Component-local implementation/operational knowledge stays with its owner.
