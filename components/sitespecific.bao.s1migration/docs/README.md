# Legacy migration operations

This component owns the legacy source model, loader procedures, rehearsal
evidence and operational gotchas. It requires the BAO parent component, but the
parent's ordinary runtime does not require this migration component.

- [Operational gotchas](GOTCHAS.md)
- [Migration design and source model](s1-migration/README.md)
- [Loader runbook](../scripts/s1-migration/RUNBOOK.md)

Read the runbook before running a loader. These documents do not authorize
running tools, changing live data, resuming interrupted work or publishing.

## Working directory

The legacy runbooks use component-relative `scripts/s1-migration/`,
`scripts/oneoffs/` and `docs/s1-migration/` paths. From the repository root,
enter this component before following those examples:

```sh
cd components/sitespecific.bao.s1migration
```

Alternatively, invoke a tool by its full component path from the repository
root. Paths supplied as command arguments still resolve from the caller's
working directory; use absolute paths for private input and result files
when switching directories. References explicitly identified as application
files remain relative to the repository root.

Scheduled ECS commands require a proven migration image with the repository,
owned component source and installed `tsx` under `/app`. Both generated
commands explicitly enter `/app` and use absolute owned entrypoints; configuring
a schedule from this directory does not set the container's working directory.
The daily wrapper resolves its child entrypoint from its own module location
and leaves caller-relative input/output paths unchanged. No schedules are
changed by moving source; review and apply scheduler configuration deliberately.
