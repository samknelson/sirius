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
