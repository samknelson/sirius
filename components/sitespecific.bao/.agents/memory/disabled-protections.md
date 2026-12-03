---
name: Disabled protection boundaries
description: Owner-approved behavior for BAO-only data protection when the component is disabled or removed.
---

BAO-only protection must disappear when BAO is disabled or its source is
removed. Do not preserve it in neutral ownership markers or adoption rules.
Core's independently applicable authorization and integrity rules still apply.

**Why:** The owner explicitly said retained data no longer needs BAO protection
without BAO, and confirmed this applies to disablement as well as removal.

**How to apply:** Keep business refusals in enabled-only callbacks. The owner
also approved application-level linked-note protection with locking, rather
than a database restriction that survives disablement. Removing a note may
remove its case link, never the case itself. Existing installations must apply
the constraint upgrade before physically removing the source.

Standalone migration tools should reuse owner-side eligibility checks inside
their own transactions, rather than initialize the application's callback
pipeline just to delete a note.

**Why:** The callback framework requires application-wide registration to close
before invocation. A standalone tool is not that startup boundary.

**How to apply:** Keep the tool's ownership verification, row locking and
case-link check together; normal application deletion uses the shared storage
callback instead.
