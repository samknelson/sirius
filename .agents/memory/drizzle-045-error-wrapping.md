---
name: drizzle-orm 0.45 error wrapping
description: Why the drizzle-orm upgrade past 0.39 is deferred and what it must include.
---
drizzle-orm >=0.44 wraps driver errors in DrizzleQueryError: `.code`/`.constraint`/`.detail`
move to `.cause`, and the message becomes "Failed query: … params: …" (parameter values,
possibly SSNs, land in logged/returned text).

**Why:** ~100 sites check `err.code === '23505'` (409 mapping, race retries) directly; on 0.45
they silently stop matching. When merging the GBHET Legal branch (which had upgraded for a
security advisory) the owner chose to keep 0.39 rather than take that risk inside the merge.

**How to apply:** the upgrade is its own change: one central unwrap (expose cause's code/
constraint/detail) plus parameter-free messages, THEN bump. Main's session-revocation and
cardcheck-storage-events tests fail on 0.45 and are a quick canary.
