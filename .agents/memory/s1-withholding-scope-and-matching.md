---
name: S1 withholding scope and consumption matching
description: Why S1 smf:ehrs allocate blocks must be scoped to Event Center employers and why chronological N-for-N payment pairing is unsafe.
---

Only Event Center employers belong in the S1 withheld-amounts loader (`s1-withholding-allocations`), failing closed if the Event Center industry option is missing. For consumption inference, a unique exact worker-vector match beats coincidental same-total partial matches (unless an unheld partial has unresolved worker entries), and partial matches already consumed by another upload do not block an unconsumed month — but identical-roster multi-month groups must never be paired chronologically without explicit month evidence.

**Why:** Real S1 data showed a 100% industry split: Hospitality `smf:ehrs` `allocate` blocks carry employer-side hourly contributions paid on S1 account 2457512 (never 2457513 worker withholding), causing all invalid-allocation parser errors and $1.66M of unconsumed rows. On Event Center accounts (2457513), payment notes proved that a 2-month / 2-payment identical-roster cohort can still contain an unpaid month (DreamWorks 2026-10 was unpaid while the two identical payments covered Aug and Sep), so blind N-for-N chronological pairing would mis-mark an unpaid month as consumed.

**How to apply:** Keep `s1-withholding-allocations` scoped to Event Center employers (`options_industries`), keep identical-roster multi-month collisions blocking until explicitly ruled on, and verify any future consumption-matching heuristic against actual S1 payment notes rather than count parity.
