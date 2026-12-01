# Deployment Docker build variants

Run these commands **from the repository root**. The final `.` is the build
context; do not use `docker/` as the context. All `COPY` source paths and ignore
patterns are relative to the repository root, not to the Dockerfile directory.

```sh
docker build -f docker/Dockerfile.universal -t sirius:universal .
docker build -f docker/Dockerfile.freeman -t sirius:freeman .
docker build -f docker/Dockerfile.bao -t sirius:bao .
docker build -f docker/Dockerfile.t631 -t sirius:t631 .
docker build -f components/sitespecific.gbhet.legal/docker/Docker.gbhet-legal -t sirius:gbhet-legal .
# Default-root compatibility; retains all components:
docker build -t sirius:latest .
```

Add `--build-arg VITE_CLERK_PUBLISHABLE_KEY=pk_live_xxx` if needed. This is a
publishable client key, not a secret. Never pass database or vendor credentials
as build arguments. The build needs no database.

## What differs

`docker/Dockerfile.universal` is the authoritative production recipe. Freeman,
BAO, T631, GBHET Legal and the root `Dockerfile` are **byte-identical ordinary-file copies**.
They preserve the Node/npm pins, two-stage compilation, production dependency
pruning, non-root runtime user and role-aware health check.

Docker selects the adjacent `<Dockerfile name>.dockerignore` when `-f` selects
a named recipe. That ignore file **replaces** the root `.dockerignore`; it does
not extend or merge with it. Every companion therefore contains the entire
root baseline, including secret files, local state, tooling and build output.
The baseline also excludes Docker tooling from ordinary source copies.
Default-root builds use `.dockerignore` directly, without a root companion.
This also applies to the deliberately named `Docker.gbhet-legal`: Docker selects
`components/sitespecific.gbhet.legal/docker/Docker.gbhet-legal.dockerignore`, not a `Dockerfile.*` companion.

Universal and default-root builds are always identical and retain HTA.
Every other application variant first appends these shared exclusions:

```text
components/sitespecific/hta
components/sitespecific.hta
```

BAO has no further exclusions. T631 additionally excludes
`components/sitespecific.gbhet*`. These names are selection entry points,
not new deployment configurations.

Freeman additionally appends these approved rules:

```text
components/grievance*
components/*sftp*
components/*edi*
components/worker.login
components/sitespecific.gbhet*
components/employer.login
components/trust*
components/contract.chat*
```

These remove the corresponding component families as well as SFTP, EDI,
worker login and employer login. Globs also match future directories with
these prefixes; review new components accordingly.

GBHET Legal appends these six directory exclusions after the shared HTA rules, without
Freeman's unrelated grievance, SFTP, EDI or worker-login exclusions:

```text
components/sitespecific.freeman
components/sitespecific.freeman.authorization
components/sitespecific.freeman.edls_migrate
components/sitespecific.t631
components/sitespecific.t631.client
components/sitespecific.t631.interviews
```

This explicit list selects the other sites' directories. It does
**not** automatically exclude future site-specific components; review and
update the approved list deliberately when adding one.

Nothing automatically removes dependents or relaxes dependency validation.
A retained component with a missing prerequisite must still fail discovery.

Exclusion happens before `COPY . .`, component discovery and either compiler.
Vite regenerates the shared, server, migration and browser discovery modules
from the filtered source before esbuild runs. Stale generated imports from the
checkout are not the selection mechanism. Do not move discovery after server
compilation or reuse another variant's generated build output.

Source exclusion does **not** drop tables, clear settings, change authentication
behavior or remove component-specific npm dependencies. Installed and retained
ownership are distinct; persisted absent-component settings remain intact.
An unavailable configured authentication provider must still refuse rather
than fall back to client-secret authentication. See
[optional components](optional-components.md) for retained-schema rules.
Migrations and drift validation run at startup, never during image creation.

## Workflow selection (owner-operated)

On the deployment's owning branch, retain the root context and change only the
Dockerfile selection on the existing Docker build step, for example:

