---
name: drizzle and() does not parenthesize raw OR fragments
description: A raw sql`a OR b` passed to and()/where() escapes the other filters (e.g. the id filter) and updates other rows.
---

drizzle's `and(...)` joins its operands with " and " without wrapping each one, so `and(eq(id, x), sql\`p OR q\`)` becomes `id = x and p OR q`. Every row matching `q` is then updated.

**Why:** the wizard step-progress start condition had this bug. Starting validation on one wizard wrote progress onto every other wizard that had no status. For migrated S1 uploads, that also handed them all to S2.

**How to apply:** always put parentheses around raw `sql` fragments that contain OR when they are passed to and()/where(). A test that starts a run should assert that a sibling row is unchanged.
