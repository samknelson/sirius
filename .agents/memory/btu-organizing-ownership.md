---
name: BTU Organizing ownership
description: Product scope for Organizing and its Card Check dependency
---
Organizing is intentionally BTU-only, not a generic Card Check report with
optional school enrichment. Keep its Card Check prerequisite local to the
report, rather than making either entire component depend on the other.

**Why:** The owner explicitly chose BTU-only Organizing and direct BTU-owned
read-only queries over an optional enrichment/provider abstraction. The
component switches must remain independent for unrelated functionality.

**How to apply:** Keep future Organizing work with BTU. Preserve its public
URLs and saved settings unless the owner separately approves a change.
Optional steward participation must remain optional.
