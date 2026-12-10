# S1 migration monitoring help

The original help inventory's F44 migration-monitoring portion belongs here.
Its stable ID is `system:s1-migration-monitoring`; the dashboard host remains
`/config/s1-migration`. Other system maintenance guidance remains in core.

`tests/help/migration-monitoring-help.test.ts` checks the owned guidance through
the shared help handlers, including component availability and preservation of
local help. This is source/API evidence, not proof of a real signed-in Help
dialog. Signed-in listing and dialog verification remain **B0**.

Disabling or removing this component removes its offered built-in guidance.
It does not delete administrator-authored help or authorize running a loader,
rehearsal, destructive cleanup, or production migration.
