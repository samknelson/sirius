---
name: Providers prerequisite scope
description: Owner-approved EDI requirement and the intentionally narrow upgrade startup contract
---
EDI requires Trust Providers even though the provider field remains only an
organizational label; do not turn the requirement into a membership filter.

**Why:** The owner approved Providers as a hard prerequisite because EDI reads
provider records unconditionally. This does not change benefit-driven membership.

**How to apply:** Use the single component dependency declaration for lifecycle
checks. Saved-settings startup enforcement is intentionally limited to the newly
approved Providers requirement, not EDI's other pre-existing dependencies or a
global startup policy. Never automatically enable prerequisites or cascade
disables. BAO's Providers requirement is transitive through EDI.
