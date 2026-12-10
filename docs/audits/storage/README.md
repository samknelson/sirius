# Storage consumer audits

**Audience:** maintainers reviewing storage API use.
**Update trigger:** deliberately regenerate after storage or consumer changes.

Snapshots are source evidence, not permission to remove methods. Preserve old
snapshots. The source-only scanner never imports application modules.

Run `npm run audit:storage` to create a new dated directory containing the report,
inventory and source manifest. Run `npm run audit:storage -- --check` for a
read-only bounded summary. See each snapshot for scope, evidence and limitations.

The latest completed snapshot below is the current audit. Earlier development
snapshots are retained for provenance, not recommended candidate lists.
See `VERIFICATION.md` for source probes, cost and retention evidence.

## Retained development snapshots

- [Initial construction probe](2026-12-05T16-31-09-113Z-f72402e8a9/REPORT.md):
  superseded; over-included non-storage callback definitions and missed
  singleton/structural consumers. Do not use its candidate classifications.
- [Standard-library binding probe](2026-12-05T16-33-34-963Z-f72402e8a9/REPORT.md):
  superseded; did not yet resolve singleton construction or generic subsidiary
  members correctly. Do not use its candidate classifications.
- [Singleton and subsidiary probe](2026-12-05T16-35-17-185Z-f72402e8a9/REPORT.md):
  superseded; implementation-helper factories and lexical arrow `this` handling
  were not finalized. Use the completed snapshot instead.

## Completed snapshots

- [2026-12-05T16:38:04.701Z — bdd3ddd7a8](2026-12-05T16-38-04-701Z-bdd3ddd7a8/REPORT.md) — 1657 implementations; 776657219d8a source digest.

- [2026-12-05T16:41:55.113Z — 6f67b75aa4](2026-12-05T16-41-55-113Z-6f67b75aa4/REPORT.md) — 1679 implementations; 9a431af45ffb source digest.
