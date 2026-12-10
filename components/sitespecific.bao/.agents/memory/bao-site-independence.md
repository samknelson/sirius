---
name: BAO and GBHET independence
description: Owner's boundary for separating the monthly-hours processors.
---

BAO and GBHET must be entirely independent; neither may depend on the other.
Universal processing belongs in core. Client-specific policy that happens to
match for both sites may be copied into each component rather than shared.

**Why:** The owner explicitly rejected cross-site dependencies while reviewing
BAO extraction. Similarity between two implementations is not sufficient
justification to promote their business policy into core.

**How to apply:** Classify inherited behavior by responsibility before
extracting it. Reuse existing core mechanics; keep each site's field
requirements, reconciliation rules and workflow choices local. Copying
site policy is allowed, not a reason to introduce a third shared component.
The owner approved making BAO extend the existing core FeedWizard directly,
with the necessary inherited client-specific behavior copied locally.
