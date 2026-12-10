# Disabling or removing BAO

BAO-specific refusals apply only while BAO is enabled. Core authorization,
ordinary payment integrity, and other independently applicable rules remain.
Disabling BAO does not delete its retained records.

The [extraction contract inventory](extraction-contracts.md) lists the host
hooks, plugin callbacks and browser contribution boundaries.

## Upgrade before removing source

When retaining an existing database, start the updated application once before
physically deleting this component's directory. The owner-supplied global
migration `1230_note_delete_policy` also runs when BAO is already disabled.
It updates retained case-note links without deleting notes, links, or cases.
Component migration `1149_note_delete_policy` applies the same idempotent
upgrade on enablement.

Deleting source cannot retroactively execute an upgrade it contains. If an old
installation was stripped before this upgrade ran, restore the directory long
enough to apply the update before removing it again.

## Linked notes

With BAO enabled, the existing note-deletion callback refuses a case-linked
note. The shared storage transaction locks the note row before checking and
deleting, so a concurrent case link cannot bypass the check.

With BAO disabled or absent, deliberately deleting a note also deletes its
case-note link. The case itself remains. The database no longer imposes an
unconditional restriction after the callback has disappeared.

Migration-only deletion operations keep their own ownership and case-link
checks, under the same note-row lock, without requiring application callback
registration in standalone tools.

## Source dependencies

Each directory is one component. The S1 migration child depends on BAO; remove
that child first or remove both together. Follow the existing component
dependency checks when changing a build's source exclusions, then regenerate
discovery, rebuild, and restart while the application is stopped.

## Coverage source classification

BAO contributes employer Sirius IDs `COBRA` and `13226164` through the existing
alter framework's `coverage.source-classification` hook. The host owns only
the classification contract and generic coverage algorithms. Both in-memory
processing and SQL source comparisons consume the same criteria.

Disabled or removed BAO contributes no IDs. This removes its source-classification
rule without deleting stored coverage or requiring GBHET to import BAO.

The hook does not rewrite previously maintained coverage facts. After changing
source-classification providers, rebuild `worker-benefit-coverage-spans` through
the existing denorm controls before generating new EDI output from retained data.
