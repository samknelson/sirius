---
name: Drizzle SQL predicate grouping
description: Raw OR fragments inside and() can bypass surrounding identity and concurrency fences.
---

Parenthesize a raw SQL `OR` fragment before combining it with other conditions
through Drizzle's `and()`, or build the alternatives with `or()`.

**Why:** `and()` joins its fragments and groups the whole expression, not each
individual fragment. An ungrouped retry or expired-lease alternative can therefore
bypass row identity, type, and stale-snapshot checks even though those checks were
passed to `and()`.

**How to apply:** Review raw alternatives at mutation boundaries. A worthwhile
database regression includes both an unrelated row satisfying the alternative
and a stale snapshot that must not be admitted.
