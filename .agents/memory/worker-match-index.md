---
name: Duplicate-worker match index
description: Ownership and consistency rules for the duplicate-worker matching side tables; read before touching worker identity writes or match thresholds.
---
- The match library owns every threshold; later duplicate features (nightly report, Verify step, review queue) call it, never re-score on their own.
  **Why:** the fund calibrates one config object; parallel copies drift.
- Index rows are derived from identity writes in the same transaction, after taking contact-then-worker locks and before reading. **Why:** a backfill holding an old snapshot otherwise overwrites a concurrent edit and stamps itself current, so nothing ever repairs it.
  **How to apply:** any new path that changes SSN/name/contact link must call the refresh inside its own transaction; raw-SQL edits to indexed workers are invisible to the cron.
- Backfill/reindex is a version-stamped cron, not a migration. **Why:** a migration backfill would hold boot on large worker tables; bump the version after normalization changes.
- "Common" name tokens need a minimum worker count. **Why:** on small databases top-N-by-frequency includes one-off surnames and silently disables the name block.
- Nightly duplicate candidates are history: the scan never deletes or reopens a closed pair; a pair it stops finding is only flagged "not found by the last scan". **Why:** spec says pairs must not vanish silently; staff decisions (merged / not a duplicate) must stick.
- "Deleted in S1" cannot rely on `id_map.s1_deleted_at` alone — the loader's deletion sweep is report-only and never stamps it; also treat a node absent from staging records as deleted, but only when that bundle has rows. **Why:** an empty staging table would otherwise make every worker look deleted.
- Every table with a foreign key to workers/contacts needs a merge-catalog rule (FK-keyed match side tables included), or every merge 422s. The duplicate-candidate table deliberately has NO worker FKs, so closed pairs survive as history. **How to apply:** adding a worker-keyed FK means adding a catalog rule in the same change.
- A "nothing attached" check before deleting a worker only holds if FK-less (polymorphic) reference tables are frozen (SHARE lock, tables before rows) until commit; row locks only stop FK inserts.
- System SSN ID types (Reported unconfirmed / Incorrectly reported / Previous / Alternate Tax ID) live in `worker_ids` with fixed `system:<slug>` ids. Alternate Tax ID reuses upstream's exact id, Sirius ID and name. **Why:** upstream's own provisioning migration throws on a same-named type with a different identity, so any divergence would break the next main merge.
- Placeholder SSNs (repeated digit, 123456789) are never stored as system IDs or matched; the scenario classifier still reports them as scenario C. Unset upload mode keeps v1 warnings-only behaviour; `post_and_flag` posts every flagged row and opens review items at Process; `stop_and_resolve` refuses Process until stopped rows are resolved (no row is ever held/excluded).
