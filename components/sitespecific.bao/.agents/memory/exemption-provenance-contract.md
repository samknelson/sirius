---
name: Exemption provenance contract
description: Exemption provenance must remain non-manual when a source owner is unavailable, without leaking its private fields.
---

# Preserve source authority across removal

**Rule:** A recorded exemption source is never converted to manual provenance
when its owner is disabled, removed or unknown. It becomes an unlinked
**System-created** source. A known owner's malformed source still refuses
reading; it is not silently repaired. Public reads must not expose private
source fields, and staff edits cannot replace recorded provenance.

**Why:** Appeal outcomes and exemption grants commit together, but case details
find grants by reverse provenance rather than an extra case-row pointer.
Treating an unavailable source as manual loses that authority; returning its
raw data can expose information outside the owning workflow's access boundary.

**How to apply:** Keep source interpretation with its owner through the
existing source-read hook and browser wrapper. Trusted writers use the
exemption owner's grant/helper contracts; ordinary HTTP editors cannot author
source data. Do not rebuild a central BAO-specific source union or infer links
from unknown stored fields.