```yaml
with:
  context: .
  file: docker/Dockerfile.freeman
```

Choose `docker/Dockerfile.bao`, `docker/Dockerfile.t631`, `components/sitespecific.gbhet.legal/docker/Docker.gbhet-legal`, or
`docker/Dockerfile.universal` similarly. Keep the step's existing tags, build
arguments, cache and push settings. A shell-based build uses the corresponding
`-f` argument above. These instructions do not create or edit deployment-branch
workflow files on main, push images, or deploy services.

## Maintaining the copies

Edit the universal recipe, then copy it without changing individual variants:

```sh
cp docker/Dockerfile.universal Dockerfile
for variant in freeman bao t631; do
  cp docker/Dockerfile.universal "docker/Dockerfile.$variant"
done
cp docker/Dockerfile.universal components/sitespecific.gbhet.legal/docker/Docker.gbhet-legal
```

Edit `.dockerignore` for shared exclusions, then refresh every companion:

```sh
for variant in universal freeman bao t631; do
  cp .dockerignore "docker/Dockerfile.$variant.dockerignore"
done
cp .dockerignore components/sitespecific.gbhet.legal/docker/Docker.gbhet-legal.dockerignore
for ignore in docker/Dockerfile.{freeman,bao,t631}.dockerignore components/sitespecific.gbhet.legal/docker/Docker.gbhet-legal.dockerignore; do
  cat >> "$ignore" <<'EOF'

# HTA is retained by Universal and the identical default root build only
components/sitespecific/hta
components/sitespecific.hta
EOF
done
cat >> docker/Dockerfile.freeman.dockerignore <<'EOF'

# Freeman-only source exclusions (review changes explicitly)
components/grievance*
components/*sftp*
components/*edi*
components/worker.login
components/sitespecific.gbhet*
components/employer.login
components/trust*
components/contract.chat*
EOF
cat >> docker/Dockerfile.t631.dockerignore <<'EOF'

# T631-only source exclusions (review changes explicitly)
components/sitespecific.gbhet*
EOF
cat >> components/sitespecific.gbhet.legal/docker/Docker.gbhet-legal.dockerignore <<'EOF'

# GBHET Legal source exclusions (review changes explicitly)
components/sitespecific.freeman
components/sitespecific.freeman.authorization
components/sitespecific.freeman.edls_migrate
components/sitespecific.t631
components/sitespecific.t631.client
components/sitespecific.t631.interviews
EOF
npx tsx scripts/dev/lint.ts docker-build-variants
```

The cheap rule also runs under the existing architecture-lint gate. It checks
ordinary files, exact recipe bytes and complete baseline-plus-approved-suffix
bytes, so missing rules, negations, reordered overrides and unapproved
exclusions cannot silently weaken a companion.

For a cutover, build universal and the selected filtered variant with the root
context and inspect the builder's filtered `components/` and regenerated discovery modules, as well
as compiler inputs. Exercise the equivalent entry points through Docker's
cache rather than repeating identical expensive compilation. Smoke-test
Freeman against a disposable isolated database with representative retained
ownership, tables, settings and unavailable authentication selections; never
use shared production data or disable drift validation to make it pass.

## GBHET Legal build verification — 2026-11-27

The exact root-context command
`docker build -f components/sitespecific.gbhet.legal/docker/Docker.gbhet-legal -t sirius:gbhet-legal .`
succeeded with Docker Engine 27.5.1 and the pinned Node/npm versions.
Inspection of the builder target confirmed:

- All six explicitly excluded directories were absent; 31 component directories
  remained, including grievance, SFTP, EDI and worker login.
- All 13 regenerated discovery bridges were free of the excluded components,
  despite their imports being present in the original checkout.
- A separate esbuild compiler-input inspection counted 1,380 input modules,
  with zero from the excluded components. The 296 emitted server JavaScript
  files had no source sections from those components.
- Baseline secret/local-state/Docker-tooling exclusions remained effective.
  The runtime still selected user `node`, the production entry point and the
  role-aware health check.

