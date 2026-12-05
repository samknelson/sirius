# Operator runbooks

**Audience:** authorized deployment and data operators. **Lifecycle:** maintained
procedures; update with the named startup, schema, configuration or recovery path.
Verification paragraphs are bounded historical observations, not proof of a
successful upgrade elsewhere.

Before any command, confirm the intended environment, authority, backups/rollback
where writes are involved, and its read/write/vendor effects. Do not run SQL,
replays, repairs or transfers merely because a document is present.

- [PostgreSQL/Aurora deployment and first administrator](aurora.md),
  [baselining](baselining.md), [Docker variants](docker-build-variants.md),
  [opt-in PDF image](docker-pdf.md).
- [Cron ownership/recovery](cron-scheduler-ownership.md) and
  [process observation limits](process-registry.md).
- [Okta staging database-refresh recovery](okta-database-refresh-recovery.md),
  [SAML roundtrip diagnostics](saml-roundtrip.md),
  [worker-ban boot recovery](worker-ban-boot-recovery.md).
- [Public Studio images](public-studio-images.md): irreversible publication.
- [Retired call upgrade refusal](retired-call-upgrade.md).
- [Request-body admission and required edge controls](request-body-limits.md).
- Imports: [alternate tax identities](imports/alternate-tax-ids.md) and
  [postal address identity/transitions](imports/postal-address-lines.md).
- Trust/EDI/scan recovery remains [component-owned](../README.md#component-owned-references).
