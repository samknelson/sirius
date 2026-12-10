# Component relocation and dependency audits

These reports are permanent Git-tracked source snapshots. Never delete them
when a task/agent closes, exclude them from Git, or substitute Library metadata
for the actual files.

## Rerun

```sh
npx tsx scripts/tools/audit-components.ts
```

The read-only generator reuses component discovery and the table-reference
auditor. It writes a new dated/revisioned directory here on each run, preserving
earlier reports. Each contains an alphabetical Markdown table, a self-contained
HTML table, matching JSON rows, file/line reference evidence and SHA-256 manifest.
Commit the actual files and this index after reviewing them.

The table distinguishes required dependencies, declared optional references
(`Uses if available`), and observed undeclared
references. Literal component-ID mentions are marked `?` when no stronger edge
was detected. This is a structural source audit, not proof that every candidate
is a hard dependency or that component deletion/startup has been tested.
Core code ownership is explicitly approximate; see each report's method.
Optional declarations are not guard or source-removal proofs. Their observed
structural references remain in the notes and machine-readable evidence.

## Site-specific ownership assessments

- [2026-12-05 — e5f5e132fe5c: retained routes and storage](2026-12-05-e5f5e132fe5c-site-ownership/REPORT.md)

These semantic assessments complement the structural snapshots below; they do
not change the generator's latest-run pointer or certify runtime removal.

## Latest report

<!-- latest -->
[2026-12-05 — f7e4f182575a (run 3)](2026-12-05-f7e4f182575a-3/REPORT.md) · [HTML](2026-12-05-f7e4f182575a-3/REPORT.html) · [Debug/Dispatch findings](2026-12-05-f7e4f182575a-3/REVIEW.md)
<!-- /latest -->

The earlier compliance and steward cleanup runs below were captured independently;
the latest combined run includes both merged changes. Their original contents and manifests
are preserved; the colliding initial steward run has a distinct directory.

## Verify the generator

### Permanent dependency-review exclusions

The owner explicitly does not want dependency cleanup for
`sitespecific.bao.s1migration` or `sitespecific.freeman.edls_migrate`.
Their rows and actual declarations remain visible, and raw references remain
in the evidence, but future reports label their outgoing dependency review
as ignored. This does not exempt either component from discovery, lint or
the application's existing dependency enforcement.

```sh
node --import tsx docs/audits/components/verify-generator.mjs
```

This optional synthetic check exercises import aliases/barrels, storage access,
classification and exclusions without booting the app or using a database.
It is not an automatic application test suite.

## Saved runs

Runs are listed oldest first. Earlier runs preserve the generator behavior at
their revisions, including a narrower core ownership map, asset-import warnings
and lexical false positives refined subsequently. Use the latest report for the
current method and source snapshot; the historical files are not overwritten.

- [2026-12-05 — 8a40d6258264](2026-12-05-8a40d6258264/REPORT.md) · [HTML](2026-12-05-8a40d6258264/REPORT.html)

- [2026-12-05 — bb0bef9eb2df](2026-12-05-bb0bef9eb2df/REPORT.md) · [HTML](2026-12-05-bb0bef9eb2df/REPORT.html)

- [2026-12-05 — a8353def60c2](2026-12-05-a8353def60c2/REPORT.md) · [HTML](2026-12-05-a8353def60c2/REPORT.html)

- [2026-12-05 — 2da6c93ef169](2026-12-05-2da6c93ef169/REPORT.md) · [HTML](2026-12-05-2da6c93ef169/REPORT.html)

- [2026-12-05 — 2da6c93ef169 (initial steward run)](2026-12-05-2da6c93ef169-steward-initial/REPORT.md) · [HTML](2026-12-05-2da6c93ef169-steward-initial/REPORT.html)

- [2026-12-05 — 2da6c93ef169 (run 2)](2026-12-05-2da6c93ef169-2/REPORT.md) · [HTML](2026-12-05-2da6c93ef169-2/REPORT.html)

- [2026-12-05 — 99eb90b0b915](2026-12-05-99eb90b0b915/REPORT.md) · [HTML](2026-12-05-99eb90b0b915/REPORT.html) · [Reviewed findings](2026-12-05-99eb90b0b915/REVIEW.md)

- [2026-12-05 — 929a8379089f](2026-12-05-929a8379089f/REPORT.md) · [HTML](2026-12-05-929a8379089f/REPORT.html)

- [2026-12-05 — 119834f06ce8](2026-12-05-119834f06ce8/REPORT.md) · [HTML](2026-12-05-119834f06ce8/REPORT.html)

- [2026-12-05 — f7e4f182575a](2026-12-05-f7e4f182575a/REPORT.md) · [HTML](2026-12-05-f7e4f182575a/REPORT.html)

- [2026-12-05 — f7e4f182575a (run 2)](2026-12-05-f7e4f182575a-2/REPORT.md) · [HTML](2026-12-05-f7e4f182575a-2/REPORT.html)

- [2026-12-05 — f7e4f182575a (run 3)](2026-12-05-f7e4f182575a-3/REPORT.md) · [HTML](2026-12-05-f7e4f182575a-3/REPORT.html)