The focused architecture check passed for all six recipes and five companions.
Temporary mutation fixtures confirmed rejection of a missing or symlink recipe,
recipe drift, a missing companion, missing baseline or approved exclusion
rules, extra exclusions and negation overrides for the exact new filenames.
A separate filtered-discovery fixture confirmed that a retained component
depending on an excluded prerequisite still fails discovery.

Existing recipes and ignore files were unchanged; this verification did not
rebuild the other variants or run a database/runtime cutover. No images were
pushed, and no deployments, authentication behavior or persisted data changed.
These were one-time checks, not a permanent build matrix.
Completion validation also exposed 75 existing lockfile download URLs pointing
at an internal package proxy. Only those URL prefixes were restored to
`https://registry.npmjs.org/`; package versions and integrity hashes were unchanged.

## Original variant cutover verification — 2026-11-26

One-time verification used Docker Engine 27.5.1 with the repository root as
context and the pinned Node 24.22.3 / npm 11.19.1 image. All five original build
commands (before GBHET Legal was added) succeeded. BAO, T631, universal and default-root produced the same image
ID; their equivalent compilation layers were cached. No images were pushed.

| Observed build output | Universal | Freeman |
| --- | ---: | ---: |
| Component source directories in builder | 37 | 31 |
| Server compiler input modules | 1,458 | 1,355 |
| Inputs from the six excluded components | 103 | 0 |
| Client asset files | 772 | 748 |

Builder inspection confirmed all six matching directories absent in Freeman,
and all present in universal. All 13 generated bridge files (including the
migration bridge) were checked for stale excluded-component imports. Freeman's
292 emitted server chunks contained no excluded-component source sections.
A separate esbuild run over each filtered builder with `--metafile` confirmed
the compiler-input counts above without altering the shipped recipe. Client
compilation succeeded after Vite regenerated discovery from that same filtered
source. Builder inspection also confirmed the shared ignored secret/tooling
paths, including `.env`, `.git`, `.agents`, `.local`, `.data` and Docker tooling,
were absent.

The unchanged Freeman runtime image was started on an internal-only Docker
network with a disposable PostgreSQL 17 database, without inherited workspace
credentials or access to external vendors. The existing empty-database
bootstrap created the core schema. The fixture then added:

- All six excluded components' ownership definitions and enabled flags.
- Retained migration settings for the five excluded schema-managing components.
- Representative retained tables named `grievances`, `sftp_client_destinations`
  and `plugin_configs_trust_provider_edi`, each with a sentinel data row.
- Synthetic web-service clients with an unavailable provider selection, an
  uninterpreted legacy selection and an explicit client-secret control.

Restarting with `AUTH_PROVIDER=local` (an explicit isolated-test configuration,
not an authentication fallback or code change) reached `ready` with the normal
drift check **passed**, 107 core tables checked, and no bootstrap or drift-skip
flag. The component flags and migration settings compared byte-for-byte
unchanged, and all three retained sentinel rows survived. Both unavailable
authentication selections returned HTTP 401 / `AUTH_PROVIDER_UNAVAILABLE`,
despite a valid client secret; their credentials' usage stamps stayed untouched.
The explicit client-secret control passed authentication and reached the
dispatcher's expected 404 for the deliberately nonexistent configuration.
Shared local authentication remained registered with `worker.login` absent:
`/api/auth/providers` returned the configured local provider, while an
unauthenticated `/api/workers` request still returned HTTP 401. All six retained
ownership definitions also matched their original declarations exactly.

This is a focused synthetic retained-data smoke check, not a replay of a
specific deployment's complete historical database. No shared database,
production data, deployment workflow or authentication implementation was
changed. Existing Vite configuration-loader and optional metadata-export build
warnings remained warnings; neither build failed.

Disposable lint mutations also confirmed refusal of recipe drift, missing
companions, symlink recipes, missing secret exclusions, appended negations,
stale baselines, extra or missing Freeman rules, and a root companion override.
These fixtures were temporary, not a new permanent test matrix.
