---
name: Worker merge evidence
description: Staff approval boundaries and PostgreSQL financial guard behavior.
---
Staff can approve corrections for proven duplicate liability, but S1 automatic merges cannot inherit that authority. An offset source remains historical evidence, not an unreferenced row.

**Why:** The product owner excludes changes to S1 merge policy, account ownership, gateway lifecycle and ledger history. PostgreSQL 16 in disposable tests also reported nonzero transaction tuple counters at entry on a reused connection even for a merge that never touched the ledger.

**How to apply:** Keep the human approval boundary explicit. Compare financial tuple counter deltas with a baseline on the same connection; keep independent evidence, balance and row checks rather than relying on statistics alone.
