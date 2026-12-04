---
name: Disabled protection boundaries
description: Owner-approved behavior for BAO-only data protection when the component is disabled or removed.
---

BAO-only protection must disappear when BAO is disabled or its source is
removed. Do not preserve it in neutral ownership markers or adoption rules.
Core's independently applicable authorization and integrity rules still apply.
This does not authorize deleting retained data or weakening BAO's enabled behavior.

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

## Admitted Process records

With BAO enabled, retain side-effecting Process wizard records and attachments
after admission, including completion and unconfirmed outcomes.

**Why:** Deleting the parent while business writes continue destroys tracking
and reconciliation evidence and prevents the owning run from saving results.

**How to apply:** Refuse deletion at the atomic transition before file cleanup
and again at final deletion. Keep the stored wizard type immutable after
admission so retyping cannot bypass that retention. These are BAO-owned rules,
not permanent core protections after disablement or removal.
