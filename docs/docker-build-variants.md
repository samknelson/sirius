# Deployment Docker build variants

For browser-backed BTU card-check PDFs, see the separate
[opt-in derived PDF image](docker-pdf.md). Standard recipes below stay browser-free.

Run builds from the repository root; the final `.` is the build context.
Do not use `docker/` as the context. All `COPY` source paths and ignore patterns
are relative to the repository root.

```sh
docker build -f docker/Dockerfile.universal -t sirius:universal .
docker build -f docker/Dockerfile.freeman -t sirius:freeman .
docker build -f docker/Dockerfile.bao -t sirius:bao .
docker build -f docker/Dockerfile.t631 -t sirius:t631 .
docker build -t sirius:latest .
```

The universal recipe is authoritative. Named recipes and the root Dockerfile are identical ordinary-file copies. Docker selects the adjacent `<recipe>.dockerignore`, which replaces rather than extends the root baseline. Every application companion must include the complete baseline and only its approved exclusions. The default root build is always identical to Universal, including its ignore rules. Never pass database or vendor secrets as build arguments.

Universal and the identical default root build retain HTA. Freeman, BAO, T631, and component-owned builds exclude both `components/sitespecific/hta` and the current component directory `components/sitespecific.hta`. The shared variant checker appends these HTA exclusions before each non-Universal variant's own declared exclusions. The derived PDF build also excludes HTA through its fixture-only allowlist and explicit rules.

In addition, Freeman excludes `components/grievance*`, `components/*sftp*`, `components/*edi*`, `components/worker.login`, `components/sitespecific.gbhet*`, `components/sitespecific.bao*`, `components/employer.login`, `components/trust*`, and `components/contract.chat*`. T631 additionally excludes `components/sitespecific.gbhet*`. Universal and default-root add no component exclusions; BAO adds none beyond HTA.

The repository-root-relative `components/sitespecific.gbhet*` rule excludes all four extracted component directories: `sitespecific.gbhet`, `sitespecific.gbhet.legal`, `sitespecific.gbhet.pension`, and `sitespecific.gbhet.shifts`. It also excludes future directories with the same prefix; review additions deliberately. It does not match Freeman, T631, or unrelated components. Freeman additionally excludes `components/sitespecific.bao*`, covering both the feature component and its migration tools: retaining them without their required trust/EDI source would break dependency closure. Source exclusions happen before `COPY`, discovery, and compilation; dependency validation is never relaxed. Each companion must retain the complete root baseline as well as its approved rules.

Optional components own any additional recipes, operator instructions, and approved exclusion declarations in their own directories. Their developer-check declarations extend the same recipe and baseline verification, and disappear when the source is removed. See each installed component's documentation for its build command.

After changing the universal recipe or root ignore baseline, synchronize every installed variant and run `npx tsx scripts/dev/check-docker-build-variants.ts`. Source removal does not authorize deleting retained database tables or weakening authentication.

## GBHET exclusion verification — 2026-11-27

The root-context Freeman and T631 Docker builds compiled the client and server
with the pinned Node 24.22.3 / npm 11.19.1 toolchain. Inspection of their builder
stages confirmed:

| Builder contents | Freeman | T631 |
| --- | ---: | ---: |
| Retained component directories | 31 | 37 |
| Excluded GBHET directories | 4 | 4 |
| Regenerated discovery files checked | 13 | 13 |
| Compiled server JavaScript files checked | All | All |

Both source sets exactly matched the approved filters. Freeman also omitted its
six previously excluded directories; T631 retained those directories. Neither
build's discovery imports or compiled server source sections included excluded
components. Baseline secret, local-state, documentation, and Docker-tooling
exclusions remained effective.

The existing variant checker passed. Disposable mutation checks confirmed it
still rejects missing baseline rules, missing GBHET rules, appended negations,
unapproved exclusions, and recipe drift. These were one-time checks, not a new
permanent test suite. No recipes, other variants' exclusions, deployment
workflows, or persisted data were changed, and no images were pushed or deployed.
Runtime/database cutover testing was outside this build-only verification.
