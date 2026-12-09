---
name: Request-scoped storage read cache
description: How the declarative storage read-cache middleware must be used and extended, and why each of its rules exists.
---

# Request-scoped storage read cache

A storage middleware, sibling of the logging wrapper and applied at the same
factory call sites, memoizes declared reads for the lifetime of an explicitly
opened scope (one HTTP request, or one WebSocket delivery). It replaced three
bespoke per-request memo maps that each re-decided key, coalescing,
transaction bypass and invalidation.

## Rules

- **Opt in only by explicit declaration.** Never infer cacheability from a
  `get`/`list`/`find` name. Anything a declaration does not name as a read is
  treated as a write and over-invalidates.
- **The wrapper replaces methods in place and returns the SAME object**, unlike
  the logging wrapper which builds a new one.
- **Cache is neither read nor populated inside a transaction**, in both
  directions.
- **Every delivery is a structured copy**, decided by the mechanism, not by
  each module.
- **No scope open means pass-through**, so cron, boot and scripts never
  accumulate one.
- **Raw SQL clears the whole scope**, because it bypasses the wrappers.
- Invalidation targets name the *argument value* of the affected read; the key
  is re-derived through that read's own key function so the two cannot drift.

**Why:** the data involved (users, roles, permission keys) feeds authz and
masquerade actor resolution, where a cache outliving the request has already
caused staleness incidents; and a name-prefix rule would silently memoize a
reader whose answer depends on ambient context.

**How to apply:** declaring more modules is the expected way to extend this.
Before declaring a read, confirm its result depends only on its arguments and
the database, and that callers mutating the returned rows would be harmless.

## Consequences worth knowing

- A module's internal `self.someRead()` call is cached only because of the
  in-place wrapping; reverting to a new-object wrapper silently stops that.
- A test that partially mocks the request-context module must also provide the
  scope helpers, because session restoration opens the scope on the boot path.
- A caller with a cheaper narrow query may ask whether a scope is active before
  choosing the broad cacheable read; that check is not a licence to
  re-implement caching.
