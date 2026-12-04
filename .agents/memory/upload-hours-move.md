---
name: Upload-row hours move attribution
description: Rules for deciding which worker_hours an upload row produced when moving them between workers.
---
An upload row's resolved worker is NOT stored per row, so "the hours this row produced" is inferred from employer+month+worker and must refuse whenever that is ambiguous: duplicate SSN in the file, another row's Verify decision onto the same worker, a later upload/correction for the same employer+month, days other than 1/15, or day-1 hours ≠ reported.

Worker-dependent charges (ECHP, or any entry on a worker account) block the move; employer charges stay as posted. Unpaid withholding follows the hours (may open an empty worker EA, which the ledger guard allows); consumed withholding blocks.

**Why:** the move must never change the ledger and never guess; repairing worker-dependent charges is explicitly out of scope.
**How to apply:** any reassign/review-list caller uses the preview's blocks verbatim; don't relax the attribution refusals to "make it work".
