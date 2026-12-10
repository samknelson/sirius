# GBHET component family

Install or remove these four directories together:

- `sitespecific.gbhet` — umbrella and historical shared upgrade work
- `sitespecific.gbhet.legal` — Legal uploads, eligibility, billing and notifications
- `sitespecific.gbhet.pension` — pension administration and reconciliation
- `sitespecific.gbhet.shifts` — shifts and Local 26 hourly imports

Existing component, plugin, permission and variable IDs are unchanged. Enable
the desired children through the existing Components settings; the dependency
declarations still apply. Installed but disabled children do not offer their
pages, wizard views, routes or executable plugins.

## Removing the source

Databases older than core migration **1013** must first complete the existing
upgrade with this entire family installed. This prerequisite was explicitly
approved: the legacy account assignments need this family's historical
knowledge before the old configuration table is replaced.

After that upgrade, remove all four directories and regenerate discovery with
`npm run components:discover` before checking or building. Fresh databases and
the historical migration-1115 lineage are supported without this source.
Removing source is not permission to delete tables, flags, variables,
configuration records, migration stamps or business data. Reinstalling source
must not invent defaults over saved settings.

Feature-specific operator knowledge lives with the child that owns it.
Deployment recipes are repository infrastructure: the Legal image recipe is
`docker/Docker.gbhet-legal` at repository root. See
[central Docker build guidance](../../docs/operations/docker-build-variants.md) for its
root-context command, approved exclusions and maintenance instructions.
