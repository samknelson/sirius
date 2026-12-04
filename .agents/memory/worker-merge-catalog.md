---
name: Worker merge reference catalog
description: Duplicate-worker merge invariants — unknown references fail closed, ledger never moves, evidence is moved not discarded, approval covers row content.
---
Every reference to a worker or contact needs an explicit merge rule; the preview fails closed on any unlisted foreign key, so a new worker-child table blocks all merges until it is listed.

**Why:** deleting the duplicate would otherwise silently cascade history away.

**How to apply:**
- Ledger ownership is immutable: duplicates owning ledger identities block; the run rolls back on any ledger change.
- Data that looks derived may be evidence (benefit scan results feed terminations and coverage spans). Move it and rewrite ids embedded in JSON; when it cannot be consolidated, block — never let it cascade.
- Records that store the worker id inside JSON (enrollment wizards) must be rewritten too, or identity checks lock staff out.
- The approval fingerprint must cover row content and the resulting plan, not just counts.
