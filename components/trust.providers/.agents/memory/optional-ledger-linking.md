---
name: Optional Ledger linking
description: Product boundary between provider maintenance and optional Ledger account references
---
Provider maintenance does not require Ledger. Setting a linked account requires
Ledger availability; explicit clearing is allowed without Ledger, and name-only
edits preserve any retained link.

**Why:** The provider owns the reference, not the account. Removing that
reference needs no Ledger tables, while validating a new reference does. A
single optional integration must not become a Providers-wide prerequisite.

**How to apply:** Keep the normal component and staff guards. Never resend an
unchanged account merely to rename a provider, and never read Ledger to clear
the provider's reference. Keep UI offers and built-in help consistent with this
boundary.
