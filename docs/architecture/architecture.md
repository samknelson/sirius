# System architecture

**Audience:** developers and integrators. **Update when:** runtime dependencies,
shared infrastructure or ownership boundaries change. Maintained overview,
reconciled with package declarations and component manifests on 2026-12-05.
`package.json`, the lockfile and source declarations are the exact version truth.

## Runtime and client

- Node 24 LTS (exact supported Node/npm pins are in `package.json` and
  [project instructions](../../replit.md)).
- React 18.3, TypeScript, Vite 8, Wouter, TanStack Query, React Hook Form,
  Radix/Shadcn UI and Tailwind. Routes and component-owned views load lazily.
- Express 4 and TypeScript provide the HTTP API; WebSockets deliver live updates.
  Authentication is multi-provider; availability/configuration is distinct from
  authorization. Server entity policies enforce access independently of UI offers.

## Persistence and shared services

- PostgreSQL through Drizzle ORM and the audited storage boundary. Both the Neon
  driver and ordinary `pg` TCP PostgreSQL are supported; PostgreSQL is not
  Neon-only. See [deployment/bootstrap](../operations/aurora.md).
- Files use the configured filesystem providers, including local, S3 and Replit
  storage. Storage support is not proof of a configured public filesystem.
  [File delivery trust](../security/file-inline-trust.md) remains separate from
  read access and publication.
- Typed events, shared plugin registries, metadata-driven configuration, cron
  ownership/execution locks, versioned migrations and startup drift checks supply
  shared infrastructure. Use the owning contract rather than adding parallel
  registries or startup mechanisms.
- Record provenance uses `entity_metadata`; the
  [machine-read inventory](provenance-columns.md) distinguishes provenance from
  operational clocks that drive behavior.

## Feature ownership

The host supplies common contracts. Independently removable source lives in
`components/<component-id>/` and joins through generated manifest discovery,
typed contributions and [alter hooks](alter-hooks.md). Presence, enablement,
schema readiness and user authority are different checks. Removal retains data;
it is not a database deletion operation. See [optional components](optional-components.md)
and [dependencies](component-dependencies.md).

Vendor gateways, communications, file transfers and EDI are conditional
integrations, not universal infrastructure assumptions. SFTP/FTP use their
component's `ssh2-sftp-client`/`basic-ftp` adapters; EDI is implemented and disabled
by default. No repository document establishes production use or delivery.

## Rationale and verification

[Architecture decisions](architecture-decisions.md) records cross-cutting choices.
Use [developer tooling](../development/README.md) for the existing lint,
typecheck, migration and focused-test workflows. Dated assessments belong in
[audits](../audits/README.md), not this current overview.
